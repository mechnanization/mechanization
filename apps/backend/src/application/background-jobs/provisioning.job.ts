import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { TenantProvisioningService } from '../features/platform/tenant-provisioning.service';

/**
 * Builds the schema of every municipality waiting for it, once a minute
 * (docs/platform-admin-plan.md §7). The console's create and retry only set
 * `provisioningStatus = 'PENDING'` and answer at once: no request runs DDL, and a
 * restart loses nothing, since the row says what is left to do.
 *
 * Registered only where the schedule runs (`isSchedulerEnabled()`). A pass still
 * running when the next minute comes is not started twice in this process; across
 * processes, each run holds its slug's advisory lock.
 */
@Injectable()
export class ProvisioningJob {
  private readonly logger = new Logger(ProvisioningJob.name);
  private running = false;

  constructor(private readonly provisioning: TenantProvisioningService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async provisionPending(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const { ready, failed, skipped } = await this.provisioning.runPending();
      if (ready + failed + skipped > 0) {
        this.logger.log(`Provisioning pass: ${ready} ready, ${failed} failed, ${skipped} skipped`);
      }
    } catch (error) {
      // Tried again next minute: a row left PROVISIONING by a stopped run is claimed again after the claim timeout.
      this.logger.error(`Provisioning pass stopped: ${error instanceof Error ? error.name : 'unknown error'}`);
    } finally {
      this.running = false;
    }
  }
}
