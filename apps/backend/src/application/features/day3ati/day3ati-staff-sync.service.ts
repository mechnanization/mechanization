import type { StaffDay3atiSyncResult } from '@mechanization/shared-schemas';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  DAY3ATI_INTEGRATION,
  type Day3atiIntegration,
} from '../../../domain/interfaces/day3ati-integration.interface';
import { USER_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import type { UserRepository } from '../../../domain/interfaces/user-repository.interface';
import { applyStaffSync, planStaffSync, type StaffSyncOutcome, type StaffSyncPlan } from './staff-sync';
import { Day3atiRolesService } from './day3ati-roles.service';
import type { StaffActor } from '../../common/actor';
import { NotFoundError } from '../../common/exceptions';
import { EVENTS, OnAppEvent, publish } from '../../common/events';

interface StaffChangedEvent {
  tenantSlug: string;
  staffId: string;
  action: string;
  changed?: string[];
}

/**
 * Creates, updates and removes a user's Day3ati staff account as their account
 * here changes (`staff.changed`, the event `StaffService` already emits), in the
 * Day3ati role an administrator chose (`users.day3atiRole`, 0124), and keeps the
 * Day3ati id Day3ati answers with (`users.day3atiUserId`, 0123) and what it lists
 * the role as allowing (`users.day3atiPermissions`).
 *
 * - **Never in the way of the save.** The listener starts the work and returns;
 *   a Day3ati that is down, slow or refusing is logged by its code (never a
 *   name or a token) and the staff change stands. The next change to that user,
 *   «مزامنة» on the staff page (`bringInStep`), or the backfill, puts it right.
 * - **Read the row, not the event.** What is sent comes from the account as it
 *   is when the work runs (`planStaffSync`), so a burst of changes ends in the
 *   state of the last.
 * - **One at a time per user.** Two quick changes to the same account are
 *   sent in the order they happened, never racing each other.
 * - **A municipality with no village on Day3ati is left alone** after the first
 *   `integration.tenant_not_mapped`, until the process restarts or someone asks
 *   for a sync by hand.
 * - Off, and silent, until the four `DAY3ATI_*` settings are set.
 */
@Injectable()
export class Day3atiStaffSyncService {
  private readonly logger = new Logger(Day3atiStaffSyncService.name);
  private readonly lastWork = new Map<string, Promise<unknown>>();
  private readonly unmappedTenants = new Set<string>();

  constructor(
    @Inject(DAY3ATI_INTEGRATION) private readonly integration: Day3atiIntegration,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    private readonly events: EventEmitter2,
    private readonly roles: Day3atiRolesService,
  ) {}

  @OnAppEvent(EVENTS.STAFF_CHANGED)
  onStaffChanged(event: StaffChangedEvent): Promise<void> {
    return this.sync(event);
  }

  /** Queues the work and resolves when it is done. The emitter does not wait for it; tests do. */
  sync(event: StaffChangedEvent): Promise<void> {
    if (!this.integration.isConfigured || this.unmappedTenants.has(event.tenantSlug)) return Promise.resolve();

    return this.queued(event, () => this.run(event))
      .then(() => undefined)
      .catch((error: unknown) => {
        // Reading or writing the account failed (a database blip). Same rule: log it, never throw into the save.
        this.logger.error(`Day3ati staff sync could not read or write an account (${describe(error)})`);
      });
  }

  /**
   * «مزامنة» on the staff page: brings one account into step with Day3ati now and
   * says what happened, so an administrator sees why an account is not ready.
   * Filed in the audit trail; refused for anything but a staff account that is
   * not deleted.
   */
  async bringInStep(tenantSlug: string, staffId: string, actor: StaffActor): Promise<StaffDay3atiSyncResult> {
    const user = await this.users.findById(staffId);
    if (!user || user.kind !== 'STAFF' || (await this.users.isStaffHidden(staffId))) {
      throw new NotFoundError({ code: 'STAFF_NOT_FOUND', message: 'Staff was not found' });
    }

    // Asked by hand, so a municipality Day3ati could not place before, and its role list, are asked about again.
    this.unmappedTenants.delete(tenantSlug);
    this.roles.forget(tenantSlug);
    // As an update of the Day3ati role, so the plan decides between an account and none from the row.
    const event = { tenantSlug, staffId, action: 'STAFF_UPDATED', changed: ['day3atiRole'] };
    const outcome = this.integration.isConfigured
      ? await this.queued(event, () => this.run(event))
      : ({ outcome: 'skipped' } satisfies StaffSyncOutcome);

    const result: StaffDay3atiSyncResult = {
      outcome: outcome.outcome,
      code: outcome.outcome === 'failed' ? outcome.code : null,
    };
    publish(this.events, EVENTS.STAFF_CHANGED, {
      action: 'STAFF_DAY3ATI_SYNCED',
      tenantSlug,
      staffId,
      day3ati: result,
      actorId: actor.id,
      actorRole: actor.role,
    });
    return result;
  }

  /**
   * After Day3ati accepted a role, what it lists that role as allowing now: a village may change a role's
   * permissions, and our screens follow them. Best effort: a list that cannot be read leaves the stored ones.
   */
  private async refreshPermissions(event: StaffChangedEvent, plan: StaffSyncPlan, stored: readonly string[]): Promise<void> {
    if (plan.kind !== 'upsert') return;
    const listed = await this.roles.find(event.tenantSlug, plan.account.role);
    if (!listed || sameSet(listed.permissions, stored)) return;
    await this.users.refreshDay3atiPermissions(event.staffId, plan.account.role, listed.permissions);
  }

  /** Runs the work after whatever is already queued for this account. */
  private queued<T>(event: StaffChangedEvent, run: () => Promise<T>): Promise<T> {
    const key = `${event.tenantSlug}:${event.staffId}`;
    const work = (this.lastWork.get(key) ?? Promise.resolve()).catch(() => undefined).then(run);
    this.lastWork.set(key, work);
    const clear = () => {
      if (this.lastWork.get(key) === work) this.lastWork.delete(key);
    };
    work.then(clear, clear);
    return work;
  }

  private async run(event: StaffChangedEvent): Promise<StaffSyncOutcome> {
    const user = await this.users.findById(event.staffId);
    const staff = user && user.kind === 'STAFF' ? user : null;
    const plan = planStaffSync({
      action: event.action,
      changed: event.changed,
      user: staff
        ? {
            role: staff.role,
            isActive: staff.isActive,
            fullName: staff.fullName,
            day3atiRole: staff.day3atiRole,
            day3atiPermissions: staff.day3atiPermissions,
          }
        : null,
    });

    const result = await applyStaffSync(this.integration, event.tenantSlug, event.staffId, plan);

    if (result.outcome === 'upserted' || result.outcome === 'removed') {
      // Day3ati accepted it: its id is kept (a PUT whose answer did not say leaves the one known), and dropped
      // once the account has none there.
      const known = staff?.day3atiUserId ?? null;
      const day3atiUserId = result.outcome === 'upserted' ? (result.day3atiUserId ?? known) : null;
      if (staff && known !== day3atiUserId) {
        await this.users.setDay3atiUserId(event.staffId, day3atiUserId);
      }
      if (result.outcome === 'upserted') await this.refreshPermissions(event, plan, staff?.day3atiPermissions ?? []);
    } else if (result.outcome === 'tenant_not_mapped') {
      this.unmappedTenants.add(event.tenantSlug);
      this.logger.warn(
        `Day3ati has no village for the municipality ${event.tenantSlug} (integration.tenant_not_mapped): ` +
          'its staff are not synced until the process restarts.',
      );
    } else if (result.outcome === 'failed') {
      this.logger.error(
        `Day3ati staff sync failed for ${event.action} on ${event.tenantSlug}/${event.staffId} (${result.code}); ` +
          'the next change to this account, a sync from the staff page, or the backfill will retry.',
      );
    }
    return result;
  }
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item) => b.includes(item));
}

function describe(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
