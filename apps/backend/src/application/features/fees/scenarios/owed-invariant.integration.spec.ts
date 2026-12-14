import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { feeScopeWarnings, type CreateFeeNotice, type FeeMatrixBracket } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../../audit/audit.service';
import { CitizenProfileService } from '../../reporting/citizen-profile.service';
import { BuildingsService } from '../../buildings/buildings.service';
import { DashboardStatsService } from '../../reporting/dashboard-stats/dashboard-stats.service';
import { ReportingService } from '../../reporting/reporting.service';
import { TreasuryLedgerService } from '../../treasury/treasury-ledger.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from '../fee-services.testing';
import { FeeTypesService } from '../fee-types.service';
import { ParcelDuesService } from '../parcel-dues.service';
import { PaymentLedgerService, type LedgerAudit } from '../payment-ledger.service';
import { buildTown, extendTown, type Town } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-14's invariant (acceptance 1 and 2): every screen that says what someone owes agrees with the sum of
 * their open charges, to the pound, on the test town after the money has moved — a part payment, a «شطب» of
 * one charge, a cancelled bill, a co-owner's part, a duplex, one person's bill across two parcels, a
 * person-level FLAT charge, and a bill from before 0129 that has no charges at all.
 *
 * The truth is read from `fee_charges` and `payment_allocations` alone (a bill without charges owes what is
 * left on it); every reader is then asked: the bill row itself, the citizen file (`CitizenProfileService`),
 * the portal's list (`FeesService.listForCitizen`, by bill and by charge line), the fee screen's headline
 * (`FeesService.summary`), the dashboard (`ReportingService.getAnalytics`) and «المستحق على عقار»
 * (`ParcelDuesService.dues`). docs/billing-charges-plan.md §2.3. Synthetic people only.
 *
 * Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_owed_invariant_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

const cents = (value: unknown) => Math.round(Number(value) * 100);

const bracket = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'minArea' | 'maxArea' | 'amount'>) =>
  ({ labelAr: `الفئة ${row.code}`, unitTypes: ['APARTMENT'], levels: 1, ...row }) as FeeMatrixBracket;

/** The flat and the shop of the ticket's example: 2,000,000 and 500,000, on two parcels. */
const TABLE = [
  bracket({ code: 'A', minArea: 0, maxArea: 100, amount: 1_000_000 }),
  bracket({ code: 'B', minArea: 100, maxArea: null, amount: 2_000_000 }),
  bracket({ code: 'D2', levels: 2, minArea: 0, maxArea: null, amount: 2_500_000 }),
  bracket({ code: 'S', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 500_000 }),
];

interface ChargeRow {
  id: string;
  billId: string;
  kind: string;
  status: string;
  amount: unknown;
  unitKey: string | null;
  line: unknown;
  allocations: Array<{ amount: unknown }>;
}

