import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURE_KEYS,
  type CreatePlatformTenantInput,
  type DeactivatePlatformTenantInput,
  type FeatureKey,
  type PlatformFeatureSwitchView,
  type PlatformTenantListItem,
  type PlatformTenantListQuery,
  type PlatformTenantView,
  type ReactivatePlatformTenantInput,
  type RetryPlatformProvisioningInput,
  type TierKey,
  type UpdatePlatformTenantInput,
} from '@mechanization/shared-schemas';
import { TenantSlug } from '../../../domain/value-objects/tenant-slug.vo';
import { PLATFORM_TENANT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type {
  PlatformTenantListRow,
  PlatformTenantRepository,
  PlatformTenantRow,
} from '../../../domain/interfaces/platform-tenant.interface';
import { TenantRunner } from '../../../infrastructure/context/tenant-runner';
import { ConflictError, NotFoundError } from '../../common/exceptions';
import { TenantService } from '../tenant/tenant.service';
import {
  PlatformActor,
  featureRows,
  featuresAtCreation,
  isSameCreation,
  planDeactivate,
  planEdit,
  planReactivate,
  planRetry,
  referencePrefixFrom,
} from './platform-tenant.plan';

/**
 * The console's municipalities (docs/platform-admin-plan.md §8.3, Story 6): the list,
 * one municipality, and the writes on its registry row. Every write goes through
 * `PlatformTenantRepository.change` — the row locked, `expectedUpdatedAt` compared,
 * the rule decided under the lock (`platform-tenant.plan.ts`), the write and its
 * audit row in one transaction — and is followed, once committed, by
 * `TenantService.evict`, so every process serves the change within
 * `APP_CONFIG.cache.tenantLocalMaxSeconds` (plan §6).
 *
 * The operator reads the registry, never a municipality's rows (plan §4.5). The one
 * read in a municipality's schema is whether it has issued a رقم مرجعي, answered
 * as a yes or no.
 */
@Injectable()
export class PlatformTenantsService {
  constructor(
    @Inject(PLATFORM_TENANT_REPOSITORY) private readonly tenants: PlatformTenantRepository,
    private readonly tenantCache: TenantService,
    private readonly runner: TenantRunner,
  ) {}

  async list(query: PlatformTenantListQuery): Promise<{ items: PlatformTenantListItem[]; total: number }> {
    const { items, total } = await this.tenants.list(query);
    return { items: items.map(listItem), total };
  }

  async get(id: string): Promise<PlatformTenantView> {
    const row = await this.require(id);
    return view(row, await this.prefixFrozen(row));
  }

  /**
   * Registers a municipality, PENDING, with its features; the provisioning job
   * builds its schema (plan §7). A slug already taken by the same creation answers
   * that municipality (no retry key is needed: the slug is unique); taken by any
   * other, `TENANT_SLUG_TAKEN`.
   */
  async create(input: CreatePlatformTenantInput, actor: PlatformActor): Promise<PlatformTenantView> {
    const slug = TenantSlug.parseNew(input.slug);
    const { tier, enabled } = featuresAtCreation(input);
    const referencePrefix = referencePrefixFrom(input.name, input.referencePrefix);

    const result = await this.tenants.create(
      {
        slug: slug.value,
        name: input.name,
        nameAr: input.nameAr,
        schemaName: slug.schemaName,
        referencePrefix,
        tier,
        features: featureRows(enabled),
        operatorId: actor.operatorId,
      },
      {
        operatorId: actor.operatorId,
        action: 'tenant.create',
        before: null,
        after: { slug: slug.value, name: input.name, nameAr: input.nameAr, referencePrefix, tier, features: enabled },
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
      },
    );

    if (result.created) return view(result.row, false);
    if (isSameCreation(result.existing, { name: input.name, nameAr: input.nameAr, referencePrefix, tier, enabled })) {
      return view(result.existing, await this.prefixFrozen(result.existing));
    }
    throw new ConflictError({ code: 'TENANT_SLUG_TAKEN', message: 'That municipality slug is taken' });
  }

  async update(id: string, input: UpdatePlatformTenantInput, actor: PlatformActor): Promise<PlatformTenantView> {
    const current = await this.require(id);
    // Read only when the prefix would change: it is the one field with a condition outside the registry.
    const frozen =
      input.referencePrefix !== undefined && input.referencePrefix !== current.referencePrefix
        ? await this.prefixFrozen(current)
        : false;
    const row = await this.tenants.change(id, new Date(input.expectedUpdatedAt), (locked) => planEdit(locked, input, frozen, actor));
    await this.tenantCache.evict(row.slug);
    return view(row, await this.prefixFrozen(row));
  }

  /** Deactivation is refused on the next request, staff, citizen or public alike, and the jobs skip it. */
  async deactivate(id: string, input: DeactivatePlatformTenantInput, actor: PlatformActor, now: Date = new Date()): Promise<PlatformTenantView> {
    const row = await this.tenants.change(id, new Date(input.expectedUpdatedAt), (locked) => planDeactivate(locked, input, actor, now));
    await this.tenantCache.evict(row.slug);
    return view(row, await this.prefixFrozen(row));
  }

  async reactivate(id: string, input: ReactivatePlatformTenantInput, actor: PlatformActor): Promise<PlatformTenantView> {
    const row = await this.tenants.change(id, new Date(input.expectedUpdatedAt), (locked) => planReactivate(locked, input, actor));
    await this.tenantCache.evict(row.slug);
    return view(row, await this.prefixFrozen(row));
  }

  /** A FAILED provisioning back in the job's queue; the job picks it up within a minute. */
  async retryProvisioning(id: string, input: RetryPlatformProvisioningInput, actor: PlatformActor): Promise<PlatformTenantView> {
    const row = await this.tenants.change(id, new Date(input.expectedUpdatedAt), (locked) => planRetry(locked, actor));
    return view(row, await this.prefixFrozen(row));
  }

  private async require(id: string): Promise<PlatformTenantRow> {
    const row = await this.tenants.findById(id);
    if (!row) throw new NotFoundError({ code: 'PLATFORM_TENANT_NOT_FOUND', message: 'No such municipality' });
    return row;
  }

  /**
   * Whether the municipality has issued a رقم مرجعي (P4): the prefix is frozen from
   * then on. Read in its own schema, one id and never a row returned; a municipality
   * never provisioned has no schema, and so no reference.
   */
  private async prefixFrozen(row: PlatformTenantRow): Promise<boolean> {
    if (!row.provisionedAt) return false;
    const issued = await this.runner.runAsTenant(row, (prisma) =>
      prisma.user.findFirst({ where: { referenceNumber: { not: null } }, select: { id: true } }),
    );
    return issued !== null;
  }
}

function listItem(row: PlatformTenantListRow): PlatformTenantListItem {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    nameAr: row.nameAr,
    isActive: row.isActive,
    provisioningStatus: row.provisioningStatus,
    tier: row.tier as TierKey | null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Every catalogue key, in the catalogue's order; a key with no row is off, with no change recorded. */
export function featureViews(row: PlatformTenantRow): PlatformFeatureSwitchView[] {
  const byKey = new Map(row.features.map((feature) => [feature.key, feature]));
  return FEATURE_KEYS.map((key: FeatureKey) => {
    const feature = byKey.get(key);
    return {
      key,
      enabled: feature?.enabled ?? false,
      changedAt: feature ? feature.changedAt.toISOString() : null,
      changedBy: feature?.changedBy ?? null,
    };
  });
}

/** A municipality as the console shows it. Never `adminPathSegment` or `schemaName`. */
function view(row: PlatformTenantRow, referencePrefixFrozen: boolean): PlatformTenantView {
  return {
    ...listItem(row),
    referencePrefix: row.referencePrefix,
    referencePrefixFrozen,
    branding: row.config?.branding ?? {},
    supportPhone: row.config?.supportPhone ?? null,
    deactivation:
      row.deactivatedAt && row.deactivationReason
        ? { at: row.deactivatedAt.toISOString(), by: row.deactivatedBy, reason: row.deactivationReason }
        : null,
    provisioning: {
      status: row.provisioningStatus,
      error: row.provisioningError,
      attemptedAt: row.provisioningAttemptedAt?.toISOString() ?? null,
      provisionedAt: row.provisionedAt?.toISOString() ?? null,
    },
    features: featureViews(row),
  };
}

