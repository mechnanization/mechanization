import { z } from 'zod';
import { uuid } from './primitives';

/**
 * The dashboard's heat map, `GET dashboard/heatmap` (DR-17). What each layer counts:
 * docs/dashboard-statistics.md. Squares and totals, never a building, a parcel or a person.
 */

export const HEATMAP_LAYERS = ['people', 'units', 'arrears', 'survey'] as const;
export type HeatmapLayer = (typeof HEATMAP_LAYERS)[number];

/** The side of a square on the ground. */
export const HEATMAP_SQUARE_METRES = 150;

/**
 * The grid the server counts on and the map draws: a square's centre is a whole multiple of
 * these. One latitude, the middle of Lebanon, for the whole country keeps the columns
 * straight, at the cost of 1% of a square's width at either end of it.
 */
export const HEATMAP_LATITUDE_STEP = HEATMAP_SQUARE_METRES / 111_320;
export const HEATMAP_LONGITUDE_STEP = HEATMAP_LATITUDE_STEP / Math.cos((33.9 * Math.PI) / 180);

/** A square with fewer units is dropped by the server. A reader may raise it, never lower it. */
export const HEATMAP_MIN_UNITS = 5;

export const heatmapQuerySchema = z.object({
  layer: z.enum(HEATMAP_LAYERS),
  /** Ids of «أنواع الوحدات», comma-separated. None is every type. */
  unitTypeIds: z
    .string()
    .default('')
    .transform((value) => [...new Set(value.toLowerCase().split(',').map((id) => id.trim()).filter(Boolean))])
    .pipe(z.array(uuid)),
  min: z.coerce.number().int().min(HEATMAP_MIN_UNITS).default(HEATMAP_MIN_UNITS),
});
export type HeatmapQuery = z.infer<typeof heatmapQuerySchema>;

export interface HeatmapSquare {
  /** The square's centre. */
  latitude: number;
  longitude: number;
  /** People, units, money overdue in `currency`, or the share of units surveyed (0 to 1). */
  value: number;
  units: number;
}

export interface Heatmap {
  /** Highest value first. */
  squares: HeatmapSquare[];
  /** The limit applied, or null when it does not apply: the units layer with only business types chosen. */
  minUnits: number | null;
  /** Units in the squares the limit dropped. */
  hiddenUnits: number;
  /** Units whose building and parcel both have no point. */
  unlocatedUnits: number;
  /**
   * What the layer cannot place on any unit, whatever the types chosen: people with no home in
   * the census, overdue money charged to no counted unit. Always 0 on the other two layers.
   */
  valueWithoutUnit: number;
  /** The arrears layer's one currency, the municipality's base. Null on the others. */
  currency: string | null;
  /** Overdue in any other currency, never added to the squares. */
  otherCurrencies: Array<{ currency: string; overdue: number }>;
}
