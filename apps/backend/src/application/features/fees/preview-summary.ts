import {
  FEE_PAYER_ROLE_KIND,
  UNOCCUPIED_UNIT_STATUS,
  normalizeArabic,
  type FeeNotBilledReason,
  type FeePayerRoleKind,
  type FeePreviewBreakdownRow,
  type FeePreviewChargeRow,
  type FeePreviewPayerRow,
  type FeePreviewPayersPage,
} from '@mechanization/shared-schemas';
import type { PlannedBill } from './charge-bills';
import type { ChargePlan, PersonNotes, PlannedCharge } from './charge-plan';

/**
 * The preview's second contract (BF-33; docs/billing-charges-plan.md): who a notice reaches, who it bills and why
 * not the rest, the money grouped four ways, a page of the payers and one payer's charges unit by unit. Pure: every
 * figure is read from the plan the issue writes (`planNotice`), so the preview and the issue cannot disagree.
 */

/** The role a charge falls on, told as the preview tells it: an owner of an empty unit is its own group. */
export function roleKindOf(charge: Pick<PlannedCharge, 'role' | 'state'>): FeePayerRoleKind | null {
  if (!charge.role) return null;
  if (charge.role === 'owner' && charge.state && (UNOCCUPIED_UNIT_STATUS as readonly string[]).includes(charge.state)) {
    return 'ownerOfEmpty';
  }
  return charge.role;
}

/** The reasons a person is left unbilled, in the order the first that applies is chosen. */
const REASON_ORDER: Array<[FeeNotBilledReason, (notes: PersonNotes) => boolean]> = [
  ['ALREADY_CHARGED', (notes) => notes.alreadyCharged > 0],
  ['CO_OWNER_PAID', (notes) => notes.coOwnerPaid > 0],
  ['EXEMPT', (notes) => notes.exempt > 0 || notes.uninhabitable > 0],
  ['UNDER_REVIEW', (notes) => notes.underReview > 0],
  ['OUT_OF_SCOPE', (notes) => notes.outOfScope > 0],
  ['NOT_BORNE', (notes) => notes.notBorne > 0],
  ['OUTSIDE_TABLE', (notes) => notes.outsideTable > 0],
  ['CONFLICT', (notes) => notes.conflicting > 0],
];

/** Why one reached person is billed nothing. `UNASSESSABLE` first: their record stopped the issue before any rule. */
function notBilledReason(
  citizenId: string,
  plan: Pick<ChargePlan, 'people' | 'refusals'>,
): FeeNotBilledReason {
  if (plan.refusals.some((refusal) => refusal.citizenId === citizenId)) return 'UNASSESSABLE';
  const notes = plan.people.get(citizenId);
  if (!notes) return 'NOTHING_HELD';
  return REASON_ORDER.find(([, applies]) => applies(notes))?.[0] ?? 'NOTHING_HELD';
}

/** A person every one of whose unit charges is a part of a unit shared with someone else. */
function onlyAsCoOwner(charges: readonly PlannedCharge[]): boolean {
  const unitCharges = charges.filter((charge) => charge.unitKey !== null);
  return unitCharges.length > 0 && unitCharges.every((charge) => charge.part.numerator < charge.part.denominator);
}

export function summarisePeople(
  reached: readonly string[],
  bills: readonly PlannedBill[],
  plan: Pick<ChargePlan, 'people' | 'refusals'>,
) {
  const billed = new Set(bills.map((bill) => bill.citizenId));
  const reasons = new Map<FeeNotBilledReason, number>();
  let notBilled = 0;
  for (const citizenId of reached) {
    if (billed.has(citizenId)) continue;
    notBilled += 1;
    const reason = notBilledReason(citizenId, plan);
    reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
  }
  return {
    reached: reached.length,
    charged: bills.length,
    notBilled,
    onlyAsCoOwner: bills.filter((bill) => onlyAsCoOwner(bill.charges)).length,
    notBilledByReason: [...reasons]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
  };
}

