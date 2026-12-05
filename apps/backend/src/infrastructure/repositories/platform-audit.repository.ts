import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/registry-client';
import {
  PlatformAuditFilter,
  PlatformAuditInput,
  PlatformAuditRepository,
  PlatformAuditRow,
} from '../../domain/interfaces/platform-auth.interface';
import { RegistryPrismaService } from '../prisma/registry-prisma.service';

/** The console's audit log, append-only in the registry (triggers refuse UPDATE, DELETE and TRUNCATE). */
@Injectable()
export class PrismaPlatformAuditRepository implements PlatformAuditRepository {
  constructor(private readonly registry: RegistryPrismaService) {}

  async record(entry: PlatformAuditInput): Promise<void> {
    await this.registry.platformAuditEntry.create({ data: platformAuditData(entry) });
  }

  async page(filter: PlatformAuditFilter): Promise<{ items: PlatformAuditRow[]; total: number }> {
    const where: Prisma.PlatformAuditEntryWhereInput = {
      ...(filter.tenantId ? { tenantId: filter.tenantId } : {}),
      ...(filter.operatorId ? { operatorId: filter.operatorId } : {}),
      ...(filter.action ? { action: filter.action } : {}),
      ...(filter.from || filter.to
        ? { createdAt: { ...(filter.from ? { gte: filter.from } : {}), ...(filter.to ? { lt: filter.to } : {}) } }
        : {}),
    };
    // One transaction, so the page and its count are read from the same moment.
    const [rows, total] = await this.registry.$transaction([
      this.registry.platformAuditEntry.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: filter.offset,
        take: filter.limit,
        select: {
          id: true,
          createdAt: true,
          action: true,
          entityType: true,
          entityId: true,
          before: true,
          after: true,
          operator: { select: { id: true, displayName: true } },
          tenant: { select: { id: true, slug: true } },
        },
      }),
      this.registry.platformAuditEntry.count({ where }),
    ]);
    return { items: rows, total };
  }
}

/** The insert of one audit row, shared with the writes that file theirs in their own transaction. */
export function platformAuditData(entry: PlatformAuditInput): Prisma.PlatformAuditEntryUncheckedCreateInput {
  return {
    operatorId: entry.operatorId,
    action: entry.action,
    tenantId: entry.tenantId ?? null,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    before: json(entry.before),
    after: json(entry.after),
    ipAddress: entry.ipAddress ?? null,
    userAgent: entry.userAgent ?? null,
  };
}

/** A JSON column left NULL, rather than the JSON value `null`, when there is nothing to keep. */
function json(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === undefined || value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}
