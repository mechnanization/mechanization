/**
 * When a notice being issued duplicates one already active (finding F11 of the
 * 2026-11-14 billing audit). The rule is `feeNoticeDuplicateSchema`'s in
 * shared-schemas; these are its pure parts, and `FeeNoticesService.duplicateNotices`
 * reads the register with them.
 *
 * The retry key protects one press of «إصدار». Two issuers, or one issuer in
 * two tabs, carry two keys, create two notices and raise two full sets of
 * bills. Nothing compares one notice with another, so this does: the same
 * basis, the same people, the same period. It is a warning the clerk confirms,
 * not a refusal: two fees can share a basis and a target (a cleaning fee and
 * a lighting fee, both flat, to everyone).
 */

import { placesOverlap, type Place } from './place-targets';
import { basesOfTypeTargets, isUnitTypeId, NO_UNIT_TYPES, type UnitTypeTargets } from './unit-type-targets';

/** Who a notice reaches, as far as telling two notices apart needs. */
export interface NoticeTarget {
  targetType: string;
  targetCitizenId?: string | null;
  /**
   * Under BUILDING_CATEGORY, every category it names (`targetCategory` or the scope's list), and, since BF-24, the unit
   * types it names by id, in the same list (a uuid is never a category value).
   */
  categories?: readonly string[];
  /** Under INDIVIDUAL_CITIZEN, the units that person is charged for (BF-25); absent is everything they hold. */
  unitIds?: readonly string[];
  /**
   * Under BUILDING_CATEGORY, the parcels of its sectors and pasted list (BF-26); absent is everywhere. Two notices on
   * different streets charge different units, so they are not the same thing issued twice.
   */
  places?: Place;
}

/**
 * Whether two notices reach the same people. Of one target type only: a
 * notice to everyone and one to a category overlap, but the clerk who issues
 * both has chosen two different things, and the check is for the same thing
 * issued twice. Under BUILDING_CATEGORY one category in common is enough,
 * because its holders are billed by both.
 */
export function sameTarget(a: NoticeTarget, b: NoticeTarget, types: UnitTypeTargets = NO_UNIT_TYPES): boolean {
  if (a.targetType !== b.targetType) return false;
  switch (a.targetType) {
    case 'INDIVIDUAL_CITIZEN':
      /*
        The same person, and (BF-25) units and kinds in common: a notice on his shops and one on his two chosen flats charge
        different units, so they are not the same thing issued twice. A notice that narrows nothing reaches all he holds.
      */
      return (
        Boolean(a.targetCitizenId) &&
        a.targetCitizenId?.toLowerCase() === b.targetCitizenId?.toLowerCase() &&
        shareUnits(a.unitIds, b.unitIds) &&
        (!a.categories?.length || !b.categories?.length || sameCategories(a.categories, b.categories, types))
      );
    case 'BUILDING_CATEGORY':
      // A place alone names no category: it reaches every kind of unit, so it overlaps any category list (BF-26).
      return (
        (!a.categories?.length || !b.categories?.length || sameCategories(a.categories, b.categories, types)) &&
        placesOverlap(a.places, b.places)
      );
    default:
      return true;
  }
}

/** Whether two notices to one person choose a unit in common; one that chose none reaches every unit he holds (BF-25). */
function shareUnits(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (!a?.length || !b?.length) return true;
  const left = new Set(a.map((id) => id.toLowerCase()));
  return b.some((id) => left.has(id.toLowerCase()));
}

/**
 * Whether two lists of categories and unit types reach a unit in common (BF-24). The same target in both is one. A unit type
 * and a **base** category overlap when the base is the type's: an old notice on «مكاتب» reaches every unit whose type is on
 * the base OFFICE, a mosque among them, so a notice on «مسجد» duplicates it. Two types on one base do not: each means
 * exactly its own units.
 */
function sameCategories(a: readonly string[], b: readonly string[], types: UnitTypeTargets): boolean {
  const lower = (list: readonly string[]) => list.map((target) => (isUnitTypeId(target) ? target.toLowerCase() : target));
  const left = lower(a);
  const right = lower(b);
  if (left.some((target) => right.includes(target))) return true;
  const named = (list: readonly string[]) => new Set(list.filter((target) => !isUnitTypeId(target)));
  const reachedByA = basesOfTypeTargets(left, types);
  const reachedByB = basesOfTypeTargets(right, types);
  const bases = (reached: Set<string>, other: Set<string>) => [...reached].some((base) => other.has(base));
  return bases(reachedByA, named(right)) || bases(reachedByB, named(left));
}

/**
 * A one-off notice's period, for this comparison: the month it is due in.
 *
 * Its bills all carry the period `ONCE`, so by period key every two one-off
 * notices with the same basis and target would duplicate each other for as
 * long as the first stays active — a fee raised in March would warn against
 * every one raised after it. The month is what two presses of the same notice
 * share.
 */
export function sameMonth(a: Date, b: Date): boolean {
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth();
}

/** The duplicates the request has not confirmed, by id, in any case. */
export function unconfirmed<T extends { id: string }>(duplicates: readonly T[], acknowledged?: readonly string[]): T[] {
  const confirmed = new Set((acknowledged ?? []).map((id) => id.toLowerCase()));
  return duplicates.filter((duplicate) => !confirmed.has(duplicate.id.toLowerCase()));
}
