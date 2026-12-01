import { hasStaffRole, isComplaintsOfficer, NEWS_EDITOR_ROLES } from '@mechanization/shared-schemas';
import {
  Day3atiApiError,
  type Day3atiIntegration,
  type Day3atiStaffAccount,
  type Day3atiStaffRole,
} from '../../../domain/interfaces/day3ati-integration.interface';

/**
 * Keeping Day3ati's staff accounts in step with ours (News and Complaints).
 *
 * Who has one is decided here, once: a staff account that is active and not
 * deleted has a `complaints_officer` account in Day3ati when it is switched on
 * to handle complaints (`isComplaintsOfficer`, 0119), otherwise a `news_editor`
 * one when it is in `NEWS_EDITOR_ROLES`, otherwise none. Day3ati gives a user
 * one role, so a complaints officer is not a News editor too. `planStaffSync`
 * reads the account as it is now and says what Day3ati must be told, so a
 * repeated or out-of-order event cannot leave it wrong: the plan never depends
 * on what the event said happened, only on the row.
 */

/** The staff actions that can change who has a Day3ati account. A restore stays disabled, so it changes nothing. */
const SYNCED_ACTIONS: ReadonlySet<string> = new Set([
  'STAFF_CREATED',
  'STAFF_UPDATED',
  'STAFF_DEACTIVATED',
  'STAFF_REACTIVATED',
  'STAFF_DELETED',
]);

/** The fields of an update that Day3ati holds a copy of (the rest, an email or a password, it never sees). */
const SYNCED_FIELDS = ['role', 'firstName', 'lastName', 'handlesComplaints'] as const;

/** The fields whose change can take a Day3ati account away. */
const ROLE_FIELDS: readonly string[] = ['role', 'handlesComplaints'];

/** Our staff have no language of their own yet, and Arabic is the one Day3ati requires. */
const DAY3ATI_STAFF_LANGUAGE = 'ar' as const;

export interface StaffSyncUser {
  role?: string | null;
  /** False once the account is deactivated or deleted (a delete deactivates it too). */
  isActive: boolean;
  /** «first last», as every screen names a staff member. */
  fullName: string;
  /** «يعالج الشكاوى» (0119). */
  handlesComplaints?: boolean;
}

export type StaffSyncPlan =
  | { kind: 'upsert'; account: Day3atiStaffAccount }
  | { kind: 'remove' }
  | { kind: 'none' };

/** The one Day3ati role an account should have, or `null` for no account there. */
function day3atiRoleOf(user: StaffSyncUser): Day3atiStaffRole | null {
  if (isComplaintsOfficer(user)) return 'complaints_officer';
  return hasStaffRole(NEWS_EDITOR_ROLES, user.role) ? 'news_editor' : null;
}

export function planStaffSync(input: {
  action: string;
  /** For an update: which fields moved. */
  changed?: readonly string[];
  /** The account as it is now; `null` when it cannot be read. */
  user: StaffSyncUser | null;
}): StaffSyncPlan {
  const none: StaffSyncPlan = { kind: 'none' };
  if (!input.user || !SYNCED_ACTIONS.has(input.action)) return none;

  const changed = input.changed ?? [];
  if (input.action === 'STAFF_UPDATED' && !SYNCED_FIELDS.some((field) => changed.includes(field))) return none;

  const role = day3atiRoleOf(input.user);
  const displayName = input.user.fullName.trim();

  if (input.user.isActive && role) {
    return displayName ? { kind: 'upsert', account: { displayName, role, language: DAY3ATI_STAFF_LANGUAGE } } : none;
  }

  // No (or no longer an) account. Remove when they had one that stopped (switched off, deleted), or when their
  // role or complaints switch was just changed away from it; a name change on someone who never had one is no news.
  const mayHaveHadAnAccount =
    role !== null || (input.action === 'STAFF_UPDATED' && ROLE_FIELDS.some((field) => changed.includes(field)));
  return mayHaveHadAnAccount ? { kind: 'remove' } : none;
}

export type StaffSyncOutcome =
  /** `day3atiUserId` is set only for a complaints officer, whom teams and assignments name by it. */
  | { outcome: 'upserted'; day3atiUserId: string | null }
  | { outcome: 'removed' | 'skipped' }
  | { outcome: 'tenant_not_mapped' }
  | { outcome: 'failed'; code: string };

/** Pauses between tries when Day3ati did not answer or failed on its side: three tries in all. */
export const STAFF_SYNC_RETRY_DELAYS_MS: readonly number[] = [1_000, 5_000];

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Tells Day3ati what the plan says. Never throws: a sync that fails is logged
 * by the caller and put right by the next change or the backfill (a PUT and a
 * DELETE are both safe to repeat), and it must never fail the staff save that
 * caused it.
 */
export async function applyStaffSync(
  integration: Day3atiIntegration,
  tenantSlug: string,
  staffId: string,
  plan: StaffSyncPlan,
  pause: (ms: number) => Promise<void> = sleep,
): Promise<StaffSyncOutcome> {
  if (plan.kind === 'none' || !integration.isConfigured) return { outcome: 'skipped' };

  for (let attempt = 0; ; attempt++) {
    try {
      if (plan.kind === 'upsert') {
        const provisioned = await integration.upsertStaff(tenantSlug, staffId, plan.account);
        if (plan.account.role !== 'complaints_officer') return { outcome: 'upserted', day3atiUserId: null };
        // An officer without Day3ati's id could never be put in a team: not done until it is known.
        return provisioned.userId
          ? { outcome: 'upserted', day3atiUserId: provisioned.userId }
          : { outcome: 'failed', code: 'day3ati.bad_response' };
      }
      await integration.removeStaff(tenantSlug, staffId);
      return { outcome: 'removed' };
    } catch (error) {
      if (!(error instanceof Day3atiApiError)) return { outcome: 'failed', code: 'day3ati.unexpected' };
      if (error.isTenantNotMapped) return { outcome: 'tenant_not_mapped' };

      const delay = STAFF_SYNC_RETRY_DELAYS_MS[attempt];
      if (!error.isTransient || delay === undefined) return { outcome: 'failed', code: error.code };
      await pause(delay);
    }
  }
}
