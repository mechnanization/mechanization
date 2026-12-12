import { Inject, Injectable } from '@nestjs/common';
import { municipalDayStart, type PlatformAuditEntryView, type PlatformAuditQuery } from '@mechanization/shared-schemas';
import { PLATFORM_AUDIT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type { PlatformAuditRepository } from '../../../domain/interfaces/platform-auth.interface';

/** The day after a `YYYY-MM-DD`, on the calendar (no clock involved). */
function nextDay(day: string): string {
  const next = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + 1));
  return next.toISOString().slice(0, 10);
}

/**
 * The console's audit log, read (docs/platform-admin-plan.md §8.6). `from` and `to`
 * are municipal days, both included: Beirut's midnights, as every other register reads
 * a range of days. The address and the user agent are stored and not shown in v1.
 */
@Injectable()
export class PlatformAuditService {
  constructor(@Inject(PLATFORM_AUDIT_REPOSITORY) private readonly audit: PlatformAuditRepository) {}

  async page(query: PlatformAuditQuery): Promise<{ items: PlatformAuditEntryView[]; total: number }> {
    const { items, total } = await this.audit.page({
      tenantId: query.tenantId,
      operatorId: query.operatorId,
      action: query.action,
      from: query.from ? municipalDayStart(query.from) : undefined,
      to: query.to ? municipalDayStart(nextDay(query.to)) : undefined,
      limit: query.limit,
      offset: query.offset,
    });
    return {
      items: items.map((row) => ({
        id: row.id,
        createdAt: row.createdAt.toISOString(),
        action: row.action,
        operator: row.operator,
        tenant: row.tenant,
        entityType: row.entityType,
        entityId: row.entityId,
        before: row.before,
        after: row.after,
      })),
      total,
    };
  }
}
