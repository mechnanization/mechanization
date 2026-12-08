import { Injectable } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  citizenDisplayName,
  type ApplyCreditInput,
  type ApplyCreditResult,
  type CitizenCreditBalance,
  type CitizenCreditView,
  type LowerChargeInput,
  type LowerChargeResult,
  type RefundCreditInput,
  type RefundCreditResult,
} from '@mechanization/shared-schemas';
import type { Prisma } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { StaffActor } from '../../common/actor';
import { EVENTS, publish } from '../../common/events';
import { AuditService } from '../audit/audit.service';
import { ExpensesService } from '../treasury/expenses.service';
import { PaymentLedgerService } from './payment-ledger.service';
import { planAllocation, settleChargeStatuses, type AllocatableCharge } from './charge-allocation';
import { pairCredits } from './citizen-credit.plan';
import { openCreditBalances } from './citizen-credit-balance';
import { lockCitizenCredits } from './citizen-credit-lock';

/**
 * Credits on a person's file (0131, S7 of 2026-12-03, BF-74;
 * docs/billing-charges-plan.md §2.4).
 *
 * «تخفيض البند» lowers a charge. What it had been paid above its new amount
 * moves off the bill into a credit (the product owner's choice of 2026-12-06):
 * the charge, the bill's `amount` and its `paidAmount` drop together, and a
 * negative allocation tied to the credit keeps the bill's allocations equal to
 * its `paidAmount` (BF-13). The money stays in the safe; no treasury entry is
 * written. The credit is then used on the person's later charges
 * (`apply`: an APPLIED use and the allocation it writes, no receipt) or paid out
 * by the manager's voucher (`refund`: `ExpensesService.recordCreditRefund` and a
 * REFUNDED use). Cancelling that voucher writes the use's opposing row.
 *
 * Locks, in this order, on every path: the person's credit lock
 * (`<schema>:citizen-credit:<citizenId>`, an advisory lock that serialises
 * every read-then-spend of one person's credits), then the bill's row
 * (`lockInvoices`), or the voucher's own order (retry key, settings, wallets).
 * Nothing takes the credit lock after a row lock. «دمج ملفين» and its undo take both people's, in id order, before
 * theirs, and carry the credits across (0133, BF-83); a path that read a credit's owner before its lock reads it again
 * under it (`CREDIT_MOVED`, or `BILL_MOVED` for a bill).
 */
