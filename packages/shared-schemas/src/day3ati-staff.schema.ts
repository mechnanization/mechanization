import { z } from 'zod';
import { type StaffRole } from './enums';
import { WORKING_STAFF_ROLES, hasStaffRole } from './role-sets';

/**
 * A staff account's role on Day3ati (decision of 2026-12-02): an administrator
 * ticks «إنشاء حساب على دعيتي» in the staff form and picks one of the roles
 * Day3ati lets this client give in the municipality's village
 * (`GET /api/v1/integration/tenants/{tenant}/roles`). The key is stored on the
 * account (`users.day3atiRole`, 0124) with the permissions Day3ati listed for it
 * (`users.day3atiPermissions`), and our News and Complaints screens follow those
 * permissions. Day3ati checks its own on every call, by permission, never by the
 * role's name.
 */

/**
 * The roles a staff account may hold on Day3ati: every role that works the
 * system, never «مشاهد فقط», who writes nothing (the rule «يعالج الشكاوى» had,
 * kept). An account in another role has no Day3ati account.
 */
export const DAY3ATI_STAFF_ROLES: readonly StaffRole[] = [...WORKING_STAFF_ROLES];

/** A role key as Day3ati spells it (`news_editor`, `complaints_officer`, or one a village made). */
export const DAY3ATI_ROLE_KEY_MAX = 100;
const DAY3ATI_ROLE_KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]*$/;
export const day3atiRoleKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(DAY3ATI_ROLE_KEY_MAX)
  .regex(DAY3ATI_ROLE_KEY_PATTERN, 'مفتاح الدور غير صالح');

/** The permission that opens our News screens to an account. */
export const DAY3ATI_NEWS_PERMISSION = 'news.write';
/** The permission that opens our Complaints screens to an account. */
export const DAY3ATI_COMPLAINTS_PERMISSION = 'complaints.manage';
/** The permission that opens «واجهة التطبيق» to an account: the Home content of the residents' app. */
export const DAY3ATI_COMMUNITY_PERMISSION = 'community.manage';

/** A text Day3ati gives in its three languages; Arabic is always there, the others may be empty. */
export interface Day3atiLocalizedText {
  ar: string;
  en: string | null;
  fr: string | null;
}

/** One role Day3ati lets this client give in the municipality's village. */
export interface Day3atiRoleOption {
  key: string;
  name: Day3atiLocalizedText;
  description: Day3atiLocalizedText | null;
  permissions: string[];
}

/**
 * `GET staff/day3ati-roles`: the roles the staff form offers, and why there are
 * none when there are none — `NOT_CONFIGURED` (the four `DAY3ATI_*` settings are
 * not set), `NOT_LINKED` (Day3ati has no village for this municipality),
 * `UNAVAILABLE` (Day3ati did not answer, or refused this client).
 */
export interface Day3atiRolesAnswer {
  status: 'READY' | 'NOT_CONFIGURED' | 'NOT_LINKED' | 'UNAVAILABLE';
  roles: Day3atiRoleOption[];
}

/**
 * The role the staff form ticks for a new account before the administrator
 * chooses: `news_editor` for the two roles that were News editors until
 * 2026-12-02, none for the others. Only offered when Day3ati lists it.
 */
export function suggestedDay3atiRole(role: string | null | undefined): string | null {
  return role === 'SUPER_ADMIN' || role === 'ADMINISTRATIVE_OFFICER' ? 'news_editor' : null;
}

/** A role's name in the reader's language, Arabic when Day3ati gave none in it. */
export function day3atiText(text: Day3atiLocalizedText, locale: string): string {
  const own = locale === 'en' ? text.en : locale === 'fr' ? text.fr : null;
  return own && own.trim() ? own : text.ar;
}

interface Day3atiAccountFacts {
  role?: string | null;
  day3atiPermissions?: readonly string[] | null;
}

/** Whether the account's Day3ati role carries `permission`, on a role that may hold one. */
export function hasDay3atiPermission(account: Day3atiAccountFacts, permission: string): boolean {
  return hasStaffRole(DAY3ATI_STAFF_ROLES, account.role) && (account.day3atiPermissions ?? []).includes(permission);
}

/** Whether the account manages the municipality's News: its Day3ati role writes News. */
export function isNewsEditor(account: Day3atiAccountFacts): boolean {
  return hasDay3atiPermission(account, DAY3ATI_NEWS_PERMISSION);
}

/** Whether the account handles complaints: its Day3ati role manages them. */
export function isComplaintsOfficer(account: Day3atiAccountFacts): boolean {
  return hasDay3atiPermission(account, DAY3ATI_COMPLAINTS_PERMISSION);
}

/** Whether the account writes the residents' app's Home content: its Day3ati role manages the community. */
export function isHomeContentEditor(account: Day3atiAccountFacts): boolean {
  return hasDay3atiPermission(account, DAY3ATI_COMMUNITY_PERMISSION);
}
