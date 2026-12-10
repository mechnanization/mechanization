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
import { LatePenaltyService, type LatePenaltyRunResult } from '../late-penalty.service';
import { PaymentLedgerService, type LedgerAudit } from '../payment-ledger.service';
import { PublicHolidaysService } from '../public-holidays.service';
import { buildTown, extendTown, type Town } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-80 on PG17: «العطل الرسمية», the list the manager keeps, and the nightly art. 109 job reading it
 * (docs/billing-charges-plan.md §8). Fees of 100,000 due 31 January 2027, whose deadline is Wednesday 31 March,
 * and one due 26 February, whose deadline is Monday 26 April. Every figure is worked from the rule by hand:
 *
 * - 31 March listed ahead: the deadline moves to Thursday 1 April, so a fee paid on 1 April is in time, and a fee
 *   half paid on 1 April starts its first late month (2 April) owing 50,000: 1,000.
 * - The day taken off the list: the half-paid bill, still owed, goes back to 2,000; the bill paid in full on 1 April
 *   was paid a day late by the list as it now stands, so it draws 2,000 and reopens (BF-87: one rule, the current
 *   list; the product owner, 2026-12-08). A manager who took the day off by mistake can «شطب» the penalty.
 * - 26 April listed after its night: the 2% raised on 27 April for a fee paid that morning is lowered to nothing,
 *   and the bill settles.
 *
 * Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`). Synthetic people only.
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_public_holidays_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

const CASES = { ON_THE_DAY: '2027-01-31', HALF: '2027-01-31', UNPAID: '2027-01-31', LISTED_LATE: '2027-02-26' } as const;
type Case = keyof typeof CASES;

describeIfDb('public holidays and the art. 107 deadline (BF-80)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let payments: PaymentLedgerService;
  let penalties: LatePenaltyService;
  let holidays: PublicHolidaysService;
  let town: Town;
  const billOf = new Map<Case, string>();
  const scope = () => ({ tenantId: 'tenant-holidays', tenantSlug: 'holidays', schemaName: SCHEMA, prisma: db });
  const within = <T>(work: () => Promise<T>): Promise<T> => context.run(scope(), work);
  const manager = () => ({ id: town.clerkId, role: 'SUPER_ADMIN' as const });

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
  const penaltyOf = async (which: Case) => {
    const penalty = await db.feeCharge.findFirst({ where: { billId: billOf.get(which)!, kind: 'LATE_PENALTY' }, select: { status: true, amount: true } });
    return penalty ? { status: penalty.status, amount: Number(penalty.amount) } : null;
  };
  const billOfCase = async (which: Case) => {
    const bill = await db.citizenPayment.findUniqueOrThrow({
      where: { id: billOf.get(which)! },
      select: { amount: true, paidAmount: true, paymentStatus: true },
    });
    return [Number(bill.amount), Number(bill.paidAmount), bill.paymentStatus];
  };
  const codeOf = async (work: Promise<unknown>) => {
    const error = await work.then(
      () => null,
      (caught: unknown) => caught,
    );
    return (error as { code?: string } | null)?.code ?? (error as { response?: { code?: string } } | null)?.response?.code ?? error;
  };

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
    holidays = new PublicHolidaysService(context, auditService);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    town = await buildTown(db, 'holidays');
    const cases = Object.keys(CASES) as Case[];
    await extendTown(town, {
      households: cases.map((which, index) => ({ key: `PH-${which}`, firstName: 'مكلّف', lastName: `عطلة ${index + 1}` })),
    });
    for (const which of cases) {
      const input = {
        title: `رسم ${which}`,
        amount: 100_000,
        basis: 'FLAT',
        bearer: 'OCCUPANT',
        frequency: 'ANNUALLY',
        targetType: 'INDIVIDUAL_CITIZEN',
        targetCitizenId: town.citizen(`PH-${which}`),
        acknowledgedWarnings: feeScopeWarnings({ basis: 'FLAT', bearer: 'OCCUPANT' }),
        dueDate: CASES[which],
      } as unknown as CreateFeeNotice;
      const { noticeId } = await services.feeNotices.issue({ ...input, clientRequestId: randomUUID() }, manager());
      await db.feeNotice.update({ where: { id: noticeId }, data: { isActive: false } });
      const bill = await db.citizenPayment.findFirstOrThrow({
        where: { citizenId: town.citizen(`PH-${which}`), feeNoticeId: noticeId },
        select: { id: true, amount: true, dueDate: true },
      });
      expect(Number(bill.amount)).toBe(100_000);
      expect(bill.dueDate.toISOString()).toBe(`${CASES[which]}T00:00:00.000Z`);
      billOf.set(which, bill.id);
    }
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  });

  let annunciationEve: string;

  it('the manager lists a day once, corrects it, and every change is on the audit trail', async () => {
    const created = await within(() => holidays.create({ day: '2027-03-31', nameAr: 'عطلة تجريبية' }, manager()));
    annunciationEve = created.id;
    expect(created).toEqual({ id: created.id, day: '2027-03-31', nameAr: 'عطلة تجريبية', nameEn: null });

    expect(await codeOf(within(() => holidays.create({ day: '2027-03-31', nameAr: 'اسم آخر' }, manager())))).toBe('PUBLIC_HOLIDAY_DAY_TAKEN');
    expect(await codeOf(within(() => holidays.update(randomUUID(), { nameAr: 'لا شيء' }, manager())))).toBe('PUBLIC_HOLIDAY_NOT_FOUND');

    const renamed = await within(() => holidays.update(created.id, { nameAr: 'عطلة رسمية تجريبية', nameEn: '  Test holiday ' }, manager()));
    expect(renamed).toMatchObject({ day: '2027-03-31', nameAr: 'عطلة رسمية تجريبية', nameEn: 'Test holiday' });
    expect(await within(() => holidays.list())).toEqual([renamed]);

    const rows = await db.auditLogEntry.findMany({ where: { entityType: 'PublicHoliday' }, select: { action: true, actorId: true } });
    expect(rows.map((row) => row.action).sort()).toEqual(['PUBLIC_HOLIDAY_CREATED', 'PUBLIC_HOLIDAY_UPDATED']);
    expect(rows.every((row) => row.actorId === town.clerkId)).toBe(true);
  });

  it('31 March listed: nothing on 1 April, and a payment that day is in time', async () => {
    expect(await night('2027-04-01')).toMatchObject({ penaltiesRaised: 0, penaltiesGrown: 0 });
    // 10:00 in Beirut (summer time) on Thursday 1 April, the deadline the holiday gives.
    await pay('ON_THE_DAY', 100_000, '2027-04-01T07:00:00.000Z');
    await pay('HALF', 50_000, '2027-04-01T07:00:00.000Z');

    expect(await night('2027-04-02')).toMatchObject({ penaltiesRaised: 2, penaltiesGrown: 0, penaltiesLowered: 0 });
    expect(await penaltyOf('UNPAID')).toEqual({ status: 'OPEN', amount: 2_000 });
    expect(await penaltyOf('HALF')).toEqual({ status: 'OPEN', amount: 1_000 });
    expect(await penaltyOf('ON_THE_DAY')).toBeNull();
    expect(await billOfCase('ON_THE_DAY')).toEqual([100_000, 100_000, 'PAID']);
  });

  it('the day taken off the list: every bill is judged without it, a settled one included (BF-87)', async () => {
    await within(() => holidays.remove(annunciationEve, manager()));
    expect(await within(() => holidays.list())).toEqual([]);
    expect(await codeOf(within(() => holidays.remove(annunciationEve, manager())))).toBe('PUBLIC_HOLIDAY_NOT_FOUND');

    // 1 April began with the fee unpaid once 31 March is a working day again: 2% of 100,000. The bill paid in full
    // on 1 April was paid after that start: it draws the same 2% and reopens for it.
    expect(await night('2027-04-03')).toMatchObject({ penaltiesRaised: 1, penaltiesGrown: 1, penaltiesLowered: 0, billsReopened: 1 });
    expect(await penaltyOf('HALF')).toEqual({ status: 'OPEN', amount: 2_000 });
    expect(await penaltyOf('UNPAID')).toEqual({ status: 'OPEN', amount: 2_000 });
    expect(await penaltyOf('ON_THE_DAY')).toEqual({ status: 'OPEN', amount: 2_000 });
    expect(await billOfCase('ON_THE_DAY')).toEqual([102_000, 100_000, 'UNPAID']);
    expect(await db.auditLogEntry.count({ where: { action: 'PUBLIC_HOLIDAY_DELETED' } })).toBe(1);
  });

  it('a holiday listed after its night lowers the penalty it raised, and the bill settles', async () => {
    // Due 26 February: the deadline is Monday 26 April, so 27 April is the first late month.
    expect(await night('2027-04-27')).toMatchObject({ penaltiesRaised: 1, penaltiesGrown: 0, penaltiesLowered: 0 });
    expect(await penaltyOf('LISTED_LATE')).toEqual({ status: 'OPEN', amount: 2_000 });
    // Paid that morning, the fee before its penalty: the bill still owes the 2,000.
    await pay('LISTED_LATE', 100_000, '2027-04-27T07:00:00.000Z');
    expect(await billOfCase('LISTED_LATE')).toEqual([102_000, 100_000, 'UNPAID']);

    // The office was closed on 26 April, and the manager says so the same day.
    await within(() => holidays.create({ day: '2027-04-26', nameAr: 'عطلة أُعلنت متأخرة' }, manager()));
    expect(await night('2027-04-28')).toMatchObject({ penaltiesLowered: 1, billsSettled: 1, penaltiesGrown: 0 });
    expect(await penaltyOf('LISTED_LATE')).toEqual({ status: 'CANCELLED', amount: 2_000 });
    expect(await billOfCase('LISTED_LATE')).toEqual([100_000, 100_000, 'PAID']);
  });

  it('a day listed and taken off again brings back the penalty it cancelled, on the same row, and the bill reopens (BF-87, review of 2026-12-10)', async () => {
    const penaltyRows = () =>
      db.feeCharge.findMany({ where: { billId: billOf.get('LISTED_LATE')!, kind: 'LATE_PENALTY' }, select: { id: true, status: true, amount: true } });
    const listed = (await within(() => holidays.list())).find((holiday) => holiday.day === '2027-04-26')!;
    const cancelled = await penaltyRows();
    expect(cancelled.map((row) => row.status)).toEqual(['CANCELLED']);

    // The day taken off: 27 April was the first late month all along, and the fee was paid after it began.
    await within(() => holidays.remove(listed.id, manager()));
    expect(await night('2027-04-29')).toMatchObject({ penaltiesRaised: 1, penaltiesGrown: 0, penaltiesLowered: 0, billsReopened: 1 });
    expect(await penaltyOf('LISTED_LATE')).toEqual({ status: 'OPEN', amount: 2_000 });
    expect(await billOfCase('LISTED_LATE')).toEqual([102_000, 100_000, 'UNPAID']);
    // The same row: the penalty of a fee is unique (0130), never a second one beside the cancelled.
    expect((await penaltyRows()).map((row) => row.id)).toEqual(cancelled.map((row) => row.id));
    // A second night finds nothing to change.
    expect(await night('2027-04-30')).toMatchObject({ penaltiesRaised: 0, penaltiesGrown: 0, penaltiesLowered: 0, billsReopened: 0 });

    // Listed again: lowered to nothing and the bill settles again; taken off again: back once more.
    await within(() => holidays.create({ day: '2027-04-26', nameAr: 'عطلة أُعلنت من جديد' }, manager()));
    expect(await night('2027-05-01')).toMatchObject({ penaltiesLowered: 1, billsSettled: 1 });
    expect(await penaltyOf('LISTED_LATE')).toEqual({ status: 'CANCELLED', amount: 2_000 });
    expect(await billOfCase('LISTED_LATE')).toEqual([100_000, 100_000, 'PAID']);
    const again = (await within(() => holidays.list())).find((holiday) => holiday.day === '2027-04-26')!;
    await within(() => holidays.remove(again.id, manager()));
    expect(await night('2027-05-02')).toMatchObject({ penaltiesRaised: 1, billsReopened: 1 });
    expect(await penaltyOf('LISTED_LATE')).toEqual({ status: 'OPEN', amount: 2_000 });
    expect(await billOfCase('LISTED_LATE')).toEqual([102_000, 100_000, 'UNPAID']);

    // Every step is on the trail, and the second restoration says it is one.
    const trail = await db.auditLogEntry.findMany({
      where: { entityType: 'FeeCharge', entityId: cancelled[0]!.id, action: { startsWith: 'FEE_LATE_PENALTY' } },
      orderBy: { createdAt: 'asc' },
      select: { action: true, before: true, after: true },
    });
    expect(trail.map((entry) => entry.action)).toEqual([
      'FEE_LATE_PENALTY_RAISED',
      'FEE_LATE_PENALTY_LOWERED',
      'FEE_LATE_PENALTY_RAISED',
      'FEE_LATE_PENALTY_LOWERED',
      'FEE_LATE_PENALTY_RAISED',
    ]);
    expect(trail[2]).toMatchObject({ before: { amount: 0, status: 'CANCELLED' }, after: { amount: 2_000, status: 'OPEN', restored: true, billReopened: true } });
  });

  it('a penalty the manager wrote off stays written off: only one the job itself cancelled comes back', async () => {
    // UNPAID owes its fee and a penalty that has grown with each late month since 1 April.
    const penalty = (await db.feeCharge.findFirstOrThrow({ where: { billId: billOf.get('UNPAID')!, kind: 'LATE_PENALTY' }, select: { id: true, status: true } }));
    expect(penalty.status).toBe('OPEN');
    const waived = (await penaltyOf('UNPAID'))!.amount;
    expect(waived).toBeGreaterThan(0);
    await services.billLifecycle.writeOffCharge(penalty.id, { reason: 'عفو عن الغرامة', decisionRef: 'قرار 7/2026', decisionDate: '2026-11-01' }, manager());
    expect(await penaltyOf('UNPAID')).toEqual({ status: 'WRITTEN_OFF', amount: waived });
    const billBefore = await billOfCase('UNPAID');

    // Months go by and the fee is still unpaid: the waived penalty is not judged again, nor grown, nor replaced.
    // (The other bills' penalties grow that night as the months pass; this bill's own rows are what is held.)
    await night('2027-06-02');
    expect(await penaltyOf('UNPAID')).toEqual({ status: 'WRITTEN_OFF', amount: waived });
    expect(await billOfCase('UNPAID')).toEqual(billBefore);
    expect(await db.feeCharge.count({ where: { billId: billOf.get('UNPAID')!, kind: 'LATE_PENALTY' } })).toBe(1);
  });

  it('every bill’s amount is still the sum of its standing charges, and its allocations its paid amount', async () => {
    for (const which of Object.keys(CASES) as Case[]) {
      const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get(which)! }, select: { amount: true, paidAmount: true } });
      const charges = await db.feeCharge.findMany({
        where: { billId: billOf.get(which)! },
        select: { amount: true, status: true, allocations: { select: { amount: true } } },
      });
      const standing = charges.filter((charge) => charge.status === 'OPEN' || charge.status === 'PAID');
      const allocated = charges.flatMap((charge) => charge.allocations).reduce((sum, row) => sum + Number(row.amount), 0);
      expect({ which, amount: Number(bill.amount), paid: Number(bill.paidAmount) }).toEqual({
        which,
        amount: standing.reduce((sum, charge) => sum + Number(charge.amount), 0),
        paid: allocated,
      });
    }
  });
});
