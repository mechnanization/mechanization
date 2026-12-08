import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { ExpensesService } from '../treasury/expenses.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { TreasuryService } from '../treasury/treasury.service';
import { PaymentLedgerService, type LedgerAudit } from './payment-ledger.service';
import { CitizenCreditsService } from './citizen-credits.service';
import { ParcelDuesService } from './parcel-dues.service';

/**
 * Credits on a person's file (0131, BF-74; docs/billing-charges-plan.md §2.4),
 * against a real Postgres: a paid charge lowered moves what it was paid above
 * its new amount into a credit, off the bill; the credit pays a later charge
 * with no receipt; the manager's voucher pays it out, and cancelling that
 * voucher gives it back. Through all of it a bill's allocations add up to its
 * `paidAmount`.
 *
 * Set `TEST_DATABASE_URL` to run it; CI always does.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_citizen_credits_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('credits on a file (BF-74)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let payments: PaymentLedgerService;
  let credits: CitizenCreditsService;
  let expenses: ExpensesService;
  let treasury: TreasuryService;
  const emitted: Array<{ channel: string; payload: unknown }> = [];

  const ids = { manager: '' };
  const MANAGER = () => ({ id: ids.manager, role: 'SUPER_ADMIN' as const });
  const REASON = 'اعتراض مقبول: المساحة أقلّ مما سُجّل';

  const scoped = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'spec', tenantSlug: 'credits', schemaName: SCHEMA, prisma: db }, work);

  const citizen = async (firstName = 'علي'): Promise<string> => {
    const id = randomUUID();
    await db.user.create({ data: { id, kind: 'CITIZEN', tenantSlug: 'credits', firstName, lastName: 'خليل' } });
    return id;
  };

  const billWithCharges = async (citizenId: string, amounts: number[], periodKey = '2027') => {
    const { id: billId } = await db.citizenPayment.create({
      data: {
        citizenId,
        title: 'رسم القيمة التأجيرية',
        amount: amounts.reduce((sum, amount) => sum + amount, 0),
        periodKey,
        dueDate: new Date('2027-03-31T00:00:00.000Z'),
        createdAt: new Date('2027-01-01T08:00:00.000Z'),
      },
      select: { id: true },
    });
    const chargeIds: string[] = [];
    for (const [index, amount] of amounts.entries()) {
      const { id } = await db.feeCharge.create({
        data: {
          kind: 'DIRECT',
          periodKey,
          liableCitizenId: citizenId,
          amount,
          billId,
          raisedAt: new Date(Date.UTC(2027, 0, 1, 8, index)),
        },
        select: { id: true },
      });
      chargeIds.push(id);
    }
    return { billId, chargeIds };
  };

  const audit =
    (billId: string): LedgerAudit =>
    (movement) => ({
      actorId: ids.manager,
      actorType: 'STAFF',
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: billId,
      after: { receiptNumber: movement.receiptNumber, amount: movement.received },
    });

  const cash = (billId: string, amount: number) =>
    scoped(() => payments.record({ audit: audit(billId), paymentId: billId, amount, method: 'CASH', recordedById: ids.manager }));

  const lower = (chargeId: string, amount: number) =>
    scoped(() => credits.lowerCharge(chargeId, { amount, reason: REASON }, MANAGER()));

  const bill = (billId: string) =>
    db.citizenPayment.findUniqueOrThrow({ where: { id: billId }, select: { amount: true, paidAmount: true, paymentStatus: true } });

  const charge = async (chargeId: string) => {
    const row = await db.feeCharge.findUniqueOrThrow({
      where: { id: chargeId },
      select: { amount: true, status: true, allocations: { select: { amount: true } } },
    });
    return {
      amount: Number(row.amount),
      status: row.status,
      paid: row.allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0),
    };
  };

  /** The BF-13 invariant, credits included: a bill's allocations sum to its `paidAmount`, to the cent. */
  const expectAllocationsMatchBill = async (billId: string) => {
    const row = await bill(billId);
    const allocations = await db.paymentAllocation.findMany({ where: { charge: { billId } }, select: { amount: true } });
    const allocated = allocations.reduce((sum, allocation) => sum + Math.round(Number(allocation.amount) * 100), 0);
    expect(allocated).toBe(Math.round(Number(row.paidAmount) * 100));
  };

  const balanceOf = (citizenId: string) => scoped(() => credits.balance(citizenId));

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
    expenses = new ExpensesService(context, treasuryLedger, auditService);
    treasury = new TreasuryService(context, treasuryLedger, auditService);
    const events = new EventEmitter2();
    events.onAny((channel, payload) => emitted.push({ channel: String(channel), payload }));
    credits = new CitizenCreditsService(context, events, payments, expenses, auditService);

    ids.manager = randomUUID();
    await db.user.create({
      data: {
        id: ids.manager,
        kind: 'STAFF',
        tenantSlug: 'credits',
        email: `manager-${ids.manager}@credits.gov.lb`,
        firstName: 'رئيس',
        lastName: 'البلدية',
        role: 'SUPER_ADMIN',
      },
    });
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  describe('«تخفيض البند»', () => {
    it('moves what a paid charge was paid above its new amount off the bill into a credit', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [400_000, 600_000]);
      await cash(billId, 1_000_000);

      const result = await lower(chargeIds[1]!, 450_000);

      expect(result.credit).toMatchObject({ amount: 150_000, currency: 'LBP' });
      expect(result).toMatchObject({ chargeAmount: 450_000, billAmount: 850_000, billPaidAmount: 850_000 });
      expect(await charge(chargeIds[1]!)).toEqual({ amount: 450_000, status: 'PAID', paid: 450_000 });
      expect(await bill(billId)).toMatchObject({ paymentStatus: 'PAID' });
      expect(Number((await bill(billId)).amount)).toBe(850_000);
      await expectAllocationsMatchBill(billId);
      expect(await balanceOf(owner)).toEqual([{ currency: 'LBP', balance: 150_000 }]);

      const row = await db.citizenCredit.findUniqueOrThrow({ where: { id: result.credit!.id } });
      expect(Number(row.chargeAmountBefore)).toBe(600_000);
      expect(Number(row.chargeAmountAfter)).toBe(450_000);
      // No money moved: no receipt, no treasury entry.
      expect(await db.paymentTransaction.count({ where: { paymentId: billId } })).toBe(1);
      const written = await db.auditLogEntry.findFirst({ where: { action: 'FEE_CHARGE_LOWERED', entityId: chargeIds[1]! } });
      expect(written).not.toBeNull();
    });

    it('lowers an unpaid charge with no credit, and settles a bill the rest already covers', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [300_000, 200_000]);
      await cash(billId, 300_000);

      const first = await lower(chargeIds[1]!, 100_000);
      expect(first.credit).toBeNull();
      expect(await bill(billId)).toMatchObject({ paymentStatus: 'UNPAID' });

      await cash(billId, 50_000);
      // 350,000 paid: the first charge's 300,000 and 50,000 of the second's 100,000. Lowered to 20,000, the second
      // had been paid 30,000 above it: that goes to a credit and the bill is settled.
      const second = await lower(chargeIds[1]!, 20_000);
      expect(second.credit).toMatchObject({ amount: 30_000 });
      expect(await bill(billId)).toMatchObject({ paymentStatus: 'PAID' });
      expect(Number((await bill(billId)).paidAmount)).toBe(320_000);
      await expectAllocationsMatchBill(billId);
    });

    it('refuses an amount not below the charge’s, and a bill with a claim under review', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [100_000]);
      await expect(lower(chargeIds[0]!, 100_000)).rejects.toMatchObject({ code: 'FEE_CHARGE_LOWER_NOT_BELOW' });
      await db.citizenPayment.update({ where: { id: billId }, data: { paymentStatus: 'PENDING_REVIEW' } });
      await expect(lower(chargeIds[0]!, 50_000)).rejects.toMatchObject({ code: 'FEE_CHARGE_LOWER_NOT_ALLOWED' });
    });

    it('refuses to reverse a receipt whose charge was lowered into a credit since', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [200_000]);
      const receipt = await cash(billId, 200_000);
      await lower(chargeIds[0]!, 150_000);
      await expect(
        scoped(() =>
          payments.reverse({
            audit: () => ({ actorId: ids.manager, actorType: 'STAFF', action: 'PAYMENT_REVERSED', entityType: 'x', entityId: billId }),
            transactionId: receipt.transactionId,
            recordedById: ids.manager,
          }),
        ),
      ).rejects.toMatchObject({ code: 'PAYMENT_REVERSAL_CHARGE_CREDITED' });
    });
  });

  describe('«استعمال الرصيد الدائن»', () => {
    it('pays a later bill’s charges from the oldest credits, with no receipt, and answers a retry from the first', async () => {
      const owner = await citizen('حسن');
      const paid = await billWithCharges(owner, [500_000, 500_000], '2026');
      await cash(paid.billId, 1_000_000);
      await lower(paid.chargeIds[0]!, 400_000); // credit 100,000
      await lower(paid.chargeIds[1]!, 350_000); // credit 150,000

      const next = await billWithCharges(owner, [120_000, 200_000]);
      const key = randomUUID();
      emitted.length = 0;
      const result = await scoped(() => credits.apply(next.billId, { clientRequestId: key }, MANAGER()));

      expect(result).toMatchObject({ applied: 250_000, paidAmount: 250_000, remaining: 70_000, replayed: false });
      expect(await charge(next.chargeIds[0]!)).toMatchObject({ status: 'PAID', paid: 120_000 });
      expect(await charge(next.chargeIds[1]!)).toMatchObject({ status: 'OPEN', paid: 130_000 });
      await expectAllocationsMatchBill(next.billId);
      expect(await db.paymentTransaction.count({ where: { paymentId: next.billId } })).toBe(0);
      expect(await balanceOf(owner)).toEqual([]);
      // Three uses: the first credit pays 100,000 of the first charge, the second the rest of it and 130,000 of the next.
      const uses = await db.citizenCreditUse.findMany({ where: { charge: { billId: next.billId } } });
      expect(uses).toHaveLength(3);
      expect(emitted.map((event) => event.channel)).toContain('payment.reviewed');

      const again = await scoped(() => credits.apply(next.billId, { clientRequestId: key }, MANAGER()));
      expect(again).toMatchObject({ applied: 250_000, replayed: true });
      expect(await db.citizenCreditUse.count({ where: { charge: { billId: next.billId } } })).toBe(3);

      const other = await billWithCharges(owner, [10_000], '2028');
      await expect(scoped(() => credits.apply(other.billId, { clientRequestId: key }, MANAGER()))).rejects.toMatchObject({
        code: 'CREDIT_REQUEST_REUSED',
      });
      await expect(
        scoped(() => credits.apply(other.billId, { clientRequestId: randomUUID() }, MANAGER())),
      ).rejects.toMatchObject({ code: 'CREDIT_NONE_OPEN' });
    });

    it('uses no more than the clerk asks', async () => {
      const owner = await citizen('سعاد');
      const paid = await billWithCharges(owner, [300_000], '2026');
      await cash(paid.billId, 300_000);
      await lower(paid.chargeIds[0]!, 100_000); // credit 200,000
      const next = await billWithCharges(owner, [250_000]);

      const result = await scoped(() => credits.apply(next.billId, { amount: 50_000, clientRequestId: randomUUID() }, MANAGER()));
      expect(result).toMatchObject({ applied: 50_000, remaining: 200_000, paymentStatus: 'UNPAID' });
      expect(await balanceOf(owner)).toEqual([{ currency: 'LBP', balance: 150_000 }]);
      await expectAllocationsMatchBill(next.billId);
    });
  });

  describe('«صرف رصيد دائن»', () => {
    let owner: string;
    let creditId: string;
    let safeLbpId: string;
    let safeUsdId: string;

    beforeAll(async () => {
      owner = await citizen('مريم');
      const paid = await billWithCharges(owner, [500_000], '2026');
      await cash(paid.billId, 500_000);
      creditId = (await lower(paid.chargeIds[0]!, 200_000)).credit!.id; // credit 300,000

      safeLbpId = (await db.treasuryAccount.findFirstOrThrow({ where: { type: 'CASH_SAFE', currency: 'LBP' } })).id;
      safeUsdId = (await db.treasuryAccount.findFirstOrThrow({ where: { type: 'CASH_SAFE', currency: 'USD' } })).id;
      const accounts = await db.treasuryAccount.findMany({ where: { type: { not: 'COLLECTOR_CUSTODY' } } });
      await scoped(() =>
        treasury.activate(
          { balances: accounts.map((account) => ({ accountId: account.id, amount: account.currency === 'LBP' ? 10_000_000 : 500 })) },
          MANAGER(),
        ),
      );
    }, SETUP_TIMEOUT_MS);

    const walletBalance = async (accountId: string) =>
      Number((await db.treasuryEntry.aggregate({ where: { accountId }, _sum: { amount: true } }))._sum.amount ?? 0);

    it('pays part of a credit out by a voucher under the reserved category, and a retry answers the first', async () => {
      const before = await walletBalance(safeLbpId);
      const key = randomUUID();
      const result = await scoped(() => credits.refund(creditId, { accountId: safeLbpId, amount: 100_000, clientRequestId: key }, MANAGER()));

      expect(result).toMatchObject({ amount: 100_000, balance: 200_000, replayed: false });
      expect(result.voucherNumber).toMatch(/^PV-/);
      expect(await walletBalance(safeLbpId)).toBe(before - 100_000);
      const voucher = await db.expenseVoucher.findUniqueOrThrow({ where: { id: result.voucherId }, select: { category: { select: { key: true } } } });
      expect(voucher.category.key).toBe('CREDIT_REFUNDS');

      const again = await scoped(() => credits.refund(creditId, { accountId: safeLbpId, amount: 100_000, clientRequestId: key }, MANAGER()));
      expect(again).toMatchObject({ voucherId: result.voucherId, replayed: true });
      expect(await walletBalance(safeLbpId)).toBe(before - 100_000);
    });

    it('refuses more than the balance, and a wallet in another currency', async () => {
      await expect(
        scoped(() => credits.refund(creditId, { accountId: safeLbpId, amount: 250_000, clientRequestId: randomUUID() }, MANAGER())),
      ).rejects.toMatchObject({ code: 'CREDIT_REFUND_ABOVE_BALANCE', params: { balance: 200_000 } });
      await expect(
        scoped(() => credits.refund(creditId, { accountId: safeUsdId, amount: 1, clientRequestId: randomUUID() }, MANAGER())),
      ).rejects.toMatchObject({ code: 'CREDIT_REFUND_CURRENCY_MISMATCH' });
    });

    it('gives the credit back when its voucher is cancelled', async () => {
      const result = await scoped(() =>
        credits.refund(creditId, { accountId: safeLbpId, amount: 50_000, clientRequestId: randomUUID() }, MANAGER()),
      );
      expect(result.balance).toBe(150_000);
      await scoped(() => expenses.void(result.voucherId, 'صُرف خطأً', MANAGER()));
      expect(await balanceOf(owner)).toEqual([{ currency: 'LBP', balance: 200_000 }]);

      const [view] = await scoped(() => credits.list(owner, 'CITIZEN'));
      expect(view).toMatchObject({ amount: 300_000, balance: 200_000, raisedBy: null });
      expect(view!.uses.map((use) => use.amount)).toEqual([100_000, 50_000, -50_000]);
    });

    it('refuses the expense form the reserved category', async () => {
      const category = await db.expenseCategory.findFirstOrThrow({ where: { key: 'CREDIT_REFUNDS' } });
      await expect(
        scoped(() =>
          expenses.record(
            { categoryId: category.id, accountId: safeLbpId, amount: 1_000, payee: 'مريم خليل', description: 'ردّ' },
            MANAGER(),
          ),
        ),
      ).rejects.toMatchObject({ code: 'EXPENSE_CATEGORY_RESERVED' });
    });

    it('refuses a refund whose credit «دمج ملفين» carried to another file while the refund waited for its lock (BF-83)', async () => {
      const holder = await citizen('نادين');
      const paid = await billWithCharges(holder, [100_000], '2026');
      await cash(paid.billId, 100_000);
      const creditOfHolder = (await lower(paid.chargeIds[0]!, 60_000)).credit!.id; // credit 40,000
      const kept = await citizen('نادين');
      const lockKey = `${SCHEMA}:citizen-credit:${holder}`;

      // Stands in for the merge: it holds the holder's credit lock, as the merge does, and moves the credit under it.
      const merger = new Client({ connectionString: TEST_DATABASE_URL });
      await merger.connect();
      try {
        await merger.query('BEGIN');
        await merger.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey]);
        const outcome = scoped(() =>
          credits.refund(creditOfHolder, { accountId: safeLbpId, amount: 10_000, clientRequestId: randomUUID() }, MANAGER()),
        ).then(
          () => null,
          (error: unknown) => error,
        );
        // The refund has read the holder and is waiting for the holder's lock.
        let waiting = false;
        for (let attempt = 0; attempt < 200 && !waiting; attempt += 1) {
          const { rows } = await merger.query<{ waiting: boolean }>(
            `SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND NOT granted
                              AND objid::bigint = (hashtext($1)::bigint & 4294967295)) AS "waiting"`,
            [lockKey],
          );
          waiting = rows[0]!.waiting;
          if (!waiting) await new Promise((resolve) => setTimeout(resolve, 25));
        }
        expect(waiting).toBe(true);
        await merger.query(`UPDATE "${SCHEMA}"."citizen_credits" SET "citizenId" = $2 WHERE "id" = $1`, [creditOfHolder, kept]);
        await merger.query('COMMIT');

        expect(await outcome).toMatchObject({ code: 'CREDIT_MOVED' });
      } finally {
        await merger.end();
      }
      // Nothing was paid out: the credit is whole, on the file it moved to.
      expect(await balanceOf(kept)).toEqual([{ currency: 'LBP', balance: 40_000 }]);
      expect(await db.citizenCreditUse.count({ where: { creditId: creditOfHolder } })).toBe(0);
    });
  });
  describe('the credit on «المستحق على عقار»', () => {
    it("names the credit of a bill's holder beside the parcel's dues, and never takes it off them", async () => {
      const PARCEL = '4207';
      /** A bill of one charge on the parcel, as the issue writes its line. */
      const parcelBill = async (citizenId: string, amount: number, periodKey: string) => {
        const { id: billId } = await db.citizenPayment.create({
          data: {
            citizenId,
            title: 'رسم القيمة التأجيرية',
            amount,
            periodKey,
            dueDate: new Date('2027-03-31T00:00:00.000Z'),
            createdAt: new Date('2027-01-01T08:00:00.000Z'),
          },
          select: { id: true },
        });
        const { id: chargeId } = await db.feeCharge.create({
          data: {
            kind: 'DIRECT',
            periodKey,
            liableCitizenId: citizenId,
            amount,
            billId,
            line: { propertyNumber: PARCEL },
            raisedAt: new Date('2027-01-01T08:00:00.000Z'),
          },
          select: { id: true },
        });
        return { billId, chargeId };
      };

      const holder = await citizen('سمير');
      const neighbour = await citizen('نديم');
      // Samir paid 2026 in full, then it was lowered: 150,000 is his credit. His 2027 bill and Nadim's are open.
      const paid = await parcelBill(holder, 500_000, '2026');
      await cash(paid.billId, 500_000);
      await lower(paid.chargeId, 350_000);
      await parcelBill(holder, 300_000, '2027');
      await parcelBill(neighbour, 200_000, '2027');

      const dues = await scoped(() => new ParcelDuesService(context).dues(PARCEL));

      expect(dues.total).toBe(500_000);
      expect(dues.openCredits).toEqual([{ citizenId: holder, citizenName: 'سمير خليل', currency: 'LBP', balance: 150_000 }]);
    });
  });
});
