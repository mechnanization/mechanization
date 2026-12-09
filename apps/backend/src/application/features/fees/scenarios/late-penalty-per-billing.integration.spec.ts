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
import { ExpensesService } from '../../treasury/expenses.service';
import { TreasuryLedgerService } from '../../treasury/treasury-ledger.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from '../fee-services.testing';
import { BILL_CHARGES_SELECT, billChargeLines } from '../bill-charges';
import { CitizenCreditsService } from '../citizen-credits.service';
import { LatePenaltyService } from '../late-penalty.service';
import { PaymentLedgerService, type LedgerAudit } from '../payment-ledger.service';
import { buildTown, extendTown, type Town } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-89 on PG17: art. 109's penalty chosen per billing and kept per bill (0134), and a credit (0131) counted from the
 * moment it was applied. Each case is one person with one fee of 100,000 due 31 January 2027 (deadline 31 March),
 * run night by night like the job. Expectations are written from the ticket and docs/billing-charges-plan.md §8, not
 * from the code. Synthetic people only. Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_late_penalty_choice_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

const CASES = [
  'OFF',
  'THREE',
  'OLD_RATE',
  'NEW_RATE',
  'TYPE_OFF_ABSENT',
  'CHARGE_FOUR',
  'CHARGE_OFF',
  'CREDIT_EARLY',
  'CREDIT_LATE',
  'CREDIT_FULL_LATE',
] as const;
type Case = (typeof CASES)[number];

