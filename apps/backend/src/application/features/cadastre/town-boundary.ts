/**
 * Derives the municipality outline (`city-boundary.geojson`) from its parcels.
 *
 * The survey ships no boundary polygon, and the layer named as though it were
 * one is a scatter of disconnected fragments. What the municipality administers
 * is exactly the land its cadastre covers, so the outline is that land: the
 * traced parcels joined into one shape, with the roads between them closed.
 *
 * The older outline, a concave hull over the parcel *labels*, stays as the
 * fallback. A label sits in the middle of its parcel, so the hull cuts through
 * the parcels at the edge of town: 58 ha of البازورية and 86 ha of معركة.
 */
import * as turf from '@turf/turf';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import { mergeParcelPoints, type ParcelPoint } from './kmz-parser';

/**
 * How far the joined parcels are grown, then shrunk back, to close the gaps
 * between them; each step bridges twice its length. 18 m covers the roads of
 * both surveyed towns. The wider steps are for a town a river or a highway cuts
 * in two, and stop at the same 320 m the hull may bridge.
 */
const GAP_CLOSE_STEPS_M = [18, 40, 80, 160] as const;

/**
 * More pieces than this is a survey whose parcels mostly never closed, not a
 * town in blocks: it gets the hull. It also bounds the work, because growing
 * thousands of scattered shapes by 160 m runs the API out of memory.
 */
const MAX_PIECES = 50;

/** About 1 m: drops three vertices in four and moves half a hectare over a whole town. */
const OUTLINE_TOLERANCE_DEG = 0.00001;

/** How close to the edge a label counts as outside: simplifying moves the edge by about a metre. */
const EDGE_MARGIN_M = 2;

/** The precision every cadastre asset is written at (~0.11 m). */
const COORDINATE_PRECISION = 6;

/**
 * Longest edge the municipality outline may bridge. Tuned against the reference
 * survey: at 0.32 km the hull closes over the road corridors and wadis that
 * separate outlying blocks into a single polygon covering every parcel, while
 * staying ~16% tighter than a convex hull, which would swallow land the
 * municipality does not administer.
 */
const BOUNDARY_MAX_EDGE_KM = 0.32;

/** Keeps edge parcels off the hairline so a point on the edge reads as inside. */
const BOUNDARY_PAD_KM = 0.015;

const contains = (outline: Feature<Polygon>, position: Position): boolean =>
  turf.booleanPointInPolygon(position, outline);

/**
 * The separate pieces of a shape, largest first, with their holes filled. A hole
 * is a square or a parcel nobody labelled: inside the town either way.
 */
function solidPieces(shape: Feature<Polygon | MultiPolygon>): Feature<Polygon>[] {
  const { geometry } = shape;
  const pieces = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return pieces
    .map((rings) => turf.polygon([rings[0]!]))
    .sort((a, b) => turf.area(b) - turf.area(a));
}

/** Grows the land by `metres` and shrinks it back, which bridges the gaps in it. */
function closeGaps(
  land: Feature<Polygon | MultiPolygon>,
  metres: number,
): Feature<Polygon | MultiPolygon> | null {
  const grown = turf.buffer(land, metres, { units: 'meters' });
  return (grown && turf.buffer(grown, -metres, { units: 'meters' })) ?? null;
}

/**
 * One shape out of the parcels, at the narrowest closing that leaves the fewest
 * pieces. A town with a block too far away to bridge therefore keeps its sharp
 * 18 m outline, not the 160 m one.
 */
function joinParcels(rings: readonly Position[][]): Feature<Polygon> | null {
  const parcels = rings.map((ring) => turf.polygon([ring]));
  // `union` refuses a collection of one.
  let land = parcels.length === 1 ? parcels[0]! : turf.union(turf.featureCollection(parcels));

  let best: Feature<Polygon>[] = [];
  for (const metres of GAP_CLOSE_STEPS_M) {
    land = land && closeGaps(land, metres);
    if (!land) break;
    const pieces = solidPieces(land);
    if (pieces.length > MAX_PIECES) return null;
    if (best.length === 0 || pieces.length < best.length) best = pieces;
    if (best.length === 1) break;
  }
  return best[0] ?? null;
}

