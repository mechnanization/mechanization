import { SEES_ALL_STAFF_WORK, STAFF_ROLE, type StaffRole } from './enums';
import { TREASURY_READ_ROLES } from './treasury.schema';

/**
 * Who may call what: the named role sets every `@Roles(...)` in the API is
 * built from, and that the dashboard mirrors to hide a control the server
 * would refuse.
 *
 * One copy for both apps. Each list used to be a literal re-typed on every
 * route that needed it — the all-staff list eighteen times — so adding a role
 * meant editing dozens of decorators, and missing one was an authorisation bug
 * nobody would see until the role tried the screen. A set named here reaches
 * the route and the button together.
 *
 * `@Roles('SUPER_ADMIN')` stays a literal: it names one role, not a list —
 * unless a screen gates a control on it too, which needs a name to import
 * (`PAYMENT_REVERSE_ROLES`). The server's `@Roles` is the enforcement; a
 * screen that reads these only decides what to show.
 */

/** Every staff role. The register, the census, cases and zones are read by all of them. */
export const EVERY_STAFF_ROLE: readonly StaffRole[] = STAFF_ROLE;

/**
 * Every role that works the system — all of them but «مشاهد فقط» (VIEWER),
 * the municipality leader's account, which reads and does nothing. The
 * identity documents, the quality worklists and the admin configuration are
 * working tools, not reading.
 */
export const WORKING_STAFF_ROLES: readonly StaffRole[] = STAFF_ROLE.filter((role) => role !== 'VIEWER');

/**
 * The roles that write the register and the census: citizen files (create,
 * correct, complete, archive), buildings, units, occupancies, damage readings,
 * visits and cases.
 */
export const REGISTER_WRITE_ROLES = [
  'SUPER_ADMIN',
  'FIELD_INSPECTOR',
  'COLLECTOR',
  'ADMINISTRATIVE_OFFICER',
] as const satisfies readonly StaffRole[];

/**
 * The roles whose «تأكيد الشغور» is relief (D-5, the user's decision of
 * 2026-12-10; docs/open-decisions.md §32 D8c). Any other role that writes the
 * register — today the field inspector — only reports a vacancy: the row stands,
 * the flat reads «شاغرة», and its occupancy fee is held «بانتظار تأكيد البلدية»
 * until one of these confirms it (`unprovenVacancy`). A subset of
 * `REGISTER_WRITE_ROLES`, so the vacancy routes keep that set: the server decides
 * report or confirmation by the actor, not by the route.
 */
export const VACANCY_CONFIRM_ROLES = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
  'COLLECTOR',
] as const satisfies readonly (typeof REGISTER_WRITE_ROLES)[number][];

/** Answer a landlord-link proposal: «ربط», «ليس هو», undo, unlink. */
export const LANDLORD_LINK_ANSWER_ROLES = [
  'SUPER_ADMIN',
  'FIELD_INSPECTOR',
  'ADMINISTRATIVE_OFFICER',
] as const satisfies readonly StaffRole[];

/** The landlord-link totals on the register's summary. */
export const LANDLORD_SUMMARY_READ_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'ACCOUNTANT',
  'ADMINISTRATIVE_OFFICER',
  'VIEWER',
] as const satisfies readonly StaffRole[];

/**
 * Read «أنواع المباني» (`GET building-types`): everyone who creates or reads
 * buildings — the building list, the map and the census are read by every staff
 * role — and the offline store keeps the list for an inspector with no network.
 */
export const BUILDING_TYPE_READ_ROLES: readonly StaffRole[] = EVERY_STAFF_ROLE;

/**
 * Add, rename, reorder, switch off or on a building type (`POST`/`PATCH building-types`):
 * the manager's, as the expense and income categories are. A named set because the
 * screen shows its controls by it.
 */
export const BUILDING_TYPE_ADMIN_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * Read «أنواع الوحدات» (`GET unit-types`): everyone who reads or edits a
 * building's units — the matrix, the editor, the ledger — and the offline store
 * keeps the list for an inspector with no network (migration 0109).
 */
export const UNIT_TYPE_READ_ROLES: readonly StaffRole[] = EVERY_STAFF_ROLE;

/**
 * Add, rename, reorder, switch off or on a unit type (`POST`/`PATCH unit-types`):
 * the manager's, as the building types are. A named set because the screen
 * shows its controls by it.
 */
