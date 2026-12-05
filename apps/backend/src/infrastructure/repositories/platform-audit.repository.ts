import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/registry-client';
import { PlatformAuditInput, PlatformAuditRepository } from '../../domain/interfaces/platform-auth.interface';
import { RegistryPrismaService } from '../prisma/registry-prisma.service';

/** The console's audit log, append-only in the registry (triggers refuse UPDATE, DELETE and TRUNCATE). */
@Injectable()
export class PrismaPlatformAuditRepository implements PlatformAuditRepository {
  constructor(private readonly registry: RegistryPrismaService) {}

  async record(entry: PlatformAuditInput): Promise<void> {
    await this.registry.platformAuditEntry.create({
      data: {
        operatorId: entry.operatorId,
        action: entry.action,
        tenantId: entry.tenantId ?? null,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        before: json(entry.before),
        after: json(entry.after),
        ipAddress: entry.ipAddress ?? null,
        userAgent: entry.userAgent ?? null,
      },
    });
  }
}

/** A JSON column left NULL, rather than the JSON value `null`, when there is nothing to keep. */
function json(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === undefined || value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}
