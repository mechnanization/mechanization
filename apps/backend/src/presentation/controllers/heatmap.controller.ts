import { Controller, Get, Query } from '@nestjs/common';
import { DASHBOARD_STATS_ROLES, heatmapQuerySchema, type HeatmapQuery } from '@mechanization/shared-schemas';
import { ValidationError } from '../../application/common/exceptions';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { HeatmapService } from '../../application/features/reporting/heatmap/heatmap.service';
import { CurrentTenant } from '../decorators/current-user.decorator';
import { Feature } from '../decorators/feature.decorator';
import { Roles } from '../decorators/roles.decorator';

/**
 * The dashboard's heat map: people, units, overdue money or survey progress by 150 m
 * square (DR-17). A route of its own, not a part of `dashboard/analytics`, because its
 * answer depends on the filters. The server drops a square with too few units.
 */
@Feature('reporting', 'buildings', 'cadastre')
@Controller('t/:tenantSlug/dashboard/heatmap')
export class HeatmapController {
  constructor(private readonly heatmap: HeatmapService) {}

  @Roles(...DASHBOARD_STATS_ROLES)
  @Get()
  read(
    @Query(new ZodValidationPipe(heatmapQuerySchema)) query: HeatmapQuery,
    @CurrentTenant('features') features: readonly string[],
  ) {
    // One layer of the four is about fees, so it cannot be the route's `@Feature`.
    if (query.layer === 'arrears' && !features.includes('fees')) {
      throw new ValidationError({ code: 'INVALID_QUERY_VALUE', message: 'The arrears layer needs the fees feature.' });
    }
    return this.heatmap.read(query);
  }
}
