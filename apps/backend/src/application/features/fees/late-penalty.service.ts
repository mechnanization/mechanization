import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { dueDayStart, municipalToday } from '@mechanization/shared-schemas';
import { Prisma } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { runInTenantTransaction } from '../../../infrastructure/context/tenant-transaction';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { withConnectionRetry } from '../../../infrastructure/prisma/with-connection-retry';
import { APP_CONFIG } from '../../common/app.config';
import { EVENTS, publish } from '../../common/events';
import { AuditService, type AuditEntryInput } from '../audit/audit.service';
import {
  addDaysToDay,
  latePenaltyOf,
  PENALISED_CHARGE_KINDS,
  UNPENALISED_DIRECT_SOURCES,
  type ChargePayment,
  type PublicHolidays,
} from './late-penalty';
import { readPublicHolidays } from './bill-charges';
import { PaymentLedgerService } from './payment-ledger.service';

/** What one night's run did in one municipality. */
export interface LatePenaltyRunResult {
  /** The municipal day it judged. */
  day: string;
  /** Bills holding an open fee past its deadline, read before any lock. */
  billsConsidered: number;
  /** Penalty charges written for the first time. */
  penaltiesRaised: number;
  /** Penalty charges that grew. */
  penaltiesGrown: number;
  /** Penalty charges lowered: a receipt dated before a month already counted showed the fee paid by then. */
  penaltiesLowered: number;
  /** The bills whose amount moved. */
  billsChanged: number;
  /** Bills a lowering left fully paid, now PAID by the ledger's own rule. */
  billsSettled: number;
  /** PAID bills reopened for a penalty the missed nights never raised (BF-87). */
  billsReopened: number;
}

interface CandidateRow {
  id: string;
  kind: string;
  status: string;
  amount: string;
  currency: string;
  billId: string;
  liableCitizenId: string;
  feeTypeId: string | null;
  feeNoticeId: string | null;
  periodKey: string;
  lateFeeApplies: boolean;
  ratePercent: string;
  dueDate: Date;
  source: string | null;
  invoiceNumber: string | null;
  penaltyId: string | null;
  penaltyAmount: string | null;
  penaltyStatus: string | null;
}

/**
 * Law 60/1988 art. 109, kept nightly (BF-42; docs/billing-charges-plan.md §8). For every open fee charge on a
 * bill still owed (UNPAID or OVERDUE) past art. 107's deadline, and every fee paid in full after it with no penalty
 * yet (a night missed, BF-87), one `LATE_PENALTY` charge linked by
 * `penaltyOfChargeId` (one per charge: 0130's unique key) holds what `latePenaltyOf` says, on the charge's
 * own bill, whose `amount` grows by the same figure. A payment settles the fee before its penalty
 * (`allocationOrder`, S3).
 *
 * **Idempotent.** The figure is computed from the charge and its allocations' history, by each receipt's own
 * date, and written only when it differs from what is held: run twice, the second run writes nothing.
 *
 * **Follows the receipts' dates.** A payment dated today never lowers the figure: the months before it were
 * unpaid when they began. A receipt dated earlier — a collector's round entered days later, which any clerk may
 * date up to `BACKDATE_WINDOW_DAYS` back — says the fee was paid by then, so the months it covers were never
 * late: the figure is lowered to what the history gives, never below what has been paid toward the penalty, and
 * a penalty left at nothing is CANCELLED. A bill that leaves fully paid is settled by the ledger's own rule
 * (`PaymentLedgerService.settleIfCovered`). Without this, the whole town's last-week collection, entered after
 * the 1st, would owe a month's 2% it paid in time.
 *
 * **Reads the holiday list** («العطل الرسمية», 0132, BF-80) once per run: art. 107's deadline moves past a listed
 * day as past a weekend. A day listed after a month was counted moves the deadline, so the figure is lowered by
 * the same history rule as an earlier-dated receipt; a day taken off the list raises it again the next night, on a
 * settled bill too (one rule, the list as it stands: the product owner, 2026-12-08). A penalty no longer open is
 * never touched again.
 *
 * **A missed night costs nothing** (BF-87): a fee paid in full while the job did not run is still read, if its
 * receipts reach past the deadline and it holds no penalty. The history raises what it owes; a PAID bill reopens
 * for it (UNPAID, no `paidAt`, as a reversed receipt reopens one), and the audit row says `billReopened`.
 *
 * **Frozen**: once the fee is paid (no later month starts unpaid; the months before still count), once it is
 * written off on its own («شطب» of the charge), and once its fee type's `lateFeeApplies` is switched off; the last
 * two neither grow nor lower. A bill whose billing chose no penalty (`citizen_payments."lateFeeApplies"`, 0134) is
 * never read, and each bill is penalised at its own rate (`latePenaltyPercent`, fixed at issue, BF-89). A
 * cancelled bill cancels its penalty with its other open charges (`cancelChargesOfBills`). A bill waiting for a
 * clerk's review of a reported transfer (PENDING_REVIEW) is left for a later night: the claim is judged on what
 * the bill owed when it was made. Old debts («ARR-») and the other bills without charges carry no penalty: their
 * penalties come from the books (old-debts plan).
 *
 * **Never money.** A penalty is a charge, not a movement: no ledger row, no treasury entry, so a closed
 * treasury day does not stop it. Each bill batch is one transaction behind the bills' `FOR UPDATE`, taken in
 * id order as every payment takes them, and everything is read again under the lock: a payment between the
 * read and the write is counted. Tier 1: one `FEE_LATE_PENALTY_RAISED`, `FEE_LATE_PENALTY_GROWN` or
 * `FEE_LATE_PENALTY_LOWERED` row per penalty, and one `FEE_LATE_PENALTIES_RUN` row for the night (ids and
 * figures, never a name), the actor SYSTEM. `billing_run_entries` keys on a notice (NOT NULL, one per notice and period), so the night is
 * recorded by that audit row, not there.
 */
