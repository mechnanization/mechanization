import { join } from 'node:path';
import * as turf from '@turf/turf';
import { buildParcelShapes } from './parcel-geometry';
import { parseCadastre, readKmlText, type CadastreLine, type ParcelPoint } from './kmz-parser';

/**
 * A 2x1 block of unit-ish squares, drawn the way a survey draws them: as loose
 * edge segments, never as closed rings, with the shared middle edge written once.
 *
 *   (0,1)───(1,1)───(2,1)
 *     │   A   │   B   │
 *   (0,0)───(1,0)───(2,0)
 */
const GRID: CadastreLine[] = [
  { kind: 'LAND_HOOK_LINE', coordinates: [[0, 0], [1, 0]] },
  { kind: 'LAND_HOOK_LINE', coordinates: [[1, 0], [2, 0]] },
  { kind: 'LAND_HOOK_LINE', coordinates: [[0, 1], [1, 1]] },
  { kind: 'LAND_HOOK_LINE', coordinates: [[1, 1], [2, 1]] },
  { kind: 'LAND_HOOK_LINE', coordinates: [[0, 0], [0, 1]] },
  { kind: 'LAND_HOOK_LINE', coordinates: [[1, 0], [1, 1]] },
  { kind: 'LAND_HOOK_LINE', coordinates: [[2, 0], [2, 1]] },
];

const point = (parcelNumber: string, longitude: number, latitude: number): ParcelPoint => ({
  parcelNumber,
  longitude,
  latitude,
});

describe('buildParcelShapes', () => {
  it('recovers a polygon per parcel from unclosed edge segments', () => {
    const { shapes, unmatched } = buildParcelShapes(GRID, [
      point('A', 0.5, 0.5),
      point('B', 1.5, 0.5),
    ]);

    expect(unmatched).toEqual([]);
    expect(shapes.map((s) => s.parcelNumber).sort()).toEqual(['A', 'B']);

    // Each label must land in its own square, not in a merged 2x1 block.
    const a = shapes.find((s) => s.parcelNumber === 'A')!;
    expect(turf.booleanPointInPolygon([0.5, 0.5], turf.polygon([a.ring]))).toBe(true);
    expect(turf.booleanPointInPolygon([1.5, 0.5], turf.polygon([a.ring]))).toBe(false);
  });

  it('reports a parcel whose label falls outside every traced face', () => {
    const { shapes, unmatched } = buildParcelShapes(GRID, [
      point('A', 0.5, 0.5),
      point('ORPHAN', 50, 50),
    ]);

    expect(unmatched).toEqual(['ORPHAN']);
    expect(shapes).toHaveLength(1);
  });

  /**
   * A survey tie line hanging off the grid bounds no parcel. Left in place the
   * traversal walks up and back down it, welding A and B into one ring — so a
   * regression here silently merges neighbouring parcels rather than erroring.
   */
  it('ignores dangling lines instead of merging the parcels either side', () => {
    const withDangle: CadastreLine[] = [
      ...GRID,
      { kind: 'LAND_HOOK_LINE', coordinates: [[1, 1], [1, 5]] },
    ];

    const { shapes } = buildParcelShapes(withDangle, [point('A', 0.5, 0.5), point('B', 1.5, 0.5)]);

    expect(shapes).toHaveLength(2);
    for (const shape of shapes) {
      expect(turf.area(turf.polygon([shape.ring]))).toBeLessThan(
        turf.area(turf.polygon([[[0, 0], [2, 0], [2, 1], [0, 1], [0, 0]]])),
      );
    }
  });

  /**
   * The survey draws one long edge past a corner where a neighbour's boundary
   * meets it. Without splitting that edge at the corner there is no junction
   * there, and the faces on either side leak into one another.
   */
  it('splits a segment where another segment ends part-way along it', () => {
    const unnoded: CadastreLine[] = [
      { kind: 'L', coordinates: [[0, 0], [2, 0]] },
      { kind: 'L', coordinates: [[0, 1], [2, 1]] },
      { kind: 'L', coordinates: [[0, 0], [0, 1]] },
      { kind: 'L', coordinates: [[2, 0], [2, 1]] },
      { kind: 'L', coordinates: [[1, 0], [1, 1]] },
    ];

    const { shapes } = buildParcelShapes(unnoded, [point('A', 0.5, 0.5), point('B', 1.5, 0.5)]);
    expect(shapes).toHaveLength(2);
  });

  /** The dividing line shares a corner with each of the others, and ends at none of them. */
  it('splits two parcels whose dividing line only passes through their corners', () => {
    const { shapes } = buildParcelShapes(
      [
        { kind: 'L', coordinates: [[0, 0], [1, 0], [2, 0]] },
        { kind: 'L', coordinates: [[0, 0], [0, 1], [1, 1], [2, 1], [2, 0]] },
        { kind: 'L', coordinates: [[1, -1], [1, 0], [1, 1], [1, 2]] },
      ],
      [point('A', 0.5, 0.5), point('B', 1.5, 0.5)],
    );

    const a = shapes.find((s) => s.parcelNumber === 'A')!;
    expect(turf.bbox(turf.polygon([a.ring]))).toEqual([0, 0, 1, 1]);
    const b = shapes.find((s) => s.parcelNumber === 'B')!;
    expect(turf.bbox(turf.polygon([b.ring]))).toEqual([1, 0, 2, 1]);
  });

  /** Both halves run between the same pair of corners, so one used to be dropped as a duplicate. */
  it('closes a parcel drawn as two lines between the same two corners', () => {
    const { shapes, unmatched } = buildParcelShapes(
      [
        { kind: 'L', coordinates: [[0, 0], [1, 0], [1, 1]] },
        { kind: 'L', coordinates: [[0, 0], [0, 1], [1, 1]] },
      ],
      [point('A', 0.5, 0.5)],
    );

    expect(unmatched).toEqual([]);
    expect(turf.bbox(turf.polygon([shapes[0]!.ring]))).toEqual([0, 0, 1, 1]);
  });

  it('returns every parcel as unmatched when the survey carries no lines', () => {
    const { shapes, unmatched } = buildParcelShapes([], [point('A', 0.5, 0.5)]);
    expect(shapes).toEqual([]);
    expect(unmatched).toEqual(['A']);
  });
});

/** The survey office's own file. */
describe('the parcels of البازورية', () => {
  const { points, lines } = parseCadastre(
    readKmlText(join(__dirname, '../../../../data/bazoreyye.kmz')),
  );
  const { shapes, unmatched } = buildParcelShapes(lines, points);
  const areaOf = (parcelNumber: string) =>
    shapes.find((s) => s.parcelNumber === parcelNumber)?.areaSqM;

  it('outlines all but the labels whose lines the survey never closed', () => {
    expect(unmatched).toEqual(['277', '276', '474', '876']);
    expect(new Set(shapes.map((s) => s.parcelNumber)).size).toBe(1822);
  });

  it('gives 833 and 835 the land they used to share', () => {
    expect(areaOf('833')! + areaOf('835')!).toBeCloseTo(10_567, -1);
    expect(areaOf('835')).toBeLessThan(areaOf('833')!);
  });

  /** No line is drawn between these two: one outline for both is all the survey says. */
  it('keeps one outline for 125 and 136', () => {
    expect(areaOf('125')).toBeGreaterThan(0);
    expect(areaOf('125')).toBe(areaOf('136'));
  });
});
