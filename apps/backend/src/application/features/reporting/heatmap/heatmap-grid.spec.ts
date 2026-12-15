import { HEATMAP_MIN_UNITS } from '@mechanization/shared-schemas';
import { heatmapSquares, minUnitsFor, type HeatmapUnit } from './heatmap-grid';

const HERE = { latitude: 33.25, longitude: 35.27 };
/** About 450 m north: another square whatever the grid's lines. */
const THERE = { latitude: 33.254, longitude: 35.27 };
const units = (count: number, place: Pick<HeatmapUnit, 'latitude' | 'longitude'>, value = 1): HeatmapUnit[] =>
  Array.from({ length: count }, () => ({ typeId: null, ...place, value }));

describe('heatmapSquares', () => {
  it('drops a square of 4 units and sends one of 5, counting what it dropped', () => {
    const answer = heatmapSquares([...units(4, HERE, 9), ...units(5, THERE, 2)], 'people', HEATMAP_MIN_UNITS);
    expect(answer.squares).toHaveLength(1);
    expect(answer.squares[0]).toMatchObject({ value: 10, units: 5 });
    expect(answer.hiddenUnits).toBe(4);
  });

  it('sends every square when there is no limit', () => {
    const answer = heatmapSquares([...units(1, HERE), ...units(2, THERE)], 'units', null);
    expect(answer.squares.map((square) => square.units)).toEqual([2, 1]);
    expect(answer.hiddenUnits).toBe(0);
  });

  it('answers the square\'s centre, never a unit\'s own point, and within the square', () => {
    const [square] = heatmapSquares(units(5, HERE), 'units', HEATMAP_MIN_UNITS).squares;
    const north = Math.abs(square!.latitude - HERE.latitude) * 111_320;
    const east = Math.abs(square!.longitude - HERE.longitude) * 111_320 * Math.cos((HERE.latitude * Math.PI) / 180);
    expect(north + east).toBeGreaterThan(0);
    // Half a side, and the 1% the one grid latitude costs.
    expect(Math.max(north, east)).toBeLessThan(76);
    // Another point of the same square gives the same centre.
    const [same] = heatmapSquares(units(5, { latitude: square!.latitude, longitude: square!.longitude }), 'units', HEATMAP_MIN_UNITS).squares;
    expect(same).toEqual(square);
  });

  it('counts a unit with no point apart, in no square and not as hidden', () => {
    const answer = heatmapSquares([...units(5, HERE), ...units(2, { latitude: null, longitude: null })], 'units', HEATMAP_MIN_UNITS);
    expect(answer).toMatchObject({ unlocatedUnits: 2, hiddenUnits: 0 });
    expect(answer.squares[0]!.units).toBe(5);
  });

  it('gives the survey layer a share, not a count', () => {
    const answer = heatmapSquares([...units(6, HERE, 1), ...units(2, HERE, 0)], 'survey', HEATMAP_MIN_UNITS);
    expect(answer.squares[0]).toMatchObject({ value: 0.75, units: 8 });
  });
});

describe('minUnitsFor', () => {
  it('lifts the limit only on the units layer with business types alone', () => {
    expect(minUnitsFor('units', ['SHOP', 'OFFICE'], 5)).toBeNull();
    expect(minUnitsFor('units', ['SHOP', 'APARTMENT'], 5)).toBe(5);
    expect(minUnitsFor('units', ['INDEPENDENT_HOUSE'], 5)).toBe(5);
    // No type chosen is every type, dwellings included.
    expect(minUnitsFor('units', [], 8)).toBe(8);
    for (const layer of ['people', 'arrears', 'survey'] as const) expect(minUnitsFor(layer, ['SHOP'], 5)).toBe(5);
  });
});
