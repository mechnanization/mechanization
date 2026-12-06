import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { TENANT_REPOSITORY } from '../../domain/interfaces/base-repository.interface';
import { TenantRepository } from '../../domain/interfaces/tenant-repository.interface';
import { TenantRunner } from '../../infrastructure/context/tenant-runner';
import { RecurringBillingService } from '../features/fees/recurring-billing.service';
import { JOB_FEATURES } from './job-features';

/**
 * Re-issues recurring fees for every municipality, once a day.
 *
 * Daily rather than monthly, and that is deliberate: a monthly schedule has to
 * fire on one specific day, and a deploy, restart or outage on that day would
 * silently skip a municipality's entire billing cycle. Running daily makes the
 * job idempotent-by-repetition — the unique (citizen, notice, period) index
 * turns every run after the first in a period into a no-op, so the only cost
 * of running it 30 times a month is 29 cheap queries, and the benefit is that
 * missing a day costs nothing at all.
 *
 * Like every cross-tenant job here, it has no HTTP request behind it and so no
 * tenant scope: it walks the registry and opens one per municipality.
 */
@Injectable()
export class RecurringBillingJob {
  private readonly logger = new Logger(RecurringBillingJob.name);

  constructor(
    @Inject(TENANT_REPOSITORY) private readonly tenants: TenantRepository,
    private readonly runner: TenantRunner,
    private readonly recurring: RecurringBillingService,
  ) {}

  /**
   * 02:00 **UTC** — after midnight so a fee due "on the 1st" is raised on the
   * 1st, and late enough that it is not competing with whatever else runs at
   * exactly midnight.
   *
   * The zone is named, not inherited from `TZ`, and that is the whole point:
   * `periodKeyFor` derives the period from `getUTCFullYear` / `getUTCMonth`,
   * so a run at 02:00 *Beirut* on the 1st happens at 23:00 UTC on the last day
   * of the month before and computes the **previous** period's key. The job is
   * idempotent by repetition, so that showed up as a month's invoices landing a
   * day late rather than as an error — the kind of thing nobody reports.
   * Matching the decorator's zone to the key's zone removes the boundary
   * entirely, on any host, whatever `TZ` is set to.
   */
  @Cron(CronExpression.EVERY_DAY_AT_2AM, { timeZone: 'UTC' })
  async issueDueFees(): Promise<void> {
    await this.runForAllTenants();
  }

  /**
   * Every municipality, in one pass.
   *
   * Driven by the schedule alone — **not** by the
   * admin "run now" button. That endpoint used to call this, on a route mounted
   * under `t/:tenantSlug`, so one municipality's accountant issued invoices in
   * all the others. It now runs `RecurringBillingService.runRecurringBilling` inside its own
   * tenant scope; a job that crosses tenants does not belong behind a staff role.
   */
  async runForAllTenants(): Promise<{
    tenants: number;
    invoicesCreated: number;
    /**
     * Municipalities whose whole run threw, plus notices that failed inside a
     * run that otherwise succeeded. Non-zero means this pass did **not** cover
     * everything, whatever `invoicesCreated` says — `billing_run_entries` holds
     * which notice and which period.
     */
    failures: number;
    /** Municipalities passed over because the platform has switched fees off for them (plan §5.3). */
    skippedFeatureOff: number;
  }> {
    const tenants = await this.tenants.listActive();
    let invoicesCreated = 0;
    let failures = 0;
    let skippedFeatureOff = 0;

    for (const tenant of tenants) {
      /*
        Fees switched off for this municipality: nothing is raised, and it is said. The recurring run
        reads the notices inside the municipality's schema, so no `billing_run_entries` row can name a
        period here; this line is the record. Whether the periods missed meanwhile are billed when fees
        come back is open (docs/open-decisions.md §33, P8): today a period the biller never covered is
        not retried (the comment above the failures line).
      */
      if (!tenant.hasFeature(JOB_FEATURES.RecurringBillingJob)) {
        skippedFeatureOff += 1;
        this.logger.warn(`Recurring billing skipped for '${tenant.slug}': the fees feature is switched off`);
        continue;
      }
      try {
        const result = await this.runner.runAsTenant(tenant, () => this.recurring.runRecurringBilling());
        invoicesCreated += result.invoicesCreated;
        // Notices that threw inside a run that otherwise completed. Counted
        // here so a partial pass cannot be reported as a clean one.
        failures += result.noticesFailed;
      } catch (error) {
        // One municipality's failure must not stop the rest: a schema mid
        // migration, or a transient pooler timeout, should cost that tenant a
        // day of billing rather than costing every tenant one.
        failures += 1;
        this.logger.error(
          `Recurring billing failed for '${tenant.slug}': ${
            error instanceof Error ? error.message : error
          }`,
        );
      }
    }

    if (invoicesCreated > 0) {
      this.logger.log(
        `Recurring billing raised ${invoicesCreated} invoice(s) across ${tenants.length} municipality(ies)`,
      );
    }

    /*
      Said out loud, because "0 invoices" and "0 invoices because it broke" look
      identical in a log and mean opposite things. A period the biller never
      covered is not retried — the next run computes the next period — so this
      line is the prompt to go and read `billing_run_entries` while the gap is
      still recent.
    */
    if (failures > 0) {
      this.logger.warn(
        `Recurring billing did not cover everything: ${failures} failure(s). ` +
          'See billing_run_entries for which notice and which period. Nothing is back-billed automatically.',
      );
    }

    return { tenants: tenants.length, invoicesCreated, failures, skippedFeatureOff };
  }
}
