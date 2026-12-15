import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { addMonthsToDay } from '../../fees/late-penalty';

/**
 * A small municipality with bills, requests and a treasury, which the local seed has none
 * of. Synthetic people only, in a throwaway schema: the rows are written straight in,
 * past the foreign keys and triggers a service would satisfy; the CHECK constraints hold.
 */

/** In the rows below and never in a statistic: the privacy test looks for them. */
export const FIXTURE_SECRETS = {
  citizenName: 'اسم-لا-يظهر',
  phone: '+96170000001',
  staffName: 'موظف-لا-يظهر',
  walletName: 'عهدة-لا-تظهر',
  payee: 'مستفيد-لا-يظهر',
  countReason: 'سبب-لا-يظهر',
  requestNumber: 'REQ-HIDDEN-1',
  receiptNumber: 'RCPT-HIDDEN-1',
} as const;

type Row = Record<string, unknown>;

export class DashboardFixture {
  constructor(
    readonly client: Client,
    readonly schema: string,
    /** The municipal day, `YYYY-MM-DD`. */
    private readonly today: string,
  ) {}

  private get year() {
    return Number(this.today.slice(0, 4));
  }

  /** The first day of the month `months` before the current one. */
  monthStart(months: number) {
    return addMonthsToDay(`${this.today.slice(0, 7)}-01`, -months);
  }

  async migrate() {
    await this.drop();
    await migrateTenantSchema(this.client, this.schema);
    await this.client.query(`SET search_path TO "${this.schema}", public`);
  }

  async drop() {
    await this.client.query(`DROP SCHEMA IF EXISTS "${this.schema}" CASCADE`);
  }

  async put(table: string, row: Row): Promise<string> {
    const full: Row = { id: randomUUID(), ...row };
    const { rowCount } = await this.client.query(
      `SELECT 1 FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = $2 AND column_name = 'updatedAt' AND is_nullable = 'NO'`,
      [this.schema, table],
    );
    if (rowCount) full.updatedAt = new Date();
    const columns = Object.keys(full);
    await this.client.query(
      `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(', ')})
       VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')})`,
      Object.values(full),
    );
    return String(full.id);
  }

  async seed() {
    await this.client.query('SET session_replication_role = replica');
    const person = (row: Row) =>
      this.put('users', { tenantSlug: 'x', firstName: FIXTURE_SECRETS.citizenName, lastName: 'تجريبي', ...row });
    const staff = await person({ firstName: FIXTURE_SECRETS.staffName, kind: 'STAFF', role: 'COLLECTOR', email: 'collector@example.test' });
    const citizen = await person({ kind: 'CITIZEN', phone: FIXTURE_SECRETS.phone });

    await this.seedUnits();
    await this.seedBills(citizen, staff);
    await this.seedRequests(citizen, staff);
    await this.seedTreasury(staff);
    await this.client.query('SET session_replication_role = DEFAULT');
  }

  building(codeSuffix: string, row: Row = {}) {
    return this.put('buildings', { parcelNumber: '1', codeSuffix, code: `1-${codeSuffix}`, structureType: 'RESIDENTIAL_BUILDING', ...row });
  }

  private unitNumber = 0;
  unit(buildingId: string, unitStatus: string | null, row: Row = {}) {
    const sequence = ++this.unitNumber;
    return this.put('units', { buildingId, floor: 1, sequence, unitCode: String(sequence), unitType: 'APARTMENT', unitStatus, ...row });
  }

