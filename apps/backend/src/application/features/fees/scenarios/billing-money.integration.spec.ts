import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { feeScopeWarnings, type CreateFeeNotice } from '@mechanization/shared-schemas';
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
import { LatePenaltyService } from '../late-penalty.service';
import { clearanceBlockers } from '../parcel-dues';
import { ParcelDuesService } from '../parcel-dues.service';
import { PaymentLedgerService, type LedgerAudit } from '../payment-ledger.service';
import { PaymentSettlementService } from '../payment-settlement.service';
import { ledgerBreaches, owedBreaches } from './ledger-invariants.testing';
import { buildTown, extendTown, type Town } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-70 «Money» and «Races» (D3-491), on one town, with the invariants (`ledger-invariants.testing.ts`) checked after
 * every step:
 *
 *  Money, one walk: «براءة ذمة» refused while the parcel owes; a part payment on a bill of two flats; a payer who is
 *  not the liable person (D15); a bulk settlement of two bills; the reversal of one bill of it; «شطب» of one charge;
 *  and «براءة ذمة» once the parcel is paid.
 *
 *  Races: two clerks issuing the same notice at once; a sale written while the recurring run charges the unit; a
 *  payment recorded while the late-penalty job judges its bill.
 *
 * Covered elsewhere and not repeated: the late penalty night by night across a year, frozen on payment
 * (`late-penalty.integration.spec.ts`, BF-42); two runs racing and an issue racing a run
 * (`billing-scenarios.integration.spec.ts`, BF-12); each settlement refusal (`payment-settlement.integration.spec.ts`).
 * A fine recorded, approved, paid and cancelled is not here: violation fines (BF-41) are not on this branch.
 *
 * Synthetic people only. Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_billing_money_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