@Injectable()
export class CitizenCreditsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly events: EventEmitter2,
    private readonly ledger: PaymentLedgerService,
    private readonly expenses: ExpensesService,
    private readonly auditTrail: AuditService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  /**
   * «تخفيض البند»: the charge's new amount, below what it is now (the manager,
   * `CHARGE_LOWER_ROLES`). On an OPEN or PAID charge of a bill that still
   * stands (not cancelled, not written off, no claim under review).
   */
  async lowerCharge(chargeId: string, input: LowerChargeInput, actor: StaffActor): Promise<LowerChargeResult> {
    const outcome = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const found = await tx.feeCharge.findUnique({
        where: { id: chargeId },
        select: { billId: true, bill: { select: { citizenId: true } } },
      });
      if (!found) {
        throw new NotFoundError({ code: 'FEE_CHARGE_NOT_FOUND', message: `Charge ${chargeId} was not found` });
      }
      const citizenId = found.bill.citizenId;
      if (!citizenId) throw notAllowed('SHARED_BILL');
      await this.lockCredits(tx, citizenId);

      const [bill] = await this.ledger.lockInvoices(tx, [found.billId]);
      if (!bill) throw new Error(`lowerCharge: the bill of charge ${chargeId} is gone`);
      // Moved by a merge between the read and the lock: the credit lock taken is another person's.
      if (bill.citizenId !== citizenId) throw notAllowed('BILL_MOVED');
      if (!['UNPAID', 'OVERDUE', 'PAID'].includes(bill.paymentStatus)) throw notAllowed(bill.paymentStatus);

      const [charge] = await tx.$queryRaw<Array<{ status: string; amount: string; paid: string }>>`
        SELECT c."status"::text AS "status", c."amount"::text AS "amount",
               COALESCE((SELECT SUM(a."amount") FROM ${this.S}payment_allocations a WHERE a."chargeId" = c."id"), 0)::text AS "paid"
          FROM ${this.S}fee_charges c
         WHERE c."id" = ${chargeId}::uuid
      `;
      if (!charge || !['OPEN', 'PAID'].includes(charge.status)) throw notAllowed(charge?.status ?? 'UNKNOWN');

      const before = cents(Number(charge.amount));
      const after = cents(input.amount);
      const paid = cents(Number(charge.paid));
      if (after >= before) {
        throw new ConflictError({
          code: 'FEE_CHARGE_LOWER_NOT_BELOW',
          message: 'The new amount is not below the charge’s current amount.',
          params: { amount: Number(charge.amount) },
        });
      }
      const lowered = before - after;
      const excess = Math.max(0, paid - after);
      const billAmount = cents(bill.amount) - lowered;
      const billPaid = cents(bill.paidAmount) - excess;
      const settled = bill.paymentStatus === 'PAID' || billAmount - billPaid <= 0;

      await tx.$executeRaw`
        UPDATE ${this.S}fee_charges
           SET "amount" = ${units(after)}::numeric,
               "status" = ${paid - excess >= after ? 'PAID' : 'OPEN'}::${this.S}"FeeChargeStatus",
               "updatedAt" = now()
         WHERE "id" = ${chargeId}::uuid
      `;
      await tx.$executeRaw`
        UPDATE ${this.S}citizen_payments
           SET "amount" = ${units(billAmount)}::numeric,
               "paidAmount" = ${units(billPaid)}::numeric,
               "paymentStatus" = CASE WHEN ${settled} THEN 'PAID'::${this.S}"PaymentStatus" ELSE "paymentStatus" END,
               "paidAt" = CASE WHEN ${settled} THEN COALESCE("paidAt", now()) ELSE "paidAt" END,
               "updatedAt" = now()
         WHERE "id" = ${bill.id}::uuid
      `;

      let credit: LowerChargeResult['credit'] = null;
      if (excess > 0) {
        const row = await tx.citizenCredit.create({
          data: {
            citizenId,
            amount: units(excess),
            currency: bill.currency,
            sourceChargeId: chargeId,
            chargeAmountBefore: units(before),
            chargeAmountAfter: units(after),
            reason: input.reason.trim(),
            raisedById: actor.id,
          },
          select: { id: true },
        });
        await tx.paymentAllocation.create({ data: { chargeId, amount: -units(excess), creditId: row.id } });
        credit = { id: row.id, amount: units(excess), currency: bill.currency };
      }

      await this.auditTrail.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'FEE_CHARGE_LOWERED',
        entityType: 'FeeCharge',
        entityId: chargeId,
        before: { chargeAmount: units(before), billAmount: bill.amount, billPaidAmount: bill.paidAmount },
        after: {
          billId: bill.id,
          citizenId,
          chargeAmount: units(after),
          billAmount: units(billAmount),
          billPaidAmount: units(billPaid),
          currency: bill.currency,
          creditId: credit?.id ?? null,
          creditAmount: credit?.amount ?? 0,
          reason: input.reason.trim(),
        },
      });

      return {
        citizenId,
        result: {
          chargeId,
          billId: bill.id,
          chargeAmount: units(after),
          billAmount: units(billAmount),
          billPaidAmount: units(billPaid),
          credit,
        },
      };
    });

    this.billMoved(outcome.result.billId, outcome.citizenId, actor);
    return outcome.result;
  }

  /**
   * «استعمال الرصيد الدائن» on one bill (the counter, `FEE_SETTLE_ROLES`): the
   * bill's own citizen's open credits in its currency, oldest first, pay its
   * open charges in the order a receipt would (`planAllocation`), up to
   * `amount` when sent. Each credit × charge pair is one APPLIED use and the
   * allocation it writes; the first use carries the retry key.
   */
  async apply(billId: string, input: ApplyCreditInput, actor: StaffActor): Promise<ApplyCreditResult> {
    const key = input.clientRequestId.toLowerCase();
    const outcome = await runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const found = await tx.citizenPayment.findUnique({ where: { id: billId }, select: { citizenId: true } });
      if (!found) throw new NotFoundError({ code: 'PAYMENT_NOT_FOUND', message: `Bill ${billId} was not found` });
      if (!found.citizenId) throw notPayable('SHARED_BILL');
      await this.lockCredits(tx, found.citizenId);

      const earlier = await tx.citizenCreditUse.findUnique({
        where: { clientRequestId: key },
        select: { createdAt: true, recordedById: true, kind: true, charge: { select: { billId: true } } },
      });
      if (earlier) {
        if (earlier.kind !== 'APPLIED' || earlier.charge?.billId !== billId || earlier.recordedById !== actor.id) {
          throw reused();
        }
        const act = await tx.citizenCreditUse.aggregate({
          where: { kind: 'APPLIED', createdAt: earlier.createdAt, recordedById: actor.id, charge: { billId } },
          _sum: { amount: true },
        });
        return { citizenId: found.citizenId, result: await this.applyAnswer(tx, billId, Number(act._sum.amount ?? 0), true) };
      }

      const [bill] = await this.ledger.lockInvoices(tx, [billId]);
      if (!bill || bill.citizenId !== found.citizenId) throw notPayable('BILL_MOVED');
      if (!['UNPAID', 'OVERDUE'].includes(bill.paymentStatus)) throw notPayable(bill.paymentStatus);

      const charges = await this.openCharges(tx, billId);
      const owed = charges.reduce((sum, charge) => sum + Math.max(0, cents(charge.amount) - cents(charge.paid)), 0);
      if (owed <= 0) throw notPayable('NOTHING_OWED');

      const credits = await this.openCredits(tx, found.citizenId, bill.currency);
      const available = credits.reduce((sum, credit) => sum + credit.balance, 0);
      if (available <= 0) {
        throw new ConflictError({ code: 'CREDIT_NONE_OPEN', message: 'This person’s file holds no open credit.' });
      }

      const total = Math.min(available, owed, input.amount === undefined ? Infinity : cents(input.amount));
      const plan = planAllocation(charges, units(total), 0);
      const pairs = pairCredits(credits, plan.map((row) => ({ chargeId: row.chargeId, amount: cents(row.amount) })));

      // One instant for every use of the act: a retry reads the act back by it (above).
      const actAt = new Date();
      for (const [index, pair] of pairs.entries()) {
        const use = await tx.citizenCreditUse.create({
          data: {
            createdAt: actAt,
            creditId: pair.creditId,
            kind: 'APPLIED',
            amount: units(pair.amount),
            chargeId: pair.chargeId,
            clientRequestId: index === 0 ? key : null,
            recordedById: actor.id,
          },
          select: { id: true },
        });
        await tx.paymentAllocation.create({
          data: { chargeId: pair.chargeId, amount: units(pair.amount), creditUseId: use.id },
        });
      }
      await settleChargeStatuses(tx, this.S, billId);

      const paidAmount = cents(bill.paidAmount) + total;
      const settled = cents(bill.amount) - paidAmount <= 0;
      await tx.$executeRaw`
        UPDATE ${this.S}citizen_payments
           SET "paidAmount" = ${units(paidAmount)}::numeric,
               "paymentStatus" = CASE WHEN ${settled} THEN 'PAID'::${this.S}"PaymentStatus" ELSE "paymentStatus" END,
               "paidAt" = CASE WHEN ${settled} THEN now() ELSE "paidAt" END,
               "updatedAt" = now()
         WHERE "id" = ${billId}::uuid
      `;

      await this.auditTrail.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'CITIZEN_CREDIT_APPLIED',
        entityType: 'CitizenPayment',
        entityId: billId,
        before: { paidAmount: bill.paidAmount },
        after: {
          citizenId: found.citizenId,
          applied: units(total),
          paidAmount: units(paidAmount),
          currency: bill.currency,
          uses: pairs.map((pair) => ({ creditId: pair.creditId, chargeId: pair.chargeId, amount: units(pair.amount) })),
        },
      });
      return { citizenId: found.citizenId, result: await this.applyAnswer(tx, billId, units(total), false) };
    });

    if (!outcome.result.replayed) this.billMoved(billId, outcome.citizenId, actor);
    return outcome.result;
  }

  /**
   * «صرف رصيد دائن» (the manager, `CREDIT_REFUND_ROLES`): part of one credit paid
   * out in cash by a «PV-» voucher from a wallet of its currency, and the
   * REFUNDED use beside it, in one transaction.
   */
  async refund(creditId: string, input: RefundCreditInput, actor: StaffActor): Promise<RefundCreditResult> {
    const key = input.clientRequestId.toLowerCase();
    return runInTenantTransaction(this.tenantContext, async () => {
      const tx = this.db as Prisma.TransactionClient;
      const credit = await tx.citizenCredit.findUnique({
        where: { id: creditId },
        select: {
          id: true,
          citizenId: true,
          currency: true,
          sourceCharge: { select: { bill: { select: { invoiceNumber: true } } } },
          citizen: { select: { firstName: true, middleName: true, lastName: true, residence: true } },
        },
      });
      if (!credit) throw new NotFoundError({ code: 'CREDIT_NOT_FOUND', message: `Credit ${creditId} was not found` });
      await this.lockCredits(tx, credit.citizenId);
      // Carried to another file by «دمج ملفين» between the read and the lock (BF-83): the lock taken is the old file's.
      const owner = await tx.citizenCredit.findUniqueOrThrow({ where: { id: creditId }, select: { citizenId: true } });
      if (owner.citizenId !== credit.citizenId) throw moved();

      const earlier = await tx.citizenCreditUse.findUnique({
        where: { clientRequestId: key },
        select: { creditId: true, kind: true, amount: true, expenseVoucher: { select: { id: true, voucherNumber: true, accountId: true } } },
      });
      if (earlier) {
        if (
          earlier.kind !== 'REFUNDED' ||
          earlier.creditId !== creditId ||
          cents(Number(earlier.amount)) !== cents(input.amount) ||
          earlier.expenseVoucher?.accountId !== input.accountId
        ) {
          throw reused();
        }
        return {
          creditId,
          voucherId: earlier.expenseVoucher.id,
          voucherNumber: earlier.expenseVoucher.voucherNumber,
          amount: input.amount,
          balance: units(await this.balanceOf(tx, creditId)),
          replayed: true,
        };
      }

      const balance = await this.balanceOf(tx, creditId);
      if (cents(input.amount) > balance) {
        throw new ConflictError({
          code: 'CREDIT_REFUND_ABOVE_BALANCE',
          message: 'The amount is more than what is left of the credit.',
          params: { balance: units(balance) },
        });
      }

      const invoice = credit.sourceCharge.bill.invoiceNumber;
      const voucher = await this.expenses.recordCreditRefund(
        {
          accountId: input.accountId,
          amount: input.amount,
          currency: credit.currency,
          payee: citizenDisplayName(credit.citizen, { middleName: false }),
          description: invoice ? `ردّ رصيد دائن — ${invoice}` : 'ردّ رصيد دائن',
          clientRequestId: key,
        },
        actor,
      );
      // The key already paid a voucher no use stands beside: another act's key.
      if (voucher.replayed) throw reused();

      await tx.citizenCreditUse.create({
        data: {
          creditId,
          kind: 'REFUNDED',
          amount: input.amount,
          expenseVoucherId: voucher.id,
          clientRequestId: key,
          recordedById: actor.id,
        },
      });
      const left = balance - cents(input.amount);
      await this.auditTrail.recordInTransaction({
        actorId: actor.id,
        actorType: 'STAFF',
        actorRole: actor.role,
        action: 'CITIZEN_CREDIT_REFUNDED',
        entityType: 'CitizenCredit',
        entityId: creditId,
        before: { balance: units(balance) },
        after: {
          citizenId: credit.citizenId,
          amount: input.amount,
          currency: credit.currency,
          voucherId: voucher.id,
          voucherNumber: voucher.voucherNumber,
          balance: units(left),
        },
      });
      return {
        creditId,
        voucherId: voucher.id,
        voucherNumber: voucher.voucherNumber,
        amount: input.amount,
        balance: units(left),
        replayed: false,
      };
    });
  }

  /**
   * A person's credits, newest first, with what became of each. `audience`
   * `'CITIZEN'` leaves out who lowered the charge, as the portal never names staff.
   */
  async list(citizenId: string, audience: 'STAFF' | 'CITIZEN'): Promise<CitizenCreditView[]> {
    const rows = await this.db.citizenCredit.findMany({
      where: { citizenId },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      select: {
        id: true,
        amount: true,
        currency: true,
        sourceChargeId: true,
        chargeAmountBefore: true,
        chargeAmountAfter: true,
        reason: true,
        createdAt: true,
        raisedBy: { select: { firstName: true, lastName: true } },
        sourceCharge: { select: { billId: true, bill: { select: { invoiceNumber: true } } } },
        uses: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            kind: true,
            amount: true,
            chargeId: true,
            createdAt: true,
            charge: { select: { billId: true, bill: { select: { invoiceNumber: true } } } },
            expenseVoucher: { select: { voucherNumber: true } },
          },
        },
      },
    });
    return rows.map((row) => {
      const used = row.uses.reduce((sum, use) => sum + cents(Number(use.amount)), 0);
      return {
        id: row.id,
        amount: Number(row.amount),
        currency: row.currency,
        balance: units(cents(Number(row.amount)) - used),
        sourceChargeId: row.sourceChargeId,
        sourceBillId: row.sourceCharge.billId,
        sourceInvoiceNumber: row.sourceCharge.bill.invoiceNumber,
        chargeAmountBefore: Number(row.chargeAmountBefore),
        chargeAmountAfter: Number(row.chargeAmountAfter),
        reason: row.reason,
        raisedBy: audience === 'STAFF' ? [row.raisedBy.firstName, row.raisedBy.lastName].filter(Boolean).join(' ') : null,
        at: row.createdAt.toISOString(),
        uses: row.uses.map((use) => ({
          id: use.id,
          kind: use.kind,
          amount: Number(use.amount),
          chargeId: use.chargeId,
          billId: use.charge?.billId ?? null,
          invoiceNumber: use.charge?.bill.invoiceNumber ?? null,
          voucherNumber: use.expenseVoucher?.voucherNumber ?? null,
          at: use.createdAt.toISOString(),
        })),
      };
    });
  }

  /** What a person's open credits hold, per currency; empty when none is open. */
  async balance(citizenId: string): Promise<CitizenCreditBalance> {
    return (await openCreditBalances(this.db, this.S, [citizenId])).get(citizenId) ?? [];
  }

  // ─────────────────────────────  internals  ─────────────────────────────

  /** Serialises every read-then-spend of one person's credits; taken before any row lock (`lockCitizenCredits`). */
  private async lockCredits(tx: Prisma.TransactionClient, citizenId: string): Promise<void> {
    await lockCitizenCredits(tx, this.tenantContext.schemaName, [citizenId]);
  }

  /** One credit's balance, in cents: its amount less its uses (a use taken back counts negative). */
  private async balanceOf(tx: Prisma.TransactionClient, creditId: string): Promise<number> {
    const [row] = await tx.$queryRaw<Array<{ balance: string }>>`
      SELECT (c."amount" - COALESCE((SELECT SUM(u."amount") FROM ${this.S}citizen_credit_uses u WHERE u."creditId" = c."id"), 0))::text AS "balance"
        FROM ${this.S}citizen_credits c
       WHERE c."id" = ${creditId}::uuid
    `;
    return cents(Number(row?.balance ?? 0));
  }

  /** A person's credits in one currency that still hold something, oldest first, balances in cents. */
  private async openCredits(
    tx: Prisma.TransactionClient,
    citizenId: string,
    currency: string,
  ): Promise<Array<{ creditId: string; balance: number }>> {
    const rows = await tx.$queryRaw<Array<{ id: string; balance: string }>>`
      SELECT c."id", (c."amount" - COALESCE(SUM(u."amount"), 0))::text AS "balance"
        FROM ${this.S}citizen_credits c
        LEFT JOIN ${this.S}citizen_credit_uses u ON u."creditId" = c."id"
       WHERE c."citizenId" = ${citizenId}::uuid AND c."currency" = ${currency}
       GROUP BY c."id", c."amount", c."createdAt"
      HAVING c."amount" - COALESCE(SUM(u."amount"), 0) > 0
       ORDER BY c."createdAt", c."id"
    `;
    return rows.map((row) => ({ creditId: row.id, balance: cents(Number(row.balance)) }));
  }

  /** The bill's open charges with what each has been paid, as `planAllocation` reads them. */
  private async openCharges(tx: Prisma.TransactionClient, billId: string): Promise<AllocatableCharge[]> {
    const rows = await tx.$queryRaw<
      Array<{ id: string; kind: string; periodKey: string; raisedAt: Date; amount: string; paid: string }>
    >`
      SELECT c."id", c."kind"::text AS "kind", c."periodKey", c."raisedAt", c."amount"::text AS "amount",
             COALESCE((SELECT SUM(a."amount") FROM ${this.S}payment_allocations a WHERE a."chargeId" = c."id"), 0)::text AS "paid"
        FROM ${this.S}fee_charges c
       WHERE c."billId" = ${billId}::uuid AND c."status" = 'OPEN'
    `;
    return rows.map((row) => ({ ...row, amount: Number(row.amount), paid: Number(row.paid) }));
  }

  private async applyAnswer(
    tx: Prisma.TransactionClient,
    billId: string,
    applied: number,
    replayed: boolean,
  ): Promise<ApplyCreditResult> {
    const bill = await tx.citizenPayment.findUniqueOrThrow({
      where: { id: billId },
      select: { amount: true, paidAmount: true, paymentStatus: true },
    });
    return {
      billId,
      applied,
      paidAmount: Number(bill.paidAmount),
      remaining: units(Math.max(0, cents(Number(bill.amount)) - cents(Number(bill.paidAmount)))),
      paymentStatus: bill.paymentStatus,
      replayed,
    };
  }

  /** After the commit: a request waiting on the bill moves on, and the caches that count what is owed clear. */
  private billMoved(billId: string, citizenId: string, actor: StaffActor): void {
    publish(this.events, EVENTS.PAYMENT_REVIEWED, {
      tenantSlug: this.tenantContext.tenantSlug,
      paymentId: billId,
      citizenId,
      confirmed: true,
      actorId: actor.id,
      actorRole: actor.role,
    });
  }
}

const cents = (value: number) => Math.round(value * 100);
const units = (value: number) => value / 100;

function notAllowed(reason: string): ConflictError {
  return new ConflictError({
    code: 'FEE_CHARGE_LOWER_NOT_ALLOWED',
    message: 'This charge cannot be lowered now.',
    params: { reason },
  });
}

function notPayable(reason: string): ConflictError {
  return new ConflictError({
    code: 'CREDIT_BILL_NOT_PAYABLE',
    message: 'Credit cannot be used on this bill.',
    params: { reason },
  });
}

/** The credit was carried to another file by «دمج ملفين» while this act waited (BF-83); reopen the file it is on. */
function moved(): ConflictError {
  return new ConflictError({
    code: 'CREDIT_MOVED',
    message: 'This credit moved to another file (the two files were merged). Open the file it is on and try again.',
  });
}

function reused(): ConflictError {
  return new ConflictError({
    code: 'CREDIT_REQUEST_REUSED',
    message: 'This retry key was already used for another credit action.',
  });
}
