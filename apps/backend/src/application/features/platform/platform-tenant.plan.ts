import {
  FEATURE_KEYS,
  TIER_PRESETS,
  featureSetProblems,
  type CreatePlatformTenantInput,
  type DeactivatePlatformTenantInput,
  type FeatureKey,
  type ReactivatePlatformTenantInput,
  type TierKey,
  type UpdatePlatformTenantInput,
} from '@mechanization/shared-schemas';
import type { TenantConfig } from '../../../domain/entities/tenant.entity';
import type {
  PlatformTenantAudit,
  PlatformTenantChange,
  PlatformTenantRow,
  TenantPatch,
} from '../../../domain/interfaces/platform-tenant.interface';
import { ConflictError, ValidationError } from '../../common/exceptions';

/**
 * What each console write to a municipality decides, from the row it locked
 * (docs/platform-admin-plan.md §8.3, decisions P4 and P5). Pure: no I/O, so every
 * rule is tested on its own (`platform-tenant.plan.spec.ts`).
 */

/** The operator acting, and where from: what an audit row records of them. */
export interface PlatformActor {
  operatorId: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

function audit(actor: PlatformActor, action: string, before: unknown, after: unknown): PlatformTenantAudit {
  return { operatorId: actor.operatorId, action, before, after, ipAddress: actor.ipAddress ?? null, userAgent: actor.userAgent ?? null };
}

/**
 * The three letters in front of a رقم مرجعي, as `provisionTenant` has always made
 * them: the prefix given, or the name's first three Latin letters, padded with X.
 */
export function referencePrefixFrom(name: string, prefix?: string): string {
  return (prefix ?? name)
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3)
    .padEnd(3, 'X');
}

/** The features a new municipality starts with: a tier's preset, or the list given. */
export function featuresAtCreation(input: Pick<CreatePlatformTenantInput, 'tier' | 'features'>): {
  tier: TierKey | null;
  enabled: FeatureKey[];
} {
  if (input.tier !== undefined) {
    const preset = TIER_PRESETS[input.tier];
    if (!preset) {
      // The tiers' contents are not decided (docs/open-decisions.md §33, P7): no preset, nothing to apply.
      throw new ValidationError({
        code: 'PLATFORM_TIER_NOT_DEFINED',
        message: 'This tier has no features defined yet',
        params: { tier: input.tier },
      });
    }
    return { tier: input.tier, enabled: [...preset].sort() };
  }
  const enabled = [...new Set(input.features ?? [])].sort();
  const problems = featureSetProblems(enabled);
  if (problems.length > 0) {
    throw new ValidationError({
      code: 'PLATFORM_FEATURE_SET_INVALID',
      message: 'A feature that is on needs one that is off',
      details: { problems },
    });
  }
  return { tier: null, enabled };
}

/** One row per catalogue key, on or off: a key with no row reads as off (plan §3.7), so none is left out. */
export function featureRows(enabled: readonly string[]): { key: FeatureKey; enabled: boolean }[] {
  return FEATURE_KEYS.map((key) => ({ key, enabled: enabled.includes(key) }));
}

/** The features on, as a sorted list. */
function enabledFeatures(row: Pick<PlatformTenantRow, 'features'>): string[] {
  return row.features
    .filter((feature) => feature.enabled)
    .map((feature) => feature.key)
    .sort();
}

/**
 * Whether a creation that found the slug taken is the same request again (plan §8.1:
 * a slug is unique, so creating needs no retry key). The same names, prefix and
 * features is the creation already made; anything else is `TENANT_SLUG_TAKEN`.
 */
export function isSameCreation(
  existing: PlatformTenantRow,
  wanted: { name: string; nameAr: string; referencePrefix: string; tier: string | null; enabled: string[] },
): boolean {
  return (
    existing.name === wanted.name &&
    existing.nameAr === wanted.nameAr &&
    existing.referencePrefix === wanted.referencePrefix &&
    existing.tier === wanted.tier &&
    JSON.stringify(enabledFeatures(existing)) === JSON.stringify([...wanted.enabled].sort())
  );
}

/**
 * An edit (P4): the names, the branding and the phone always; the prefix only until
 * a رقم مرجعي was issued (`prefixFrozen`). Only what differs is written and audited;
 * an edit that changes nothing answers null.
 */
