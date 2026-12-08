import type { Prisma } from '../../../generated/tenant-client';
import { ConflictError } from '../../common/exceptions';

/**
 * How a payment settles a bill's charges (BF-13; docs/billing-charges-plan.md
 * §2.1, decision S3 of 2026-12-03).
 *
 * A bill (`citizen_payments`) groups one person's charges, and its money moves
 * through the ledger (`payment_transactions`). A movement on a bill that has
 * charges is spread across them in `payment_allocations`, in the same
 * transaction and behind the same bill row lock as the movement itself, so a
 * charge's paid amount (the sum of its allocations) and the bill's `paidAmount`
 * never disagree. A bill raised before 0129 (no charges), a one-off charge, an
 * «ARR-» bill and a request's fee have no charges and get no allocation.
 *
 * The order (S3): the fees first, then the late penalties, so clearing the fee
 * stops its penalty growing sooner; within each, the oldest period first, then
 * the charge raised first. Every figure is worked in cents, never in floats.
 */

/** A charge as the allocation reads it, its paid amount already summed. */
export interface AllocatableCharge {
  id: string;
  kind: string;
  periodKey: string;
  raisedAt: Date;
  /** The charge's amount. */
  amount: number;
  /** What its allocations add up to so far. */
  paid: number;
}

/** One row to write: this much of this movement goes to this charge. */
export interface PlannedAllocation {
  chargeId: string;
  amount: number;
}

const cents = (value: number) => Math.round(value * 100);
const fromCents = (value: number) => value / 100;

/** Fees before penalties, then the oldest period, then the first raised, then the id. */
export function allocationOrder(a: AllocatableCharge, b: AllocatableCharge): number {
  const rank = (charge: AllocatableCharge) => (charge.kind === 'LATE_PENALTY' ? 1 : 0);
  return (
    rank(a) - rank(b) ||
    a.periodKey.localeCompare(b.periodKey) ||
    a.raisedAt.getTime() - b.raisedAt.getTime() ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Spreads `amount` over the open charges in `allocationOrder`, each taking what
 * is left of it. Pure.
 *
 * What the ledger credits may pass what the charges still owe by up to its
 * tolerance (half a pound, `toleranceFor`); that remainder goes to the last
 * charge paid, so the bill's `paidAmount` still equals the sum of its
 * allocations. More than that is a bill whose amount is not the sum of its
 * charges: a defect, thrown rather than written.
 */
export function planAllocation(
  charges: readonly AllocatableCharge[],
  amount: number,
  tolerance: number,
): PlannedAllocation[] {
  let left = cents(amount);
  const rows: PlannedAllocation[] = [];
  for (const charge of [...charges].sort(allocationOrder)) {
    if (left <= 0) break;
    const owed = cents(charge.amount) - cents(charge.paid);
    if (owed <= 0) continue;
    const take = Math.min(owed, left);
    rows.push({ chargeId: charge.id, amount: take });
    left -= take;
  }
  if (left > 0) {
    if (left > cents(tolerance) || rows.length === 0) {
      throw new Error(
        `planAllocation: ${fromCents(left)} of ${amount} is left after every charge is paid; the bill's amount is not the sum of its charges`,
      );
    }
    rows[rows.length - 1].amount += left;
  }
  return rows.map((row) => ({ chargeId: row.chargeId, amount: fromCents(row.amount) }));
}

/** A bill's open charges with what each has been paid, for `planAllocation`. */
async function openCharges(
  tx: Prisma.TransactionClient,
  S: Prisma.Sql,
  billId: string,
): Promise<AllocatableCharge[]> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; kind: string; periodKey: string; raisedAt: Date; amount: string; paid: string }>
  >`
    SELECT c."id", c."kind"::text AS "kind", c."periodKey", c."raisedAt",
           c."amount"::text AS "amount",
           COALESCE((SELECT SUM(a."amount") FROM ${S}payment_allocations a WHERE a."chargeId" = c."id"), 0)::text AS "paid"
      FROM ${S}fee_charges c
     WHERE c."billId" = ${billId}::uuid
       AND c."status" = 'OPEN'
  `;
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    periodKey: row.periodKey,
    raisedAt: row.raisedAt,
    amount: Number(row.amount),
    paid: Number(row.paid),
  }));
}

/** Whether the bill has charges at all (any status): a bill without any takes no allocation. */
async function hasCharges(tx: Prisma.TransactionClient, billId: string): Promise<boolean> {
  return (await tx.feeCharge.count({ where: { billId } })) > 0;
}

/**
 * Marks PAID every OPEN charge of the bill its allocations now cover, and OPEN
 * again every PAID one they no longer do (after a reversal). A charge of 0
 * (a part rounded to nothing) is covered from the start.
 */
