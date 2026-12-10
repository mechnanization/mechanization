import type { FeatureCollection } from 'geojson';
import { fetchCadastreAsset, peekCadastreAsset } from './cadastre-assets';
import { geometryBounds } from './map-geometry';

/** `[west, south, east, north]`, the shape `map.fitBounds` takes. */
export type FrameBounds = [number, number, number, number];

/**
 * Where a map looks before it knows which municipality it is in: البازورية.
 *
 * Defined here once. Three maps used to carry their own copy, so a tenant whose
 * data had not arrived was shown a town that is not theirs. Every map still
 * starts here (the camera has to be somewhere when it is built) and then jumps
 * to `municipalityFrame` once that is known.
 */
export const FALLBACK_CENTRE: [number, number] = [35.2654, 33.2539];

export interface MunicipalityFrame {
  centre: [number, number];
  /** What to fit the camera to, or null when the frame is only the fallback point. */
  bounds: FrameBounds | null;
}

/** The union of every feature's bounds, or null for a file with none (or one with nonsense coordinates). */
export function collectionBounds(collection: FeatureCollection | null | undefined): FrameBounds | null {
  if (!collection || !Array.isArray(collection.features)) return null;

  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const feature of collection.features) {
    const box = geometryBounds(feature?.geometry);
    if (!box) continue;
    if (box[0] < west) west = box[0];
    if (box[1] < south) south = box[1];
    if (box[2] > east) east = box[2];
    if (box[3] > north) north = box[3];
  }

  if (!Number.isFinite(west)) return null;
  // A file in another projection reads as numbers, not as a place on this earth: not a frame.
  if (west < -180 || east > 180 || south < -90 || north > 90) return null;
  return [west, south, east, north];
}

const centreOf = ([west, south, east, north]: FrameBounds): [number, number] => [
  (west + east) / 2,
  (south + north) / 2,
];

const frames = new Map<string, Promise<MunicipalityFrame>>();

async function resolveFrame(tenant: string, token: string | null | undefined): Promise<{ frame: MunicipalityFrame; found: boolean }> {
  // Never rejects: `fetchCadastreAsset` answers null for a missing, refused or unreadable file.
  const boundary = collectionBounds(await fetchCadastreAsset(tenant, token, 'city-boundary.geojson'));
  if (boundary) return { frame: { centre: centreOf(boundary), bounds: boundary }, found: true };

  // The page may already be downloading this one for the map's own layer; share that rather than ask twice.
  const cadastre = collectionBounds(await peekCadastreAsset(tenant, token, 'cadastre.geojson'));
  if (cadastre) return { frame: { centre: centreOf(cadastre), bounds: cadastre }, found: true };

  return { frame: { centre: FALLBACK_CENTRE, bounds: null }, found: false };
}

/**
 * The area a municipality's map should open on: the bbox of its city boundary,
 * else the bounds of its cadastre, else `FALLBACK_CENTRE` with no bounds.
 *
 * A file that is missing, refused or malformed falls through to the next, with
 * no error shown: a map that opens on the wrong town is still a map. Kept per
 * tenant, so the three maps (and a second visit) read each file once. A fallback
 * is kept only once there was a token to ask the API with; without one the
 * answer may be only "not yet", and the next call asks again.
 */
export function municipalityFrame(tenant: string, token: string | null | undefined): Promise<MunicipalityFrame> {
  const held = frames.get(tenant);
  if (held) return held;

  const request = resolveFrame(tenant, token).then(({ frame, found }) => {
    if (!found && !token && frames.get(tenant) === request) frames.delete(tenant);
    return frame;
  });
  frames.set(tenant, request);
  return request;
}

/** Test seam: forget what was learnt about the tenants. */
export function resetMunicipalityFrames(): void {
  frames.clear();
}