describeIfDb('what is owed, read every way, is the sum of the open charges (BF-14)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let payments: PaymentLedgerService;
  let profiles: CitizenProfileService;
  let reporting: ReportingService;
  let parcelDues: ParcelDuesService;
  let feeTypes: FeeTypesService;
  /** The TIERED notice's fee type: its charges are one row of the report by type, the rest typeless (BF-78). */
  let tieredTypeId: string;
  let town: Town;
  const scope = () => ({ tenantId: 'tenant-owed', tenantSlug: 'owed', schemaName: SCHEMA, prisma: db });
  const within = <T>(work: () => Promise<T>): Promise<T> => context.run(scope(), work);

  const audit =
    (billId: string): LedgerAudit =>
    (movement) => ({
      actorId: town.clerkId,
      actorType: 'STAFF',
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: billId,
      after: { receiptNumber: movement.receiptNumber, amount: movement.received },
    });
  const cash = (billId: string, amount: number) =>
    within(() => payments.record({ audit: audit(billId), paymentId: billId, amount, method: 'CASH', recordedById: town.clerkId }));

  const issue = async (spec: {
    basis: 'FLAT' | 'PER_AREA' | 'TIERED_AREA';
    bearer: 'OCCUPANT' | 'OWNER';
    amount: number;
    targetCategories: string[];
    matrixBrackets?: FeeMatrixBracket[];
    feeTypeId?: string;
  }) => {
    const input = {
      title: `رسم ${randomUUID().slice(0, 8)}`,
      amount: spec.amount,
      basis: spec.basis,
      bearer: spec.bearer,
      frequency: 'ANNUALLY',
      targetType: 'BUILDING_CATEGORY',
      targetCategories: spec.targetCategories,
      ...(spec.matrixBrackets ? { matrixBrackets: spec.matrixBrackets } : {}),
      ...(spec.feeTypeId ? { feeTypeId: spec.feeTypeId } : {}),
      acknowledgedWarnings: feeScopeWarnings({ basis: spec.basis, bearer: spec.bearer }),
      dueDate: '2026-03-31',
    } as unknown as CreateFeeNotice;
    const { noticeId } = await services.feeNotices.issue(
      { ...input, clientRequestId: randomUUID() },
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    // Stopped, so nothing else in the spec runs it again.
    await db.feeNotice.update({ where: { id: noticeId }, data: { isActive: false } });
    return noticeId;
  };

  const billOf = async (household: string, noticeId: string) =>
    db.citizenPayment.findFirstOrThrow({
      where: { citizenId: town.citizen(household), feeNoticeId: noticeId },
      select: { id: true, amount: true },
    });

  const owedOn = (charge: ChargeRow) =>
    charge.status === 'OPEN'
      ? cents(charge.amount) - charge.allocations.reduce((sum, allocation) => sum + cents(allocation.amount), 0)
      : 0;

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    payments = new PaymentLedgerService(context, auditService, new TreasuryLedgerService(context));
    // No cache anywhere: every figure is computed from the rows.
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = { emit: jest.fn() } as unknown as EventEmitter2;
    services = feeServicesInTenantScope(feeServices(context, events, {} as never, cache, payments, auditService), context, scope());
    profiles = new CitizenProfileService(context, cache, { getOrThrow: () => 60 } as never);
    reporting = new ReportingService(
      context,
      events,
      cache,
      { getOrThrow: () => 60 } as never,
      new DashboardStatsService(context, new BuildingsService(context, events)),
    );
    parcelDues = new ParcelDuesService(context);
    feeTypes = new FeeTypesService(context, auditService);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    town = await buildTown(db, 'owed');
    await extendTown(town, {
      households: [
        { key: 'H50', firstName: 'رامي', lastName: 'سلامة' },
        { key: 'H51', firstName: 'ليلى', lastName: 'منصور' },
      ],
      buildings: [
        // One person, a flat on one parcel and a shop on another: one TIERED bill across two parcels.
        {
          key: 'B50',
          parcel: '510',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 'b50-flat', unitType: 'APARTMENT', area: 150, status: 'OWNER_OCCUPIED', owners: [{ household: 'H50' }] }],
        },
        {
          key: 'B51',
          parcel: '511',
          zone: 'Z1',
          structureType: 'COMMERCIAL_CENTER',
          units: [{ key: 'b51-shop', unitType: 'SHOP', area: 30, status: 'OWNER_OCCUPIED', owners: [{ household: 'H50' }] }],
        },
        // Two flats on one parcel: one bill of two charges, one of which is forgiven.
        {
          key: 'B52',
          parcel: '512',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 'b52-small', unitType: 'APARTMENT', area: 90, status: 'OWNER_OCCUPIED', owners: [{ household: 'H51' }] },
            { key: 'b52-large', unitType: 'APARTMENT', area: 120, status: 'OWNER_OCCUPIED', owners: [{ household: 'H51' }] },
          ],
        },
      ],
    });

    tieredTypeId = (await db.feeType.create({ data: { nameAr: 'رسم القيمة التأجيرية للتجربة', frequency: 'ANNUALLY' } })).id;
    const tiered = await issue({
      basis: 'TIERED_AREA',
      bearer: 'OCCUPANT',
      amount: 0,
      targetCategories: ['BUILDING'],
      matrixBrackets: TABLE,
      feeTypeId: tieredTypeId,
    });
    const perArea = await issue({ basis: 'PER_AREA', bearer: 'OWNER', amount: 1_000, targetCategories: ['BUILDING'] });
    await issue({ basis: 'FLAT', bearer: 'OCCUPANT', amount: 100_000, targetCategories: ['SHOP'] });

    // A part payment on the two-parcel bill.
    const h50 = await billOf('H50', tiered);
    expect(Number(h50.amount)).toBe(2_500_000);
    await cash(h50.id, 1_000_000);

    // «شطب» of the small flat's charge, the large one still owing.
    const h51 = await billOf('H51', tiered);
    const small = await db.feeCharge.findFirstOrThrow({ where: { billId: h51.id, unitId: town.unit('b52-small') }, select: { id: true } });
    await services.billLifecycle.writeOffCharge(
      small.id,
      { reason: 'وحدة هُدمت قبل السنة', decisionRef: '7/2026', decisionDate: '2026-11-01' } as never,
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );

    // A cancelled bill, and a co-owner's part paid in part (1800 of 2400 of 100 m² × 1,000 = 75,000).
    await services.billLifecycle.cancelBill((await billOf('H05', tiered)).id, 'أُصدر خطأً', { id: town.clerkId, role: 'SUPER_ADMIN' });
    const h13 = await billOf('H13', perArea);
    expect(Number(h13.amount)).toBe(75_000);
    await cash(h13.id, 30_000);

    // A bill from before 0129: no charges, its lines on parcel 101, part paid.
    const legacy = await db.citizenPayment.create({
      data: {
        citizenId: town.citizen('H01'),
        title: 'رسم قديم',
        amount: 400_000,
        periodKey: '2025',
        dueDate: new Date('2025-03-31T00:00:00.000Z'),
        assessment: {
          basis: 'PER_UNIT',
          rate: 400_000,
          lines: [{ propertyNumber: '101', propertyType: 'BUILDING', unitType: 'APARTMENT', unitArea: 120, unitCode: 'T-101-A-1' }],
        },
      },
      select: { id: true },
    });
    await cash(legacy.id, 100_000);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  /** Every bill, its charges with their allocations, and what each owes by the charges' own rows. */
  const truth = async () => {
    const bills = await db.citizenPayment.findMany({
      select: { id: true, citizenId: true, amount: true, paidAmount: true, writeOffAmount: true, paymentStatus: true },
    });
    const charges = (await db.feeCharge.findMany({
      select: { id: true, billId: true, kind: true, status: true, amount: true, unitKey: true, line: true, allocations: { select: { amount: true } } },
    })) as ChargeRow[];
    const byBill = new Map<string, ChargeRow[]>();
    for (const charge of charges) byBill.set(charge.billId, [...(byBill.get(charge.billId) ?? []), charge]);
    const owes = new Map<string, number>();
    for (const bill of bills) {
      const own = byBill.get(bill.id) ?? [];
      const live = !['PAID', 'CANCELLED', 'WRITTEN_OFF'].includes(bill.paymentStatus);
      owes.set(
        bill.id,
        own.length > 0 ? own.reduce((sum, charge) => sum + owedOn(charge), 0) : live ? cents(bill.amount) - cents(bill.paidAmount) : 0,
      );
    }
    return { bills, charges, byBill, owes };
  };

  it('keeps every bill with charges equal to them: its amount, its paid amount and what it owes', async () => {
    const { bills, byBill, owes } = await truth();
    const breaches: string[] = [];
    for (const bill of bills) {
      const own = byBill.get(bill.id);
      if (!own) continue;
      const allocated = own.reduce((sum, charge) => sum + charge.allocations.reduce((s, a) => s + cents(a.amount), 0), 0);
      if (allocated !== cents(bill.paidAmount)) breaches.push(`${bill.id}: allocated ${allocated} ≠ paid ${cents(bill.paidAmount)}`);
      if (bill.paymentStatus === 'CANCELLED') continue;
      // A written-off charge stands for what was paid on it; the rest was forgiven and is not billed.
      const billed = own.reduce(
        (sum, charge) =>
          sum +
          (charge.status === 'WRITTEN_OFF'
            ? charge.allocations.reduce((s, a) => s + cents(a.amount), 0)
            : charge.status === 'CANCELLED'
              ? 0
              : cents(charge.amount)),
        0,
      );
      const forgiven = bill.paymentStatus === 'WRITTEN_OFF' ? cents(bill.writeOffAmount ?? 0) : 0;
      if (billed + forgiven !== cents(bill.amount)) breaches.push(`${bill.id}: charges ${billed} + forgiven ${forgiven} ≠ amount ${cents(bill.amount)}`);
      const rest = bill.paymentStatus === 'PAID' || bill.paymentStatus === 'WRITTEN_OFF' ? 0 : cents(bill.amount) - cents(bill.paidAmount);
      if (rest !== owes.get(bill.id)) breaches.push(`${bill.id}: the bill owes ${rest}, its charges ${owes.get(bill.id)}`);
    }
    expect(breaches).toEqual([]);
    // The cases the spec set up are all there. H50's cash may settle its shop's charge whole (PAID) or go
    // to its flat first: the two were raised together, so `allocationOrder` falls to their ids.
    const statuses = new Set([...byBill.values()].flat().map((charge) => charge.status));
    expect([...statuses]).toEqual(expect.arrayContaining(['CANCELLED', 'OPEN', 'WRITTEN_OFF']));
    expect([...statuses].every((status) => ['CANCELLED', 'OPEN', 'PAID', 'WRITTEN_OFF'].includes(status))).toBe(true);
  });

  it('says the same on the citizen file and the portal, person by person and line by line', async () => {
    const { bills, owes } = await truth();
    const people = [...new Set(bills.map((bill) => bill.citizenId).filter((id): id is string => id !== null))];
    const breaches: string[] = [];
    for (const citizenId of people) {
      const want = bills.filter((bill) => bill.citizenId === citizenId).reduce((sum, bill) => sum + owes.get(bill.id)!, 0);
      const profile = await within(() => profiles.getCitizenProfile(citizenId));
      const portal = await services.fees.listForCitizen(citizenId);
      const who = town.household(citizenId);
      if (cents(profile!.fees.outstandingTotal) !== want) breaches.push(`${who}: the file says ${cents(profile!.fees.outstandingTotal)}, the charges ${want}`);
      const listed = portal.reduce((sum, bill) => sum + cents(bill.remaining), 0);
      if (listed !== want) breaches.push(`${who}: the portal says ${listed}, the charges ${want}`);
      for (const bill of portal) {
        if (bill.charges.length === 0) continue;
        const lines = bill.charges.reduce((sum, line) => sum + (line.status === 'OPEN' ? cents(line.owed) : 0), 0);
        if (lines !== cents(bill.remaining)) breaches.push(`${who} ${bill.id}: its lines owe ${lines}, the bill ${cents(bill.remaining)}`);
      }
    }
    expect(breaches).toEqual([]);
  });

  it('adds up to the fee screen’s and the dashboard’s figures, and billed is collected plus outstanding', async () => {
    const { owes } = await truth();
    const want = [...owes.values()].reduce((sum, owed) => sum + owed, 0);
    const summary = await services.fees.summary();
    const analytics = await within(() => reporting.getAnalytics());
    expect({ summary: cents(summary.unpaidTotal), dashboard: cents(analytics.outstandingTotal) }).toEqual({ summary: want, dashboard: want });
    expect(cents(analytics.billedTotal)).toBe(cents(analytics.collectedTotal) + cents(analytics.outstandingTotal));
  });

  it('reports the fees by type from their charges, and with the bills that carry none adds up to the dashboard (BF-78)', async () => {
    const charges = await db.feeCharge.findMany({
      where: { status: { not: 'CANCELLED' } },
      select: { feeTypeId: true, status: true, amount: true, allocations: { select: { amount: true } } },
    });
    const want = new Map<string | null, { charged: number; collected: number; writtenOff: number; owed: number }>();
    for (const charge of charges) {
      const paid = charge.allocations.reduce((sum, allocation) => sum + cents(allocation.amount), 0);
      const row = want.get(charge.feeTypeId) ?? { charged: 0, collected: 0, writtenOff: 0, owed: 0 };
      row.charged += cents(charge.amount);
      row.collected += paid;
      if (charge.status === 'WRITTEN_OFF') row.writtenOff += cents(charge.amount) - paid;
      if (charge.status === 'OPEN') row.owed += cents(charge.amount) - paid;
      want.set(charge.feeTypeId, row);
    }

    const revenue = await within(() => feeTypes.revenue());
    const got = new Map(
      revenue.byType.map((row) => [
        row.feeTypeId,
        { charged: cents(row.charged), collected: cents(row.collected), writtenOff: cents(row.writtenOff), owed: cents(row.owed) },
      ]),
    );
    expect(got).toEqual(want);
    // The typed notice's row names its type and carries the part payment and the «شطب»; the typeless row is last.
    const typed = revenue.byType.find((row) => row.feeTypeId === tieredTypeId)!;
    expect(typed.nameAr).toBe('رسم القيمة التأجيرية للتجربة');
    expect(cents(typed.collected)).toBeGreaterThan(0);
    expect(cents(typed.writtenOff)).toBeGreaterThan(0);
    expect(revenue.byType.at(-1)!.feeTypeId).toBeNull();
    for (const row of [...revenue.byType, revenue.withoutCharges]) {
      expect(cents(row.charged)).toBe(cents(row.collected) + cents(row.writtenOff) + cents(row.owed));
    }
    // The bill from before 0129 is read by its own columns.
    expect(revenue.withoutCharges.bills).toBeGreaterThan(0);

    const analytics = await within(() => reporting.getAnalytics());
    const total = (key: 'charged' | 'collected' | 'writtenOff' | 'owed') =>
      revenue.byType.reduce((sum, row) => sum + cents(row[key]), 0) + cents(revenue.withoutCharges[key]);
    expect({
      collected: total('collected'),
      outstanding: total('owed'),
      billed: total('charged') - total('writtenOff'),
    }).toEqual({
      collected: cents(analytics.collectedTotal),
      outstanding: cents(analytics.outstandingTotal),
      billed: cents(analytics.billedTotal),
    });
  });

  it('puts on each parcel exactly what its charges owe: two parcels of one bill, a duplex, a person-level charge', async () => {
    const { charges, bills, byBill, owes } = await truth();
    const onParcel = (parcel: string) => {
      let sum = 0;
      for (const charge of charges) {
        const line = (charge.line ?? {}) as { propertyNumber?: string | null; units?: Array<{ propertyNumber: string | null }> };
        // A late penalty stands where its charge does; none is raised in this spec.
        const here = charge.unitKey !== null ? line.propertyNumber === parcel : (line.units ?? []).some((unit) => unit.propertyNumber === parcel);
        if (here) sum += owedOn(charge);
      }
      // A bill with no charges whose every line is on the parcel stands on it whole.
      for (const bill of bills) if (!byBill.has(bill.id) && parcel === '101') sum += owes.get(bill.id)!;
      return sum;
    };
    const asked = async (parcel: string) => cents((await within(() => parcelDues.dues(parcel))).total);

    // The ticket's example: 1,000,000 paid on a 2,000,000 flat and a 500,000 shop leaves each parcel what its
    // own charge still owes, not 750,000 on each by the bill's unit count.
    const tieredBill = (await db.citizenPayment.findFirstOrThrow({
      where: { citizenId: town.citizen('H50'), feeNotice: { basis: 'TIERED_AREA' } },
      select: { id: true },
    })).id;
    const tieredOwed = new Map(
      charges.filter((charge) => charge.billId === tieredBill).map((charge) => [(charge.line as { propertyNumber: string }).propertyNumber, owedOn(charge)]),
    );
    const partOn = async (parcel: string) =>
      cents((await within(() => parcelDues.dues(parcel))).bills.find((bill) => bill.paymentId === tieredBill)?.onParcel ?? 0);
    const h50 = { flat: await partOn('510'), shop: await partOn('511') };
    expect(h50.flat + h50.shop).toBe(cents(1_500_000));
    expect(h50).toEqual({ flat: tieredOwed.get('510'), shop: tieredOwed.get('511') });
    // The forgiven small flat is off parcel 512; the large one's bracket and both flats' PER_AREA charges stand.
    expect(await asked('512')).toBe(cents(2_000_000 + 90_000 + 120_000));
    // Parcel 101 holds the duplex (2,500,000 at its own bracket), co-owners' parts, and the bill from before 0129.
    for (const parcel of ['101', '202', '303', '404', '510', '511', '512']) expect({ parcel, owed: await asked(parcel) }).toEqual({ parcel, owed: onParcel(parcel) });
  });
});
