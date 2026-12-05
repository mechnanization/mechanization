import { parcelNumberKey } from '../../../domain/interfaces/parcel-repository.interface';

/**
 * «المكان» as a target of a notice (BF-26, D12; Law 60/1988 art. 78: the pavement and sewer fee falls on the properties a
 * new work serves, a street or a sector, not a kind of unit).
 *
 * A notice names sectors (`Zone.parcelNumbers`) and/or a pasted list of أرقام عقارات. Both reduce to one set of parcels, the
 * **place**, and a unit is in it when its parcel is. A unit's parcel is its building's رقم العقار, and a card-only unit's the
 * card's. The place **intersects** the categories, types and states (a union within each, an intersection between them):
 * «محل» in this sector.
 *
 * رقم العقار is compared in its key form, trimmed and in Latin digits (`parcelNumberKey`, docs/gotchas.md): cards filed
 * before 2026-10-14 and the cadastre's own labels keep what was typed. Pure; the caller reads the sectors (`resolvePlace`).
 */
export type Place = ReadonlySet<string>;

/** A parcel as places compare it, or null for none. */
export function placeKey(parcel: string | null | undefined): string | null {
  if (parcel === null || parcel === undefined) return null;
  const key = parcelNumberKey(parcel);
  return key === '' ? null : key;
}

/** Whether a parcel is in the place; every parcel when the notice names none. */
export function inPlace(place: Place | undefined, parcel: string | null | undefined): boolean {
  if (!place) return true;
  const key = placeKey(parcel);
  return key !== null && place.has(key);
}

/** The place the parcels make: sectors' lists and pasted numbers, folded. */
export function placeOf(...lists: ReadonlyArray<readonly string[] | undefined>): Place {
  const place = new Set<string>();
  for (const list of lists) {
    for (const parcel of list ?? []) {
      const key = placeKey(parcel);
      if (key !== null) place.add(key);
    }
  }
  return place;
}

/** Whether two places share a parcel; a notice with no place reaches every one, so shares with anything. */
export function placesOverlap(a: Place | undefined, b: Place | undefined): boolean {
  if (!a || !b) return true;
  for (const key of a) if (b.has(key)) return true;
  return false;
}

const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const PERSIAN = '۰۱۲۳۴۵۶۷۸۹';

/**
 * Every spelling a stored رقم العقار may have for a place's parcels, for the database's own filters: Latin, Arabic-Indic and
 * Persian digits. A superset query, so the planner's exact test (`inPlace`) makes the call.
 */
export function parcelSpellings(place: Place): string[] {
  const out = new Set<string>();
  for (const key of place) {
    out.add(key);
    out.add(key.replace(/[0-9]/g, (digit) => ARABIC_INDIC[Number(digit)]!));
    out.add(key.replace(/[0-9]/g, (digit) => PERSIAN[Number(digit)]!));
  }
  return [...out];
}