describeIfDb('money and races on one town, the invariants after every step (BF-70)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let payments: PaymentLedgerService;
  let settlements: PaymentSettlementService;
  let penalties: LatePenaltyService;
  let profiles: CitizenProfileService;
  let reporting: ReportingService;
  let parcelDues: ParcelDuesService;
  let town: Town;
  const scope = () => ({ tenantId: 'tenant-money', tenantSlug: 'money', schemaName: SCHEMA, prisma: db });
  const within = <T>(work: () => Promise<T>): Promise<T> => context.run(scope(), work);
  const actor = () => ({ id: town.clerkId, role: 'SUPER_ADMIN' as const });

  const audit =
    (billId: string, action = 'PAYMENT_CONFIRMED'): LedgerAudit =>
    (movement) => ({
      actorId: town.clerkId,
      actorType: 'STAFF',
      action,
      entityType: 'Payment',
      entityId: billId,
      after: { receiptNumber: movement.receiptNumber, amount: movement.received },
    });
  const cash = (billId: string, amount: number, extra: { paidByCitizenId?: string; occurredAt?: Date } = {}) =>
    within(() => payments.record({ audit: audit(billId), paymentId: billId, amount, method: 'CASH', recordedById: town.clerkId, ...extra }));

  const issue = async (spec: {
    title: string;
    basis: 'PER_UNIT' | 'FLAT';
    bearer: 'OCCUPANT' | 'OWNER';
    amount: number;
    dueDate: string;
    propertyNumbers?: string[];
    targetCitizen?: string;
    feeTypeId?: string;
    clientRequestId?: string;
  }) => {
    const body = {
      title: spec.title,
      amount: spec.amount,
      basis: spec.basis,
      bearer: spec.bearer,
      frequency: 'ANNUALLY',
      ...(spec.targetCitizen
        ? { targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: town.citizen(spec.targetCitizen) }
        : { targetType: 'BUILDING_CATEGORY', targetCategories: ['BUILDING'], propertyNumbers: spec.propertyNumbers }),
      ...(spec.feeTypeId ? { feeTypeId: spec.feeTypeId } : {}),
      acknowledgedWarnings: feeScopeWarnings({ basis: spec.basis, bearer: spec.bearer }),
      dueDate: spec.dueDate,
    } as unknown as CreateFeeNotice;
    return services.feeNotices.issue({ ...body, clientRequestId: spec.clientRequestId ?? randomUUID() }, actor());
  };
  const billOf = (household: string, noticeId: string) =>
    db.citizenPayment.findFirstOrThrow({
      where: { citizenId: town.citizen(household), feeNoticeId: noticeId },
      select: { id: true, amount: true, paidAmount: true, paymentStatus: true },
    });
  const chargesOf = (billId: string) =>
    db.feeCharge.findMany({
      where: { billId },
      select: { id: true, kind: true, status: true, amount: true, unitId: true, liableCitizenId: true },
      orderBy: { amount: 'desc' },
    });

  /** Every invariant, after every step. */
  const holds = async () => {
    expect(await ledgerBreaches(db)).toEqual([]);
    expect(await owedBreaches({ db, fees: services.fees, profiles, reporting, within, name: (id) => town.household(id) })).toEqual([]);
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    const treasury = new TreasuryLedgerService(context);
    payments = new PaymentLedgerService(context, auditService, treasury);
    settlements = new PaymentSettlementService(context, new EventEmitter2(), payments, auditService, treasury);
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = { emit: jest.fn() } as unknown as EventEmitter2;
    services = feeServicesInTenantScope(feeServices(context, events, {} as never, cache, payments, auditService), context, scope());
    penalties = new LatePenaltyService(context, events, payments, auditService);
    profiles = new CitizenProfileService(context, cache, { getOrThrow: () => 60 } as never);
    reporting = new ReportingService(
      context,
      events,
      cache,
      { getOrThrow: () => 60 } as never,
      new DashboardStatsService(context, new BuildingsService(context, events)),
    );
    parcelDues = new ParcelDuesService(context);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    town = await buildTown(db, 'money');
    await extendTown(town, {
      households: [
        ['M-OWNER', 'جورج', 'عيسى'],
        ['M-LANDLORD', 'حنا', 'رزق'],
        ['M-TENANT', 'عماد', 'صليبا'],
        ['M-SELLER', 'نزيه', 'غانم'],
        ['M-SALE-SELLER', 'روبير', 'نخلة'],
        ['M-SALE-BUYER', 'شادي', 'نخلة'],
        ['M-RACE', 'كريم', 'الحاج'],
        ['M-LATE', 'سهى', 'مخول'],
      ].map(([key, firstName, lastName]) => ({ key, firstName, lastName })),
      buildings: [
        {
          key: 'B960',
          parcel: '960',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 'm-flat-1', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: [{ household: 'M-OWNER' }] },
            { key: 'm-flat-2', unitType: 'APARTMENT', area: 80, status: 'OWNER_OCCUPIED', owners: [{ household: 'M-OWNER' }] },
            {
              key: 'm-let',
              unitType: 'APARTMENT',
              area: 90,
              status: 'RENTED',
              owners: [{ household: 'M-LANDLORD' }],
              occupants: [{ household: 'M-TENANT', role: 'TENANT' }],
            },
          ],
        },
        {
          key: 'B961',
          parcel: '961',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 'm-sold', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: [{ household: 'M-SELLER' }] }],
        },
        {
          key: 'B962',
          parcel: '962',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 'm-sale', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: [{ household: 'M-SALE-SELLER' }] }],
        },
        {
          key: 'B963',
          parcel: '963',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 'm-race', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: [{ household: 'M-RACE' }] }],
        },
      ],
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  // ───────────────  Money: one walk  ───────────────

  describe('money, one walk', () => {
    const notices = { a: '', b: '' };

    it('issues two notices of two types: a bill of two flats, a tenant, a seller on his own parcel', async () => {
      const typeA = await db.feeType.create({ data: { nameAr: 'رسم الإشغال', frequency: 'ANNUALLY' }, select: { id: true } });
      const typeB = await db.feeType.create({ data: { nameAr: 'رسم الأرصفة', frequency: 'ANNUALLY' }, select: { id: true } });
      notices.a = (await issue({ title: 'رسم الإشغال 2026', basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, dueDate: '2026-03-31', propertyNumbers: ['960', '961'], feeTypeId: typeA.id })).noticeId;
      notices.b = (await issue({ title: 'رسم الأرصفة 2026', basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 40_000, dueDate: '2026-03-31', propertyNumbers: ['960'], feeTypeId: typeB.id })).noticeId;
      await db.feeNotice.updateMany({ where: { id: { in: [notices.a, notices.b] } }, data: { isActive: false } });

      const amounts = async (noticeId: string) =>
        Object.fromEntries(
          (await db.citizenPayment.findMany({ where: { feeNoticeId: noticeId }, select: { citizenId: true, amount: true } })).map((bill) => [
            town.household(bill.citizenId!),
            Number(bill.amount),
          ]),
        );
      expect({ a: await amounts(notices.a), b: await amounts(notices.b) }).toEqual({
        a: { 'M-OWNER': 200_000, 'M-TENANT': 100_000, 'M-SELLER': 100_000 },
        b: { 'M-OWNER': 80_000, 'M-TENANT': 40_000 },
      });
      await holds();
    });

    it('«براءة ذمة» before: refused on parcel 961 for the seller\'s open bill, and on 960 for four', async () => {
      const sold = await within(() => parcelDues.dues('961'));
      expect(clearanceBlockers(sold.bills).map((bill) => ({ who: town.household(bill.citizenId!), onParcel: bill.onParcel }))).toEqual([
        { who: 'M-SELLER', onParcel: 100_000 },
      ]);
      expect(clearanceBlockers((await within(() => parcelDues.dues('960'))).bills)).toHaveLength(4);
      await holds();
    });

    it('a part payment on the bill of two flats settles the older charge first and leaves the rest open', async () => {
      const bill = await billOf('M-OWNER', notices.a);
      await cash(bill.id, 150_000);
      // A part-paid bill stays «غير مدفوعة»; what was paid is its paidAmount.
      const after = await billOf('M-OWNER', notices.a);
      expect({ status: after.paymentStatus, paid: Number(after.paidAmount) }).toEqual({ status: 'UNPAID', paid: 150_000 });
      expect((await chargesOf(bill.id)).map((charge) => charge.status).sort()).toEqual(['OPEN', 'PAID']);
      await holds();
    });

    it('the landlord pays his tenant\'s bill: the charge stays the tenant\'s (D15)', async () => {
      const bill = await billOf('M-TENANT', notices.a);
      const paid = await cash(bill.id, 100_000, { paidByCitizenId: town.citizen('M-LANDLORD') });
      expect(await db.paymentTransaction.findUniqueOrThrow({ where: { id: paid.transactionId }, select: { paidByCitizenId: true } })).toEqual({
        paidByCitizenId: town.citizen('M-LANDLORD'),
      });
      expect(await chargesOf(bill.id)).toEqual([expect.objectContaining({ status: 'PAID', liableCitizenId: town.citizen('M-TENANT') })]);
      await holds();
    });

    it('a bulk settlement of the owner\'s two bills, then the reversal of one of them', async () => {
      const a = await billOf('M-OWNER', notices.a);
      const b = await billOf('M-OWNER', notices.b);
      const receipt = await within(() =>
        settlements.settle(
          {
            citizenId: town.citizen('M-OWNER'),
            paymentIds: [a.id, b.id],
            method: 'WHISH_MONEY',
            whishTransactionRef: `WSH-${randomUUID().slice(0, 8)}`,
            expectedDue: { LBP: 50_000 + 80_000 },
            clientRequestId: randomUUID(),
          } as never,
          actor(),
        ),
      );
      for (const bill of [a, b]) expect((await chargesOf(bill.id)).every((charge) => charge.status === 'PAID')).toBe(true);
      await holds();

      const ofB = await db.paymentTransaction.findFirstOrThrow({
        where: { paymentId: b.id, settlementId: receipt.id, reversalOfId: null },
        select: { id: true },
      });
      await within(() => payments.reverse({ transactionId: ofB.id, recordedById: town.clerkId, audit: audit(b.id, 'PAYMENT_REVERSED') }));
      expect((await chargesOf(b.id)).map((charge) => charge.status)).toEqual(['OPEN', 'OPEN']);
      expect((await chargesOf(a.id)).every((charge) => charge.status === 'PAID')).toBe(true);
      await holds();
    });

    it('«شطب» of one flat\'s charge lowers the bill by it and leaves the other to pay', async () => {
      const b = await billOf('M-OWNER', notices.b);
      const flat2 = (await chargesOf(b.id)).find((charge) => charge.unitId === town.unit('m-flat-2'))!;
      await services.billLifecycle.writeOffCharge(
        flat2.id,
        { reason: 'الوحدة هُدمت قبل السنة', decisionRef: '9/2026', decisionDate: '2026-11-01' } as never,
        actor(),
      );
      expect(await billOf('M-OWNER', notices.b)).toMatchObject({ paymentStatus: 'UNPAID' });
      expect(Number((await billOf('M-OWNER', notices.b)).amount)).toBe(40_000);
      await holds();
    });

    it('«براءة ذمة» after: the seller pays and parcel 961 owes nothing', async () => {
      await cash((await billOf('M-SELLER', notices.a)).id, 100_000);
      const sold = await within(() => parcelDues.dues('961'));
      expect({ total: sold.total, blockers: clearanceBlockers(sold.bills) }).toEqual({ total: 0, blockers: [] });
      await holds();
    });
  });

  // ───────────────  Races  ───────────────

  describe('races', () => {
    it('two clerks issue the same notice at once: one issues, the other is refused, and no unit is charged twice', async () => {
      const type = await db.feeType.create({ data: { nameAr: 'رسم النفايات', frequency: 'ANNUALLY' }, select: { id: true } });
      const same = { title: 'رسم النفايات 2026', basis: 'PER_UNIT' as const, bearer: 'OCCUPANT' as const, amount: 30_000, dueDate: '2026-03-31', propertyNumbers: ['963'], feeTypeId: type.id };
      const raced = await Promise.allSettled([issue(same), issue(same)]);
      const issued = raced.filter((outcome) => outcome.status === 'fulfilled');
      const refused = raced.filter((outcome): outcome is PromiseRejectedResult => outcome.status === 'rejected');
      expect(issued).toHaveLength(1);
      expect(refused.map((outcome) => (outcome.reason as { code?: string }).code)).toEqual([
        expect.stringMatching(/^(FEE_NOTICE_DUPLICATE|FEE_NOTHING_TO_CHARGE)$/),
      ]);
      expect(await db.feeCharge.count({ where: { feeTypeId: type.id, unitId: town.unit('m-race'), status: { not: 'CANCELLED' } } })).toBe(1);
      await db.feeNotice.updateMany({ where: { feeTypeId: type.id }, data: { isActive: false } });
      await holds();
    });

    it('a sale written while the run charges its unit: charged once, to the seller or the buyer, never both', async () => {
      const notice = (await issue({ title: 'رسم المالك 962', basis: 'PER_UNIT', bearer: 'OWNER', amount: 60_000, dueDate: '2026-03-31', propertyNumbers: ['962'] })).noticeId;
      const unitId = town.unit('m-sale');
      const soldAt = new Date('2027-02-01T02:00:00.000Z');
      const buyerRegistration = (await db.registration.findFirstOrThrow({ where: { citizenId: town.citizen('M-SALE-BUYER') }, select: { id: true } })).id;
      // The register writes a sale in one transaction: the seller's spell and card end, the buyer's begin.
      const sale = db.$transaction(async (tx) => {
        await tx.unitOccupancy.updateMany({ where: { unitId, citizenId: town.citizen('M-SALE-SELLER'), toDate: null }, data: { toDate: soldAt, endReason: 'OWNERSHIP_TRANSFERRED' } });
        await tx.buildingUnit.updateMany({ where: { unitId, endedAt: null }, data: { endedAt: soldAt } });
        await tx.propertyEntry.updateMany({
          where: { propertyNumber: '962', registration: { citizenId: town.citizen('M-SALE-SELLER') } },
          data: { endedAt: soldAt, endReason: 'OWNERSHIP_TRANSFERRED' },
        });
        await tx.unitOccupancy.create({ data: { unitId, citizenId: town.citizen('M-SALE-BUYER'), role: 'OWNER', fromDate: soldAt, registrationId: buyerRegistration } });
        await tx.propertyEntry.create({
          data: {
            registrationId: buyerRegistration,
            occupancyType: 'OWNER',
            propertyType: 'BUILDING',
            propertyNumber: '962',
            units: { create: { unitType: 'APARTMENT', floor: '1', unitArea: 100, unitStatus: 'OWNER_OCCUPIED', unitId } },
          },
        });
      });
      await Promise.all([services.recurringBilling.runRecurringBilling(new Date('2027-02-01T02:00:00.000Z')), sale]);
      // The next night finds the unit charged for 2027, whoever holds it now (D14).
      await services.recurringBilling.runRecurringBilling(new Date('2027-02-02T02:00:00.000Z'));
      await db.feeNotice.update({ where: { id: notice }, data: { isActive: false } });

      const charged = await db.feeCharge.findMany({
        where: { feeNoticeId: notice, periodKey: '2027', status: { not: 'CANCELLED' } },
        select: { liableCitizenId: true, amount: true },
      });
      expect(charged).toHaveLength(1);
      expect(['M-SALE-SELLER', 'M-SALE-BUYER']).toContain(town.household(charged[0]!.liableCitizenId));
      // The buyer owes from February, whether the run sees the sale on the first night or the second.
      const holder = town.household(charged[0]!.liableCitizenId);
      expect(Number(charged[0]!.amount)).toBe(holder === 'M-SALE-BUYER' ? 55_000 : 60_000);
      await holds();
    });

    /** A fee to M-LATE alone, due 31 January 2027: its deadline is 31 March, 2% from 1 April (art. 107, 109). */
    const lateBill = async (title: string) => {
      const notice = (await issue({ title, basis: 'FLAT', bearer: 'OCCUPANT', amount: 100_000, dueDate: '2027-01-31', targetCitizen: 'M-LATE' })).noticeId;
      await db.feeNotice.update({ where: { id: notice }, data: { isActive: false } });
      return billOf('M-LATE', notice);
    };
    const night = (day: string) => within(() => penalties.run(new Date(`${day}T02:30:00.000Z`)));
    const figures = async (billId: string) =>
      (await chargesOf(billId)).map((charge) => ({ kind: charge.kind, status: charge.status, amount: Number(charge.amount) }));
    const billState = async (billId: string) => {
      const bill = await db.citizenPayment.findUniqueOrThrow({
        where: { id: billId },
        select: { amount: true, paidAmount: true, paymentStatus: true, paidAt: true },
      });
      return { amount: Number(bill.amount), paidAmount: Number(bill.paidAmount), paymentStatus: bill.paymentStatus, paid: bill.paidAt !== null };
    };

    it('a payment on 1 April recorded while that night’s job judges the bill: April’s 2% either way, and the books agree', async () => {
      const bill = await lateBill('رسم سنوي — سباق الليلة');
      // 04:00 in Beirut on 1 April: late, and before the night's run at 05:30.
      const raced = await Promise.allSettled([night('2027-04-01'), cash(bill.id, 100_000, { occurredAt: new Date('2027-04-01T01:00:00.000Z') })]);
      expect(raced.map((outcome) => outcome.status)).toEqual(['fulfilled', 'fulfilled']);
      await holds();
      await night('2027-04-02');
      /*
        The night first: April's 2% raised, the fee paid before it and the penalty left to pay. The payment first:
        the bill was PAID when the night looked, and the night reads a paid fee whose receipt came after its deadline
        (BF-87), so the same 2% is raised and the bill reopens. Before BF-87 the second order let the citizen off.
      */
      expect(await figures(bill.id)).toEqual([
        { kind: 'PERIODIC', status: 'PAID', amount: 100_000 },
        { kind: 'LATE_PENALTY', status: 'OPEN', amount: 2_000 },
      ]);
      await holds();
    });

    /*
      Found writing this suite (BF-70), fixed by BF-87 (D3-670; the product owner's choice of 2026-12-08): plan §8
      says «a missed night costs nothing: the next one counts every month since». A fee paid late during the missed
      nights was PAID when the next night looked, with no penalty to grow, and `billsPastDeadline` read only an open
      fee or an open penalty. It now reads a paid fee with no penalty whose receipts reach past the deadline, raises
      what the history gives, and the bill reopens for it.
    */
    it('a fee paid on 20 April while the job missed every April night still draws April’s 2% (plan §8)', async () => {
      const bill = await lateBill('رسم سنوي — ليالٍ فائتة');
      await cash(bill.id, 100_000, { occurredAt: new Date('2027-04-20T09:00:00.000Z') });
      expect(await billState(bill.id)).toMatchObject({ paymentStatus: 'PAID', paid: true });
      const result = await night('2027-05-02');
      expect(result).toMatchObject({ penaltiesRaised: 1, billsReopened: 1 });
      // 1 May began with the fee paid: April's 2% only, never May's.
      expect(await figures(bill.id)).toEqual([
        { kind: 'PERIODIC', status: 'PAID', amount: 100_000 },
        { kind: 'LATE_PENALTY', status: 'OPEN', amount: 2_000 },
      ]);
      // Reopened as a reversed receipt reopens a bill: UNPAID, no paidAt, the 2,000 left to pay.
      expect(await billState(bill.id)).toEqual({ amount: 102_000, paidAmount: 100_000, paymentStatus: 'UNPAID', paid: false });
      const raisedRow = await db.auditLogEntry.findFirstOrThrow({
        where: { action: 'FEE_LATE_PENALTY_RAISED', after: { path: ['billId'], equals: bill.id } },
        select: { after: true },
      });
      // `monthsLate` counts the late months begun (April and May); only April began unpaid.
      expect(raisedRow.after).toMatchObject({ billReopened: true, monthsLate: 2, amount: 2_000 });
      await holds();

      // The next night finds a penalty already held: nothing more, and the paid penalty settles the bill.
      expect(await night('2027-05-03')).toMatchObject({ penaltiesRaised: 0, penaltiesGrown: 0, billsReopened: 0 });
      await cash(bill.id, 2_000, { occurredAt: new Date('2027-05-04T09:00:00.000Z') });
      expect(await billState(bill.id)).toEqual({ amount: 102_000, paidAmount: 102_000, paymentStatus: 'PAID', paid: true });
      // A month later (other bills of the town grow): this one is frozen at April's 2% and stays PAID.
      await night('2027-06-02');
      expect(await figures(bill.id)).toEqual([
        { kind: 'PERIODIC', status: 'PAID', amount: 100_000 },
        { kind: 'LATE_PENALTY', status: 'PAID', amount: 2_000 },
      ]);
      expect((await billState(bill.id)).paymentStatus).toBe('PAID');
      await holds();
    });

    it('a fee paid on its deadline day stays PAID: the night reads it and finds no late month', async () => {
      const bill = await lateBill('رسم سنوي — في المهلة');
      // 31 March 2027, 14:00 in Beirut: the last day of art. 107's two months.
      await cash(bill.id, 100_000, { occurredAt: new Date('2027-03-31T11:00:00.000Z') });
      const result = await night('2027-05-02');
      expect(result).toMatchObject({ penaltiesRaised: 0, billsReopened: 0 });
      expect(await figures(bill.id)).toEqual([{ kind: 'PERIODIC', status: 'PAID', amount: 100_000 }]);
      expect(await billState(bill.id)).toEqual({ amount: 100_000, paidAmount: 100_000, paymentStatus: 'PAID', paid: true });
      await holds();
    });
  });
});
