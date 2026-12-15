import { join } from 'node:path';
import * as turf from '@turf/turf';
import type { Feature, Polygon, Position } from 'geojson';
import { mergeParcelPoints, parseCadastre, readKmlText, type ParcelPoint } from './kmz-parser';
import { buildCadastreGeometryAssets } from './parcel-geometry';
import { deriveCityBoundary } from './town-boundary';

const ORIGIN = { longitude: 35.27, latitude: 33.25 };
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((ORIGIN.latitude * Math.PI) / 180);

/** A place given in metres east and north of the origin. */
const at = (x: number, y: number): Position => [
  ORIGIN.longitude + x / M_PER_DEG_LNG,
  ORIGIN.latitude + y / M_PER_DEG_LAT,
];

const label = (parcelNumber: string, x: number, y: number): ParcelPoint => {
  const [longitude, latitude] = at(x, y) as [number, number];
  return { parcelNumber, longitude, latitude };
};

interface Parcels {
  points: ParcelPoint[];
  rings: Position[][];
}

const SIDE = 50;
const ROAD = 10;

/** `columns` × `rows` square parcels of 50 m, 10 m roads between them, labelled in the middle. */
function block(name: string, left: number, bottom: number, columns: number, rows: number): Parcels {
  const parcels: Parcels = { points: [], rings: [] };
  for (let column = 0; column < columns; column += 1) {
    for (let row = 0; row < rows; row += 1) {
      const x = left + column * (SIDE + ROAD);
      const y = bottom + row * (SIDE + ROAD);
      parcels.points.push(label(`${name}${column}-${row}`, x + SIDE / 2, y + SIDE / 2));
      parcels.rings.push([
        at(x, y),
        at(x + SIDE, y),
        at(x + SIDE, y + SIDE),
        at(x, y + SIDE),
        at(x, y),
      ]);
    }
  }
  return parcels;
}

const together = (...blocks: Parcels[]): Parcels => ({
  points: blocks.flatMap((b) => b.points),
  rings: blocks.flatMap((b) => b.rings),
});

const holds = (outline: Feature<Polygon> | null, position: Position): boolean =>
  turf.booleanPointInPolygon(position, outline!);

const holdsPoint = (outline: Feature<Polygon> | null, p: ParcelPoint): boolean =>
  holds(outline, [p.longitude, p.latitude]);

describe('deriveCityBoundary, from labels alone', () => {
  /** A ring of points around a centre, in degrees: roughly a small town. */
  const town: ParcelPoint[] = Array.from({ length: 24 }, (_, i) => {
    const angle = (i / 24) * Math.PI * 2;
    return {
      parcelNumber: `P${i}`,
      longitude: 35.27 + Math.cos(angle) * 0.01,
      latitude: 33.25 + Math.sin(angle) * 0.01,
    };
  });

  it('encloses every parcel it was derived from', () => {
    const boundary = deriveCityBoundary(town, []);
    expect(boundary).not.toBeNull();
    expect(town.filter((p) => !holdsPoint(boundary, p))).toEqual([]);
  });

  it('excludes a point well outside the cadastre', () => {
    expect(holds(deriveCityBoundary(town, []), [35.5, 33.5])).toBe(false);
  });

  /** Callers must distinguish "boundary unknown" from "nothing is inside it". */
  it('returns null rather than an empty polygon when there is nothing to hull', () => {
    expect(deriveCityBoundary([], [])).toBeNull();
    expect(deriveCityBoundary([label('A', 0, 0)], [])).toBeNull();
  });
});

