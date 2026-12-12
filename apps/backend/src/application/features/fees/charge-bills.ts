import { unitLevels, type FeeAssessment, type FeeBasis, type FeeUnassessableReason } from '@mechanization/shared-schemas';
import type { UnassessableUnit } from './tiered-area';
import type { ChargePlan, PersonNotes, PlannedCharge } from './charge-plan';

/**
 * From the planner's charges to the bills a person is handed (BF-12;
 * docs/billing-charges-plan.md §2.3). Pure.
 *
 * One bill per person, notice and period groups their charges: its `amount` is
 * their sum, and its `assessment` is the breakdown the readers of today's bill
 * still read (BF-15 retires them) — the lines are the charges' lines, and the
 * counts are what the planner left out of that person's own holdings. A person
 * whose charges come to 0 gets no bill and no charge: an invoice for nothing is
 * a letter, not a bill (as `planNotice` always skipped it).
 */
export interface PlannedBill {
  citizenId: string;
  amount: number;
  /** Null under FLAT, which needs no explanation beyond its amount. */
  assessment: FeeAssessment | null;
  charges: PlannedCharge[];
  /** What the planner left out of this person's holdings, for rebuilding the breakdown after a charge is dropped. */
  notes?: PersonNotes;
}

export function billsFromCharges(plan: ChargePlan, notice: { amount: number; basis: FeeBasis }): PlannedBill[] {
  const byPerson = new Map<string, PlannedCharge[]>();
  for (const charge of plan.charges) {
    byPerson.set(charge.liableCitizenId, [...(byPerson.get(charge.liableCitizenId) ?? []), charge]);
  }
  const bills: PlannedBill[] = [];
  for (const [citizenId, charges] of byPerson) {
    const amount = charges.reduce((sum, charge) => sum + charge.amount, 0);
    if (amount <= 0) continue;
    bills.push({
      citizenId,
      amount,
      assessment: notice.basis === 'FLAT' ? null : assessmentOf(charges, plan.people.get(citizenId), notice),
      charges,
      notes: plan.people.get(citizenId),
    });
  }
  return bills;
}

/** The stored breakdown of one person's charges, in today's shape (`feeAssessmentSchema`). */
export function assessmentOf(
  charges: readonly PlannedCharge[],
  notes: PersonNotes | undefined,
  notice: { amount: number; basis: FeeBasis },
): FeeAssessment {
  const units = charges.filter((charge) => charge.line !== null);
  const fraction = (charge: PlannedCharge) => charge.part.numerator / charge.part.denominator;
  const chargedUnits = units.reduce((sum, charge) => sum + (charge.line!.levelFactor ?? 1) * fraction(charge), 0);
  const totalArea = units.reduce((sum, charge) => sum + (charge.line!.unitArea ?? 0) * fraction(charge), 0);
  const count = (key: keyof PersonNotes) => notes?.[key] ?? 0;
  const atLeastOne = (key: keyof PersonNotes) => (count(key) > 0 ? count(key) : undefined);
  return {
    basis: notice.basis,
    rate: notice.amount,
    unitCount: units.length,
    totalArea: notice.basis === 'PER_AREA' ? round2(totalArea) : 0,
    excludedUnitCount: count('notBorne'),
    heldUnitCount: count('underReview'),
    uninhabitableUnitCount: count('uninhabitable'),
    sharedUnitCount: units.filter((charge) => fraction(charge) < 1).length,
    coOwnerPaidUnitCount: count('coOwnerPaid'),
    exemptUnitCount: count('exempt'),
    outOfScopeUnitCount: count('outOfScope'),
    ...(notice.basis === 'PER_UNIT' && Math.abs(chargedUnits - units.length) > 1e-9
      ? { chargedUnits: round2(chargedUnits) }
      : {}),
    ...(atLeastOne('outsideTable') ? { outsideTableUnitCount: atLeastOne('outsideTable') } : {}),
    ...(atLeastOne('alreadyCharged') ? { billedElsewhereUnitCount: atLeastOne('alreadyCharged') } : {}),
    ...(atLeastOne('conflicting') ? { sharedConflictUnitCount: atLeastOne('conflicting') } : {}),
    lines: units.map((charge) => charge.line!),
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** «تعذّر احتساب رسمهم»: the sentence each refusal has always carried, naming the unit. */
export function refusalReason(code: FeeUnassessableReason, unit: UnassessableUnit | undefined): string {
  const property = unit?.propertyNumber ?? '—';
  const where = `${unit?.unitCode ? `وحدة ${unit.unitCode}` : 'وحدة'} على العقار ${property}`;
  switch (code) {
    case 'UNSURVEYED':
      return `مبنى على العقار ${property} لم تُجرد وحداته بعد`;
    case 'NO_AREA':
      // Named by its code when it has one, as the bracket path always named it; the PER_AREA path had none to give.
      return `${where} بلا مساحة مسجّلة`;
    case 'NO_BRACKET': {
      const levels = unit ? unitLevels(unit) : 1;
      return `${where} لا تقع في أي فئة من جدول الفئات لنوعها${levels > 1 ? ` وعدد طوابقها (${levels})` : ''}`;
    }
    case 'SHARES_MISSING':
      return `وحدة ${unit?.unitCode ?? ''} على العقار ${property} يتوزّع رسمها «حسب الأسهم» وأسهم أحد مالكيها غير مسجّلة`;
    case 'NO_LEVEL_FACTOR':
      return `وحدة ${unit?.unitCode ?? ''} على العقار ${property} من ${unit ? unitLevels(unit) : 1} طوابق، ولا يوجد في الإعدادات معامل سقوف لهذا العدد`;
    default:
      return where;
  }
}

/**
 * The supplementary charge's months (D7, S10; art. 11): an occupancy that began
 * inside the period is charged for the months left, the month it began counted
 * whole. `null` when the period has no months to count (a one-off notice) or
 * the day is not inside it.
 */
export function monthsLeftInPeriod(
  periodKey: string,
  began: string,
): { months: number; ofMonths: number } | null {
  const [year, month] = began.split('-').map(Number) as [number, number];
  const annual = /^(\d{4})$/.exec(periodKey);
  if (annual) return Number(annual[1]) === year ? { months: 12 - month + 1, ofMonths: 12 } : null;
  const half = /^(\d{4})-H([12])$/.exec(periodKey);
  if (half) {
    const first = half[2] === '1' ? 1 : 7;
    if (Number(half[1]) !== year || month < first || month > first + 5) return null;
    return { months: first + 6 - month, ofMonths: 6 };
  }
  const monthly = /^(\d{4})-(\d{2})$/.exec(periodKey);
  if (monthly) return Number(monthly[1]) === year && Number(monthly[2]) === month ? { months: 1, ofMonths: 1 } : null;
  return null;
}