  /** Nine counted units, 4 of them vacant: 1 confirmed, 1 awaiting, 2 neither. */
  private async seedUnits() {
    const { rows } = await this.client.query<{ id: string }>(
      `SELECT id FROM unit_types WHERE "isSystem" AND "baseType" = 'APARTMENT'`,
    );
    const customType = await this.put('unit_types', { nameAr: 'شقة مفروشة', baseType: 'APARTMENT', isSystem: false });
    const standing = await this.building('A');
    const derelict = await this.building('B', { lifecycleStatus: 'DERELICT' });
    const demolished = await this.building('C', { lifecycleStatus: 'DEMOLISHED' });

    await this.unit(standing, 'OWNER_OCCUPIED', { unitTypeId: rows[0]!.id });
    await this.unit(standing, 'RENTED', { unitTypeId: customType });
    await this.unit(standing, 'SEASONAL');
    await this.unit(standing, 'RENTED', { unitType: 'SHOP' });
    await this.unit(derelict, null);
    // Not counted: a structural level, and a unit of a demolished building.
    await this.unit(standing, null, { unitType: 'PILOTIS' });
    await this.unit(demolished, 'VACANT');

    const vacant: string[] = [];
    for (let i = 0; i < 4; i += 1) vacant.push(await this.unit(standing, 'VACANT'));
    const confirm = (index: number, observedAt: string, row: Row = {}) =>
      this.put('unit_vacancy_confirmations', { unitId: vacant[index], observedAt, ...row });
    // 22:30 UTC on 31 December is already the new year in Beirut.
    await confirm(0, `${this.year - 1}-12-31 22:30:00`);
    await confirm(1, `${this.year}-01-01 08:00:00`, { awaitingConfirmation: true });
    await confirm(2, `${this.year - 1}-06-01 08:00:00`);
    await confirm(3, `${this.year}-01-01 08:00:00`, { endedAt: `${this.year}-01-02`, endReason: 'NO_LONGER_VACANT' });
  }

  /** Paid, part-paid, cancelled, written off, an old debt, a reversal, and a credit raised and applied. */
  private async seedBills(citizenId: string, staffId: string) {
    const bill = (amount: number, paidAmount: number, dueDate: string, paymentStatus: string, row: Row = {}) =>
      this.put('citizen_payments', { citizenId, title: 'رسم', amount, paidAmount, dueDate, paymentStatus, ...row });
    const receipt = (paymentId: string, amount: number, method: string, row: Row = {}) =>
      this.put('payment_transactions', { paymentId, amount, method, receiptNumber: randomUUID(), ...row });

    const paid = await bill(1000, 1000, '2026-06-30', 'PAID');
    await receipt(paid, 1000, 'CASH', { receiptNumber: FIXTURE_SECRETS.receiptNumber });

    // Cash recorded by mistake, reversed, then received by transfer. Due on the year's last day.
    const partPaid = await bill(1000, 300, '2026-12-31', 'UNPAID');
    const mistake = await receipt(partPaid, 300, 'CASH');
    await receipt(partPaid, -300, 'CASH', { reversalOfId: mistake });
    await receipt(partPaid, 300, 'WHISH_MONEY');

    await bill(500, 0, '2026-06-30', 'CANCELLED', { cancelledAt: '2026-07-01', cancelledById: staffId, cancellationReason: 'x' });

    const writtenOff = await bill(800, 200, '2025-12-31', 'WRITTEN_OFF', {
      writtenOffAt: '2026-01-05',
      writtenOffById: staffId,
      writeOffAmount: 600,
      writeOffReason: 'x',
      writeOffDecisionRef: '1',
      writeOffDecisionDate: '2026-01-04',
    });
    await receipt(writtenOff, 200, 'COLLECTOR');

    // Paid 400, then lowered to 250: a credit of 150, of which 100 paid the next bill.
    const lowered = await bill(250, 250, '2025-06-30', 'PAID');
    await receipt(lowered, 400, 'CASH');
    await bill(150, 100, '2025-06-30', 'UNPAID');
    const chargeId = randomUUID();
    const creditId = await this.put('citizen_credits', {
      citizenId,
      amount: 150,
      sourceChargeId: chargeId,
      chargeAmountBefore: 400,
      chargeAmountAfter: 250,
      reason: 'x',
      raisedById: staffId,
    });
    await this.put('citizen_credit_uses', { creditId, kind: 'APPLIED', amount: 100, chargeId, recordedById: staffId });

    const batchId = await this.approvedArrearsBatch(staffId);
    const oldDebt = await bill(700, 100, '2020-12-31', 'UNPAID', { arrearsLineId: await this.arrearsLine(batchId, 2020, 700) });
    await receipt(oldDebt, 100, 'CASH');

    const dollars = await bill(50, 20, '2026-06-30', 'UNPAID', { currency: 'USD' });
    await receipt(dollars, 20, 'CASH', { currency: 'USD' });
  }

  approvedArrearsBatch(staffId: string) {
    return this.put('arrears_batches', {
      status: 'APPROVED',
      preparedById: staffId,
      submittedById: staffId,
      submittedAt: '2026-01-01',
      controlTotal: 0,
      approvedById: staffId,
      approvedAt: '2026-01-02',
    });
  }