describeIfDb('art. 109 chosen per billing, at its own rate, and credits by their moment (BF-89)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let payments: PaymentLedgerService;
  let penalties: LatePenaltyService;
  let credits: CitizenCreditsService;
  let town: Town;
  let typeOffId: string;
  const billOf = new Map<Case, string>();
  const scope = () => ({ tenantId: 'tenant-choice', tenantSlug: 'choice', schemaName: SCHEMA, prisma: db });
  const within = <T>(work: () => Promise<T>): Promise<T> => context.run(scope(), work);
  const actor = () => ({ id: town.clerkId, role: 'SUPER_ADMIN' as const });
  const person = (which: Case) => town.citizen(`PC-${which}`);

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

  const night = (day: string) => within(() => penalties.run(new Date(`${day}T02:30:00.000Z`)));

  const notice = (which: Case, extra: Record<string, unknown> = {}) =>
    ({
      title: `رسم ${which}`,
      amount: 100_000,
      basis: 'FLAT',
      bearer: 'OCCUPANT',
      frequency: 'ANNUALLY',
      targetType: 'INDIVIDUAL_CITIZEN',
      targetCitizenId: person(which),
      acknowledgedWarnings: feeScopeWarnings({ basis: 'FLAT', bearer: 'OCCUPANT' }),
      dueDate: '2027-01-31',
      ...extra,
    }) as unknown as CreateFeeNotice;

  const issue = async (which: Case, extra: Record<string, unknown> = {}) => {
    const { noticeId } = await services.feeNotices.issue({ ...notice(which, extra), clientRequestId: randomUUID() } as never, actor());
    await db.feeNotice.update({ where: { id: noticeId }, data: { isActive: false } });
    const bill = await db.citizenPayment.findFirstOrThrow({ where: { citizenId: person(which), feeNoticeId: noticeId }, select: { id: true } });
    billOf.set(which, bill.id);
    return noticeId;
  };

  const charge = async (which: Case, extra: { lateFeeApplies?: boolean; latePenaltyPercent?: number }) => {
    const bill = await within(() =>
      services.fees.chargeIndividual({
        citizenId: person(which),
        title: `تكليف ${which}`,
        amount: 100_000,
        dueDate: '2027-01-31',
        clientRequestId: randomUUID(),
        ...extra,
        actor: actor(),
      }),
    );
    billOf.set(which, bill.id);
  };

  /**
   * A credit of `amount` on the person's file, spent on their case's bill: a one-off charge of `amount` + 1 paid in
   * cash and lowered to 1 moves `amount` into a credit (0131), then «تطبيق الرصيد». Applied today, before the deadline;
   * `appliedAt` moves the allocation to that moment, as if the clerk had applied it then.
   */
  const credit = async (which: Case, amount: number, appliedAt?: string) => {
    const source = await within(() =>
      services.fees.chargeIndividual({
        citizenId: person(which),
        title: 'مصدر الرصيد',
        amount: amount + 1,
        dueDate: '2026-12-31',
        clientRequestId: randomUUID(),
        lateFeeApplies: false,
        actor: actor(),
      }),
    );
    await within(() => payments.record({ audit: audit(source.id), paymentId: source.id, amount: amount + 1, method: 'CASH', recordedById: town.clerkId }));
    const sourceCharge = await db.feeCharge.findFirstOrThrow({ where: { billId: source.id }, select: { id: true } });
    await within(() => credits.lowerCharge(sourceCharge.id, { amount: 1, reason: 'تصحيح يُنقل إلى رصيد دائن' }, actor()));
    await within(() => credits.apply(billOf.get(which)!, { clientRequestId: randomUUID() }, actor()));
    if (appliedAt) {
      // payment_allocations is append-only; this throwaway schema lifts the trigger for this one statement.
      await ddl.query(`ALTER TABLE "${SCHEMA}"."payment_allocations" DISABLE TRIGGER payment_allocations_no_update`);
      await ddl.query(
        `UPDATE "${SCHEMA}"."payment_allocations" a SET "createdAt" = $1
           FROM "${SCHEMA}"."fee_charges" c WHERE c."id" = a."chargeId" AND c."billId" = $2::uuid AND a."creditUseId" IS NOT NULL`,
        [appliedAt, billOf.get(which)!],
      );
      await ddl.query(`ALTER TABLE "${SCHEMA}"."payment_allocations" ENABLE TRIGGER payment_allocations_no_update`);
    }
  };

  const penaltyOf = async (which: Case) => {
    const row = await db.feeCharge.findFirst({ where: { billId: billOf.get(which)!, kind: 'LATE_PENALTY' }, select: { amount: true } });
    return row ? Number(row.amount) : 0;
  };
  const figures = async (only: readonly Case[]) => Object.fromEntries(await Promise.all(only.map(async (which) => [which, await penaltyOf(which)])));
  const termsOf = (which: Case) =>
    db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get(which)! }, select: { lateFeeApplies: true, latePenaltyPercent: true } });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    const treasuryLedger = new TreasuryLedgerService(context);
    payments = new PaymentLedgerService(context, auditService, treasuryLedger);
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = new EventEmitter2();
    services = feeServicesInTenantScope(feeServices(context, events, {} as never, cache, payments, auditService), context, scope());
    penalties = new LatePenaltyService(context, events, payments, auditService);
    credits = new CitizenCreditsService(context, events, payments, new ExpensesService(context, treasuryLedger, auditService), auditService);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    town = await buildTown(db, 'choice');
    await extendTown(town, {
      households: CASES.map((which, index) => ({ key: `PC-${which}`, firstName: 'مكلّف', lastName: `نسبة ${index + 1}` })),
    });
    typeOffId = (
      await db.feeType.create({ data: { nameAr: 'رسم بلا غرامة', frequency: 'ANNUALLY', lateFeeApplies: false }, select: { id: true } })
    ).id;

    await issue('OFF', { lateFeeApplies: false });
    await issue('THREE', { latePenaltyPercent: 3 });
    await issue('OLD_RATE');
    await issue('TYPE_OFF_ABSENT', { feeTypeId: typeOffId });
    await charge('CHARGE_FOUR', { latePenaltyPercent: 4 });
    await charge('CHARGE_OFF', { lateFeeApplies: false });
    for (const which of ['CREDIT_EARLY', 'CREDIT_LATE', 'CREDIT_FULL_LATE'] as const) await issue(which);
    await credit('CREDIT_EARLY', 40_000);
    await credit('CREDIT_LATE', 50_000, '2027-05-15T09:00:00.000Z');
    await credit('CREDIT_FULL_LATE', 100_000, '2027-05-15T09:00:00.000Z');
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  });

  it('each bill keeps the choice it was issued with; absent, the type’s switch and the setting decide', async () => {
    expect(await termsOf('OFF')).toMatchObject({ lateFeeApplies: false });
    expect(Number((await termsOf('THREE')).latePenaltyPercent)).toBe(3);
    const old = await termsOf('OLD_RATE');
    expect([old.lateFeeApplies, Number(old.latePenaltyPercent)]).toEqual([true, 2]);
    expect(await termsOf('TYPE_OFF_ABSENT')).toMatchObject({ lateFeeApplies: false });
    expect(Number((await termsOf('CHARGE_FOUR')).latePenaltyPercent)).toBe(4);
    expect(await termsOf('CHARGE_OFF')).toMatchObject({ lateFeeApplies: false });
    // The notice carries the same pair its bills do, for the recurring run's later periods.
    const offNotice = await db.feeNotice.findFirstOrThrow({ where: { title: 'رسم OFF' }, select: { lateFeeApplies: true } });
    expect(offNotice.lateFeeApplies).toBe(false);
  });

  it('a penalty asked for on a type that carries none is refused, in the preview and the issue', async () => {
    const asked = notice('NEW_RATE', { feeTypeId: typeOffId, lateFeeApplies: true });
    await expect(within(() => services.feeNotices.previewNotice(asked as never))).rejects.toMatchObject({ code: 'FEE_LATE_PENALTY_TYPE_OFF' });
    await expect(
      services.feeNotices.issue({ ...asked, clientRequestId: randomUUID() } as never, actor()),
    ).rejects.toMatchObject({ code: 'FEE_LATE_PENALTY_TYPE_OFF', params: { name: 'رسم بلا غرامة' } });
  });

  it('the setting changed after issue: the old bill keeps 2%, a bill issued after takes 5%', async () => {
    await within(() => services.fees.updateSettings({ latePenaltyPercent: 5 } as never, actor()));
    await issue('NEW_RATE');
    expect(Number((await termsOf('NEW_RATE')).latePenaltyPercent)).toBe(5);
    expect(Number((await termsOf('OLD_RATE')).latePenaltyPercent)).toBe(2);
  });

  it('a non-manager cannot move the rate', async () => {
    await expect(
      within(() => services.fees.updateSettings({ latePenaltyPercent: 7 } as never, { id: town.clerkId, role: 'ACCOUNTANT' as never })),
    ).rejects.toMatchObject({ code: 'LATE_PENALTY_RATE_MANAGER_ONLY' });
  });

  it('1 April: each bill at its own rate, none where the billing chose none, a credit before the deadline counted', async () => {
    await night('2027-04-01');
    expect(await figures(CASES)).toEqual({
      OFF: 0,
      THREE: 3_000,
      OLD_RATE: 2_000,
      NEW_RATE: 5_000,
      TYPE_OFF_ABSENT: 0,
      CHARGE_FOUR: 4_000,
      CHARGE_OFF: 0,
      // 40,000 of credit applied before 31 March: April's 2% is on the 60,000 left.
      CREDIT_EARLY: 1_200,
      CREDIT_LATE: 2_000,
      /*
        Paid in full by a credit dated 15 May, so the bill is PAID with no penalty on it when the job first sees it:
        the shape of a night missed before the payment. Judged all the same (BF-87's EXISTS reads the credit's row by
        its moment), and April began unpaid. Before 0134's fix the receipt-only JOIN never judged it.
      */
      CREDIT_FULL_LATE: 2_000,
    });
  });

  it('1 June: a credit applied in May counts from its moment, in part or in full', async () => {
    await night('2027-05-01');
    await night('2027-06-01');
    expect(await figures(CASES)).toEqual({
      OFF: 0,
      THREE: 9_000,
      OLD_RATE: 6_000,
      NEW_RATE: 15_000,
      TYPE_OFF_ABSENT: 0,
      CHARGE_FOUR: 12_000,
      CHARGE_OFF: 0,
      CREDIT_EARLY: 3 * 1_200,
      // April and May on 100,000, June on the 50,000 the May credit left.
      CREDIT_LATE: 2_000 + 2_000 + 1_000,
      // April and May began unpaid; June began paid, and the penalty grows no more.
      CREDIT_FULL_LATE: 2_000 + 2_000,
    });
  });

  it('the bill’s own reading shows its rate and months, as the job counted them', async () => {
    const lineOf = async (which: Case) => {
      const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: billOf.get(which)! }, select: { ...BILL_CHARGES_SELECT } });
      return billChargeLines(bill, new Date('2027-06-01T12:00:00.000Z')).find((line) => line.kind === 'LATE_PENALTY');
    };
    expect(await lineOf('THREE')).toMatchObject({ amount: 9_000, penalty: { months: 3, ratePercent: 3, frozen: false } });
    expect(await lineOf('NEW_RATE')).toMatchObject({ amount: 15_000, penalty: { months: 3, ratePercent: 5 } });
    expect(await lineOf('CHARGE_FOUR')).toMatchObject({ amount: 12_000, penalty: { months: 3, ratePercent: 4 } });
    expect(await lineOf('CREDIT_LATE')).toMatchObject({ amount: 5_000, penalty: { months: 3, ratePercent: 2, frozen: false } });
    expect(await lineOf('CREDIT_FULL_LATE')).toMatchObject({ amount: 4_000, penalty: { months: 2, ratePercent: 2, frozen: true } });
    expect(await lineOf('OFF')).toBeUndefined();
  });
});
