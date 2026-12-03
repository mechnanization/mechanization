import { DAY3ATI_COMPLAINTS_PERMISSION, DAY3ATI_STAFF_ROLES, hasStaffRole } from '@mechanization/shared-schemas';
import {
  Day3atiApiError,
  type Day3atiIntegration,
  type Day3atiStaffAccount,
} from '../../../domain/interfaces/day3ati-integration.interface';

/**
 * Keeping Day3ati's staff accounts in step with ours.
 *
 * Who has one, and in which role, is what an administrator chose in the staff
 * form (`users.day3atiRole`, 0124; decision of 2026-12-02): an account that is
 * active, not deleted, in a role that may hold one (`DAY3ATI_STAFF_ROLES`) and
 * given a Day3ati role has an account there in that role; any other has none.
 * Day3ati gives a user one role, and a PUT with another replaces it.
 * `planStaffSync` reads the account as it is now and says what Day3ati must be
 * told, so a repeated or out-of-order event cannot leave it wrong: the plan
 * never depends on what the event said happened, only on the row.
 */

/** The staff actions that can change who has a Day3ati account. A restore stays disabled, so it changes nothing. */
const SYNCED_ACTIONS: ReadonlySet<string> = new Set([
  'STAFF_CREATED',
  'STAFF_UPDATED',
  'STAFF_DEACTIVATED',
  'STAFF_REACTIVATED',
  'STAFF_DELETED',
]);

/** The fields of an update that Day3ati holds a copy of, or that decide its account (the rest it never sees). */
const SYNCED_FIELDS = ['role', 'firstName', 'lastName', 'day3atiRole'] as const;

/** The fields whose change can take a Day3ati account away. */
const ROLE_FIELDS: readonly string[] = ['role', 'day3atiRole'];

/** Our staff have no language of their own yet, and Arabic is the one Day3ati requires. */
const DAY3ATI_STAFF_LANGUAGE = 'ar' as const;

export interface StaffSyncUser {
  role?: string | null;
  /** False once the account is deactivated or deleted (a delete deactivates it too). */
  isActive: boolean;
  /** «first last», as every screen names a staff member. */
  fullName: string;
  /** The Day3ati role chosen for the account (0124), or null for none. */
  day3atiRole?: string | null;
  /** What that role allows, as last listed (0124). */
  day3atiPermissions?: readonly string[];
}

export type StaffSyncPlan =
  /** `needsUserId`: the account handles complaints, whose teams name it by Day3ati's id, so a PUT without it is not done. */
  | { kind: 'upsert'; account: Day3atiStaffAccount; needsUserId: boolean }
  | { kind: 'remove' }
  | { kind: 'none' };

/** The Day3ati role the account should have, or `null` for no account there. */
function day3atiRoleOf(user: StaffSyncUser): string | null {
  const role = user.day3atiRole?.trim();
  return role && hasStaffRole(DAY3ATI_STAFF_ROLES, user.role) ? role : null;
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
    if (!displayName) return none;
    const needsUserId = (input.user.day3atiPermissions ?? []).includes(DAY3ATI_COMPLAINTS_PERMISSION);
    return { kind: 'upsert', account: { displayName, role, language: DAY3ATI_STAFF_LANGUAGE }, needsUserId };
  }

  // No (or no longer an) account. Remove when they had one that stopped (switched off, deleted), or when their
  // Day3ati role (or the staff role that may hold one) was just changed away; a rename of someone with none is no news.
  const mayHaveHadAnAccount =
    role !== null || (input.action === 'STAFF_UPDATED' && ROLE_FIELDS.some((field) => changed.includes(field)));
  return mayHaveHadAnAccount ? { kind: 'remove' } : none;
}

export type StaffSyncOutcome =
  /** `day3atiUserId`: the id Day3ati answered with, or null when its answer did not say. */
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
        // An officer without Day3ati's id could never be put in a team: not done until it is known.
        if (plan.needsUserId && !provisioned.userId) return { outcome: 'failed', code: 'day3ati.bad_response' };
        return { outcome: 'upserted', day3atiUserId: provisioned.userId };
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
