import { HEATMAP_SQUARE_METRES, isDwellingUnitType, type Heatmap, type HeatmapLayer } from '@mechanization/shared-schemas';

/**
 * The heat map's squares and its privacy rule, pure (DR-17). The rule: a square with too
 * few units is not sent, so the map never points at one home.
 */

/** One counted unit. `value` is what it adds to its square. */
export interface HeatmapUnit {
  typeId: string | null;
  latitude: number | null;
  longitude: number | null;
  value: number;
}

const METRES_PER_DEGREE = 111_320;
/**
 * The middle of Lebanon. One latitude for the whole country keeps the columns straight, at
 * the cost of 1% of a square's width at either end of it. The grid is fixed: were it to
 * move with the filters, two answers laid over each other would narrow a square down.
 */
const GRID_LATITUDE = 33.9;
const LATITUDE_STEP = HEATMAP_SQUARE_METRES / METRES_PER_DEGREE;
const LONGITUDE_STEP = LATITUDE_STEP / Math.cos((GRID_LATITUDE * Math.PI) / 180);

/** Six decimals of a degree are 11 cm. */
const degrees = (value: number) => Number(value.toFixed(6));
/** Two decimals: a money sum must not show its floating-point tail. */
export const roundedValue = (value: number) => Math.round(value * 100) / 100;

/**
 * The limit for this question, null for none: where shops are is public, so it is lifted on
 * the units layer when every type chosen is a business. One dwelling type among them keeps it.
 */
export function minUnitsFor(layer: HeatmapLayer, chosenBaseTypes: readonly string[], min: number): number | null {
  const onlyBusinesses = chosenBaseTypes.length > 0 && !chosenBaseTypes.some(isDwellingUnitType);
  return layer === 'units' && onlyBusinesses ? null : min;
}

export function heatmapSquares(
  units: readonly HeatmapUnit[],
  layer: HeatmapLayer,
  minUnits: number | null,
): Pick<Heatmap, 'squares' | 'hiddenUnits' | 'unlocatedUnits'> {
  const squares = new Map<string, { row: number; column: number; total: number; units: number }>();
  let unlocatedUnits = 0;
  for (const { latitude, longitude, value } of units) {
    if (latitude === null || longitude === null) {
      unlocatedUnits += 1;
      continue;
    }
    const row = Math.round(latitude / LATITUDE_STEP);
    const column = Math.round(longitude / LONGITUDE_STEP);
    const key = `${row}:${column}`;
    const square = squares.get(key) ?? { row, column, total: 0, units: 0 };
    square.total += value;
    square.units += 1;
    squares.set(key, square);
  }

  const all = [...squares.values()];
  const shown = all.filter((square) => square.units >= (minUnits ?? 1));
  return {
    squares: shown
      .map(({ row, column, total, units: count }) => ({
        latitude: degrees(row * LATITUDE_STEP),
        longitude: degrees(column * LONGITUDE_STEP),
        value: roundedValue(layer === 'survey' ? total / count : total),
        units: count,
      }))
      .sort((a, b) => b.value - a.value),
    hiddenUnits: units.length - unlocatedUnits - shown.reduce((sum, square) => sum + square.units, 0),
    unlocatedUnits,
  };
}
