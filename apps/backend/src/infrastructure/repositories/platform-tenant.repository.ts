import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { Prisma } from '../../generated/registry-client';
import { ConflictError, NotFoundError } from '../../domain/errors/domain-error';
import type { TenantConfig } from '../../domain/entities/tenant.entity';
import type {
  ClaimedTenant,
  NewPlatformTenant,
  PlatformTenantAudit,
  PlatformTenantChange,
  PlatformTenantCreateResult,
  PlatformTenantListFilter,
  PlatformTenantListRow,
  PlatformTenantRepository,
  PlatformTenantRow,
  ProvisioningOutcome,
} from '../../domain/interfaces/platform-tenant.interface';
import { isUniqueViolationOn } from '../prisma/prisma-errors';
import { RegistryPrismaService } from '../prisma/registry-prisma.service';
import { platformAuditData } from './platform-audit.repository';

/**
 * The console's writes to a municipality's registry row (docs/platform-admin-plan.md
 * §8.1, §9.3). Every write and its `platform_audit_log` row share one `$transaction`:
 * there is no `runInTenantTransaction` for the registry, and a write that committed
 * without its row is what P14 forbids. Every write touches `tenants.updatedAt`
 * (Prisma's `@updatedAt`, or by hand in raw SQL), so `expectedUpdatedAt` sees it.
 */

const ACTOR = { select: { id: true, displayName: true } } as const;

const ROW_SELECT = {
  id: true,
  slug: true,
  name: true,
  nameAr: true,
  schemaName: true,
  referencePrefix: true,
  config: true,
  isActive: true,
  provisionedAt: true,
  tier: true,
  deactivatedAt: true,
  deactivatedBy: ACTOR,
  deactivationReason: true,
  provisioningStatus: true,
  provisioningError: true,
  provisioningAttemptedAt: true,
  updatedAt: true,
  features: {
    select: { featureKey: true, enabled: true, changedAt: true, changedBy: ACTOR },
    orderBy: { featureKey: 'asc' },
  },
} satisfies Prisma.TenantSelect;

type SelectedRow = Prisma.TenantGetPayload<{ select: typeof ROW_SELECT }>;

/** Bounds of one write's transaction: a row lock waits this long, never a request's whole life. */
const WRITE_TRANSACTION = { maxWait: 5_000, timeout: 10_000 } as const;

/** Tries at a fresh admin path segment before giving up on a creation (six hex digits rarely collide). */
const ADMIN_PATH_ATTEMPTS = 3;

/**
 * Obscure admin path segment, as `provisionTenant` has always made it. Scan-deterrence
 * only: the guards are the protection, and nothing depends on it staying secret.
 */
function adminPathSegment(): string {
  return `admin-portal-${randomBytes(3).toString('hex')}`;
}

function toRow(row: SelectedRow): PlatformTenantRow {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameAr: row.nameAr,
    schemaName: row.schemaName,
    referencePrefix: row.referencePrefix,
    config: (row.config as TenantConfig | null) ?? null,
    isActive: row.isActive,
    provisionedAt: row.provisionedAt,
    tier: row.tier,
    deactivatedAt: row.deactivatedAt,
    deactivatedBy: row.deactivatedBy,
    deactivationReason: row.deactivationReason,
    provisioningStatus: row.provisioningStatus,
    provisioningError: row.provisioningError,
    provisioningAttemptedAt: row.provisioningAttemptedAt,
    updatedAt: row.updatedAt,
    features: row.features.map((feature) => ({
      key: feature.featureKey,
      enabled: feature.enabled,
      changedAt: feature.changedAt,
      changedBy: feature.changedBy,
    })),
  };
}

function statusWhere(status: PlatformTenantListFilter['status']): Prisma.TenantWhereInput {
  switch (status) {
    case 'ACTIVE':
      return { isActive: true, provisioningStatus: 'READY' };
    case 'INACTIVE':
      return { isActive: false };
    case 'PROVISIONING':
      return { provisioningStatus: { in: ['PENDING', 'PROVISIONING'] } };
    case 'FAILED':
      return { provisioningStatus: 'FAILED' };
    default:
      return {};
  }
}

