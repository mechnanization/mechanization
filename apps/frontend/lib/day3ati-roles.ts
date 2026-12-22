import {
  DAY3ATI_STAFF_ROLES,
  day3atiText,
  isComplaintsOfficer,
  isHomeContentEditor,
  isNewsEditor,
  suggestedDay3atiRole,
  type Day3atiRoleOption,
  type Day3atiRolesAnswer,
} from '@mechanization/shared-schemas';
import { getDay3atiRoles } from './api/staff';
import { hasRole } from './staff-roles';
import { useStaffQuery } from './use-staff-query';

/**
 * A staff account's role on Day3ati, as the staff form chooses it (decision of
 * 2026-12-02): «إنشاء حساب على دعيتي» and one of the roles Day3ati lets this
 * municipality give. The rules are plain functions, tested without a browser.
 */

/** The key every screen reads the role list under; a sync by hand asks Day3ati afresh. */
export const day3atiRolesKey = (tenant: string) => ['staff', tenant, 'day3ati-roles'] as const;

/** The roles the staff form offers. The administrator's read: anyone else never asks. */
export function useDay3atiRoles(
  tenant: string,
  base: string,
  token: string | null,
  enabled: boolean,
  errorMessage: string,
) {
  return useStaffQuery<Day3atiRolesAnswer>({
    queryKey: day3atiRolesKey(tenant),
    queryFn: (accessToken, signal) => getDay3atiRoles(tenant, accessToken, signal),
    tenant,
    base,
    token: enabled ? token : null,
    errorMessage,
  });
}

/** Whether a staff role may hold a Day3ati role at all: never «مشاهد فقط». */
export function mayHoldDay3atiRole(role: string): boolean {
  return hasRole(DAY3ATI_STAFF_ROLES, role);
}

/** A role's name in the page's language, or its key when Day3ati no longer lists it. */
export function day3atiRoleName(roles: readonly Day3atiRoleOption[], key: string, locale: string): string {
  const role = roles.find((option) => option.key === key);
  return role ? day3atiText(role.name, locale) : key;
}

/** Which of our screens a role opens, from its permissions: what the form says under the picker. */
export function screensOpenedBy(role: Pick<Day3atiRoleOption, 'permissions'>): Array<'news' | 'complaints' | 'homeContent'> {
  const account = { role: 'SUPER_ADMIN', day3atiPermissions: role.permissions };
  return [
    ...(isNewsEditor(account) ? (['news'] as const) : []),
    ...(isComplaintsOfficer(account) ? (['complaints'] as const) : []),
    ...(isHomeContentEditor(account) ? (['homeContent'] as const) : []),
  ];
}

/** What the form holds for the Day3ati section. */
export interface Day3atiChoice {
  /** «إنشاء حساب على دعيتي» ticked. */
  on: boolean;
  /** The chosen role's key; empty until one is chosen. */
  role: string;
}

/**
 * The section's starting point. An account being edited starts as it is. A new
 * one starts on the role the form suggests for its staff role (`news_editor` for
 * the administrator and the administrative officer), only when Day3ati lists it
 * here; otherwise unticked.
 */
export function initialDay3atiChoice(input: {
  editingRole: string | null | undefined;
  isEditing: boolean;
  staffRole: string;
  answer: Day3atiRolesAnswer | undefined;
}): Day3atiChoice {
  if (input.isEditing) return { on: Boolean(input.editingRole), role: input.editingRole ?? '' };
  const suggested = suggestedDay3atiRole(input.staffRole);
  const offered =
    suggested !== null &&
    mayHoldDay3atiRole(input.staffRole) &&
    input.answer?.status === 'READY' &&
    input.answer.roles.some((role) => role.key === suggested);
  return offered ? { on: true, role: suggested } : { on: false, role: '' };
}

/** Why the section cannot be used, if it cannot: what the form says in place of the picker. */
export type Day3atiBlock = 'viewer' | 'loading' | 'failed' | 'NOT_CONFIGURED' | 'NOT_LINKED' | 'UNAVAILABLE' | 'noRoles' | null;

export function day3atiBlock(input: {
  staffRole: string;
  answer: Day3atiRolesAnswer | undefined;
  loading: boolean;
  failed: boolean;
}): Day3atiBlock {
  if (!mayHoldDay3atiRole(input.staffRole)) return 'viewer';
  if (!input.answer) return input.failed ? 'failed' : 'loading';
  if (input.answer.status !== 'READY') return input.answer.status;
  return input.answer.roles.length === 0 ? 'noRoles' : null;
}

/** What the form's state asks of the save, or why it cannot save yet. */
export function day3atiProblem(choice: Day3atiChoice): 'chooseRole' | null {
  return choice.on && !choice.role ? 'chooseRole' : null;
}

/**
 * The `day3atiRole` field of the request: a new account sends its choice when Day3ati
 * could be asked (absent otherwise: nothing to give); an edit sends only a change — a
 * key to give or replace, null to remove — and nothing when the role stands.
 */
export function day3atiPayload(input: {
  choice: Day3atiChoice;
  isEditing: boolean;
  editingRole: string | null | undefined;
  staffRole: string;
}): { day3atiRole?: string | null } {
  // «مشاهد فقط» holds none: an edit to it takes the account's role away with it.
  const wanted = input.choice.on && mayHoldDay3atiRole(input.staffRole) ? input.choice.role || null : null;
  if (!input.isEditing) return wanted ? { day3atiRole: wanted } : {};
  const held = input.editingRole ?? null;
  return wanted === held ? {} : { day3atiRole: wanted };
}

/** What changing the role does on Day3ati, for the note under the picker on an edit. */
export function day3atiChange(input: {
  choice: Day3atiChoice;
  editingRole: string | null | undefined;
  staffRole: string;
}): 'create' | 'replace' | 'remove' | null {
  const held = input.editingRole ?? null;
  const wanted = input.choice.on && mayHoldDay3atiRole(input.staffRole) ? input.choice.role || null : null;
  if (wanted === held) return null;
  if (!held) return wanted ? 'create' : null;
  return wanted ? 'replace' : 'remove';
}