export async function settleChargeStatuses(tx: Prisma.TransactionClient, S: Prisma.Sql, billId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE ${S}fee_charges c
       SET "status" = CASE WHEN paid."sum" >= c."amount" THEN 'PAID'::${S}"FeeChargeStatus"
                           ELSE 'OPEN'::${S}"FeeChargeStatus" END,
           "updatedAt" = now()
      FROM (
        SELECT c2."id", COALESCE(SUM(a."amount"), 0) AS "sum"
          FROM ${S}fee_charges c2
          LEFT JOIN ${S}payment_allocations a ON a."chargeId" = c2."id"
         WHERE c2."billId" = ${billId}::uuid AND c2."status" IN ('OPEN', 'PAID')
         GROUP BY c2."id"
      ) paid
     WHERE c."id" = paid."id"
       AND c."status" <> CASE WHEN paid."sum" >= c."amount" THEN 'PAID'::${S}"FeeChargeStatus"
                              ELSE 'OPEN'::${S}"FeeChargeStatus" END
  `;
}

/**
 * Writes the allocations of money received (`delta` > 0) on a bill, and the
 * charges' statuses after them. The caller holds the bill's row lock and has
 * just written the movement `transactionId`. A bill with no charges is left
 * alone.
 */
export async function allocateReceipt(
  tx: Prisma.TransactionClient,
  S: Prisma.Sql,
  input: { billId: string; transactionId: string; amount: number; tolerance: number },
): Promise<void> {
  if (!(await hasCharges(tx, input.billId))) return;
  const plan = planAllocation(await openCharges(tx, S, input.billId), input.amount, input.tolerance);
  await tx.paymentAllocation.createMany({
    data: plan.map((row) => ({
      paymentTransactionId: input.transactionId,
      chargeId: row.chargeId,
      amount: row.amount,
    })),
  });
  await settleChargeStatuses(tx, S, input.billId);
}

/**
 * Refuses to reverse a receipt any of whose money went to a charge written off
 * since («شطب» of one charge, `BillLifecycleService.writeOffCharge`): the
 * write-off forgave what was left on it then, and taking the receipt back would
 * reopen a debt the council closed. Asked before the reversal is written.
 */
export async function assertReversibleAllocations(
  tx: Prisma.TransactionClient,
  originalTransactionId: string,
): Promise<void> {
  const writtenOff = await tx.paymentAllocation.findFirst({
    where: { paymentTransactionId: originalTransactionId, charge: { status: 'WRITTEN_OFF' } },
    select: { chargeId: true },
  });
  if (writtenOff) {
    throw new ConflictError({
      code: 'PAYMENT_REVERSAL_CHARGE_WRITTEN_OFF',
      message: 'Part of this receipt paid a charge written off since; its receipts cannot be reversed while the write-off stands.',
      details: { chargeId: writtenOff.chargeId },
    });
  }
  /*
    A charge lowered since into a credit (BF-74, 0131): what it had been paid
    above its new amount went to the person's credit, which may already be
    spent. Taking the receipt back would leave the credit standing on money
    that left the safe.
  */
  const credited = await tx.paymentAllocation.findFirst({
    where: { paymentTransactionId: originalTransactionId, charge: { creditsRaised: { some: {} } } },
    select: { chargeId: true },
  });
  if (credited) {
    throw new ConflictError({
      code: 'PAYMENT_REVERSAL_CHARGE_CREDITED',
      message: 'Part of this receipt paid a charge lowered since into a credit; it cannot be reversed.',
      details: { chargeId: credited.chargeId },
    });
  }
}

/**
 * Writes the opposing allocations of a reversal (`reversalOfId`, negative), one
 * per allocation of the receipt it undoes, and reopens the charges they paid.
 * The caller holds the bill's row lock and has written the reversal movement.
 */
export async function reverseAllocations(
  tx: Prisma.TransactionClient,
  S: Prisma.Sql,
  input: { billId: string; originalTransactionId: string; reversalTransactionId: string },
): Promise<void> {
  const originals = await tx.paymentAllocation.findMany({
    where: { paymentTransactionId: input.originalTransactionId, reversalOfId: null },
    select: { id: true, chargeId: true, amount: true },
  });
  if (originals.length === 0) return;
  await tx.paymentAllocation.createMany({
    data: originals.map((row) => ({
      paymentTransactionId: input.reversalTransactionId,
      chargeId: row.chargeId,
      amount: -Number(row.amount),
      reversalOfId: row.id,
    })),
  });
  await settleChargeStatuses(tx, S, input.billId);
}