@Injectable()
export class PrismaPlatformTenantRepository implements PlatformTenantRepository {
  constructor(private readonly registry: RegistryPrismaService) {}

  async list(filter: PlatformTenantListFilter): Promise<{ items: PlatformTenantListRow[]; total: number }> {
    const search = filter.search?.trim();
    const where: Prisma.TenantWhereInput = {
      ...statusWhere(filter.status),
      ...(search
        ? {
            OR: [
              { slug: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
              { nameAr: { contains: search } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.registry.$transaction([
      this.registry.tenant.findMany({
        where,
        orderBy: { slug: 'asc' },
        skip: filter.offset,
        take: filter.limit,
        select: { id: true, slug: true, name: true, nameAr: true, isActive: true, provisioningStatus: true, tier: true, updatedAt: true },
      }),
      this.registry.tenant.count({ where }),
    ]);
    return { items, total };
  }

  async findById(id: string): Promise<PlatformTenantRow | null> {
    const row = await this.registry.tenant.findUnique({ where: { id }, select: ROW_SELECT });
    return row ? toRow(row) : null;
  }

  async findBySlug(slug: string): Promise<PlatformTenantRow | null> {
    const row = await this.registry.tenant.findUnique({ where: { slug }, select: ROW_SELECT });
    return row ? toRow(row) : null;
  }

  async create(input: NewPlatformTenant, audit: PlatformTenantAudit): Promise<PlatformTenantCreateResult> {
    for (let attempt = 1; ; attempt++) {
      try {
        const row = await this.registry.$transaction(async (tx) => {
          const created = await tx.tenant.create({
            data: {
              slug: input.slug,
              name: input.name,
              nameAr: input.nameAr,
              schemaName: input.schemaName,
              adminPathSegment: adminPathSegment(),
              referencePrefix: input.referencePrefix,
              config: {},
              isActive: true,
              tier: input.tier,
              provisioningStatus: 'PENDING',
              features: {
                create: input.features.map((feature) => ({
                  featureKey: feature.key,
                  enabled: feature.enabled,
                  changedById: input.operatorId,
                })),
              },
            },
            select: ROW_SELECT,
          });
          await tx.platformAuditEntry.create({
            data: platformAuditData({ ...audit, tenantId: created.id, entityType: 'Tenant', entityId: created.id }),
          });
          return created;
        }, WRITE_TRANSACTION);
        return { created: true, row: toRow(row) };
      } catch (error) {
        if (isUniqueViolationOn(error, 'slug') || isUniqueViolationOn(error, 'schemaName')) {
          const existing = await this.findBySlug(input.slug);
          if (existing) return { created: false, existing };
        }
        if (isUniqueViolationOn(error, 'adminPathSegment') && attempt < ADMIN_PATH_ATTEMPTS) continue;
        throw error;
      }
    }
  }

  async change(
    id: string,
    expectedUpdatedAt: Date | null,
    decide: (current: PlatformTenantRow) => PlatformTenantChange | null,
  ): Promise<PlatformTenantRow> {
    const row = await this.registry.$transaction(async (tx) => {
      // The lock first, so `decide` reads the row no other write can change before this one commits.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "tenants" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = locked.length > 0 ? await tx.tenant.findUnique({ where: { id }, select: ROW_SELECT }) : null;
      if (!current) {
        throw new NotFoundError({ code: 'PLATFORM_TENANT_NOT_FOUND', message: 'No such municipality' });
      }
      if (expectedUpdatedAt && current.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
        throw new ConflictError({
          code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED',
          message: 'The municipality changed since it was loaded',
          params: { updatedAt: current.updatedAt.toISOString() },
        });
      }

      const change = decide(toRow(current));
      if (!change) return current;
      const { patch, audit } = change;
      const { config, ...columns } = patch;
      // The switches first, so the row read back below carries them.
      for (const feature of change.features ?? []) {
        await tx.tenantFeature.upsert({
          where: { tenantId_featureKey: { tenantId: id, featureKey: feature.key } },
          create: { tenantId: id, featureKey: feature.key, enabled: feature.enabled, changedById: change.changedById ?? null },
          update: { enabled: feature.enabled, changedAt: new Date(), changedById: change.changedById ?? null },
        });
      }
      const updated = await tx.tenant.update({
        where: { id },
        // `updatedAt` always: a change of switches alone writes no tenants column, and `expectedUpdatedAt` must see it.
        data: { ...columns, ...(config !== undefined ? { config: config as Prisma.InputJsonValue } : {}), updatedAt: new Date() },
        select: ROW_SELECT,
      });
      await tx.platformAuditEntry.create({
        data: platformAuditData({ ...audit, tenantId: id, entityType: 'Tenant', entityId: id }),
      });
      return updated;
    }, WRITE_TRANSACTION);
    return toRow(row);
  }

  async provisionable(now: Date, timeoutMinutes: number): Promise<ClaimedTenant[]> {
    const stale = new Date(now.getTime() - timeoutMinutes * 60_000);
    return this.registry.tenant.findMany({
      where: {
        OR: [
          { provisioningStatus: 'PENDING' },
          { provisioningStatus: 'PROVISIONING', OR: [{ provisioningAttemptedAt: null }, { provisioningAttemptedAt: { lt: stale } }] },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, slug: true, schemaName: true },
    });
  }

  /**
   * The claim of plan §7, one conditional update: a PENDING row, or a PROVISIONING
   * one whose claim is older than the timeout (a crashed run). FAILED is not taken
   * here: the operator's retry puts it back to PENDING.
   */
  async claim(id: string, now: Date, timeoutMinutes: number, options: { force?: boolean } = {}): Promise<ClaimedTenant | null> {
    const stale = new Date(now.getTime() - timeoutMinutes * 60_000);
    const rows = options.force
      ? await this.registry.$queryRaw<ClaimedTenant[]>`
          UPDATE "tenants"
             SET "provisioningStatus" = 'PROVISIONING', "provisioningAttemptedAt" = ${now}, "updatedAt" = ${now}
           WHERE "id" = ${id}::uuid
       RETURNING "id", "slug", "schemaName"`
      : await this.registry.$queryRaw<ClaimedTenant[]>`
          UPDATE "tenants"
             SET "provisioningStatus" = 'PROVISIONING', "provisioningAttemptedAt" = ${now}, "updatedAt" = ${now}
           WHERE "id" = ${id}::uuid
             AND ("provisioningStatus" = 'PENDING'
                  OR ("provisioningStatus" = 'PROVISIONING'
                      AND ("provisioningAttemptedAt" IS NULL OR "provisioningAttemptedAt" < ${stale})))
       RETURNING "id", "slug", "schemaName"`;
    return rows[0] ?? null;
  }

  async finishProvisioning(id: string, outcome: ProvisioningOutcome, now: Date): Promise<void> {
    await this.registry.$transaction(async (tx) => {
      const current = await tx.tenant.findUnique({ where: { id }, select: { provisionedAt: true } });
      if (!current) throw new NotFoundError({ code: 'PLATFORM_TENANT_NOT_FOUND', message: 'No such municipality' });
      await tx.tenant.update({
        where: { id },
        data: outcome.ok
          ? { provisioningStatus: 'READY', provisioningError: null, provisionedAt: current.provisionedAt ?? now }
          : { provisioningStatus: 'FAILED', provisioningError: outcome.error },
      });
      await tx.platformAuditEntry.create({
        data: platformAuditData({
          operatorId: null,
          action: outcome.ok ? 'tenant.provisioned' : 'tenant.provisioning_failed',
          tenantId: id,
          entityType: 'Tenant',
          entityId: id,
          after: outcome.ok ? { applied: outcome.applied, skipped: outcome.skipped } : { error: outcome.error },
        }),
      });
    }, WRITE_TRANSACTION);
  }
}