/** The charges grouped by one key, each unit once under it, largest first. A null key is «غير محدد». */
function groupBy(
  charges: readonly PlannedCharge[],
  keyOf: (charge: PlannedCharge) => string | null,
): FeePreviewBreakdownRow[] {
  const groups = new Map<string | null, { units: Set<string>; amount: number }>();
  for (const charge of charges) {
    if (charge.unitKey === null) continue;
    const key = keyOf(charge);
    const group = groups.get(key) ?? { units: new Set<string>(), amount: 0 };
    group.units.add(charge.unitKey);
    group.amount += charge.amount;
    groups.set(key, group);
  }
  return [...groups]
    .map(([key, group]) => ({ key, units: group.units.size, amount: group.amount }))
    .sort((a, b) => b.amount - a.amount || String(a.key).localeCompare(String(b.key)));
}

/** Where the money goes, four ways. Empty under FLAT: a person's charge has no unit to group. */
export function summariseBreakdowns(bills: readonly PlannedBill[]) {
  const charges = bills.flatMap((bill) => bill.charges);
  return {
    byRole: groupBy(charges, roleKindOf),
    byUnitType: groupBy(charges, (charge) => charge.line?.unitType ?? null),
    byPropertyKind: groupBy(charges, (charge) => charge.line?.propertyType ?? null),
    byState: groupBy(charges, (charge) => charge.state ?? null),
  };
}

const ROLE_ORDER = new Map<FeePayerRoleKind, number>(FEE_PAYER_ROLE_KIND.map((kind, index) => [kind, index]));

/** One person the notice would bill. */
function payerRow(bill: PlannedBill, names: ReadonlyMap<string, string>): FeePreviewPayerRow {
  const units = new Set<string>();
  const roles = new Set<FeePayerRoleKind>();
  for (const charge of bill.charges) {
    if (charge.unitKey !== null) units.add(charge.unitKey);
    const role = roleKindOf(charge);
    if (role) roles.add(role);
  }
  return {
    citizenId: bill.citizenId,
    name: names.get(bill.citizenId) ?? '',
    units: units.size,
    amount: bill.amount,
    roles: [...roles].sort((a, b) => ROLE_ORDER.get(a)! - ROLE_ORDER.get(b)!),
  };
}

/** The fold a search compares under: Arabic spellings together, case ignored. */
const fold = (text: string) => normalizeArabic(text).toLowerCase();

/** A page of the payers, searchable by name, the largest bill first. `total` counts the search's matches. */
export function payersPage(
  bills: readonly PlannedBill[],
  names: ReadonlyMap<string, string>,
  query: { search?: string; limit: number; offset: number },
): FeePreviewPayersPage {
  const needle = query.search ? fold(query.search) : '';
  const rows = bills
    .map((bill) => payerRow(bill, names))
    .filter((row) => !needle || fold(row.name).includes(needle))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'ar') || a.citizenId.localeCompare(b.citizenId));
  return { items: rows.slice(query.offset, query.offset + query.limit), total: rows.length };
}

/** One person's charges, unit by unit, as the bill would carry them. None when the notice would not bill them. */
export function payerCharges(bills: readonly PlannedBill[], citizenId: string): FeePreviewChargeRow[] {
  const bill = bills.find((candidate) => candidate.citizenId === citizenId);
  if (!bill) return [];
  return bill.charges
    .map((charge) => ({
      unitCode: charge.line?.unitCode ?? null,
      propertyNumber: charge.line?.propertyNumber ?? null,
      propertyType: charge.line?.propertyType ?? null,
      unitType: charge.line?.unitType ?? null,
      area: charge.line?.unitArea ?? null,
      bracketCode: charge.line?.bracketCode ?? null,
      bracketLabel: charge.line?.bracketLabel ?? null,
      part: charge.part,
      amount: charge.amount,
      role: roleKindOf(charge),
      state: charge.state ?? null,
    }))
    .sort(
      (a, b) =>
        (a.propertyNumber ?? '').localeCompare(b.propertyNumber ?? '', 'en', { numeric: true }) ||
        (a.unitCode ?? '').localeCompare(b.unitCode ?? '', 'en', { numeric: true }),
    );
}
