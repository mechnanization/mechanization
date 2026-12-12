import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { feeScopeWarnings, type CreateFeeNotice } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../../audit/audit.service';
import { TreasuryLedgerService } from '../../treasury/treasury-ledger.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from '../fee-services.testing';
import { BILL_CHARGES_SELECT, billChargeLines } from '../bill-charges';
import { LatePenaltyService, type LatePenaltyRunResult } from '../late-penalty.service';
import { PaymentLedgerService, type LedgerAudit } from '../payment-ledger.service';
import { buildTown, extendTown, type Town } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-42 on PG17 with a frozen clock over thirteen months: the nightly job, run night by night from the deadline
 * of a fee due 31 January 2027 to February 2028, against bills paid in full, in part, not at all, cancelled,
 * written off, of a fee type switched off mid-year, and paid by receipts dated before the night they were
 * entered after (a collector's round). Each case is its own notice to one person, so each bill
 * holds one fee of 100,000. The "clock" is the night the job is given and the moment each payment carries; the
 * bills themselves are issued today. docs/billing-charges-plan.md §8. Synthetic people only.
 *
 * Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_late_penalty_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

const CASES = [
  'UNPAID',
  'PAID_MAY',
  'PART',
  'CANCELLED',
  'WRITTEN_OFF',
  'TYPE_OFF',
  'IN_TIME',
  'BACKDATED',
  'BACKDATED_PART',
  'CORRECTED',
  'WAIVED',
] as const;
type Case = (typeof CASES)[number];

describeIfDb('the art. 109 late penalty, night by night for thirteen months (BF-42)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let payments: PaymentLedgerService;
  let penalties: LatePenaltyService;
  let town: Town;
  const billOf = new Map<Case, string>();
  const scope = () => ({ tenantId: 'tenant-late', tenantSlug: 'late', schemaName: SCHEMA, prisma: db });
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
  const pay = (which: Case, amount: number, at: string) =>
    within(() =>
      payments.record({
        audit: audit(billOf.get(which)!),
        paymentId: billOf.get(which)!,
        amount,
        method: 'CASH',
        recordedById: town.clerkId,
        occurredAt: new Date(at),
      }),
    );

  /** One night: the job as the scheduler runs it, at 02:30 UTC. */
  const night = (day: string): Promise<LatePenaltyRunResult> => within(() => penalties.run(new Date(`${day}T02:30:00.000Z`)));

  const chargesOf = (which: Case) =>
    db.feeCharge.findMany({
      where: { billId: billOf.get(which)! },
      select: { id: true, kind: true, status: true, amount: true, penaltyOfChargeId: true },
      orderBy: { kind: 'asc' },
    });
  const penaltyOf = async (which: Case) => {
    const penalty = (await chargesOf(which)).find((charge) => charge.kind === 'LATE_PENALTY');
    return penalty ? { status: penalty.status, amount: Number(penalty.amount) } : null;
  };
  const billOfCase = (which: Case) =>
    db.citizenPayment.findUniqueOrThrow({
      where: { id: billOf.get(which)! },
      select: { amount: true, paidAmount: true, paymentStatus: true, paidAt: true },
    });
  const figures = async () =>
    Object.fromEntries(await Promise.all(CASES.map(async (which) => [which, (await penaltyOf(which))?.amount ?? 0] as const)));
  const moneyRows = async () => ({
    transactions: await db.paymentTransaction.count(),
    allocations: await db.paymentAllocation.count(),
    treasury: await db.treasuryEntry.count(),
  });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    payments = new PaymentLedgerService(context, auditService, new TreasuryLedgerService(context));
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = { emit: jest.fn() } as unknown as EventEmitter2;
    services = feeServicesInTenantScope(feeServices(context, events, {} as never, cache, payments, auditService), context, scope());
    penalties = new LatePenaltyService(context, events, payments, auditService);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    town = await buildTown(db, 'late');
    await extendTown(town, {
      households: CASES.map((which, index) => ({ key: `LP-${which}`, firstName: 'مكلّف', lastName: `تجريبي ${index + 1}` })),
    });

    const typeOff = await db.feeType.create({
      data: { nameAr: 'رسم تُطفأ غرامته', frequency: 'ANNUALLY', lateFeeApplies: true },
      select: { id: true },
    });
    for (const which of CASES) {
      const input = {
        title: `رسم ${which}`,
        amount: 100_000,
        basis: 'FLAT',
        bearer: 'OCCUPANT',
        frequency: 'ANNUALLY',
        targetType: 'INDIVIDUAL_CITIZEN',
        targetCitizenId: town.citizen(`LP-${which}`),
        acknowledgedWarnings: feeScopeWarnings({ basis: 'FLAT', bearer: 'OCCUPANT' }),
        dueDate: '2027-01-31',
        ...(which === 'TYPE_OFF' ? { feeTypeId: typeOff.id } : {}),
      } as unknown as CreateFeeNotice;
      const { noticeId } = await services.feeNotices.issue({ ...input, clientRequestId: randomUUID() }, actor());
      await db.feeNotice.update({ where: { id: noticeId }, data: { isActive: false } });
      const bill = await db.citizenPayment.findFirstOrThrow({
        where: { citizenId: town.citizen(`LP-${which}`), feeNoticeId: noticeId },
        select: { id: true, amount: true, dueDate: true },
      });
      expect(Number(bill.amount)).toBe(100_000);
      expect(bill.dueDate.toISOString()).toBe('2027-01-31T00:00:00.000Z');
      billOf.set(which, bill.id);
    }
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  });

  it('nothing up to the deadline, 31 March; a payment the evening before 1 April is in time', async () => {
    // 1 April 2027 begins at 2027-03-31T21:00Z in Beirut (summer time): one second before it.
    await pay('IN_TIME', 100_000, '2027-03-31T20:59:59.000Z');
    const result = await night('2027-03-31');
    expect(result).toMatchObject({ penaltiesRaised: 0, penaltiesGrown: 0 });
    expect(await db.feeCharge.count({ where: { kind: 'LATE_PENALTY' } })).toBe(0);
  });

  it('2% from 1 April, on the fee’s own bill, and the same night again writes nothing', async () => {
    const before = await moneyRows();
    const first = await night('2027-04-01');
    expect(first).toMatchObject({ penaltiesRaised: 10, penaltiesGrown: 0, penaltiesLowered: 0, billsChanged: 10 });
    expect(await figures()).toEqual({
      UNPAID: 2_000,
      PAID_MAY: 2_000,
      PART: 2_000,
      CANCELLED: 2_000,
      WRITTEN_OFF: 2_000,
      TYPE_OFF: 2_000,
      IN_TIME: 0,
      BACKDATED: 2_000,
      BACKDATED_PART: 2_000,
      CORRECTED: 2_000,
      WAIVED: 2_000,
    });
    const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get('UNPAID')! }, select: { amount: true } });
    expect(Number(bill.amount)).toBe(102_000);

    const again = await night('2027-04-01');
    expect(again).toMatchObject({ penaltiesRaised: 0, penaltiesGrown: 0, penaltiesLowered: 0, billsChanged: 0 });
    // A penalty is a charge, not money: nothing on the ledger, the allocations or the treasury.
    expect(await moneyRows()).toEqual(before);

    const rows = await db.auditLogEntry.findMany({ where: { action: { in: ['FEE_LATE_PENALTY_RAISED', 'FEE_LATE_PENALTIES_RUN'] } } });
    expect(rows.filter((row) => row.action === 'FEE_LATE_PENALTY_RAISED')).toHaveLength(10);
    expect(rows.filter((row) => row.action === 'FEE_LATE_PENALTIES_RUN')).toHaveLength(1);
    expect(rows.every((row) => row.actorType === 'SYSTEM' && row.actorId === null)).toBe(true);
  });

  it('a receipt dated before 1 April, entered after its night: the month was never late', async () => {
    // The collector's round of 31 March, entered on 3 April and dated the day it was taken (BACKDATE_WINDOW_DAYS).
    await pay('BACKDATED', 100_000, '2027-03-31T12:00:00.000Z');
    // A receipt entered on 2 April with that day's date, reversed, and entered again with the day it was taken. It
    // paid the fee and 1,000 of the penalty, which the lowering never goes below.
    const wrong = await pay('CORRECTED', 101_000, '2027-04-02T09:00:00.000Z');
    await within(() =>
      payments.reverse({ transactionId: wrong.transactionId, recordedById: town.clerkId, audit: audit(billOf.get('CORRECTED')!, 'PAYMENT_REVERSED') }),
    );
    // The ledger dates a reversal by the real clock, before this suite's calendar: put it at the moment the story
    // gives it, with the append-only trigger lifted for that one statement in this throwaway schema.
    await ddl.query(`ALTER TABLE "${SCHEMA}"."payment_transactions" DISABLE TRIGGER payment_transactions_no_update`);
    await ddl.query(`UPDATE "${SCHEMA}"."payment_transactions" SET "occurredAt" = $1 WHERE "reversalOfId" = $2::uuid`, [
      '2027-04-02T10:00:00.000Z',
      wrong.transactionId,
    ]);
    await ddl.query(`ALTER TABLE "${SCHEMA}"."payment_transactions" ENABLE TRIGGER payment_transactions_no_update`);
    await pay('CORRECTED', 101_000, '2027-03-31T12:00:00.000Z');
    // What the counter left: the fee paid, the penalty owed or part-owed, the bills still open.
    expect((await billOfCase('BACKDATED')).paymentStatus).toBe('UNPAID');
    expect((await billOfCase('CORRECTED')).paymentStatus).toBe('UNPAID');

    const before = await moneyRows();
    const result = await night('2027-04-03');
    expect(result).toMatchObject({ penaltiesRaised: 0, penaltiesGrown: 0, penaltiesLowered: 2, billsChanged: 2, billsSettled: 2 });
    expect(await moneyRows()).toEqual(before);

    expect(await penaltyOf('BACKDATED')).toEqual({ status: 'CANCELLED', amount: 2_000 });
    const backdated = await billOfCase('BACKDATED');
    expect([Number(backdated.amount), Number(backdated.paidAmount), backdated.paymentStatus]).toEqual([100_000, 100_000, 'PAID']);
    expect(backdated.paidAt?.toISOString()).toBe('2027-03-31T12:00:00.000Z');

    expect(await penaltyOf('CORRECTED')).toEqual({ status: 'PAID', amount: 1_000 });
    const corrected = await billOfCase('CORRECTED');
    expect([Number(corrected.amount), Number(corrected.paidAmount), corrected.paymentStatus]).toEqual([101_000, 101_000, 'PAID']);
    expect(corrected.paidAt?.toISOString()).toBe('2027-03-31T12:00:00.000Z');

    expect(await night('2027-04-03')).toMatchObject({ penaltiesLowered: 0, billsChanged: 0 });
    const lowered = await db.auditLogEntry.findMany({ where: { action: 'FEE_LATE_PENALTY_LOWERED' }, select: { after: true, actorType: true } });
    expect(lowered).toHaveLength(2);
    expect(lowered.every((row) => row.actorType === 'SYSTEM' && (row.after as { billSettled?: boolean }).billSettled === true)).toBe(true);
  });

  it('a penalty written off on its own stays so: the job never touches a penalty that is not open', async () => {
    const penalty = (await chargesOf('WAIVED')).find((charge) => charge.kind === 'LATE_PENALTY')!;
    await within(() =>
      services.billLifecycle.writeOffCharge(
        penalty.id,
        { reason: 'إعفاء من غرامة التأخير بقرار المجلس البلدي', decisionRef: 'قرار 13/2026', decisionDate: '2026-12-01' },
        actor(),
      ),
    );
    expect(Number((await billOfCase('WAIVED')).amount)).toBe(100_000);
  });

  it('4% from 1 May; a part payment in April lowers May on', async () => {
    await pay('PART', 40_000, '2027-04-15T08:00:00.000Z');
    await night('2027-04-15');
    await night('2027-05-01');
    expect(await figures()).toMatchObject({ UNPAID: 4_000, PAID_MAY: 4_000, PART: 2_000 + 1_200, CANCELLED: 4_000, BACKDATED_PART: 4_000 });

    // Half of it, taken on 20 April and entered on 3 May: May began half paid, so May's 2% is on 50,000.
    await pay('BACKDATED_PART', 50_000, '2027-04-20T12:00:00.000Z');
    expect(await night('2027-05-03')).toMatchObject({ penaltiesLowered: 1, billsSettled: 0 });
    expect(await penaltyOf('BACKDATED_PART')).toEqual({ status: 'OPEN', amount: 2_000 + 1_000 });
    expect(Number((await billOfCase('BACKDATED_PART')).amount)).toBe(103_000);
  });

  it('paid on 10 May: the fee before its penalty, and the penalty frozen at 4%', async () => {
    await pay('PAID_MAY', 100_000, '2027-05-10T09:00:00.000Z');
    const charges = await chargesOf('PAID_MAY');
    expect(charges.find((charge) => charge.kind !== 'LATE_PENALTY')?.status).toBe('PAID');
    expect(charges.find((charge) => charge.kind === 'LATE_PENALTY')).toMatchObject({ status: 'OPEN' });

    // A cancelled bill takes its penalty with it.
    await within(() => services.billLifecycle.cancelBill(billOf.get('CANCELLED')!, 'أُصدرت هذه الفاتورة خطأً', actor()));
    expect(await penaltyOf('CANCELLED')).toEqual({ status: 'CANCELLED', amount: 4_000 });

    await night('2027-06-01');
    expect(await figures()).toMatchObject({
      UNPAID: 6_000,
      PAID_MAY: 4_000,
      PART: 4_400,
      CANCELLED: 4_000,
      WRITTEN_OFF: 6_000,
      TYPE_OFF: 6_000,
      BACKDATED_PART: 4_000,
    });
  });

  it('a bill reads its penalty with its months, rate and whether it still grows (BF-44)', async () => {
    const lineOf = async (which: Case) => {
      const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get(which)! }, select: { ...BILL_CHARGES_SELECT } });
      return billChargeLines(bill, new Date('2027-06-01T12:00:00.000Z')).find((line) => line.kind === 'LATE_PENALTY')!;
    };
    // Unpaid since 1 April: April, May and June have begun, 2% each, and it grows on.
    expect(await lineOf('UNPAID')).toMatchObject({
      amount: 6_000,
      penalty: { months: 3, ratePercent: 2, deadline: '2027-03-31', frozen: false },
    });
    // Paid on 10 May: April and May counted, June did not, and it grows no more.
    expect(await lineOf('PAID_MAY')).toMatchObject({ amount: 4_000, penalty: { months: 2, ratePercent: 2, frozen: true } });
    // The fee's own line carries none.
    const unpaid = await db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get('UNPAID')! }, select: { ...BILL_CHARGES_SELECT } });
    expect(billChargeLines(unpaid).find((line) => line.kind === 'PERIODIC')?.penalty).toBeNull();
  });

  it('the summary names the penalties still owed, as part of what is unpaid (BF-44)', async () => {
    const summary = await within(() => services.fees.summary());
    expect(summary.penaltyOwedCount).toBeGreaterThan(0);
    expect(summary.penaltyOwedTotal).toBeGreaterThan(0);
    expect(summary.penaltyOwedTotal).toBeLessThanOrEqual(summary.unpaidTotal);
  });

  it('a fee written off on its own, and a fee type switched off, freeze their penalties', async () => {
    const parent = (await chargesOf('WRITTEN_OFF')).find((charge) => charge.kind === 'PERIODIC')!;
    await within(() =>
      services.billLifecycle.writeOffCharge(
        parent.id,
        { reason: 'إعفاء بقرار المجلس البلدي', decisionRef: 'قرار 12/2026', decisionDate: '2026-12-01' },
        actor(),
      ),
    );
    const typeOff = await db.feeCharge.findFirstOrThrow({ where: { billId: billOf.get('TYPE_OFF')!, kind: 'PERIODIC' }, select: { feeTypeId: true } });
    await db.feeType.update({ where: { id: typeOff.feeTypeId! }, data: { lateFeeApplies: false } });

    for (const day of ['2027-07-01', '2027-08-01', '2027-09-01', '2027-10-01', '2027-11-01', '2027-12-01', '2028-01-01', '2028-02-01']) {
      await night(day);
    }
    expect(await figures()).toEqual({
      UNPAID: 11 * 2_000,
      PAID_MAY: 4_000,
      PART: 2_000 + 10 * 1_200,
      CANCELLED: 4_000,
      WRITTEN_OFF: 6_000,
      TYPE_OFF: 6_000,
      IN_TIME: 0,
      BACKDATED: 2_000,
      BACKDATED_PART: 2_000 + 10 * 1_000,
      CORRECTED: 1_000,
      WAIVED: 2_000,
    });
    // One penalty per fee (0130): a waived one ends art. 109 on its fee, and the bill owes the fee alone.
    expect(await penaltyOf('WAIVED')).toEqual({ status: 'WRITTEN_OFF', amount: 2_000 });
    expect(Number((await billOfCase('WAIVED')).amount)).toBe(100_000);
    expect(await penaltyOf('WRITTEN_OFF')).toEqual({ status: 'OPEN', amount: 6_000 });
    expect(await penaltyOf('BACKDATED')).toEqual({ status: 'CANCELLED', amount: 2_000 });
    expect(await penaltyOf('CORRECTED')).toEqual({ status: 'PAID', amount: 1_000 });
    expect(await penaltyOf('CANCELLED')).toEqual({ status: 'CANCELLED', amount: 4_000 });
  });

  it('an old debt and a request’s fee draw no penalty; a direct charge, and one with no source, do (BF-85)', async () => {
    // Four bills with no notice, each one DIRECT charge of 100,000 due 31 January 2027 (what #366's writer leaves).
    const direct = async (source: string | null, who: string) => {
      const bill = await db.citizenPayment.create({
        data: { citizenId: town.citizen(who), title: `دين ${source ?? 'بلا مصدر'}`, amount: 100_000, dueDate: new Date('2027-01-31T00:00:00.000Z'), periodKey: 'ONCE' },
        select: { id: true },
      });
      await db.feeCharge.create({
        data: {
          kind: 'DIRECT',
          periodKey: 'ONCE',
          liableCitizenId: town.citizen(who),
          amount: 100_000,
          billId: bill.id,
          ...(source ? { line: { source, reference: null, units: [] } } : {}),
        },
      });
      return bill.id;
    };
    const bills = {
      ARREARS: await direct('ARREARS', 'LP-UNPAID'),
      REQUEST: await direct('REQUEST', 'LP-PART'),
      DIRECT: await direct('DIRECT', 'LP-IN_TIME'),
      NO_SOURCE: await direct(null, 'LP-WAIVED'),
    };
    const penaltyOnBill = async (billId: string) =>
      db.feeCharge.findFirst({ where: { billId, kind: 'LATE_PENALTY' }, select: { amount: true, status: true } });

    // The suite's last night, 1 February 2028 (the clock has run that far): eleven months late for a fee due 31 January
    // 2027, so 22% of 100,000 where art. 109 applies, and a night the job has already run writes nothing for the rest.
    await night('2028-02-01');
    expect(await penaltyOnBill(bills.ARREARS)).toBeNull();
    expect(await penaltyOnBill(bills.REQUEST)).toBeNull();
    expect(Number((await penaltyOnBill(bills.DIRECT))?.amount)).toBe(22_000);
    expect(Number((await penaltyOnBill(bills.NO_SOURCE))?.amount)).toBe(22_000);
    // The excluded bills are untouched: still their own 100,000.
    for (const id of [bills.ARREARS, bills.REQUEST]) {
      expect(Number((await db.citizenPayment.findUniqueOrThrow({ where: { id }, select: { amount: true } })).amount)).toBe(100_000);
    }
  });

  it('every bill’s amount is still the sum of its standing charges, and its allocations its paid amount', async () => {
    for (const which of CASES) {
      const bill = await db.citizenPayment.findUniqueOrThrow({
        where: { id: billOf.get(which)! },
        select: { amount: true, paidAmount: true, paymentStatus: true },
      });
      const charges = await db.feeCharge.findMany({
        where: { billId: billOf.get(which)! },
        select: { amount: true, status: true, allocations: { select: { amount: true } } },
      });
      const standing = charges.filter((charge) => charge.status === 'OPEN' || charge.status === 'PAID');
      const allocated = charges.flatMap((charge) => charge.allocations).reduce((sum, row) => sum + Number(row.amount), 0);
      expect({ which, paid: allocated }).toEqual({ which, paid: Number(bill.paidAmount) });
      if (bill.paymentStatus === 'CANCELLED') continue;
      expect({ which, amount: standing.reduce((sum, charge) => sum + Number(charge.amount), 0) }).toEqual({
        which,
        amount: Number(bill.amount),
      });
    }
    const paidInMay = await db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get('PAID_MAY')! }, select: { amount: true, paidAmount: true } });
    expect([Number(paidInMay.amount), Number(paidInMay.paidAmount)]).toEqual([104_000, 100_000]);
  });
});