export const UNIT_TYPE_ADMIN_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * Read «أنواع الرسوم» (`GET fee-types`, 0127): every staff role — a notice, a
 * bill and the citizen file name the fee by its type, and the list names no person.
 */
export const FEE_TYPE_READ_ROLES: readonly StaffRole[] = EVERY_STAFF_ROLE;

/**
 * Add, edit, switch off or on a fee type (`POST`/`PATCH fee-types`): the manager's,
 * as the unit types and the income categories are. A named set because the screen
 * shows its controls by it.
 */
export const FEE_TYPE_ADMIN_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/** The register's own administration: zones. */
export const REGISTER_ADMIN_ROLES = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
] as const satisfies readonly StaffRole[];

/**
 * The collection worklists — «وحدات غير ممسوحة», «بانتظار إعادة الكشف».
 *
 * The roles that put work on them (the register's writers), plus the ones that
 * see everyone's (`SEES_ALL_STAFF_WORK`). An accountant does neither, and a
 * list that is always empty for them is not a screen to offer.
 */
export const CENSUS_WORKLIST_ROLES: readonly StaffRole[] = STAFF_ROLE.filter(
  (role) =>
    (REGISTER_WRITE_ROLES as readonly string[]).includes(role) ||
    (SEES_ALL_STAFF_WORK as readonly string[]).includes(role),
);

/** Decide a quality review: the queue, approve, return, findings, sampling. */
export const QUALITY_REVIEWER_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'ADMINISTRATIVE_OFFICER',
] as const satisfies readonly StaffRole[];

/* Complete a quality check in the field: `QUALITY_CHECK_ROLES`, in `quality.schema.ts`. */

/*
  The treasury's sets live beside its contract, not here: `TREASURY_READ_ROLES`,
  `TREASURY_WORK_ROLES`, `TREASURY_ADMIN_ROLES` and `TREASURY_REVIEW_ROLES` (who
  clears a flagged exchange) in `treasury.schema.ts`, and `FINANCE_OVERRIDE_ROLES`
  (who may take another rate or date a payment further back) in `cash-policy.ts`.
  `route-inventory.spec.ts` pins every treasury handler to its list.
*/

/** See whether a record has an open quality return — everyone who files or reviews one. */
export const QUALITY_RETURN_READ_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'FIELD_INSPECTOR',
  'COLLECTOR',
  'ADMINISTRATIVE_OFFICER',
] as const satisfies readonly StaffRole[];

/** The fee ledger: notices, payments, transactions and the summary. */
export const FEE_READ_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'COLLECTOR',
  'ACCOUNTANT',
  'ADMINISTRATIVE_OFFICER',
  'VIEWER',
] as const satisfies readonly StaffRole[];

/**
 * Raise a bill: issue a fee notice (`POST fees/notices`) or charge one citizen
 * (`POST fees/payments`). The manager and the accountant. A collector collects
 * what is billed and bills nothing (decided 2026-10-12); settling is
 * `FEE_SETTLE_ROLES`.
 */
export const FEE_ISSUE_ROLES = ['SUPER_ADMIN', 'ACCOUNTANT'] as const satisfies readonly StaffRole[];

/**
 * Record money against a bill, at the counter or on a round —
 * `PATCH fees/payments/:id/settle`. Wider than `FEE_ISSUE_ROLES` by the
 * collector, whose job this is.
 */
export const FEE_SETTLE_ROLES = [
  'SUPER_ADMIN',
  'COLLECTOR',
  'ACCOUNTANT',
] as const satisfies readonly StaffRole[];

/**
 * Read «قائمة الإعفاء من الرسوم» — the whitelist of exempt units with the
 * names of the people on them, a unit's exemption history, and the units one
 * person holds, for the grant panel (migration 0104; decision 3 of
 * 2026-11-16): the manager, the administrative officer, the accountant and the
 * auditor. Never the collector, the field inspector or «مشاهد فقط». Granting and
 * lifting stay the manager's alone (`@Roles('SUPER_ADMIN')` on the PUT).
 */
export const FEE_EXEMPTION_READ_ROLES = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
  'ACCOUNTANT',
  'AUDITOR',
] as const satisfies readonly StaffRole[];

/**
 * Grant, amend or lift a unit's fee exemption (`PUT buildings/units/:unitId/fee-exemption`):
 * the manager's alone — it takes a unit off every bill, for everyone on it. A named set
 * although it holds one role, because the whitelist and the unit drawer show the actions by it.
 */
