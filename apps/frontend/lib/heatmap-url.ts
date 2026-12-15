import { HEATMAP_LAYERS, HEATMAP_MIN_UNITS } from '@mechanization/shared-schemas';
import { param, type UrlParam } from '@/lib/url-state';

/** The top of the minimum-units control. A hand-edited URL above it reads as this. */
export const HEATMAP_MIN_UNITS_MAX = 25;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** «أنواع الوحدات» ids, comma-separated. Its own codec: `param.string` drops anything past three ids' length. */
const typeIds: UrlParam<readonly string[]> = {
  parse: (raw) => [...new Set((raw ?? '').toLowerCase().split(',').filter((id) => UUID.test(id)))].slice(0, 100),
  serialize: (ids) => (ids.length === 0 ? null : ids.join(',')),
};

const minUnits: UrlParam<number> = {
  parse: (raw) => {
    const value = /^\d{1,3}$/.test(raw ?? '') ? Number(raw) : HEATMAP_MIN_UNITS;
    return Math.min(HEATMAP_MIN_UNITS_MAX, Math.max(HEATMAP_MIN_UNITS, value));
  },
  serialize: (value) => (value === HEATMAP_MIN_UNITS ? null : String(value)),
};

/** The full heat map's filters, as `?layer=&types=&min=`. */
export const HEATMAP_URL = { layer: param.oneOf(HEATMAP_LAYERS, 'people'), types: typeIds, min: minUnits };