  arrearsLine(batchId: string, year: number, amount: number, row: Row = {}) {
    return this.put('arrears_lines', {
      batchId,
      year,
      amount,
      sourceName: FIXTURE_SECRETS.citizenName,
      propertyNumber: '1',
      feeType: 'CLEANING',
      component: 'PRINCIPAL',
      ...row,
    });
  }

  treasuryEntry(accountId: string, amount: number, source: string, occurredAt: string, row: Row = {}) {
    return this.put('treasury_entries', { accountId, currency: 'LBP', amount, source, occurredAt, ...row });
  }

  /** The wallet a migration gives every municipality. */
  async seededWallet(type: 'CASH_SAFE' | 'WHISH_ACCOUNT', currency: 'LBP' | 'USD') {
    const { rows } = await this.client.query<{ id: string }>(
      'SELECT id FROM treasury_accounts WHERE type = $1::"TreasuryAccountType" AND currency = $2',
      [type, currency],
    );
    return rows[0]!.id;
  }

  /** Two handed over (one paid, one free), one cancelled, two open. */
  private async seedRequests(citizenId: string, staffId: string) {
    const request = (status: string, createdAt: string, row: Row = {}) =>
      this.put('citizen_requests', {
        requestNumber: randomUUID(),
        citizenId,
        channel: 'ONLINE',
        requestType: 'CLEARANCE',
        status,
        createdAt,
        clientRequestId: randomUUID(),
        ...row,
      });
    const ready = { readyAt: '2026-11-02T12:00:00Z', readyById: staffId, statement: 'x', completedById: staffId };
    // 2 days in all, 1 of them waiting for the fee.
    await request('COMPLETED', '2026-11-01T00:00:00Z', { ...ready, paidAt: '2026-11-02T00:00:00Z', completedAt: '2026-11-03T00:00:00Z' });
    // Free: no `paidAt`, so its 5 days are all processing.
    await request('COMPLETED', '2026-11-01T00:00:00Z', { ...ready, completedAt: '2026-11-06T00:00:00Z' });
    await request('CANCELLED', '2026-01-01T00:00:00Z', { cancelledAt: '2026-01-02T00:00:00Z', cancelledById: staffId });
    const filed = (days: number) => `${new Date(Date.parse(this.today) - days * 86_400_000).toISOString().slice(0, 10)}T10:00:00Z`;
    await request('IN_REVIEW', filed(10), { paidAt: filed(9), requestNumber: FIXTURE_SECRETS.requestNumber });
    await request('AWAITING_PAYMENT', filed(4), { requestType: 'SIGNAGE' });
  }

  /** Live since the first day of the month two months back. Everything else moved today. */
  private async seedTreasury(staffId: string) {
    const goLiveAt = `${this.monthStart(2)}T08:00:00Z`;
    await this.put('system_settings', { treasuryGoLiveAt: goLiveAt });
    const safe = await this.seededWallet('CASH_SAFE', 'LBP');
    const custody = await this.put('treasury_accounts', {
      name: FIXTURE_SECRETS.walletName,
      type: 'COLLECTOR_CUSTODY',
      currency: 'LBP',
      ownerId: staffId,
    });
    const entry = (accountId: string, amount: number, source: string) =>
      this.treasuryEntry(accountId, amount, source, `${this.today}T08:00:00Z`);
    await this.treasuryEntry(safe, 987_654, 'OPENING_BALANCE', goLiveAt);
    await entry(custody, 200, 'CITIZEN_PAYMENT');
    await entry(custody, -150, 'TRANSFER');
    await entry(safe, 150, 'TRANSFER');
    await entry(safe, 70, 'INCOME_VOUCHER');
    await entry(safe, -300, 'EXPENSE_VOUCHER');
    await this.put('treasury_counts', {
      accountId: safe,
      currency: 'LBP',
      businessDate: this.today,
      expectedAmount: 987_574,
      countedAmount: 987_500,
      difference: -74,
      varianceReason: FIXTURE_SECRETS.countReason,
      countedById: staffId,
    });
    await this.put('expense_requests', {
      categoryId: randomUUID(),
      accountId: safe,
      currency: 'LBP',
      amount: 10,
      payee: FIXTURE_SECRETS.payee,
      description: FIXTURE_SECRETS.payee,
      requestedById: staffId,
    });
  }
}