export const FEE_EXEMPTION_GRANT_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/** The fee settings, notices' active flag, the recurring run and payment review. */
export const FEE_ADMIN_ROLES = ['SUPER_ADMIN', 'ACCOUNTANT'] as const satisfies readonly StaffRole[];

/**
 * «غرامات المخالفات» (migration 0130, BF-41). Read the register and the queue: the manager, the administrative officer, the
 * accountant and the auditor, since a fine names a person (as the fee-exemption list does). Record one: those who raise a bill
 * (`FEE_ISSUE_ROLES`, no set of its own). Approve and cancel: the manager alone, so the person who recorded a fine is not the only one who made it
 * owed.
 */
export const VIOLATION_FINE_READ_ROLES = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
  'ACCOUNTANT',
  'AUDITOR',
] as const satisfies readonly StaffRole[];
export const VIOLATION_FINE_MANAGE_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/** Read «أنواع المخالفات» (`GET violation-types`): every staff role, since the list names no person. */
export const VIOLATION_TYPE_READ_ROLES: readonly StaffRole[] = EVERY_STAFF_ROLE;
/** Add, edit, switch off or on a violation type: the manager's, as the fee types are. */
export const VIOLATION_TYPE_ADMIN_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * «إلغاء الفاتورة» (finance audit B3): withdrawing a bill nothing was paid on.
 * The manager's alone, like reversing a receipt — a debt struck off the register
 * is a decision, not counter work.
 */
export const BILL_CANCEL_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * «شطب» — write off what is left on a bill, on a council decision (0108,
 * docs/old-debts-plan.md decision 10). The manager's alone, like a cancellation:
 * a debt forgiven is a decision, not counter work.
 */
export const BILL_WRITE_OFF_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * Credits on a file (BF-74, S7; the product owner's choice of 2026-12-06). «تخفيض البند» on a paid charge, which
 * raises a credit, and «صرف رصيد دائن», which pays one out from the treasury, are the manager's; using a credit on a
 * bill is the counter's, `FEE_SETTLE_ROLES` itself; reading them is whoever reads a citizen's bills.
 */
export const CHARGE_LOWER_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];
export const CREDIT_REFUND_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * Old debts, «متأخرات سنوات سابقة» (0108): export the template, import it, submit
 * the batch, enter a single line, link a «للمطابقة» line to a citizen file. The
 * accountant prepares, as decision 7 says; the manager may too.
 */
export const ARREARS_PREPARE_ROLES = ['SUPER_ADMIN', 'ACCOUNTANT'] as const satisfies readonly StaffRole[];

/**
 * Approve, return or discard a submitted batch, and set the cutoff year and the
 * books' totals: the manager's (decision 7). Approving raises the bills.
 */
export const ARREARS_APPROVE_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * Read «تقرير المتأخرات» and print a batch's sheet (task 11): the same roles as the
 * other finance reports, `TREASURY_READ_ROLES`. Neither names a citizen, so «مشاهد فقط»
 * may read them.
 */
export const ARREARS_REPORT_ROLES = TREASURY_READ_ROLES;

/**
 * Read the municipal-requests queue, a request, its papers (each view audited)
 * and the list of request types: the manager, the administrative officer (قلم
 * البلدية, who handles them), the accountant (who collects their fees) and the
 * auditor. Not «مشاهد فقط»: the papers are identity copies (open decisions §20
 * D6). `GET requests`, `GET requests/:id`, `GET requests/:id/attachments/:a/url`,
 * `GET requests/types`. Decided 2026-10-13.
 */
export const REQUEST_READ_ROLES = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
  'ACCOUNTANT',
  'AUDITOR',
] as const satisfies readonly StaffRole[];

/**
 * Handle a request: file one at the counter for a citizen who is present, attach
 * its papers, approve it with what the paper certifies, reject it, hand it over,
 * cancel it. The manager and the administrative officer. Decided 2026-10-13.
 */
export const REQUEST_HANDLE_ROLES = ['SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER'] as const satisfies readonly StaffRole[];

/**
 * Raise a request's fee as a bill, at the counter — `POST requests/:id/bill`. The
 * handlers and the accountant. The amount is the manager's, from the list of
 * request types, never typed by whoever raises it, which is why this is wider
 * than `FEE_ISSUE_ROLES`. Taking the money is still `FEE_SETTLE_ROLES`.
 */