@Injectable()
export class LatePenaltyService {
  private readonly logger = new Logger(LatePenaltyService.name);

  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly events: EventEmitter2,
    private readonly ledger: PaymentLedgerService,
    private readonly auditTrail: AuditService,
  ) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  /** One night in the current municipality: `now` decides the municipal day judged. */
  async run(now = new Date()): Promise<LatePenaltyRunResult> {
    const day = municipalToday(now);
    const holidays = await withConnectionRetry(() => this.publicHolidays());
    const billIds = await withConnectionRetry(() => this.billsPastDeadline(day));
    const result: LatePenaltyRunResult = {
      day,
      billsConsidered: billIds.length,
      penaltiesRaised: 0,
      penaltiesGrown: 0,
      penaltiesLowered: 0,
      billsChanged: 0,
      billsSettled: 0,
      billsReopened: 0,
    };

    const size = APP_CONFIG.latePenalty.billsPerTransaction;
    for (let start = 0; start < billIds.length; start += size) {
      const batch = billIds.slice(start, start + size);
      const done = await runInTenantTransaction(this.tenantContext, () => this.penaliseBatch(batch, day, now, holidays));
      result.penaltiesRaised += done.raised;
      result.penaltiesGrown += done.grown;
      result.penaltiesLowered += done.lowered;
      result.billsChanged += done.billsChanged;
      result.billsSettled += done.billsSettled;
      result.billsReopened += done.billsReopened;
    }

    if (result.penaltiesRaised + result.penaltiesGrown + result.penaltiesLowered > 0) {
      await runInTenantTransaction(this.tenantContext, () =>
        this.auditTrail.recordInTransaction({
          actorId: null,
          actorType: 'SYSTEM',
          actorRole: null,
          action: 'FEE_LATE_PENALTIES_RUN',
          entityType: 'LatePenaltyRun',
          entityId: day,
          after: { ...result },
        }),
      );
      publish(this.events, EVENTS.LATE_PENALTIES_CHANGED, {
        tenantSlug: this.tenantContext.tenantSlug,
        penaltiesRaised: result.penaltiesRaised,
        penaltiesGrown: result.penaltiesGrown,
        penaltiesLowered: result.penaltiesLowered,
        billsChanged: result.billsChanged,
        billsSettled: result.billsSettled,
      });
      this.logger.log(
        `Late penalties on ${day}: ${result.penaltiesRaised} raised, ${result.penaltiesGrown} grown, ` +
          `${result.penaltiesLowered} lowered, on ${result.billsChanged} bill(s), ${result.billsSettled} settled, ` +
          `${result.billsReopened} reopened`,
      );
    }
    return result;
  }

  /** The municipality's public holidays (0132), as the rule and a bill's lines read them (`readPublicHolidays`). */
  private async publicHolidays(): Promise<PublicHolidays> {
    return readPublicHolidays(this.db);
  }

  /**
   * The charges a night judges, read the same way before the lock and under it (`c` the fee charge, `p` its
   * penalty, `b` its bill):
   *  - a fee still open, or paid with its penalty still owed (a receipt dated earlier may lower it), on a bill still
   *    owed;
   *  - a fee whose penalty the night itself lowered to nothing (`CANCELLED`), which a day taken off the holiday list
   *    may bring back: the rule is asked again, on a bill owed or PAID. Nothing else writes `CANCELLED` on a charge of
   *    a live bill (a cancelled bill is not judged, an explicit waiver is `WRITTEN_OFF`), so a cancelled penalty here
   *    is a recalculated zero, never a decision (review of 2026-12-10);
   *  - a fee paid in full with no penalty yet, whose receipts reach past art. 107's two months, on a bill owed or PAID
   *    (BF-87, decided 2026-12-08). The job missed the nights that would have raised it, and the history still says the
   *    fee was unpaid when a late month began. The rule decides from the receipts' dates; a fee paid in time gives 0
   *    and nothing is written. The bound is the due day plus two months, the earliest a deadline can fall, so a
   *    receipt on the deadline day itself is read and judged on time.
   * Neither ever reaches an old debt («ARR-») or a request's fee (`UNPENALISED_DIRECT_SOURCES`, BF-85): the exclusion
   * sits here, not beside each query, so BF-87's paid-fee path spares them too.
   */
  private chargeToJudge(): Prisma.Sql {
    return Prisma.sql`(
      NOT (c."kind"::text = 'DIRECT' AND COALESCE(c."line"->>'source', '') = ANY(${[...UNPENALISED_DIRECT_SOURCES]}::text[]))
      AND (
      ((c."status" = 'OPEN' OR (c."status" = 'PAID' AND p."status" IN ('OPEN', 'CANCELLED')))
        AND b."paymentStatus" IN ('UNPAID', 'OVERDUE'))
      OR (c."status" = 'PAID' AND (p."id" IS NULL OR p."status" = 'CANCELLED')
        AND b."paymentStatus" IN ('UNPAID', 'OVERDUE', 'PAID')
        AND EXISTS (
          -- A credit applied (0131) has no receipt and counts from the moment it was applied (decided 2026-12-09).
          SELECT 1
            FROM ${this.S}payment_allocations a
            LEFT JOIN ${this.S}payment_transactions r ON r."id" = a."paymentTransactionId"
           WHERE a."chargeId" = c."id"
             AND COALESCE(r."occurredAt", a."createdAt") >= b."dueDate" + interval '2 months'
        ))
      )
    )`;
  }

  /**
   * The bills holding a fee to judge (`chargeToJudge`) whose due day is at least 59 days back: art. 107's two months
   * are never fewer (31 January → 31 March, 31 December → 28 February; a holiday only moves it later), so no bill
   * past its deadline is missed. The exact deadline is the rule's. Read without a lock; each batch reads again under
   * one, by the same conditions.
   */
  private async billsPastDeadline(day: string): Promise<string[]> {
    const dueBefore = dueDayStart(addDaysToDay(day, -58));
    const rows = await this.db.$queryRaw<Array<{ billId: string }>>`
      SELECT DISTINCT c."billId"::text AS "billId"
        FROM ${this.S}fee_charges c
        JOIN ${this.S}citizen_payments b ON b."id" = c."billId"
        LEFT JOIN ${this.S}fee_types t ON t."id" = c."feeTypeId"
        LEFT JOIN ${this.S}fee_charges p ON p."penaltyOfChargeId" = c."id"
       WHERE c."kind"::text = ANY(${[...PENALISED_CHARGE_KINDS]}::text[])
         AND ${this.chargeToJudge()}
         AND COALESCE(t."lateFeeApplies", true)
         AND b."lateFeeApplies"
         AND b."dueDate" < ${dueBefore}
       ORDER BY 1
    `;
    return rows.map((row) => row.billId);
  }

  private async penaliseBatch(
    billIds: readonly string[],
    day: string,
    now: Date,
    holidays: PublicHolidays,
  ): Promise<{ raised: number; grown: number; lowered: number; billsChanged: number; billsSettled: number; billsReopened: number }> {
    const tx = this.db as Prisma.TransactionClient;
    // Every allocation and every change of a bill's amount takes the bill's row first.
    const locked = await this.ledger.lockInvoices(tx, [...billIds]);
    const statusOf = new Map(locked.map((bill) => [bill.id, bill.paymentStatus]));

    const candidates = await tx.$queryRaw<CandidateRow[]>`
      SELECT c."id"::text AS "id", c."kind"::text AS "kind", c."status"::text AS "status",
             c."amount"::text AS "amount", c."currency", c."billId"::text AS "billId",
             c."liableCitizenId"::text AS "liableCitizenId", c."feeTypeId"::text AS "feeTypeId",
             c."feeNoticeId"::text AS "feeNoticeId", c."periodKey",
             (COALESCE(t."lateFeeApplies", true) AND b."lateFeeApplies") AS "lateFeeApplies",
             b."latePenaltyPercent"::text AS "ratePercent",
             b."dueDate", c."line"->>'source' AS "source", b."invoiceNumber",
             p."id"::text AS "penaltyId", p."amount"::text AS "penaltyAmount", p."status"::text AS "penaltyStatus"
        FROM ${this.S}fee_charges c
        JOIN ${this.S}citizen_payments b ON b."id" = c."billId"
        LEFT JOIN ${this.S}fee_types t ON t."id" = c."feeTypeId"
        LEFT JOIN ${this.S}fee_charges p ON p."penaltyOfChargeId" = c."id"
       WHERE c."billId" = ANY(${[...billIds]}::uuid[])
         AND c."kind"::text = ANY(${[...PENALISED_CHARGE_KINDS]}::text[])
         AND ${this.chargeToJudge()}
       ORDER BY c."billId", c."id"
    `;
    if (candidates.length === 0) return { raised: 0, grown: 0, lowered: 0, billsChanged: 0, billsSettled: 0, billsReopened: 0 };

    /*
      The fees' allocations by their receipts' moments, and what has been paid toward each penalty. A credit's rows
      (0131: a credit applied, or the part of a lowered charge moved into one) have no receipt: they count from the
      moment they were written (decided 2026-12-09, docs/billing-release-plan.md §6). Before, the JOIN dropped them,
      and a fee paid partly by a credit was penalised on its whole amount.
    */
    const chargeIds = [...candidates.map((row) => row.id), ...candidates.flatMap((row) => (row.penaltyId ? [row.penaltyId] : []))];
    const allocations = await tx.$queryRaw<Array<{ chargeId: string; amount: string; at: Date }>>`
      SELECT a."chargeId"::text AS "chargeId", a."amount"::text AS "amount", COALESCE(t."occurredAt", a."createdAt") AS "at"
        FROM ${this.S}payment_allocations a
        LEFT JOIN ${this.S}payment_transactions t ON t."id" = a."paymentTransactionId"
       WHERE a."chargeId" = ANY(${chargeIds}::uuid[])
    `;
    const paymentsOf = new Map<string, ChargePayment[]>();
    for (const row of allocations) {
      const list = paymentsOf.get(row.chargeId) ?? [];
      list.push({ at: row.at, amount: Number(row.amount) });
      paymentsOf.set(row.chargeId, list);
    }

    const growth = new Map<string, number>();
    const entries: AuditEntryInput[] = [];
    let raised = 0;
    let grown = 0;
    let lowered = 0;
    for (const row of candidates) {
      // A penalty already paid or written off stands as it is. One this job lowered to nothing (`CANCELLED`) is judged
      // again: a holiday taken off the list can make it owed once more (BF-87).
      if (row.penaltyId && row.penaltyStatus !== 'OPEN' && row.penaltyStatus !== 'CANCELLED') continue;
      const restoring = row.penaltyStatus === 'CANCELLED';
      const verdict = latePenaltyOf(
        {
          kind: row.kind,
          status: row.status,
          lateFeeApplies: row.lateFeeApplies,
          ratePercent: Number(row.ratePercent),
          amount: Number(row.amount),
          currency: row.currency,
          dueDate: row.dueDate,
          source: row.source,
        },
        paymentsOf.get(row.id) ?? [],
        day,
        holidays,
      );
      if (!verdict.applies) continue;
      // A cancelled penalty keeps the figure it was raised at, but the bill does not carry it: it holds nothing.
      const held = row.penaltyAmount === null || restoring ? 0 : Number(row.penaltyAmount);
      if (cents(verdict.amount) === cents(held)) continue;
      const facts = {
        chargeId: row.id,
        billId: row.billId,
        invoiceNumber: row.invoiceNumber,
        citizenId: row.liableCitizenId,
        periodKey: row.periodKey,
        deadline: verdict.deadline,
        monthsLate: verdict.months.length,
        currency: row.currency,
        day,
      };

      if (cents(verdict.amount) < cents(held)) {
        // A receipt dated before a month already counted: lowered to the history's figure, never below what has
        // been paid toward the penalty, and cancelled once it is nothing.
        const penaltyId = row.penaltyId!;
        const paidToward = (paymentsOf.get(penaltyId) ?? []).reduce((sum, payment) => sum + cents(payment.amount), 0) / 100;
        const amount = Math.max(verdict.amount, paidToward);
        if (cents(amount) >= cents(held)) continue;
        const status = cents(amount) === 0 ? 'CANCELLED' : cents(amount) <= cents(paidToward) ? 'PAID' : 'OPEN';
        await tx.feeCharge.update({
          where: { id: penaltyId },
          // A cancelled penalty keeps the figure it was raised at, as `cancelChargesOfBills` leaves one.
          data: status === 'CANCELLED' ? { status } : { amount, status },
        });
        lowered += 1;
        addTo(growth, row.billId, amount - held);
        entries.push({
          actorId: null,
          actorType: 'SYSTEM',
          actorRole: null,
          action: 'FEE_LATE_PENALTY_LOWERED',
          entityType: 'FeeCharge',
          entityId: penaltyId,
          before: { amount: held, status: 'OPEN' },
          after: { ...facts, amount, status, paidToward },
        });
        continue;
      }

      let penaltyId = row.penaltyId;
      if (penaltyId) {
        // The same row, never a second one: `penaltyOfChargeId` is unique (0130).
        await tx.feeCharge.update({ where: { id: penaltyId }, data: restoring ? { amount: verdict.amount, status: 'OPEN' } : { amount: verdict.amount } });
        if (restoring) raised += 1;
        else grown += 1;
      } else {
        const created = await tx.feeCharge.create({
          data: {
            kind: 'LATE_PENALTY',
            feeTypeId: row.feeTypeId,
            feeNoticeId: row.feeNoticeId,
            periodKey: row.periodKey,
            liableCitizenId: row.liableCitizenId,
            amount: verdict.amount,
            currency: row.currency,
            billId: row.billId,
            penaltyOfChargeId: row.id,
            raisedAt: now,
          },
          select: { id: true },
        });
        penaltyId = created.id;
        raised += 1;
      }
      addTo(growth, row.billId, verdict.amount - held);
      entries.push({
        actorId: null,
        actorType: 'SYSTEM',
        actorRole: null,
        action: row.penaltyId && !restoring ? 'FEE_LATE_PENALTY_GROWN' : 'FEE_LATE_PENALTY_RAISED',
        entityType: 'FeeCharge',
        entityId: penaltyId,
        before: restoring ? { amount: held, status: 'CANCELLED' } : row.penaltyId ? { amount: held } : null,
        after: restoring ? { ...facts, amount: verdict.amount, status: 'OPEN', restored: true } : { ...facts, amount: verdict.amount },
      });
    }

    let billsSettled = 0;
    let billsReopened = 0;
    for (const [billId, delta] of growth) {
      if (delta === 0) continue;
      /*
        A PAID bill reaches here only through a fee paid in full while the job missed its nights, and only to grow
        (a bill with no penalty has none to lower). It reopens for the penalty, as a reversed receipt reopens one:
        UNPAID, no paidAt (BF-87).
      */
      const reopens = statusOf.get(billId) === 'PAID';
      if (reopens && delta < 0) throw new Error(`LatePenaltyService: PAID bill ${billId} would be lowered`);
      const changed = reopens
        ? await tx.$executeRaw`
            UPDATE ${this.S}citizen_payments
               SET "amount" = "amount" + ${delta}::numeric,
                   "paymentStatus" = 'UNPAID',
                   "paidAt" = NULL,
                   "updatedAt" = now()
             WHERE "id" = ${billId}::uuid
               AND "paymentStatus" = 'PAID'
          `
        : await tx.$executeRaw`
            UPDATE ${this.S}citizen_payments
               SET "amount" = "amount" + ${delta}::numeric,
                   "updatedAt" = now()
             WHERE "id" = ${billId}::uuid
               AND "paymentStatus" IN ('UNPAID', 'OVERDUE')
          `;
      if (changed !== 1) throw new Error(`LatePenaltyService: bill ${billId} passed the checks under its lock and was not changed`);
      if (reopens) {
        billsReopened += 1;
        for (const entry of entries) {
          if (entry.after?.billId === billId) entry.after.billReopened = true;
        }
      }
      if (delta < 0 && (await this.ledger.settleIfCovered(tx, billId))) {
        billsSettled += 1;
        for (const entry of entries) {
          if (entry.action === 'FEE_LATE_PENALTY_LOWERED' && entry.after?.billId === billId) entry.after.billSettled = true;
        }
      }
    }
    await this.auditTrail.recordManyInTransaction(entries);
    const billsChanged = [...growth.values()].filter((delta) => delta !== 0).length;
    return { raised, grown, lowered, billsChanged, billsSettled, billsReopened };
  }
}

/** Money in whole cents, so figures held as `NUMERIC` text and figures computed compare exactly. */
function cents(value: number): number {
  return Math.round(value * 100);
}

/** Adds a bill's change, kept to the cent. */
function addTo(growth: Map<string, number>, billId: string, delta: number): void {
  growth.set(billId, (cents(growth.get(billId) ?? 0) + cents(delta)) / 100);
}
