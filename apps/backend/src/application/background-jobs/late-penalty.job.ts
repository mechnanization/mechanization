import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { TENANT_REPOSITORY } from '../../domain/interfaces/base-repository.interface';
import { TenantRepository } from '../../domain/interfaces/tenant-repository.interface';
import { TenantRunner } from '../../infrastructure/context/tenant-runner';
import { LatePenaltyService } from '../features/fees/late-penalty.service';
import { JOB_FEATURES } from './job-features';

/**
 * Keeps art. 109's late penalty for every municipality, once a night (BF-42).
 *
 * Nightly for the reason the recurring biller is daily: a missed night costs nothing, because each run computes
 * the penalty from the charge's own history and writes only what grew. A month that began while the job was
 * down is counted the next night it runs, at the same figure.
 *
 * It has no HTTP request behind it and so no tenant scope: it walks the registry and opens one per
 * municipality (`TenantRunner.runAsTenant`), and one municipality's failure never stops the others.
 */
@Injectable()
export class LatePenaltyJob {
  private readonly logger = new Logger(LatePenaltyJob.name);

  constructor(
    @Inject(TENANT_REPOSITORY) private readonly tenants: TenantRepository,
    private readonly runner: TenantRunner,
    private readonly penalties: LatePenaltyService,
  ) {}

  /**
   * 02:30 **UTC**, half an hour after `RecurringBillingJob`, so the two never compete for the same bills. The
   * zone is named, as the recurring job's is; the day judged is the municipal day (`municipalToday`), which at
   * 02:30 UTC is the same calendar day in Beirut in winter and in summer.
   */
  @Cron('30 2 * * *', { timeZone: 'UTC' })
  async keepLatePenalties(): Promise<void> {
    await this.runForAllTenants();
  }

  /** Every municipality, in one pass. Driven by the schedule alone: no route runs it. */
  async runForAllTenants(now = new Date()): Promise<{ tenants: number; penaltiesWritten: number; failures: number }> {
    const tenants = await this.tenants.listActive();
    let penaltiesWritten = 0;
    let failures = 0;

    for (const tenant of tenants) {
      // Fees switched off for this municipality: there is nothing to keep, and it is said (docs/open-decisions.md §33, P8).
      if (!tenant.hasFeature(JOB_FEATURES.LatePenaltyJob)) {
        this.logger.warn(`Late penalties skipped for '${tenant.slug}': the fees feature is switched off`);
        continue;
      }
      try {
        const result = await this.runner.runAsTenant(tenant, () => this.penalties.run(now));
        penaltiesWritten += result.penaltiesRaised + result.penaltiesGrown + result.penaltiesLowered;
      } catch (error) {
        // A schema mid-migration or a pooler timeout costs this municipality a night, not every municipality one.
        failures += 1;
        this.logger.error(
          `Late penalties failed for '${tenant.slug}': ${error instanceof Error ? error.message : error}`,
        );
      }
    }

    if (failures > 0) {
      this.logger.warn(
        `Late penalties did not cover every municipality: ${failures} failure(s). The next night catches up from the charges' history.`,
      );
    }
    return { tenants: tenants.length, penaltiesWritten, failures };
  }
}
