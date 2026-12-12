/*
  When two structures on one parcel may be one building recorded twice.

  Read by the server's guard (creation and «تصحيح رقم العقار»), the building
  editor's prompt and «ملاحظات الجودة», so the three cannot disagree. The measure
  is here too: a browser and a server using different earth radii would disagree
  at the limit, and a refused save would then show nothing to answer.
*/

/**
 * The limit, in whole metres (decided 2026-12-12; before it, the guard asked about
 * every structure on the parcel). Parcel 56's duplicates stood 3.6–5.9 m apart and
 * parcel 45's real neighbours 2–7 m, so no figure separates the two: a duplicate
 * entered farther apart than this is not asked about.
 */
export const SAME_BUILDING_METRES = 5;

/** Great-circle distance between two pins. */
export function metresBetween(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const EARTH_RADIUS_M = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

  const deltaLat = toRadians(b.latitude - a.latitude);
  const deltaLng = toRadians(b.longitude - a.longitude);
  const latA = toRadians(a.latitude);
  const latB = toRadians(b.latitude);

  const h =
    Math.sin(deltaLat / 2) ** 2 + Math.cos(latA) * Math.cos(latB) * Math.sin(deltaLng / 2) ** 2;

  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Whether a structure this far away has to be asked about. `null` means one of the
 * two has no pin: nothing says they are apart, so it is asked about.
 */
export function mayBeSameBuilding(metres: number | null): boolean {
  return metres === null || Math.round(metres) <= SAME_BUILDING_METRES;
}
