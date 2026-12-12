import type { BillChargeLine, FeeChargeKindValue, FeeChargeStatusValue } from '@mechanization/shared-schemas';
import { municipalToday } from '@mechanization/shared-schemas';
import type { Prisma, PrismaClient } from '../../../generated/tenant-client';
import { latePenaltyOf, type PublicHolidays } from './late-penalty';

/**
 * The municipality's public holidays (0132), `YYYY-MM-DD`, as `latePenaltyOf` reads them: the nightly job and every
 * reader of a bill's lines take the same list, so the deadline a screen shows is the one the job charged by. A short
 * list, read whole.
 */
export async function readPublicHolidays(db: Pick<PrismaClient, 'publicHoliday'>): Promise<PublicHolidays> {
  const rows = await db.publicHoliday.findMany({ select: { day: true } });
  return new Set(rows.map((row) => row.day.toISOString().slice(0, 10)));
}

/**
 * A bill's charges (0129) as every reader of a bill shows them (BF-14): one line per
 * unit, period and part, each with what was paid on it. Spread into a
 * `citizenPayment` select beside the bill's own fields, then read with `billChargeLines`.
 *
 * Ordered as they were raised, period first. A bill with no charges — raised before
 * 0129, an «ARR-» bill, a request's fee — reads `[]`, and its `assessment` still explains it.
 */
export const BILL_CHARGES_SELECT = {
  charges: {
    select: {
      id: true,
      kind: true,
      status: true,
      periodKey: true,
      line: true,
      partNumerator: true,
      partDenominator: true,
      penaltyOfChargeId: true,
      amount: true,
      currency: true,
      // What a penalty reads of the charge it penalises: its bill's due day, switch and rate (0134), its type's switch (BF-44).
      bill: { select: { dueDate: true, lateFeeApplies: true, latePenaltyPercent: true } },
      feeType: { select: { lateFeeApplies: true } },
      // A credit's rows (0131) have no receipt and count from `createdAt`, as the job reads them.
      allocations: { select: { amount: true, createdAt: true, paymentTransaction: { select: { occurredAt: true } } } },
    },
    orderBy: [{ periodKey: 'asc' }, { raisedAt: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.CitizenPaymentSelect;

type ChargeRow = Prisma.CitizenPaymentGetPayload<{ select: typeof BILL_CHARGES_SELECT }>['charges'][number];

interface LineLike {
  source?: unknown;
  propertyNumber?: unknown;
  unitCode?: unknown;
  units?: unknown;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const asLine = (value: unknown): LineLike | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as LineLike) : null;

/** Money in cents and back, so a charge's parts never drift by a piastre. */
const cents = (value: unknown): number => Math.round(Number(value) * 100);

/**
 * How a late penalty was reached, by the rule the nightly job runs (`latePenaltyOf`) on the charge it
 * penalises and that charge's receipts by their own moments. A month with nothing unpaid at its start
 * added nothing, so it is not counted. Null when the penalised charge is not on this bill's lines or
 * art. 109 does not reach it.
 */
function penaltyReading(parent: ChargeRow | undefined, now: Date, holidays: PublicHolidays): BillChargeLine['penalty'] {
  if (!parent) return null;
  // Every live allocation, as the job reads them: a receipt at its moment, a credit's row (0131) when it was written.
  const payments = parent.allocations.map((allocation) => ({
    at: allocation.paymentTransaction?.occurredAt ?? allocation.createdAt,
    amount: Number(allocation.amount),
  }));
  const verdict = latePenaltyOf(
    {
      kind: parent.kind,
      status: parent.status,
      lateFeeApplies: (parent.feeType?.lateFeeApplies ?? true) && parent.bill.lateFeeApplies,
      ratePercent: Number(parent.bill.latePenaltyPercent),
      amount: Number(parent.amount),
      currency: parent.currency,
      dueDate: parent.bill.dueDate,
      // An old debt's or a request's DIRECT charge takes none (BF-85), as the job judges it.
      source: text(asLine(parent.line)?.source),
    },
    payments,
    municipalToday(now),
    holidays,
  );
  if (!verdict.applies) return null;
  const unpaidNow = cents(parent.amount) - payments.reduce((sum, payment) => sum + cents(payment.amount), 0);
  return {
    months: verdict.months.filter((month) => month.unpaid > 0).length,
    ratePercent: Number(parent.bill.latePenaltyPercent),
    deadline: verdict.deadline,
    frozen: parent.status !== 'OPEN' || unpaidNow <= 0,
  };
}

/** One charge as a bill line: its unit (or a person-level charge's units), part, and what is paid and owed. */
function billChargeLine(charge: ChargeRow, penalty: BillChargeLine['penalty']): BillChargeLine {
  const line = asLine(charge.line);
  const units = Array.isArray(line?.units)
    ? line.units.map(asLine).map((unit) => ({ propertyNumber: text(unit?.propertyNumber), unitCode: text(unit?.unitCode) }))
    : [];
  const amount = cents(charge.amount);
  const paid = charge.allocations.reduce((sum, allocation) => sum + cents(allocation.amount), 0);
  return {
    chargeId: charge.id,
    kind: charge.kind as FeeChargeKindValue,
    status: charge.status as FeeChargeStatusValue,
    periodKey: charge.periodKey,
    unitCode: Array.isArray(line?.units) ? null : text(line?.unitCode),
    propertyNumber: Array.isArray(line?.units) ? null : text(line?.propertyNumber),
    units,
    part: { numerator: charge.partNumerator, denominator: charge.partDenominator },
    penaltyOfChargeId: charge.penaltyOfChargeId,
    penalty,
    amount: amount / 100,
    paid: paid / 100,
    owed: charge.status === 'OPEN' ? Math.max(amount - paid, 0) / 100 : 0,
  };
}

/**
 * A bill's lines. A penalty takes its charge's unit when it has none of its own, so the
 * line reads «غرامة تأخير — 0101» rather than a line with no place. `holidays` (`readPublicHolidays`) moves a
 * penalty's deadline as the job moves it; without them, weekends only.
 */
export function billChargeLines(
  row: { charges?: readonly ChargeRow[] },
  now: Date = new Date(),
  holidays: PublicHolidays = new Set(),
): BillChargeLine[] {
  const charges = row.charges ?? [];
  const chargeById = new Map(charges.map((charge) => [charge.id, charge]));
  const lines = charges.map((charge) =>
    billChargeLine(charge, charge.penaltyOfChargeId ? penaltyReading(chargeById.get(charge.penaltyOfChargeId), now, holidays) : null),
  );
  const byId = new Map(lines.map((line) => [line.chargeId, line]));
  return lines.map((line) => {
    const of = line.penaltyOfChargeId ? byId.get(line.penaltyOfChargeId) : undefined;
    return of && !line.unitCode && !line.propertyNumber && line.units.length === 0
      ? { ...line, unitCode: of.unitCode, propertyNumber: of.propertyNumber, units: of.units }
      : line;
  });
}
