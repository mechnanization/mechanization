import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { PaymentLedgerService, type LedgerAudit } from './payment-ledger.service';
import { PaymentSettlementService } from './payment-settlement.service';
import { feeServices } from './fee-services.testing';
import type { BillLifecycleService } from './bill-lifecycle.service';

/**
 * Payments settle charges (BF-13; docs/billing-charges-plan.md §2.1, decision
 * S3), against a real Postgres: every movement on a bill that has charges is
 * spread over them in `payment_allocations`, in the movement's transaction, so
 * what the charges were paid always adds up to the bill's `paidAmount` — on a
 * part payment, a bulk settlement, cash with change, a reversal, a payer who is
 * not the liable person, and around «شطب» of one charge.
 *
 * Set `TEST_DATABASE_URL` to run it; CI always does.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_charge_allocation_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

interface ChargeSpec {
  amount: number;
  periodKey?: string;
  /** Index of an earlier charge on the same bill this one is the late penalty of. */
  penaltyOf?: number;
}

describeIfDb('payments settle charges (BF-13)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let payments: PaymentLedgerService;
  let settlements: PaymentSettlementService;
  let billLifecycle: BillLifecycleService;

  const ids = { manager: '' };
  const MANAGER = () => ({ id: ids.manager, role: 'SUPER_ADMIN' as const });
  const DECISION = { reason: 'عفو عن رسم وحدة مهدّمة', decisionRef: '12/2026', decisionDate: '2026-11-01' };

  const scoped = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'spec', tenantSlug: 'allocation', schemaName: SCHEMA, prisma: db }, work);

  const citizen = async (firstName = 'علي'): Promise<string> => {
    const id = randomUUID();
    await db.user.create({ data: { id, kind: 'CITIZEN', tenantSlug: 'allocation', firstName, lastName: 'خليل' } });
    return id;
  };

  /** A bill whose amount is the sum of its charges, as `writeCharges` raises one. */
  const billWithCharges = async (citizenId: string, specs: ChargeSpec[]): Promise<{ billId: string; chargeIds: string[] }> => {
    const amount = specs.reduce((sum, spec) => sum + spec.amount, 0);
    const { id: billId } = await db.citizenPayment.create({
      data: {
        citizenId,
        title: 'رسم القيمة التأجيرية',
        amount,
        periodKey: '2027',
        dueDate: new Date('2027-03-31T00:00:00.000Z'),
        createdAt: new Date('2027-01-01T08:00:00.000Z'),
      },
      select: { id: true },
    });
    const chargeIds: string[] = [];
    for (const [index, spec] of specs.entries()) {
      const penaltyOf = spec.penaltyOf === undefined ? null : chargeIds[spec.penaltyOf]!;
      const { id } = await db.feeCharge.create({
        data: {
          kind: penaltyOf ? 'LATE_PENALTY' : 'DIRECT',
          periodKey: spec.periodKey ?? '2027',
          liableCitizenId: citizenId,
          amount: spec.amount,
          billId,
          penaltyOfChargeId: penaltyOf,
          // Raised one after another, so the order within a period is the order written.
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

  const reversalAudit: LedgerAudit = (movement) => ({
    actorId: ids.manager,
    actorType: 'STAFF',
    action: 'PAYMENT_REVERSED',
    entityType: 'PaymentTransaction',
    entityId: movement.transactionId,
    after: { receiptNumber: movement.receiptNumber, amount: movement.received },
  });

  const cash = (billId: string, amount: number, extra: { paidByCitizenId?: string } = {}) =>
    scoped(() =>
      payments.record({ audit: audit(billId), paymentId: billId, amount, method: 'CASH', recordedById: ids.manager, ...extra }),
    );

  const reverse = (transactionId: string) =>
    scoped(() => payments.reverse({ audit: reversalAudit, transactionId, recordedById: ids.manager }));

  /** Each charge's status and what its allocations add up to, in the order given. */
  const chargesOf = async (chargeIds: string[]) => {
    const rows = await db.feeCharge.findMany({
      where: { id: { in: chargeIds } },
      select: { id: true, status: true, allocations: { select: { amount: true } } },
    });
    return chargeIds.map((id) => {
      const row = rows.find((candidate) => candidate.id === id)!;
      return { status: row.status, paid: row.allocations.reduce((sum, allocation) => sum + Number(allocation.amount), 0) };
    });
  };

  /** The invariant: a bill's allocations sum to its `paidAmount`, to the cent. */
  const expectAllocationsMatchBill = async (billId: string) => {
    const bill = await db.citizenPayment.findUniqueOrThrow({ where: { id: billId }, select: { paidAmount: true } });
    const allocations = await db.paymentAllocation.findMany({ where: { charge: { billId } }, select: { amount: true } });
    const allocated = allocations.reduce((sum, row) => sum + Math.round(Number(row.amount) * 100), 0);
    expect(allocated).toBe(Math.round(Number(bill.paidAmount) * 100));
  };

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
    settlements = new PaymentSettlementService(context, new EventEmitter2(), payments, auditService, treasuryLedger);
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    ({ billLifecycle } = feeServices(context, { emit: jest.fn() } as unknown as EventEmitter2, {} as never, cache, payments, auditService));

    ids.manager = randomUUID();
    await db.user.create({
      data: {
        id: ids.manager,
        kind: 'STAFF',
        tenantSlug: 'allocation',
        email: `manager-${ids.manager}@allocation.gov.lb`,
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

  it('spreads a part payment on a two-unit bill oldest first, and the rest later', async () => {
    const owner = await citizen();
    const { billId, chargeIds } = await billWithCharges(owner, [
      { amount: 400_000, periodKey: '2027' },
      { amount: 600_000, periodKey: '2026' },
    ]);

    await cash(billId, 700_000);
    expect(await chargesOf(chargeIds)).toEqual([
      { status: 'OPEN', paid: 100_000 },
      { status: 'PAID', paid: 600_000 },
    ]);
    await expectAllocationsMatchBill(billId);

    await cash(billId, 300_000);
    expect(await chargesOf(chargeIds)).toEqual([
      { status: 'PAID', paid: 400_000 },
      { status: 'PAID', paid: 600_000 },
    ]);
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: billId } })).paymentStatus).toBe('PAID');
    await expectAllocationsMatchBill(billId);
  });

  it('pays the fees before a penalty on an older one (S3)', async () => {
    const owner = await citizen();
    const { billId, chargeIds } = await billWithCharges(owner, [
      { amount: 300_000, periodKey: '2026' },
      { amount: 30_000, periodKey: '2026', penaltyOf: 0 },
      { amount: 300_000, periodKey: '2027' },
    ]);

    await cash(billId, 600_000);
    expect(await chargesOf(chargeIds)).toEqual([
      { status: 'PAID', paid: 300_000 },
      { status: 'OPEN', paid: 0 },
      { status: 'PAID', paid: 300_000 },
    ]);
    await expectAllocationsMatchBill(billId);
  });

  it('gives a bill without charges no allocation, as before 0129', async () => {
    const owner = await citizen();
    const { id: billId } = await db.citizenPayment.create({
      data: { citizenId: owner, title: 'تكليف مباشر', amount: 50_000, dueDate: new Date('2027-03-31T00:00:00.000Z') },
      select: { id: true },
    });
    await cash(billId, 50_000);
    expect(await db.paymentAllocation.count({ where: { paymentTransaction: { paymentId: billId } } })).toBe(0);
  });

  it('allocates the credit, not the notes handed over, when cash comes with change', async () => {
    const owner = await citizen();
    const { billId, chargeIds } = await billWithCharges(owner, [{ amount: 1_000_000 }, { amount: 500_000 }]);

    // $20 at 89,500 for a 1,500,000 bill: 290,000 ل.ل back to the citizen.
    const result = await scoped(() =>
      payments.record({
        audit: audit(billId),
        paymentId: billId,
        amount: 1_790_000,
        method: 'CASH',
        recordedById: ids.manager,
        tendered: { local: 0, foreign: 20, foreignCurrency: 'USD', exchangeRate: 89_500, officialExchangeRate: 89_500 },
      }),
    );
    const row = await db.paymentTransaction.findUniqueOrThrow({ where: { id: result.transactionId } });
    expect(Number(row.amount)).toBe(1_500_000);
    expect(Number(row.changeGiven)).toBe(290_000);
    expect(await chargesOf(chargeIds)).toEqual([
      { status: 'PAID', paid: 1_000_000 },
      { status: 'PAID', paid: 500_000 },
    ]);
    await expectAllocationsMatchBill(billId);
  });

  it('settles three bills at once and, when the middle one’s receipt is reversed, reopens its charges alone', async () => {
    const owner = await citizen();
    const bills = [
      await billWithCharges(owner, [{ amount: 100_000 }, { amount: 50_000 }]),
      await billWithCharges(owner, [{ amount: 200_000 }]),
      await billWithCharges(owner, [{ amount: 75_000 }]),
    ];

    const receipt = await scoped(() =>
      settlements.settle(
        {
          citizenId: owner,
          paymentIds: bills.map((bill) => bill.billId),
          method: 'WHISH_MONEY',
          whishTransactionRef: `WSH-${randomUUID().slice(0, 8)}`,
          expectedDue: { LBP: 425_000 },
          clientRequestId: randomUUID(),
        } as never,
        MANAGER(),
      ),
    );
    for (const bill of bills) {
      expect((await chargesOf(bill.chargeIds)).every((charge) => charge.status === 'PAID')).toBe(true);
      await expectAllocationsMatchBill(bill.billId);
    }

    const middle = await db.paymentTransaction.findFirstOrThrow({
      where: { paymentId: bills[1]!.billId, settlementId: receipt.id, reversalOfId: null },
    });
    const reversal = await reverse(middle.id);

    expect(await chargesOf(bills[1]!.chargeIds)).toEqual([{ status: 'OPEN', paid: 0 }]);
    // The reversal opposes the receipt's allocation row by row, append-only.
    const opposing = await db.paymentAllocation.findMany({ where: { paymentTransactionId: reversal.transactionId } });
    expect(opposing.map((row) => Number(row.amount))).toEqual([-200_000]);
    expect(opposing[0]!.reversalOfId).not.toBeNull();
    for (const bill of [bills[0]!, bills[2]!]) {
      expect((await chargesOf(bill.chargeIds)).every((charge) => charge.status === 'PAID')).toBe(true);
    }
    for (const bill of bills) await expectAllocationsMatchBill(bill.billId);
  });

  it('takes the money from someone other than the liable person, and the charge stays theirs (D15)', async () => {
    const tenant = await citizen('سمير');
    const owner = await citizen('نديم');
    const { billId, chargeIds } = await billWithCharges(tenant, [{ amount: 250_000 }]);

    const result = await cash(billId, 250_000, { paidByCitizenId: owner });
    const row = await db.paymentTransaction.findUniqueOrThrow({ where: { id: result.transactionId } });
    expect(row.paidByCitizenId).toBe(owner);
    const charge = await db.feeCharge.findUniqueOrThrow({ where: { id: chargeIds[0]! } });
    expect(charge).toMatchObject({ status: 'PAID', liableCitizenId: tenant });
    await expectAllocationsMatchBill(billId);

    // The bill's own citizen is named by leaving the payer out; an unknown file is no payer.
    const other = await billWithCharges(tenant, [{ amount: 10_000 }]);
    await expect(cash(other.billId, 10_000, { paidByCitizenId: tenant })).rejects.toMatchObject({
      code: 'PAYMENT_PAYER_IS_BILL_CITIZEN',
    });
    await expect(cash(other.billId, 10_000, { paidByCitizenId: randomUUID() })).rejects.toMatchObject({
      code: 'CITIZEN_NOT_FOUND',
    });
    expect(await db.paymentTransaction.count({ where: { paymentId: other.billId } })).toBe(0);
  });

  describe('«شطب» of one charge', () => {
    const writeOffCharge = (chargeId: string) =>
      scoped(() => billLifecycle.writeOffCharge(chargeId, DECISION, MANAGER()));

    it('forgives one unit’s charge, lowers the bill by what it owed, and leaves the rest to be paid', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [{ amount: 300_000 }, { amount: 300_000 }, { amount: 400_000 }]);

      await expect(writeOffCharge(chargeIds[1]!)).resolves.toMatchObject({ amount: 700_000, paymentStatus: 'UNPAID' });
      expect((await db.feeCharge.findUniqueOrThrow({ where: { id: chargeIds[1]! } })).status).toBe('WRITTEN_OFF');
      const row = await db.auditLogEntry.findFirstOrThrow({ where: { action: 'FEE_CHARGE_WRITTEN_OFF', entityId: chargeIds[1]! } });
      expect(row.after).toMatchObject({ billId, writeOffAmount: 300_000, billAmount: 700_000, decisionRef: DECISION.decisionRef });

      // What is paid now goes to the charges still open, never to the forgiven one.
      await cash(billId, 700_000);
      expect(await chargesOf(chargeIds)).toEqual([
        { status: 'PAID', paid: 300_000 },
        { status: 'WRITTEN_OFF', paid: 0 },
        { status: 'PAID', paid: 400_000 },
      ]);
      expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: billId } })).paymentStatus).toBe('PAID');
      await expectAllocationsMatchBill(billId);

      // A bill paid in full has nothing left, whichever of its charges is named.
      await expect(writeOffCharge(chargeIds[0]!)).rejects.toMatchObject({ code: 'BILL_WRITE_OFF_NOTHING_LEFT' });
      await expect(writeOffCharge(randomUUID())).rejects.toMatchObject({ code: 'FEE_CHARGE_NOT_FOUND' });
    });

    it('refuses to reverse a receipt that paid part of a charge written off since', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [{ amount: 300_000 }, { amount: 300_000 }]);

      const part = await cash(billId, 100_000);
      await writeOffCharge(chargeIds[0]!);
      expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: billId } })).amount.toNumber()).toBe(400_000);
      // Once forgiven, the charge is not open, though the bill still owes its other one.
      await expect(writeOffCharge(chargeIds[0]!)).rejects.toMatchObject({
        code: 'FEE_CHARGE_NOT_OPEN',
        params: { status: 'WRITTEN_OFF' },
      });

      await expect(reverse(part.transactionId)).rejects.toMatchObject({
        code: 'PAYMENT_REVERSAL_CHARGE_WRITTEN_OFF',
        details: { chargeId: chargeIds[0] },
      });
      await expectAllocationsMatchBill(billId);
    });

    it('writes off the bill’s rest when the charge is the last one owing', async () => {
      const owner = await citizen();
      const { billId, chargeIds } = await billWithCharges(owner, [{ amount: 600_000, periodKey: '2026' }, { amount: 400_000 }]);

      await cash(billId, 700_000);
      await expect(writeOffCharge(chargeIds[1]!)).resolves.toMatchObject({
        paymentStatus: 'WRITTEN_OFF',
        writeOff: { amount: 300_000 },
      });
      expect(await chargesOf(chargeIds)).toEqual([
        { status: 'PAID', paid: 600_000 },
        { status: 'WRITTEN_OFF', paid: 100_000 },
      ]);
      const row = await db.auditLogEntry.findFirstOrThrow({ where: { action: 'FEE_BILL_WRITTEN_OFF', entityId: billId } });
      expect(row.after).toMatchObject({ viaChargeId: chargeIds[1], chargesWrittenOff: 1 });
      await expectAllocationsMatchBill(billId);
    });
  });
});
