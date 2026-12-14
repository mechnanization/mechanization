/**
 * Finds outlines the first trace of a survey missed.
 *
 * The first trace joins lines only where one of them *ends*. Where two lines
 * merely share a corner half-way along both, or two lines run between the same
 * pair of corners, it loses an edge: one parcel gets no outline, or two parcels
 * come back welded into one. A second trace, fed every line as its single
 * edges, has those junctions, but also cuts slivers off parcels the first trace
 * has right. So it is only asked about the parcels the first one got wrong, and
 * an outline that looks wrong is refused: a parcel without an outline reads as
 * "unknown", while a wrong one turns away a building that stands in it.
 */
import * as turf from '@turf/turf';
import type { BBox, Feature, Polygon, Position } from 'geojson';
import type { ParcelPoint } from './kmz-parser';

/** One closed area of the survey's lines. Labels of one parcel share the object. */
export interface ParcelFace {
  polygon: Feature<Polygon>;
  bbox: BBox;
  areaSqM: number;
}

/** A parcel's label, and the face it stands in. */
export interface LabelledFace {
  point: ParcelPoint;
  face: ParcelFace | null;
}

/** Smaller than this is a corner cut off by a line that overshot, not a parcel. */
const MIN_RECOVERED_AREA_SQM = 20;

/** How much of a recovered outline may lie on a neighbour: rounding at the shared edge, no more. */
const MAX_OVERLAP = 0.05;

const positionOf = (point: ParcelPoint): Position => [point.longitude, point.latitude];

const holds = ({ bbox, polygon }: ParcelFace, [x, y]: Position): boolean =>
  x! >= bbox[0] &&
  x! <= bbox[2] &&
  y! >= bbox[1] &&
  y! <= bbox[3] &&
  turf.booleanPointInPolygon([x!, y!], polygon);

/**
 * The smallest face around a label: a larger one that also encloses it is the
 * block the parcel stands in, not the parcel.
 */
export function smallestFaceAround(
  point: ParcelPoint,
  faces: readonly ParcelFace[],
): ParcelFace | null {
  let best: ParcelFace | null = null;
  for (const face of faces) {
    if (best && face.areaSqM >= best.areaSqM) continue;
    if (holds(face, positionOf(point))) best = face;
  }
  return best;
}

/** Whether a face lies clear of every face in `others`, but for a rounding's width at the edge. */
function isClearOf(face: ParcelFace, others: Iterable<ParcelFace>): boolean {
  let overlapSqM = 0;
  for (const other of others) {
    const apart =
      other.bbox[0] > face.bbox[2] ||
      other.bbox[2] < face.bbox[0] ||
      other.bbox[1] > face.bbox[3] ||
      other.bbox[3] < face.bbox[1];
    if (apart) continue;
    const common = turf.intersect(turf.featureCollection([face.polygon, other.polygon]));
    if (common) overlapSqM += turf.area(common);
  }
  return overlapSqM <= face.areaSqM * MAX_OVERLAP;
}

/** The faces that carry more than one رقم عقار, each a weld of neighbours. */
function weldedFaces(labels: readonly LabelledFace[]): Set<ParcelFace> {
  const numberOn = new Map<ParcelFace, string>();
  const welded = new Set<ParcelFace>();
  for (const { point, face } of labels) {
    if (!face) continue;
    const first = numberOn.get(face);
    if (first === undefined) numberOn.set(face, point.parcelNumber);
    else if (first !== point.parcelNumber) welded.add(face);
  }
  return welded;
}

/**
 * `labels` with the missing and the welded faces replaced from `finerFaces`.
 *
 * A face that carries one number is returned untouched. A weld is split only
 * when every number on it gets an outline of its own: splitting it for one
 * would take the land from under the others.
 */
export function recoverFaces(
  labels: readonly LabelledFace[],
  finerFaces: readonly ParcelFace[],
): LabelledFace[] {
  const welded = weldedFaces(labels);
  const settled = new Set<ParcelFace>();
  for (const { face } of labels) if (face && !welded.has(face)) settled.add(face);

  const recover = (point: ParcelPoint): ParcelFace | null => {
    const face = smallestFaceAround(point, finerFaces);
    if (!face || face.areaSqM < MIN_RECOVERED_AREA_SQM) return null;
    const holdsAnother = labels.some(
      (other) =>
        other.point.parcelNumber !== point.parcelNumber && holds(face, positionOf(other.point)),
    );
    return !holdsAnother && isClearOf(face, settled) ? face : null;
  };

  // The welds first: one that stays whole is land no missing parcel may claim.
  const split = new Map<ParcelPoint, ParcelFace>();
  for (const weld of welded) {
    const parts = labels
      .filter(({ face }) => face === weld)
      .map(({ point }) => ({ point, face: recover(point) }));
    if (parts.every(({ face }) => face)) {
      for (const { point, face } of parts) split.set(point, face!);
    } else {
      settled.add(weld);
    }
  }
  for (const face of split.values()) settled.add(face);

  return labels.map(({ point, face }) => ({
    point,
    face: split.get(point) ?? face ?? recover(point),
  }));
}