export const REQUEST_BILL_ROLES = [
  'SUPER_ADMIN',
  'ADMINISTRATIVE_OFFICER',
  'ACCOUNTANT',
] as const satisfies readonly StaffRole[];

/** Which request types are offered and their fees (`PUT requests/types/:type`): the manager (D1). */
export const REQUEST_SETTINGS_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/**
 * «تسديد الفواتير المحددة»: several of one citizen's bills in one press
 * (docs/finance.md §3.7). The finance roles only, per the phase-4 brief —
 * narrower than `FEE_SETTLE_ROLES`, so a collector still settles the same bills
 * one at a time. Its own set because it is its own audience: the dialog reads
 * the treasury's balances to check the change, which a collector cannot.
 */
export const BULK_SETTLE_ROLES = ['SUPER_ADMIN', 'ACCOUNTANT'] as const satisfies readonly StaffRole[];

/**
 * «عكس الوصل» — reverse one receipt in the payment ledger, with a written
 * reason (`POST fees/transactions/:transactionId/reverse`). The manager's
 * alone. A named set although it holds one role, because the bill page shows
 * the action by the same list.
 */
export const PAYMENT_REVERSE_ROLES = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/** Read the payments waiting for verification and the bills a correction affects. */
export const PAYMENT_REVIEW_READ_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'ACCOUNTANT',
  'VIEWER',
] as const satisfies readonly StaffRole[];

/** Mark verified payments as seen. */
export const PAYMENT_REVIEW_MARK_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'ACCOUNTANT',
] as const satisfies readonly StaffRole[];

/** The dashboard's counters and analytics. */
export const DASHBOARD_READ_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'VIEWER',
] as const satisfies readonly StaffRole[];

/**
 * The dashboard's `manager` section: units by status, collection, requests (decided
 * 2026-12-12). Within `DASHBOARD_READ_ROLES`; AUDITOR keeps the rest of the dashboard.
 */
export const DASHBOARD_STATS_ROLES = ['SUPER_ADMIN', 'VIEWER'] as const satisfies readonly StaffRole[];

/**
 * The bulk register export, `dashboard/export.csv` — the one action that moves
 * every citizen's details off the system and onto someone's laptop.
 * Deliberately not VIEWER: the leader's account reads on screen and takes
 * nothing away (decision, 2026-10-05).
 */
export const REGISTER_EXPORT_ROLES = ['SUPER_ADMIN', 'AUDITOR'] as const satisfies readonly StaffRole[];

/** The audit trail. */
export const AUDIT_READ_ROLES = ['SUPER_ADMIN', 'AUDITOR'] as const satisfies readonly StaffRole[];

/** The census map's layers. Every role but the accountant, whose work has no map. */
export const MAP_READ_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'FIELD_INSPECTOR',
  'COLLECTOR',
  'ADMINISTRATIVE_OFFICER',
  'VIEWER',
] as const satisfies readonly StaffRole[];

/** A field inspector's earnings profile. */
export const INSPECTOR_PROFILE_ROLES = ['SUPER_ADMIN', 'FIELD_INSPECTOR'] as const satisfies readonly StaffRole[];

/**
 * The roles that may reach the News routes at all: every role that works the
 * system. Which of those accounts manage News is their Day3ati role's to say
 * (`isNewsEditor` in `day3ati-staff.schema.ts`: its permissions include
 * `news.write`), asked of the account's row on every call. Until 2026-12-02 this
 * set was the administrator and the administrative officer, and it decided who
 * was a `news_editor`; the role is now chosen in the staff form.
 */
export const NEWS_EDITOR_ROLES: readonly StaffRole[] = [...WORKING_STAFF_ROLES];

/**
 * The roles that may reach the complaints routes at all: every role that works
 * the system. Which of those accounts handle complaints is their Day3ati role's
 * to say (`isComplaintsOfficer` in `day3ati-staff.schema.ts`: its permissions
 * include `complaints.manage`), asked of the account's row on every call.
 */
export const COMPLAINTS_OFFICER_ROLES: readonly StaffRole[] = [...WORKING_STAFF_ROLES];

/** Whether `role` is one of `roles`. Null and unknown roles are not. */
export function hasStaffRole(roles: readonly string[], role: string | null | undefined): boolean {
  return role != null && roles.includes(role);
}
