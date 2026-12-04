import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../../domain/errors/domain-error';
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
  ProvisioningBounds,
  ProvisioningOutcome,
  TenantProvisioner,
} from '../../../domain/interfaces/platform-tenant.interface';

/**
 * The registry's municipalities in memory, keeping `PrismaPlatformTenantRepository`'s
 * contract: a write compares `updatedAt` and moves it, a claim is the conditional
 * update of plan §7, and each write files one audit row. The integration suite holds
 * the real repository to the same behaviour on Postgres.
 */
export class MemoryPlatformTenants implements PlatformTenantRepository {
  readonly rows = new Map<string, PlatformTenantRow>();
  readonly audits: (PlatformTenantAudit & { tenantId: string })[] = [];
  private tick = 0;

  constructor(private readonly clock: () => Date = () => new Date('2026-12-04T10:00:00Z')) {}

  /** A moment later than every one before it, as `@updatedAt` gives each write. */
  private stamp(): Date {
    return new Date(this.clock().getTime() + ++this.tick);
  }

  seed(overrides: Partial<PlatformTenantRow> = {}): PlatformTenantRow {
    const slug = overrides.slug ?? 'albazourieh';
    const row: PlatformTenantRow = {
      id: randomUUID(),
      slug,
      name: 'Al Bazourieh',
      nameAr: 'البازورية',
      schemaName: `tenant_${slug.replace(/-/g, '_')}`,
      referencePrefix: 'BZR',
      config: {},
      isActive: true,
      provisionedAt: null,
      tier: null,
      deactivatedAt: null,
      deactivatedBy: null,
      deactivationReason: null,
      provisioningStatus: 'PENDING',
      provisioningError: null,
      provisioningAttemptedAt: null,
      updatedAt: this.stamp(),
      features: [],
      ...overrides,
    };
    this.rows.set(row.id, row);
    return { ...row };
  }

  async list(filter: PlatformTenantListFilter): Promise<{ items: PlatformTenantListRow[]; total: number }> {
    const all = [...this.rows.values()].sort((a, b) => a.slug.localeCompare(b.slug));
    return { items: all.slice(filter.offset, filter.offset + filter.limit), total: all.length };
  }

  async findById(id: string): Promise<PlatformTenantRow | null> {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }

  async findBySlug(slug: string): Promise<PlatformTenantRow | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.slug === slug);
    return row ? { ...row } : null;
  }

  async create(input: NewPlatformTenant, audit: PlatformTenantAudit): Promise<PlatformTenantCreateResult> {
    const existing = await this.findBySlug(input.slug);
    if (existing) return { created: false, existing };
    const row = this.seed({
      slug: input.slug,
      name: input.name,
      nameAr: input.nameAr,
      schemaName: input.schemaName,
      referencePrefix: input.referencePrefix,
      tier: input.tier,
      features: input.features.map((feature) => ({
        key: feature.key,
        enabled: feature.enabled,
        changedAt: this.clock(),
        changedBy: input.operatorId ? { id: input.operatorId, displayName: 'Operator' } : null,
      })),
    });
    this.audits.push({ ...audit, tenantId: row.id });
    return { created: true, row };
  }

  async change(
    id: string,
    expectedUpdatedAt: Date | null,
    decide: (current: PlatformTenantRow) => PlatformTenantChange | null,
  ): Promise<PlatformTenantRow> {
    const current = this.rows.get(id);
    if (!current) throw new NotFoundError({ code: 'PLATFORM_TENANT_NOT_FOUND', message: 'No such municipality' });
    if (expectedUpdatedAt && current.updatedAt.getTime() !== expectedUpdatedAt.getTime()) {
      throw new ConflictError({
        code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED',
        message: 'changed',
        params: { updatedAt: current.updatedAt.toISOString() },
      });
    }
    const change = decide({ ...current });
    if (!change) return { ...current };
    const { deactivatedById, ...patch } = change.patch;
    const switched = new Map(current.features.map((feature) => [feature.key, feature]));
    for (const feature of change.features ?? []) {
      switched.set(feature.key, {
        key: feature.key,
        enabled: feature.enabled,
        changedAt: this.clock(),
        changedBy: change.changedById ? { id: change.changedById, displayName: 'Operator' } : null,
      });
    }
    const next: PlatformTenantRow = {
      ...current,
      ...patch,
      features: [...switched.values()],
      ...(deactivatedById !== undefined
        ? { deactivatedBy: deactivatedById ? { id: deactivatedById, displayName: 'Operator' } : null }
        : {}),
      updatedAt: this.stamp(),
    };
    this.rows.set(id, next);
    this.audits.push({ ...change.audit, tenantId: id });
    return { ...next };
  }

  private claimable(row: PlatformTenantRow, now: Date, timeoutMinutes: number): boolean {
    if (row.provisioningStatus === 'PENDING') return true;
    const stale = now.getTime() - timeoutMinutes * 60_000;
    return row.provisioningStatus === 'PROVISIONING' && (!row.provisioningAttemptedAt || row.provisioningAttemptedAt.getTime() < stale);
  }

  async provisionable(now: Date, timeoutMinutes: number): Promise<ClaimedTenant[]> {
    return [...this.rows.values()]
      .filter((row) => this.claimable(row, now, timeoutMinutes))
      .map(({ id, slug, schemaName }) => ({ id, slug, schemaName }));
  }

  async claim(id: string, now: Date, timeoutMinutes: number, options: { force?: boolean } = {}): Promise<ClaimedTenant | null> {
    const row = this.rows.get(id);
    if (!row || (!options.force && !this.claimable(row, now, timeoutMinutes))) return null;
    this.rows.set(id, { ...row, provisioningStatus: 'PROVISIONING', provisioningAttemptedAt: now, updatedAt: this.stamp() });
    return { id: row.id, slug: row.slug, schemaName: row.schemaName };
  }

  async finishProvisioning(id: string, outcome: ProvisioningOutcome, now: Date): Promise<void> {
    const row = this.rows.get(id)!;
    this.rows.set(id, {
      ...row,
      ...(outcome.ok
        ? { provisioningStatus: 'READY' as const, provisioningError: null, provisionedAt: row.provisionedAt ?? now }
        : { provisioningStatus: 'FAILED' as const, provisioningError: outcome.error }),
      updatedAt: this.stamp(),
    });
    this.audits.push({
      operatorId: null,
      action: outcome.ok ? 'tenant.provisioned' : 'tenant.provisioning_failed',
      before: undefined,
      after: outcome.ok ? { applied: outcome.applied, skipped: outcome.skipped } : { error: outcome.error },
      tenantId: id,
    });
  }
}

/** A provisioner whose lock and migrations the spec controls. */
export class FakeProvisioner implements TenantProvisioner {
  readonly busy = new Set<string>();
  readonly migrated: string[] = [];
  readonly boundsSeen: ProvisioningBounds[] = [];
  failWith: unknown = null;

  async withProvisioningLock<T>(
    slug: string,
    bounds: ProvisioningBounds,
    work: (migrate: (schemaName: string) => Promise<{ applied: number; skipped: number }>) => Promise<T>,
  ): Promise<{ ran: true; value: T } | { ran: false }> {
    if (this.busy.has(slug)) return { ran: false };
    this.boundsSeen.push(bounds);
    const value = await work(async (schemaName) => {
      if (this.failWith) throw this.failWith;
      this.migrated.push(schemaName);
      return { applied: 3, skipped: 0 };
    });
    return { ran: true, value };
  }
}