describe('deriveCityBoundary, from traced parcels', () => {
  /** 5 × 5 parcels: 290 m square, roads included. */
  const town = block('T', 0, 0, 5, 5);
  const TOWN_SIDE = 5 * SIDE + 4 * ROAD;

  it('follows the edge of the land, not the labels in the middle of it', () => {
    const outline = deriveCityBoundary(town.points, town.rings);

    // 3 m inside the outermost parcels, 22 m beyond their labels.
    expect(holds(outline, at(3, TOWN_SIDE / 2))).toBe(true);
    expect(holds(outline, at(-3, TOWN_SIDE / 2))).toBe(false);
    expect(holds(deriveCityBoundary(town.points, []), at(3, TOWN_SIDE / 2))).toBe(false);
    expect(turf.area(outline!)).toBeCloseTo(TOWN_SIDE ** 2, -3);
  });

  it('is one ring: the roads and a square nobody labelled are inside the town', () => {
    const middle = 12; // column 2, row 2
    const points = town.points.filter((_, i) => i !== middle);
    const rings = town.rings.filter((_, i) => i !== middle);

    const outline = deriveCityBoundary(points, rings);

    expect(outline!.geometry.coordinates).toHaveLength(1);
    expect(holds(outline, at(SIDE + ROAD / 2, SIDE / 2))).toBe(true);
    expect(holds(outline, at(TOWN_SIDE / 2, TOWN_SIDE / 2))).toBe(true);
  });

  it('reaches a parcel at the edge the survey never closed', () => {
    const stray = label('STRAY', TOWN_SIDE + 80, TOWN_SIDE / 2);
    const outline = deriveCityBoundary([...town.points, stray], town.rings);

    expect(holdsPoint(outline, stray)).toBe(true);
    // Only a strip reaches it: the rest of the outline stays on the land.
    expect(holds(outline, at(TOWN_SIDE + 40, 20))).toBe(false);
  });

  it('leaves a stray label alone when it is too far to belong to the town', () => {
    const stray = label('FAR', TOWN_SIDE + 900, TOWN_SIDE / 2);
    const outline = deriveCityBoundary([...town.points, stray], town.rings);

    expect(holdsPoint(outline, stray)).toBe(false);
    expect(turf.area(outline!)).toBeCloseTo(TOWN_SIDE ** 2, -3);
  });

  it('joins the two halves of a town a 100 m river cuts through', () => {
    const halves = together(town, block('E', TOWN_SIDE + 100, 0, 5, 5));
    const outline = deriveCityBoundary(halves.points, halves.rings);

    expect(halves.points.filter((p) => !holdsPoint(outline, p))).toEqual([]);
    expect(holds(outline, at(TOWN_SIDE + 50, TOWN_SIDE / 2))).toBe(true);
    // Still the land's own edge on the far side, not the label hull's.
    expect(holds(outline, at(3, TOWN_SIDE / 2))).toBe(true);
  });

  it('keeps the sharp outline of the town when a block is too far to bridge', () => {
    // An inlet 60 m wide: the 18 m closing leaves it open, a wider one would fill it.
    const inlet = together(town, block('W', TOWN_SIDE + 60, 0, 5, 5), block('N', 0, TOWN_SIDE + ROAD, 11, 1));
    const withExclave = together(inlet, block('X', 2000, 0, 1, 1));

    const outline = deriveCityBoundary(withExclave.points, withExclave.rings);

    expect(holds(outline, at(TOWN_SIDE + 30, 50))).toBe(false);
    expect(inlet.points.filter((p) => !holdsPoint(outline, p))).toEqual([]);
  });

  it('keeps the parcel split in two pieces whose stored point is on neither', () => {
    const left = label('SPLIT', -60, TOWN_SIDE);
    const right = label('SPLIT', TOWN_SIDE + 60, TOWN_SIDE + 160);
    const points = [...town.points, left, right];
    const [stored] = mergeParcelPoints([left, right]);

    expect(holdsPoint(deriveCityBoundary(points, town.rings), stored!)).toBe(true);
  });

  /** Only a corner of the survey closed into shapes: joining those is not the town. */
  it('keeps the hull when the joined parcels would lose one the hull holds', () => {
    const wide = block('T', 0, 0, 20, 20);
    const traced = wide.rings.slice(0, 2);

    const outline = deriveCityBoundary(wide.points, traced);

    expect(outline).toEqual(deriveCityBoundary(wide.points, []));
    expect(wide.points.filter((p) => !holdsPoint(outline, p))).toEqual([]);
  });

  /**
   * Parcels 60 m apart, as a survey that closes one parcel in four leaves them.
   * Growing thousands of those to the widest step ran the process out of memory.
   */
  it('keeps the hull when the survey closed only scattered parcels', () => {
    const closed: Parcels[] = [];
    for (let column = 0; column < 8; column += 1) {
      for (let row = 0; row < 8; row += 1) {
        closed.push(block(`S${column}-${row}-`, column * 110, row * 110, 1, 1));
      }
    }
    const scattered = together(...closed);

    expect(deriveCityBoundary(scattered.points, scattered.rings)).toEqual(
      deriveCityBoundary(scattered.points, []),
    );
  });

  it('keeps the hull when the traced shapes cannot be joined', () => {
    const broken: Position[][] = [[at(0, 0), [Number.NaN, Number.NaN], at(0, 50), at(0, 0)]];
    expect(deriveCityBoundary(town.points, broken)).toEqual(deriveCityBoundary(town.points, []));
  });
});

/** The survey office's own file: the two towns' shapes are not squares. */
describe('the outline of البازورية', () => {
  const { points, lines } = parseCadastre(
    readKmlText(join(__dirname, '../../../../data/bazoreyye.kmz')),
  );
  const assets = buildCadastreGeometryAssets(lines, points);
  const outline = JSON.parse(assets.cityBoundaryGeoJson!).features[0] as Feature<Polygon>;

  it('holds every label, and every parcel as the registry stores it', () => {
    const outside = [...points, ...mergeParcelPoints(points)].filter((p) => !holdsPoint(outline, p));
    expect(outside).toEqual([]);
  });

  it('is one ring that takes in the land the hull cut off', () => {
    expect(outline.geometry.coordinates).toHaveLength(1);
    expect(turf.kinks(outline).features).toEqual([]);

    const hull = deriveCityBoundary(points, [])!;
    const regained = turf.difference(turf.featureCollection([outline, hull]))!;
    expect(turf.area(regained) / 10_000).toBeGreaterThan(50);
    // The Dalil app's border for the same town, made by hand from the same file, is 10.00 km².
    expect(turf.area(outline) / 1e6).toBeCloseTo(10, 1);
  });
});
