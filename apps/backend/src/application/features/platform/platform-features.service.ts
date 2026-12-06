import { Inject, Injectable } from '@nestjs/common';
import {
  FEATURE_KEYS,
  type ApplyFeatureChangeInput,
  type FeatureChangeInput,
  type FeatureChangePreview,
  type FeatureKey,
  type OpenWorkCount,
  type PlatformFeaturesView,
  type TierKey,
} from '@mechanization/shared-schemas';
import { PLATFORM_TENANT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type { PlatformTenantRepository, PlatformTenantRow } from '../../../domain/interfaces/platform-tenant.interface';
import { ConflictError, NotFoundError, ValidationError } from '../../common/exceptions';
import { TenantService } from '../tenant/tenant.service';
import { planFeatureChange } from './feature-change.plan';
import { OpenWorkReader } from './open-work';
import { featureViews } from './platform-tenants.service';
import type { PlatformActor } from './platform-tenant.plan';

const enabledOf = (row: Pick<PlatformTenantRow, 'features'>): FeatureKey[] =>
  FEATURE_KEYS.filter((key) => row.features.some((feature) => feature.key === key && feature.enabled));

/** Each count as one comparable string, so what the operator was shown can be matched to what is open now. */
const countKey = (count: OpenWorkCount) => `${count.feature}:${count.kind}:${count.count}`;

function view(row: PlatformTenantRow): PlatformFeaturesView {
  return { tier: row.tier as TierKey | null, updatedAt: row.updatedAt.toISOString(), features: featureViews(row) };
}

/**
 * A municipality's features, as the console switches them (docs/platform-admin-plan.md
 * §8.4, Story 7). A change is previewed first and applied with the counts the operator
 * was shown: a disable that would hide open work is refused unless the counts confirmed
 * are the counts that are open now (P8). The write is the registry's `change` (the row
 * locked, `expectedUpdatedAt` compared, the switches and the tier and the audit row in one
 * transaction), followed by `TenantService.evict`, so every process serves the new set
 * within `APP_CONFIG.cache.tenantLocalMaxSeconds` (plan §6).
 *
 * The set is checked closed under `requires` here and again under the row lock: a feature
 * is never left on without what it requires.
 */
@Injectable()
export class PlatformFeaturesService {
  constructor(
    @Inject(PLATFORM_TENANT_REPOSITORY) private readonly tenants: PlatformTenantRepository,
    private readonly tenantCache: TenantService,
    private readonly openWork: OpenWorkReader,
  ) {}

  async get(tenantId: string): Promise<PlatformFeaturesView> {
    return view(await this.require(tenantId));
  }

  /** What a change would leave and what it would hide. Writes nothing. */
  async preview(tenantId: string, change: FeatureChangeInput): Promise<FeatureChangePreview> {
    const row = await this.require(tenantId);
    const plan = planFeatureChange(enabledOf(row), row.tier, change);
    const disabling = plan.writes.filter((write) => !write.enabled).map((write) => write.key);
    return { resulting: plan.resulting, problems: plan.problems, openWork: await this.openWork.read(row, disabling) };
  }

  async apply(tenantId: string, input: ApplyFeatureChangeInput, actor: PlatformActor): Promise<PlatformFeaturesView> {
    const row = await this.require(tenantId);
    const expected = new Date(input.expectedUpdatedAt);
    // The screen's copy is stale: refused before the municipality's schema is read for it.
    if (row.updatedAt.getTime() !== expected.getTime()) {
      throw new ConflictError({
        code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED',
        message: 'The municipality changed since it was loaded',
        params: { updatedAt: row.updatedAt.toISOString() },
      });
    }

    const plan = planFeatureChange(enabledOf(row), row.tier, input);
    if (plan.problems.length > 0) throw setInvalid(plan.problems);

    const disabling = plan.writes.filter((write) => !write.enabled).map((write) => write.key);
    const open = await this.openWork.read(row, disabling);
    // Open work needs confirming, and the confirmation must be of what is open now.
    const confirmed = new Set((input.confirmedOpenWork ?? []).map(countKey));
    if (open.length > 0 && (open.length !== confirmed.size || open.some((count) => !confirmed.has(countKey(count))))) {
      throw new ConflictError({
        code: 'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED',
        message: 'A switch would hide open work that was not confirmed as it stands now',
        details: { openWork: open },
      });
    }

    const changed = await this.tenants.change(tenantId, expected, (locked) => {
      // Decided again from the row under the lock, which `expectedUpdatedAt` has just shown is the one the screen loaded.
      const again = planFeatureChange(enabledOf(locked), locked.tier, input);
      if (again.problems.length > 0) throw setInvalid(again.problems);
      if (again.unchanged) return null;
      return {
        patch: { tier: again.tier },
        features: again.writes,
        changedById: actor.operatorId,
        audit: {
          operatorId: actor.operatorId,
          action: 'tenant.features_change',
          before: { tier: locked.tier, enabled: enabledOf(locked) },
          after: { tier: again.tier, enabled: again.resulting, ...(open.length > 0 ? { openWorkConfirmed: open } : {}) },
          ipAddress: actor.ipAddress ?? null,
          userAgent: actor.userAgent ?? null,
        },
      };
    });
    await this.tenantCache.evict(changed.slug);
    return view(changed);
  }

  private async require(tenantId: string): Promise<PlatformTenantRow> {
    const row = await this.tenants.findById(tenantId);
    if (!row) throw new NotFoundError({ code: 'PLATFORM_TENANT_NOT_FOUND', message: 'No such municipality' });
    return row;
  }
}

function setInvalid(problems: unknown[]): ValidationError {
  return new ValidationError({
    code: 'PLATFORM_FEATURE_SET_INVALID',
    message: 'A feature that is on needs one that is off',
    details: { problems },
  });
}
