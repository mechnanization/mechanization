import { describe, expect, it } from 'vitest';
import { HEATMAP_MIN_UNITS, heatmapQuerySchema } from './heatmap.schema';

const A = '11111111-1111-4111-8111-111111111111';
const B = 'abcdefab-cdef-4abc-8def-abcdefabcdef';
const parse = (query: Record<string, unknown>) => heatmapQuerySchema.safeParse({ layer: 'units', ...query });

describe('heatmapQuerySchema', () => {
  it('defaults to every type and the shared minimum', () => {
    expect(parse({}).data).toEqual({ layer: 'units', unitTypeIds: [], min: HEATMAP_MIN_UNITS });
  });

  it('takes a higher minimum and refuses a lower one', () => {
    expect(parse({ min: '12' }).data?.min).toBe(12);
    for (const min of ['4', '3', '0', '-5', '', '5.5', 'x', 'Infinity']) expect(parse({ min }).success).toBe(false);
  });

  it('reads the types once each, in the form the database compares', () => {
    expect(parse({ unitTypeIds: ` ${A},${B.toUpperCase()},${B},` }).data?.unitTypeIds).toEqual([A, B]);
    expect(parse({ unitTypeIds: `${A},shop` }).success).toBe(false);
    expect(parse({ unitTypeIds: [A, B] }).success).toBe(false);
  });

  it('needs a layer it knows', () => {
    expect(heatmapQuerySchema.safeParse({}).success).toBe(false);
    expect(parse({ layer: 'fees' }).success).toBe(false);
  });
});