export function planEdit(
  current: PlatformTenantRow,
  input: UpdatePlatformTenantInput,
  prefixFrozen: boolean,
  actor: PlatformActor,
): PlatformTenantChange | null {
  const patch: TenantPatch = {};
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  const set = <K extends 'name' | 'nameAr' | 'referencePrefix'>(key: K, value: string | undefined) => {
    if (value === undefined || value === current[key]) return;
    patch[key] = value;
    before[key] = current[key];
    after[key] = value;
  };

  set('name', input.name);
  set('nameAr', input.nameAr);
  if (input.referencePrefix !== undefined && input.referencePrefix !== current.referencePrefix && prefixFrozen) {
    throw new ConflictError({
      code: 'TENANT_REFERENCE_PREFIX_FROZEN',
      message: 'The reference prefix cannot change once a reference was issued',
    });
  }
  set('referencePrefix', input.referencePrefix);

  const config: TenantConfig = { ...(current.config ?? {}) };
  let configChanged = false;
  if (input.branding !== undefined && JSON.stringify(input.branding) !== JSON.stringify(current.config?.branding ?? {})) {
    before.branding = current.config?.branding ?? null;
    after.branding = input.branding;
    config.branding = input.branding;
    configChanged = true;
  }
  if (input.supportPhone !== undefined && input.supportPhone !== current.config?.supportPhone) {
    before.supportPhone = current.config?.supportPhone ?? null;
    after.supportPhone = input.supportPhone;
    config.supportPhone = input.supportPhone;
    configChanged = true;
  }
  if (configChanged) patch.config = config;

  if (Object.keys(patch).length === 0) return null;
  return { patch, audit: audit(actor, 'tenant.update', before, after) };
}

/** The typed confirmation (P5): the municipality's own slug, compared as the schema folded it. */
function assertConfirmed(current: PlatformTenantRow, confirmSlug: string): void {
  if (confirmSlug !== current.slug) {
    throw new ValidationError({
      code: 'PLATFORM_CONFIRMATION_MISMATCH',
      message: 'The confirmation is not the municipality slug',
    });
  }
}

/**
 * Deactivation (P5): the record of who, when and why beside `isActive`, which is
 * what `assertServable()` and `listActive()` read. The CHECKs of 0002 hold the
 * three together and only on an inactive row.
 */
export function planDeactivate(
  current: PlatformTenantRow,
  input: Pick<DeactivatePlatformTenantInput, 'reason' | 'confirmSlug'>,
  actor: PlatformActor,
  now: Date,
): PlatformTenantChange {
  assertConfirmed(current, input.confirmSlug);
  if (!current.isActive) {
    throw new ConflictError({ code: 'TENANT_ALREADY_INACTIVE', message: 'The municipality is already inactive' });
  }
  return {
    patch: { isActive: false, deactivatedAt: now, deactivatedById: actor.operatorId, deactivationReason: input.reason },
    audit: audit(actor, 'tenant.deactivate', { isActive: true }, { isActive: false, reason: input.reason }),
  };
}

/** Reactivation clears the record; its history stays in `platform_audit_log`. */
export function planReactivate(
  current: PlatformTenantRow,
  input: Pick<ReactivatePlatformTenantInput, 'confirmSlug'>,
  actor: PlatformActor,
): PlatformTenantChange {
  assertConfirmed(current, input.confirmSlug);
  if (current.isActive) {
    throw new ConflictError({ code: 'TENANT_ALREADY_ACTIVE', message: 'The municipality is already active' });
  }
  return {
    patch: { isActive: true, deactivatedAt: null, deactivatedById: null, deactivationReason: null },
    audit: audit(
      actor,
      'tenant.reactivate',
      { isActive: false, reason: current.deactivationReason },
      { isActive: true },
    ),
  };
}

/** A retry puts a FAILED provisioning back in the job's queue; any other state is refused. */
export function planRetry(current: PlatformTenantRow, actor: PlatformActor): PlatformTenantChange {
  if (current.provisioningStatus !== 'FAILED') {
    throw new ConflictError({
      code: 'PLATFORM_PROVISIONING_NOT_FAILED',
      message: 'Only a failed provisioning is retried',
      params: { status: current.provisioningStatus },
    });
  }
  return {
    patch: { provisioningStatus: 'PENDING', provisioningError: null },
    audit: audit(
      actor,
      'tenant.provisioning_retry',
      { provisioningStatus: 'FAILED', provisioningError: current.provisioningError },
      { provisioningStatus: 'PENDING' },
    ),
  };
}

/**
 * The error a failed provisioning keeps, from a fixed list: a code, and for a
 * migration its file's name. Never the raw error, which can carry a host or a
 * connection string (plan §3.6).
 */
export function provisioningErrorOf(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  const message = error instanceof Error ? error.message : '';
  const migration = /^Migration '([0-9A-Za-z_]{1,100})' failed/.exec(message);
  if (migration) return `MIGRATION_FAILED: ${migration[1]}`;
  if (code === '42501') return 'PERMISSION_DENIED';
  if (code === '55P03') return 'LOCK_TIMEOUT';
  if (code === '57014') return 'STATEMENT_TIMEOUT';
  if (typeof code === 'string' && /^(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH)$/.test(code)) return 'DATABASE_UNREACHABLE';
  if (/^Refusing to run DDL against unsafe schema name/.test(message)) return 'SCHEMA_NAME_INVALID';
  return 'UNEXPECTED';
}

/** The error kept when a claimed row's schema name is not the one its slug derives: no DDL is run on it. */
export const SCHEMA_NAME_INCONSISTENT = 'SCHEMA_NAME_INCONSISTENT';
