import type { FeatureCollection, Position } from 'geojson';
import {
  HEATMAP_LATITUDE_STEP,
  HEATMAP_LONGITUDE_STEP,
  type HeatmapLayer,
  type HeatmapSquare,
} from '@mechanization/shared-schemas';

/** How many colours the scale has: `--viz-step-1` to `--viz-step-4`. */
const BANDS = 4;

/** The colour token of each band, lowest first. On a dark basemap the lightest step is the one that stands out. */
export function bandTokens(dark: boolean): string[] {
  const tokens = Array.from({ length: BANDS }, (_, band) => `--viz-step-${band + 1}`);
  return dark ? tokens.reverse() : tokens;
}

/** The top of the scale: the survey is a share of one, the rest run to their highest square. */
export function scaleMax(layer: HeatmapLayer, squares: readonly HeatmapSquare[]): number {
  return layer === 'survey' ? 1 : Math.max(0, ...squares.map((square) => square.value));
}

function bandOf(value: number, max: number): number {
  return max > 0 ? Math.max(0, Math.min(BANDS - 1, Math.ceil((value / max) * BANDS) - 1)) : 0;
}

/** Each square as the ground it covers on the server's grid, with its band. */
export function squareFeatures(squares: readonly HeatmapSquare[], max: number): FeatureCollection {
  const halfRow = HEATMAP_LATITUDE_STEP / 2;
  const halfColumn = HEATMAP_LONGITUDE_STEP / 2;
  return {
    type: 'FeatureCollection',
    features: squares.map(({ latitude, longitude, value }) => {
      const west = longitude - halfColumn;
      const east = longitude + halfColumn;
      const south = latitude - halfRow;
      const north = latitude + halfRow;
      return {
        type: 'Feature',
        properties: { band: bandOf(value, max) },
        geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] },
      };
    }),
  };
}

/** The outer ring of each piece of the town. */
function townRings(border: FeatureCollection | null): Position[][] {
  const rings: Position[][] = [];
  for (const feature of border?.features ?? []) {
    const geometry = feature.geometry;
    if (geometry?.type === 'Polygon' && geometry.coordinates[0]) rings.push(geometry.coordinates[0]);
    if (geometry?.type === 'MultiPolygon') for (const polygon of geometry.coordinates) if (polygon[0]) rings.push(polygon[0]);
  }
  return rings;
}

/** The point of the border nearest to a point outside the town. Null for a point inside it, or with no border. */
export function backToTown(border: FeatureCollection | null, [x, y]: [number, number]): [number, number] | null {
  // A degree of longitude is shorter than one of latitude, so distances are compared on the ground.
  const shrink = Math.cos((y * Math.PI) / 180);
  let nearest: [number, number] | null = null;
  let best = Infinity;
  for (const ring of townRings(border)) {
    let inside = false;
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1] as [number, number];
      const [bx, by] = ring[i] as [number, number];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const dx = (bx - ax) * shrink;
      const dy = by - ay;
      const along = ((x - ax) * shrink * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1);
      const t = Math.max(0, Math.min(1, along));
      const point: [number, number] = [ax + (bx - ax) * t, ay + (by - ay) * t];
      const away = Math.hypot((x - point[0]) * shrink, y - point[1]);
      if (away < best) {
        best = away;
        nearest = point;
      }
    }
    if (inside) return null;
  }
  return nearest;
}

/** The whole world with the town cut out of it, to fade what is outside. Null when the border has no area. */
export function outsideTown(border: FeatureCollection | null): FeatureCollection | null {
  const rings = townRings(border);
  if (rings.length === 0) return null;
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world, ...rings] } }],
  };
}
