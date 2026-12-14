import { Injectable } from '@nestjs/common';
import { municipalToday, type DashboardManagerStats } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { tenantSchemaRef } from '../../../../infrastructure/prisma/tenant-schema-ref';
import { collectionStats } from './collection-stats';
import { requestStats } from './request-stats';
import { unitsByTypeId, unitStats } from './unit-stats';

/**
 * The dashboard's newer statistics (docs/dashboard-statistics.md), one query file per
 * domain. Read by `ReportingService.getAnalytics` inside its snapshot and cached with the
 * rest; who sees what is `maskAnalytics`'s, after the cache.
 */
@Injectable()
export class DashboardStatsService {
  constructor(private readonly tenantContext: TenantContextService) {}

  /** One query after another: a municipality has one connection, so together they would only queue for it. */
  async read(): Promise<{ unitsByTypeId: Record<string, number>; manager: DashboardManagerStats }> {
    const db = this.tenantContext.prisma;
    const S = tenantSchemaRef(this.tenantContext.schemaName);
    const today = municipalToday();

    const byTypeId = await unitsByTypeId(db, S);
    const units = await unitStats(db, S, Number(today.slice(0, 4)));
    const collection = await collectionStats(db, S);
    const requests = await requestStats(db, S, today);
    return { unitsByTypeId: byTypeId, manager: { units, collection, requests } };
  }
}