/**
 * Ties the parcels on or outside the edge to the outline.
 *
 * A parcel the survey never closed has a label and no shape, so at the edge of
 * town nothing carries the outline out to it. Each gets a narrow strip to the
 * nearest edge, unless it is further than the hull would have reached.
 */
function linkStrays(
  outline: Feature<Polygon>,
  positions: readonly Position[],
): Feature<Polygon> {
  const edge = turf.lineString(outline.geometry.coordinates[0]!);
  const core = turf.buffer(outline, -EDGE_MARGIN_M, { units: 'meters' });

  const links = positions
    .filter((position) => !core || !turf.booleanPointInPolygon(position, core))
    .flatMap((position) => {
      const nearest = turf.nearestPointOnLine(edge, position);
      const gapKm = turf.distance(position, nearest, { units: 'kilometers' });
      if (gapKm > BOUNDARY_MAX_EDGE_KM) return [];
      const strip = turf.lineString([position, nearest.geometry.coordinates]);
      return turf.buffer(strip, BOUNDARY_PAD_KM, { units: 'kilometers' }) ?? [];
    });
  if (links.length === 0) return outline;

  const linked = turf.union(turf.featureCollection([outline, ...links]));
  return (linked && solidPieces(linked)[0]) ?? outline;
}

function parcelOutline(
  positions: readonly Position[],
  rings: readonly Position[][],
): Feature<Polygon> | null {
  if (rings.length === 0) return null;
  try {
    const joined = joinParcels(rings);
    if (!joined) return null;
    // Simplified after the strips are on: rounding the raw joins crosses the line over itself.
    const outline = turf.simplify(linkStrays(joined, positions), {
      tolerance: OUTLINE_TOLERANCE_DEG,
      highQuality: true,
    });
    // Rounded here, so what the caller checks is what the file will hold.
    return turf.truncate(outline, { precision: COORDINATE_PRECISION });
  } catch {
    // Geometry the library cannot join is a survey that gets the hull, not a failed import.
    return null;
  }
}

/** Null when the hull cannot close: too few or too scattered a set of points. */
function labelHull(points: readonly ParcelPoint[]): Feature<Polygon> | null {
  if (points.length < 3) return null;

  const cloud = turf.featureCollection(
    points.map((p) => turf.point([p.longitude, p.latitude])),
  );

  let hull;
  try {
    hull = turf.concave(cloud, { maxEdge: BOUNDARY_MAX_EDGE_KM, units: 'kilometers' });
  } catch {
    hull = null;
  }
  if (!hull) hull = turf.convex(cloud);
  if (!hull) return null;

  const padded = turf.buffer(hull, BOUNDARY_PAD_KM, { units: 'kilometers' });
  if (!padded) return null;

  const simplified = turf.simplify(padded, { tolerance: 0.00003, highQuality: true });

  // A hull over a cadastre split by a wide wadi can still come back multipart;
  // the municipality outline is one shape, so the largest piece wins.
  if (simplified.geometry.type === 'MultiPolygon') {
    const largest = simplified.geometry.coordinates
      .map((coords) => turf.polygon(coords))
      .sort((a, b) => turf.area(b) - turf.area(a))[0];
    return largest ?? null;
  }

  return simplified as Feature<Polygon>;
}

/**
 * The municipality outline, from the parcels' labels and their traced `rings`.
 *
 * The joined parcels win only when they keep every parcel the hull keeps. A
 * zone refuses a parcel outside this outline, so a sharper one must never turn
 * away a parcel the old one let in.
 *
 * Returns null when nothing can be drawn, and callers treat a missing boundary
 * as "unknown", never as "empty".
 */
export function deriveCityBoundary(
  points: readonly ParcelPoint[],
  rings: readonly Position[][],
): Feature<Polygon> | null {
  // The raw labels, and the merged parcels the registry stores and zones check:
  // a parcel in several pieces is stored at a centroid that is none of its labels.
  const positions: Position[] = [...points, ...mergeParcelPoints(points)].map((p) => [
    p.longitude,
    p.latitude,
  ]);

  const hull = labelHull(points);
  const outline = parcelOutline(positions, rings);
  if (!hull || !outline) return outline ?? hull;

  const losesParcel = positions.some((p) => contains(hull, p) && !contains(outline, p));
  return losesParcel ? hull : outline;
}
