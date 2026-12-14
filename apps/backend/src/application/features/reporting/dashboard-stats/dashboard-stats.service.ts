import { Injectable } from '@nestjs/common';
import { municipalToday, type DashboardManagerStats } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { tenantSchemaRef } from '../../../../infrastructure/prisma/tenant-schema-ref';
import { ArrearsReportService } from '../../arrears/arrears-report.service';
import { BuildingsService } from '../../buildings/buildings.service';
import { TreasuryService } from '../../treasury/treasury.service';
import { arrearsStats } from './arrears-stats';
import { collectionStats } from './collection-stats';
import { damageStats } from './damage-stats';
import { nonResidentStats } from './non-resident-stats';
import { requestStats } from './request-stats';
import { surveyStats } from './survey-stats';
import { treasuryStats } from './treasury-stats';
import { unitsByTypeId, unitStats } from './unit-stats';
import { visitStats } from './visit-stats';

/**
 * The dashboard's newer statistics (docs/dashboard-statistics.md), one query file per
 * domain. Read by `ReportingService.getAnalytics` inside its snapshot and cached with the
 * rest; who sees what is `maskAnalytics`'s, after the cache.
 */
@Injectable()
export class DashboardStatsService {
  constructor(
    private readonly tenantContext: TenantContextService,
    private readonly buildings: BuildingsService,
    private readonly arrearsReport: ArrearsReportService,
    private readonly treasuryWallets: TreasuryService,
  ) {}

  /** One query after another: a municipality has one connection, so together they would only queue for it. */
  async read(): Promise<{ unitsByTypeId: Record<string, number>; manager: DashboardManagerStats }> {
    const db = this.tenantContext.prisma;
    const S = tenantSchemaRef(this.tenantContext.schemaName);
    const today = municipalToday();

    const byTypeId = await unitsByTypeId(db, S);
    const units = await unitStats(db, S, today);
    const collection = await collectionStats(db, S);
    const requests = await requestStats(db, S, today);
    const damage = await damageStats(db, S, this.buildings);
    const survey = await surveyStats(db, S);
    const visits = await visitStats(db, S, today);
    const nonResidents = await nonResidentStats(db, S);
    const arrears = await arrearsStats(this.arrearsReport);
    const treasury = await treasuryStats(db, S, today, this.treasuryWallets);
    return {
      unitsByTypeId: byTypeId,
      manager: { units, collection, requests, damage, survey, visits, nonResidents, arrears, treasury },
    };
  }
}
