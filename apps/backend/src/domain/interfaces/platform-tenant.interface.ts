import type { TenantConfig } from '../entities/tenant.entity';
import type { PlatformAuditInput } from './platform-auth.interface';

/**
 * The System Admin console's view of the registry's municipalities
 * (docs/platform-admin-plan.md §8.3, §9.3). Application code reaches the registry
 * only through these ports: it may not import `RegistryPrismaService`.
 */

type TenantProvisioningState = 'PENDING' | 'PROVISIONING' | 'READY' | 'FAILED';

/** Who did something, as the console shows them. */
interface PlatformActorRef {
  id: string;
  displayName: string;
}

interface PlatformTenantFeatureRow {
  key: string;
  enabled: boolean;
  changedAt: Date;
  changedBy: PlatformActorRef | null;
}

/** One municipality, every registry fact the console uses. `adminPathSegment` is not here. */
export interface PlatformTenantRow {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  schemaName: string;
  referencePrefix: string;
  config: TenantConfig | null;
  isActive: boolean;
  provisionedAt: Date | null;
  tier: string | null;
  deactivatedAt: Date | null;
  deactivatedBy: PlatformActorRef | null;
  deactivationReason: string | null;
  provisioningStatus: TenantProvisioningState;
  provisioningError: string | null;
  provisioningAttemptedAt: Date | null;
  updatedAt: Date;
  features: PlatformTenantFeatureRow[];
}

export type PlatformTenantListRow = Pick<
  PlatformTenantRow,
  'id' | 'slug' | 'name' | 'nameAr' | 'isActive' | 'provisioningStatus' | 'tier' | 'updatedAt'
>;

/** What the list may be narrowed to (the shared `PLATFORM_TENANT_STATUS`). */
export interface PlatformTenantListFilter {
  search?: string;
  status?: 'ACTIVE' | 'INACTIVE' | 'PROVISIONING' | 'FAILED';
  limit: number;
  offset: number;
}

/** A municipality to register: PENDING, its features written with it. */
export interface NewPlatformTenant {
  slug: string;
  name: string;
  nameAr: string;
  schemaName: string;
  referencePrefix: string;
  tier: string | null;
  /** One entry per catalogue key, on or off. */
  features: { key: string; enabled: boolean }[];
  /** Who registered it; null for the CLI. */
  operatorId: string | null;
}

/** The columns a console write may set. Anything absent is left as it is. */
export interface TenantPatch {
  name?: string;
  nameAr?: string;
  config?: TenantConfig;
  referencePrefix?: string;
  /** The tier preset last applied; null when none was, or the set was changed by hand (plan §3.6). */
  tier?: string | null;
  isActive?: boolean;
  deactivatedAt?: Date | null;
  deactivatedById?: string | null;
  deactivationReason?: string | null;
  provisioningStatus?: TenantProvisioningState;
  provisioningError?: string | null;
}

/** The audit row of a write; the repository files it under the municipality. */
export type PlatformTenantAudit = Pick<PlatformAuditInput, 'operatorId' | 'action' | 'before' | 'after' | 'ipAddress' | 'userAgent'>;

/** What a write does to the row it locked, decided from that row. */
export interface PlatformTenantChange {
  patch: TenantPatch;
  audit: PlatformTenantAudit;
  /**
   * Feature switches to write with the row, each an upsert of its own `tenant_features` row stamped with
   * who and when. Only the keys that change: a key with no row already reads as off (plan §3.7).
   */
  features?: { key: string; enabled: boolean }[];
  /** Who the switches are stamped with; null for a script. */
  changedById?: string | null;
}

export type PlatformTenantCreateResult = { created: true; row: PlatformTenantRow } | { created: false; existing: PlatformTenantRow };

/** A municipality claimed for provisioning: what the run needs, nothing else. */
export interface ClaimedTenant {
  id: string;
  slug: string;
  schemaName: string;
}

export type ProvisioningOutcome = { ok: true; applied: number; skipped: number } | { ok: false; error: string };

export interface PlatformTenantRepository {
  list(filter: PlatformTenantListFilter): Promise<{ items: PlatformTenantListRow[]; total: number }>;
  findById(id: string): Promise<PlatformTenantRow | null>;
  findBySlug(slug: string): Promise<PlatformTenantRow | null>;

  /**
   * Registers a municipality, its features and its audit row in one transaction.
   * A slug or schema name already taken answers the row that holds it.
   */
  create(input: NewPlatformTenant, audit: PlatformTenantAudit): Promise<PlatformTenantCreateResult>;

  /**
   * One write to a municipality: the row locked, `expectedUpdatedAt` compared
   * (`PLATFORM_TENANT_CHANGED_SINCE_LOADED`; null skips the check, for the CLI),
   * `decide` asked under the lock, the patch and its audit row written together.
   * `decide` may throw a refusal, which rolls everything back, or answer null: nothing
   * to change, so nothing is written and no audit row is filed.
   */
  change(id: string, expectedUpdatedAt: Date | null, decide: (current: PlatformTenantRow) => PlatformTenantChange | null): Promise<PlatformTenantRow>;

  /** The municipalities the job may claim now: PENDING, or PROVISIONING claimed longer ago than the timeout. */
  provisionable(now: Date, timeoutMinutes: number): Promise<ClaimedTenant[]>;

  /**
   * Claims one for provisioning in one conditional update (plan §7). `force` claims
   * it whatever its state, for the CLI's deliberate re-run. Null when it is not
   * (or no longer) claimable.
   */
  claim(id: string, now: Date, timeoutMinutes: number, options?: { force?: boolean }): Promise<ClaimedTenant | null>;

  /**
   * Ends a claimed run: READY (and `provisionedAt`, if it was never set) or FAILED
   * with its error, with an audit row naming no operator.
   */
  finishProvisioning(id: string, outcome: ProvisioningOutcome, now: Date): Promise<void>;
}

/** How long the DDL may wait for a lock, and run, on the provisioning connection (Postgres durations, e.g. `5s`). */
export interface ProvisioningBounds {
  lockTimeout: string;
  statementTimeout: string;
}

/** The DDL half of provisioning: a schema and its tenant migrations, on a connection of its own. */
export interface TenantProvisioner {
  /**
   * Runs `work` while holding the provisioning lock for `slug` (a session advisory
   * lock on the DDL connection, plan §7). `{ ran: false }` when another run holds it:
   * nothing was claimed or changed.
   */
  withProvisioningLock<T>(slug: string, bounds: ProvisioningBounds, work: (migrate: (schemaName: string) => Promise<{ applied: number; skipped: number }>) => Promise<T>): Promise<{ ran: true; value: T } | { ran: false }>;
}
