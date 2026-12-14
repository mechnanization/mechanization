import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../../infrastructure/repositories/audit.repository';
import { ArrearsBatchService } from '../../arrears/arrears-batch.service';
import { ArrearsReportService } from '../../arrears/arrears-report.service';
import { ArrearsService } from '../../arrears/arrears.service';
import { AuditService } from '../../audit/audit.service';
import { BuildingsService } from '../../buildings/buildings.service';
import { TreasuryLedgerService } from '../../treasury/treasury-ledger.service';
import { TreasuryService } from '../../treasury/treasury.service';
import { DashboardStatsService } from './dashboard-stats.service';

/** For specs: the services `DashboardStatsService` reads through, wired as `ApplicationModule` wires them. */
export function dashboardStatsParts(context: TenantContextService, events: EventEmitter2) {
  // Reads only: the audit trail's cache and settings are never reached.
  const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
  const batches = new ArrearsBatchService(context, audit, new ArrearsService(context, audit), events);
  return [
    context,
    new BuildingsService(context, events),
    new ArrearsReportService(context, batches),
    new TreasuryService(context, new TreasuryLedgerService(context), audit),
  ] as const;
}

export const dashboardStatsService = (context: TenantContextService, events: EventEmitter2) =>
  new DashboardStatsService(...dashboardStatsParts(context, events));
