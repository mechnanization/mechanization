import { FEATURE_KEYS, heatmapQuerySchema } from '@mechanization/shared-schemas';
import type { HeatmapService } from '../../application/features/reporting/heatmap/heatmap.service';
import { HeatmapController } from './heatmap.controller';

describe('HeatmapController.read', () => {
  const read = jest.fn(async () => 'answer');
  const controller = new HeatmapController({ read } as unknown as HeatmapService);
  const ask = (layer: string, features: readonly string[]) => controller.read(heatmapQuerySchema.parse({ layer }), features);
  const withoutFees = FEATURE_KEYS.filter((feature) => feature !== 'fees');

  beforeEach(() => read.mockClear());

  it('refuses the arrears layer, and only it, when the municipality has no fees', async () => {
    expect(() => ask('arrears', withoutFees)).toThrow(expect.objectContaining({ code: 'INVALID_QUERY_VALUE' }));
    expect(read).not.toHaveBeenCalled();
    for (const layer of ['people', 'units', 'survey']) expect(await ask(layer, withoutFees)).toBe('answer');
    expect(await ask('arrears', FEATURE_KEYS)).toBe('answer');
  });
});
