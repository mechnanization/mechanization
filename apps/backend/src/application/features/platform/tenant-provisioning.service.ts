import { Inject, Injectable, Logger } from '@nestjs/common';
import { TenantSlug } from '../../../domain/value-objects/tenant-slug.vo';
import { PLATFORM_TENANT_REPOSITORY, TENANT_PROVISIONER } from '../../../domain/interfaces/base-repository.interface';
import type {
  ClaimedTenant,
  PlatformTenantRepository,
  TenantProvisioner,
} from '../../../domain/interfaces/platform-tenant.interface';
import { APP_CONFIG } from '../../common/app.config';
import { TenantService } from '../tenant/tenant.service';
import { SCHEMA_NAME_INCONSISTENT, provisioningErrorOf } from './platform-tenant.plan';

export type ProvisioningRunResult = 'READY' | 'FAILED' | 'NOT_CLAIMED' | 'BUSY';

export interface ProvisioningPassSummary {
  ready: number;
  failed: number;
  /** Claimed by another run meanwhile, or no longer claimable. */
  skipped: number;
}

/**
 * The one provisioning path (docs/platform-admin-plan.md §7, decision P3): the job
 * and the CLI both run it, so there is one implementation and no copy.
 *
 * A run takes the slug's advisory lock first (`TENANT_PROVISIONER`), then claims the
 * row (`PlatformTenantRepository.claim`), then creates the schema and applies every
 * tenant migration, then marks the row READY, setting `provisionedAt` — only then is
 * the municipality servable (`Tenant.assertServable`). A run that fails marks it
 * FAILED with an error from a fixed list (`provisioningErrorOf`) and leaves
 * `provisionedAt` as it was, so a municipality never provisioned stays unservable.
 * Every step is idempotent, so a retry completes what a failure left.
 */
@Injectable()
export class TenantProvisioningService {
  private readonly logger = new Logger(TenantProvisioningService.name);

  constructor(
    @Inject(PLATFORM_TENANT_REPOSITORY) private readonly tenants: PlatformTenantRepository,
    @Inject(TENANT_PROVISIONER) private readonly provisioner: TenantProvisioner,
    private readonly tenantCache: TenantService,
  ) {}

  /** Every municipality waiting: the job's pass, one at a time. */
  async runPending(now: Date = new Date()): Promise<ProvisioningPassSummary> {
    const summary: ProvisioningPassSummary = { ready: 0, failed: 0, skipped: 0 };
    for (const tenant of await this.tenants.provisionable(now, APP_CONFIG.platform.provisioningClaimTimeoutMinutes)) {
      const result = await this.run(tenant, { now });
      if (result === 'READY') summary.ready++;
      else if (result === 'FAILED') summary.failed++;
      else summary.skipped++;
    }
    return summary;
  }

  /**
   * One municipality. `force` claims it whatever its state: the CLI's deliberate
   * re-run, which also brings a READY schema up to the latest migrations.
   */
  async run(tenant: Pick<ClaimedTenant, 'id' | 'slug'>, options: { now?: Date; force?: boolean } = {}): Promise<ProvisioningRunResult> {
    const now = options.now ?? new Date();
    const outcome = await this.provisioner.withProvisioningLock(tenant.slug, APP_CONFIG.platform.provisioningBounds, async (migrate) => {
      const claimed = await this.tenants.claim(tenant.id, now, APP_CONFIG.platform.provisioningClaimTimeoutMinutes, {
        force: options.force,
      });
      if (!claimed) return 'NOT_CLAIMED' as const;

      // A row whose schema name is not its slug's is never given DDL: it could name another municipality's schema.
      if (!TenantSlug.isValid(claimed.slug) || TenantSlug.parse(claimed.slug).schemaName !== claimed.schemaName) {
        this.logger.error(`Provisioning ${claimed.id}: the registry row's schema name is not its slug's; nothing was run`);
        await this.tenants.finishProvisioning(claimed.id, { ok: false, error: SCHEMA_NAME_INCONSISTENT }, new Date());
        return 'FAILED' as const;
      }

      try {
        const counts = await migrate(claimed.schemaName);
        await this.tenants.finishProvisioning(claimed.id, { ok: true, ...counts }, new Date());
        this.logger.log(`Provisioned ${claimed.slug}: ${counts.applied} migration(s) applied, ${counts.skipped} already present`);
        return 'READY' as const;
      } catch (error) {
        const kept = provisioningErrorOf(error);
        // The code only: a raw database error can carry a host or a connection string.
        this.logger.error(`Provisioning ${claimed.slug} failed: ${kept}`);
        await this.tenants.finishProvisioning(claimed.id, { ok: false, error: kept }, new Date());
        return 'FAILED' as const;
      }
    });
    if (!outcome.ran) return 'BUSY';

    if (outcome.value === 'READY') {
      // A request that met the unprovisioned row may have cached it; the next one must read READY.
      await this.tenantCache.evict(tenant.slug);
    }
    return outcome.value;
  }
}
