import type { BillChargeLine, FeeChargeKindValue, FeeChargeStatusValue } from '@mechanization/shared-schemas';
import type { Prisma } from '../../../generated/tenant-client';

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
      allocations: { select: { amount: true } },
    },
    orderBy: [{ periodKey: 'asc' }, { raisedAt: 'asc' }, { id: 'asc' }],
  },
} as const satisfies Prisma.CitizenPaymentSelect;

type ChargeRow = Prisma.CitizenPaymentGetPayload<{ select: typeof BILL_CHARGES_SELECT }>['charges'][number];

interface LineLike {
  propertyNumber?: unknown;
  unitCode?: unknown;
  units?: unknown;
}

const text = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);
const asLine = (value: unknown): LineLike | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as LineLike) : null;

/** Money in cents and back, so a charge's parts never drift by a piastre. */
const cents = (value: unknown): number => Math.round(Number(value) * 100);

/** One charge as a bill line: its unit (or a person-level charge's units), part, and what is paid and owed. */
function billChargeLine(charge: ChargeRow): BillChargeLine {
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
    amount: amount / 100,
    paid: paid / 100,
    owed: charge.status === 'OPEN' ? Math.max(amount - paid, 0) / 100 : 0,
  };
}

/**
 * A bill's lines. A penalty takes its charge's unit when it has none of its own, so the
 * line reads «غرامة تأخير — 0101» rather than a line with no place.
 */
export function billChargeLines(row: { charges?: readonly ChargeRow[] }): BillChargeLine[] {
  const lines = (row.charges ?? []).map(billChargeLine);
  const byId = new Map(lines.map((line) => [line.chargeId, line]));
  return lines.map((line) => {
    const of = line.penaltyOfChargeId ? byId.get(line.penaltyOfChargeId) : undefined;
    return of && !line.unitCode && !line.propertyNumber && line.units.length === 0
      ? { ...line, unitCode: of.unitCode, propertyNumber: of.propertyNumber, units: of.units }
      : line;
  });
}
