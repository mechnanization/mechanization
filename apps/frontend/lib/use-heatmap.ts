import type { Heatmap, HeatmapLayer } from '@mechanization/shared-schemas';
import { getDashboardHeatmap, type HeatmapFilters } from '@/lib/api-client';
import { useStaffQuery } from '@/lib/use-staff-query';

/**
 * The heat map's squares for a layer. The last answer stays on screen while the next is read, so each answer
 * says which layer it is: figures are never drawn under another layer's name.
 */
export function useHeatmap(
  tenant: string,
  base: string,
  token: string,
  layer: HeatmapLayer,
  errorMessage: string,
  options: { filters?: HeatmapFilters; enabled?: boolean } = {},
) {
  const { filters, enabled } = options;
  return useStaffQuery<Heatmap & { layer: HeatmapLayer }>({
    queryKey: ['dashboard', tenant, 'heatmap', layer, filters?.unitTypeIds.join(',') ?? '', filters?.min ?? null],
    queryFn: async (accessToken, signal) => ({ ...(await getDashboardHeatmap(tenant, accessToken, layer, signal, filters)), layer }),
    tenant,
    base,
    token,
    errorMessage,
    keepPrevious: true,
    enabled,
  });
}
