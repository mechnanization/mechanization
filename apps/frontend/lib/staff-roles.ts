import {
  ARREARS_APPROVE_ROLES as SHARED_ARREARS_APPROVE_ROLES,
  ARREARS_PREPARE_ROLES as SHARED_ARREARS_PREPARE_ROLES,
  ARREARS_REPORT_ROLES as SHARED_ARREARS_REPORT_ROLES,
  BILL_CANCEL_ROLES as SHARED_BILL_CANCEL_ROLES,
  BILL_WRITE_OFF_ROLES as SHARED_BILL_WRITE_OFF_ROLES,
  BULK_SETTLE_ROLES as SHARED_BULK_SETTLE_ROLES,
  CENSUS_WORKLIST_ROLES,
  FEE_SETTLE_ROLES,
  LANDLORD_LINK_ANSWER_ROLES as SHARED_LANDLORD_LINK_ANSWER_ROLES,
  LANDLORD_SUMMARY_READ_ROLES as SHARED_LANDLORD_SUMMARY_READ_ROLES,
  PAYMENT_REVERSE_ROLES as SHARED_PAYMENT_REVERSE_ROLES,
  PAYMENT_REVIEW_MARK_ROLES,
  QUALITY_REVIEWER_ROLES as SHARED_QUALITY_REVIEWER_ROLES,
  REGISTER_EXPORT_ROLES as SHARED_REGISTER_EXPORT_ROLES,
  REGISTER_WRITE_ROLES,
  WORKING_STAFF_ROLES,
  hasStaffRole,
  type StaffRole,
  REQUEST_BILL_ROLES as SHARED_REQUEST_BILL_ROLES,
  REQUEST_HANDLE_ROLES as SHARED_REQUEST_HANDLE_ROLES,
  BUILDING_TYPE_ADMIN_ROLES as SHARED_BUILDING_TYPE_ADMIN_ROLES,
  UNIT_TYPE_ADMIN_ROLES as SHARED_UNIT_TYPE_ADMIN_ROLES,
  FEE_TYPE_ADMIN_ROLES as SHARED_FEE_TYPE_ADMIN_ROLES,
  VIOLATION_FINE_MANAGE_ROLES as SHARED_VIOLATION_FINE_MANAGE_ROLES,
  VIOLATION_FINE_READ_ROLES as SHARED_VIOLATION_FINE_READ_ROLES,
  VIOLATION_TYPE_ADMIN_ROLES as SHARED_VIOLATION_TYPE_ADMIN_ROLES,
  NEWS_EDITOR_ROLES as SHARED_NEWS_EDITOR_ROLES,
  COMPLAINTS_OFFICER_ROLES as SHARED_COMPLAINTS_OFFICER_ROLES,
  FEE_EXEMPTION_GRANT_ROLES as SHARED_FEE_EXEMPTION_GRANT_ROLES,
  FEE_EXEMPTION_READ_ROLES as SHARED_FEE_EXEMPTION_READ_ROLES,
  REQUEST_READ_ROLES as SHARED_REQUEST_READ_ROLES,
  REQUEST_SETTINGS_ROLES as SHARED_REQUEST_SETTINGS_ROLES,
  AUDIT_READ_ROLES as SHARED_AUDIT_READ_ROLES,
  FEE_READ_ROLES as SHARED_FEE_READ_ROLES,
  FEE_ADMIN_ROLES as SHARED_FEE_ADMIN_ROLES,
  VACANCY_CONFIRM_ROLES as SHARED_VACANCY_CONFIRM_ROLES,
} from '@mechanization/shared-schemas';

/**
 * Who may *act* on screens every staff role can open.
 *
 * `components/admin/nav.ts` decides who reaches a page; a page under
 * `/citizens/**` is reached by every staff role (CODE-4). Some of what those
 * pages offer is narrower on the server, and a control shown to a role the
 * server refuses is a button that can only fail — an auditor pressing «ربط» or
 * «فحص الملف» and getting «تعذّر…» for something they were never allowed to do.
 * These lists hide or swap those controls. The server stays the enforcement.
 *
 * Every list is an **allow-list** taken from the shared role sets the API's
 * `@Roles` are built from (`@mechanization/shared-schemas`, `role-sets.ts`),
 * so a route and its button change together. A deny-list fails open: the next
 * read-only role, or an undefined role on first paint, would get the write
 * controls.
 */

/** Answer a landlord-link proposal: «ربط», «ليس هو», undo, unlink. */
export const LANDLORD_LINK_ANSWER_ROLES: readonly string[] = SHARED_LANDLORD_LINK_ANSWER_ROLES;

/** The landlord-link totals on the register's summary (`CitizensController.list`). */
export const LANDLORD_SUMMARY_READ_ROLES: readonly string[] = SHARED_LANDLORD_SUMMARY_READ_ROLES;

/**
 * Open a citizen's record for completion — «فحص الملف», «استكمال البيانات
 * الناقصة» — and write it: create, correct, import. `REGISTER_WRITE_ROLES`.
 */
export const CITIZEN_RECORD_EDIT_ROLES: readonly string[] = REGISTER_WRITE_ROLES;

/**
 * Open `CitizenEditor` itself — «تسجيل مواطن جديد» and «تعديل البيانات» —
 * narrower than `CITIZEN_RECORD_EDIT_ROLES` by the collector. The save routes
 * (`POST`/`PATCH citizens`) admit a collector, but the editor's own «إلغاء
 * الربط» control is gated only on a token and an id, not a role (see
 * `property-card.tsx`): a collector who reached the editor would see a button
 * the server refuses (`LANDLORD_LINK_ANSWER_ROLES` does not admit one). Kept
 * out at the editor's door until that control checks `canAnswerLandlord`
 * itself (found 2026-11-23, docs/security.md Known gaps, SEC-13).
 */
export const CITIZEN_EDITOR_ROLES = [
  'SUPER_ADMIN',
  'FIELD_INSPECTOR',
  'ADMINISTRATIVE_OFFICER',
] as const satisfies readonly StaffRole[];

/** Write the census — buildings, units, occupancies, damage, visits. `REGISTER_WRITE_ROLES`. */
export const CENSUS_WRITE_ROLES: readonly string[] = REGISTER_WRITE_ROLES;

/**
 * «تأكيد الشغور» proper (D-5, D8c): SUPER_ADMIN, ADMINISTRATIVE_OFFICER and COLLECTOR. Anyone else who
 * writes the census (the field inspector) writes the same row as a report awaiting the office's
 * confirmation — the server decides it from the token (`confirmsVacancy`); this only words the screen.
 */
export const VACANCY_CONFIRMER_ROLES: readonly string[] = SHARED_VACANCY_CONFIRM_ROLES;

/** Open or update a case. `REGISTER_WRITE_ROLES`, as `CasesController` writes. */
export const CASE_WRITE_ROLES: readonly string[] = REGISTER_WRITE_ROLES;

/**
 * Open an attached identity document — `GET documents/:id/url`. Every working
 * role; not «مشاهد فقط», whose account reads the register on screen.
 */
export const DOCUMENT_VIEW_ROLES: readonly string[] = WORKING_STAFF_ROLES;

/**
 * Send a citizen their رقم مرجعي — the WhatsApp welcome. Every working role:
 * «مشاهد فقط» is never given the credential (the API masks it for that role,
 * `ViewerCredentialMaskInterceptor`), so it has nothing to send.
 */
export const REFERENCE_SEND_ROLES: readonly string[] = WORKING_STAFF_ROLES;

/**
 * Record a payment against a bill — `PATCH fees/payments/:id/settle`, the
 * counter and the round. `FEE_SETTLE_ROLES`, as the route: the collector
 * settles, though it issues no fee (`FEE_ISSUE_ROLES`).
 */
export const PAYMENT_SETTLE_ROLES: readonly string[] = FEE_SETTLE_ROLES;

/**
 * «تسجيل دفعة نقدية» — cash into the safe at the counter, the citizen file's
 * cash page, which always sends `CASH`. Narrower than `PAYMENT_SETTLE_ROLES`:
 * a collector records the cash he takes as his own collection, or a Whish
 * transfer, and the server refuses him `CASH` (`COLLECTOR_CANNOT_SELECT_METHOD`,
 * finance audit B1, decision D13). That rule lives in `FeesService.settleInPerson`, not
 * in a `@Roles` — the route is `FEE_SETTLE_ROLES`, the collector included — so there
 * is no shared set to take; this mirrors it. A collector is sent to the counter
 * settle page, which offers him those two methods.
 */
export const CASH_COUNTER_ROLES: readonly string[] = [
  'SUPER_ADMIN',
  'ACCOUNTANT',
] as const satisfies readonly StaffRole[];

/**
 * «تسديد الفواتير المحددة» — tick several of one citizen's bills and settle
 * them in one press, `POST fees/payments/bulk-settle`. `BULK_SETTLE_ROLES`, as
 * the route: the finance roles only, so a collector still settles the same
 * bills one at a time with «تسجيل دفعة».
 */
export const BULK_SETTLE_ROLES: readonly string[] = SHARED_BULK_SETTLE_ROLES;

/**
 * «إلغاء الفاتورة» — withdraw a bill nothing was paid on, `POST
 * fees/payments/:id/cancel` (finance audit B3). `BILL_CANCEL_ROLES`, as the
 * route: the manager alone.
 */
export const BILL_CANCEL_ROLES: readonly string[] = SHARED_BILL_CANCEL_ROLES;

/**
 * المعاملات والإفادات (docs/municipal-requests-plan.md), as the routes: read the
 * queue, a request and its papers (not «مشاهد فقط»: the papers are identity
 * copies); handle one (file at the counter, approve, reject, hand over, cancel);
 * raise its fee as a bill; and set which types are offered and their fees.
 */
export const REQUEST_READ_ROLES: readonly string[] = SHARED_REQUEST_READ_ROLES;
export const REQUEST_HANDLE_ROLES: readonly string[] = SHARED_REQUEST_HANDLE_ROLES;
export const REQUEST_BILL_ROLES: readonly string[] = SHARED_REQUEST_BILL_ROLES;
export const REQUEST_SETTINGS_ROLES: readonly string[] = SHARED_REQUEST_SETTINGS_ROLES;

/**
 * Send a citizen a copy of a consolidated receipt over WhatsApp. Every working
 * role, the audience the single receipt's «إرسال عبر واتساب» already has;
 * «مشاهد فقط» reads and prints a receipt, and sends nothing. The message carries
 * no رقم مرجعي (`lib/bulk-receipt-message.ts`), so this is not
 * `REFERENCE_SEND_ROLES`, though today it is the same list.
 */
export const RECEIPT_SEND_ROLES: readonly string[] = WORKING_STAFF_ROLES;

/**
 * «عكس الوصل» on a bill's receipts — `POST fees/transactions/:id/reverse`.
 * `PAYMENT_REVERSE_ROLES`, as the route: the manager alone.
 */
export const PAYMENT_REVERSE_ROLES: readonly string[] = SHARED_PAYMENT_REVERSE_ROLES;

/** The register export, `dashboard/export.csv`. Not «مشاهد فقط». */
export const REGISTER_EXPORT_ROLES: readonly string[] = SHARED_REGISTER_EXPORT_ROLES;

/** «وحدات غير ممسوحة» and «بانتظار إعادة الكشف». */
export const WORKLIST_ROLES: readonly string[] = CENSUS_WORKLIST_ROLES;

/**
 * The pending-payments bell, which reads the queue and marks it seen —
 * `PAYMENT_REVIEW_MARK_ROLES`. «مشاهد فقط» reads the queue on the fees page but
 * cannot mark it, so it gets no bell rather than one whose buttons only fail.
 */
export const PAYMENT_REVIEW_ROLES: readonly string[] = PAYMENT_REVIEW_MARK_ROLES;

/** The quality screens — decide a review. `QualityController` enforces the same list. */
export const QUALITY_REVIEWER_ROLES: readonly string[] = SHARED_QUALITY_REVIEWER_ROLES;

/**
 * May edit a citizen's record from a quality screen's duplicate or finding
 * comparison — `PATCH citizens/:id`, `REGISTER_WRITE_ROLES`.
 *
 * Deliberately the *intersection* with `QUALITY_REVIEWER_ROLES`, not either
 * list alone: that screen opens for an auditor too (who may not write the
 * register), and the write roles include a field inspector and a collector
 * (who never reach this screen). Computed, not re-typed, so the two lists
 * drifting apart changes this one too, rather than silently going stale.
 */
export const CITIZEN_EDIT_IN_QUALITY_ROLES: readonly string[] = QUALITY_REVIEWER_ROLES.filter((role) =>
  CITIZEN_RECORD_EDIT_ROLES.includes(role),
);

export function hasRole(roles: readonly string[], role: string | null | undefined): boolean {
  return hasStaffRole(roles, role);
}

/**
 * «قائمة الإعفاء من الرسوم» (0104): the whitelist, a unit's exemption history and
 * the units one person holds — every read names the people on the units, so it
 * is the manager, the office, the accountant and the auditor. Granting and
 * lifting are the manager's alone (`FEE_EXEMPTION_GRANT_ROLES`).
 */
export const FEE_EXEMPTION_READ_ROLES: readonly string[] = SHARED_FEE_EXEMPTION_READ_ROLES;
/** `PUT buildings/units/:unitId/fee-exemption`: the manager's alone. */
export const FEE_EXEMPTION_GRANT_ROLES: readonly string[] = SHARED_FEE_EXEMPTION_GRANT_ROLES;

/** «أنواع المباني» (0106): add, edit, switch off or on a building type — the manager's. */
export const BUILDING_TYPE_ADMIN_ROLES: readonly string[] = SHARED_BUILDING_TYPE_ADMIN_ROLES;

/** «أنواع الوحدات» (0109): add, edit, switch off or on a unit type — the manager's. */
export const UNIT_TYPE_ADMIN_ROLES: readonly string[] = SHARED_UNIT_TYPE_ADMIN_ROLES;

/** «أنواع الرسوم» (0127, BF-28): add, edit, switch off or on a fee type — the manager's. */
export const FEE_TYPE_ADMIN_ROLES: readonly string[] = SHARED_FEE_TYPE_ADMIN_ROLES;

/** «غرامات المخالفات» (0130, BF-41): read the queue and the register — the manager, the administrative officer, the accountant, the auditor. */
export const VIOLATION_FINE_READ_ROLES: readonly string[] = SHARED_VIOLATION_FINE_READ_ROLES;
/** Approve and cancel a fine: the manager's alone. */
export const VIOLATION_FINE_MANAGE_ROLES: readonly string[] = SHARED_VIOLATION_FINE_MANAGE_ROLES;
/** «أنواع المخالفات»: add, edit, switch off or on — the manager's. */
export const VIOLATION_TYPE_ADMIN_ROLES: readonly string[] = SHARED_VIOLATION_TYPE_ADMIN_ROLES;

/**
 * Old debts, «متأخرات سنوات سابقة» (0108, docs/old-debts-plan.md): export the template,
 * import it, submit, enter a single line, link a «للمطابقة» line — the accountant and
 * the manager. Approving, returning and discarding a batch, the cutoff year and the
 * books' totals are the manager's.
 */
export const ARREARS_PREPARE_ROLES: readonly string[] = SHARED_ARREARS_PREPARE_ROLES;
export const ARREARS_APPROVE_ROLES: readonly string[] = SHARED_ARREARS_APPROVE_ROLES;
/** «تقرير المتأخرات» and a batch's printed sheet: the finance reports' readers. Sums and lines by رقم العقار, no citizen. */
export const ARREARS_REPORT_ROLES: readonly string[] = SHARED_ARREARS_REPORT_ROLES;
/** «شطب» what is left on a bill, on a council decision: the manager's alone. */
export const BILL_WRITE_OFF_ROLES: readonly string[] = SHARED_BILL_WRITE_OFF_ROLES;
/** «الأخبار»: the staff who manage News on Day3ati — the administrator and the administrative officer. */
export const NEWS_EDITOR_ROLES: readonly string[] = SHARED_NEWS_EDITOR_ROLES;
/**
 * «الشكاوى»: the roles that may be switched on to handle complaints — every
 * working role, never «مشاهد فقط». The switch on the account decides who does.
 */
export const COMPLAINTS_OFFICER_ROLES: readonly string[] = SHARED_COMPLAINTS_OFFICER_ROLES;

/** The audit trail — `AuditController`. */
export const AUDIT_READ_ROLES: readonly string[] = SHARED_AUDIT_READ_ROLES;

/** The fee ledger — notices, payments, transactions, the summary — `GET fees/payments` and the rest of `FeesController`'s reads. */
export const FEE_READ_ROLES: readonly string[] = SHARED_FEE_READ_ROLES;

/** The fee settings, notices' active flag, the recurring run, and «فواتير تأثّرت بتصحيحات»'s review (`POST fees/payments/:id/basis-review`). */
export const FEE_ADMIN_ROLES: readonly string[] = SHARED_FEE_ADMIN_ROLES;

/**
 * «إعدادات البلدية» — the settings page as a whole, nav row included. Not a
 * server mirror (the page bundles sections several different `@Roles` gate on
 * their own, down to `TREASURY_ADMIN_ROLES` and `FEE_ADMIN_ROLES`); a named
 * set purely so the nav row and the page's own gate cannot drift apart from
 * each other.
 */
export const SETTINGS_ROLES: readonly string[] = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];

/** The staff roster — `GET staff`, the administrator's alone, every other role refused. */
export const STAFF_READ_ROLES: readonly string[] = ['SUPER_ADMIN'] as const satisfies readonly StaffRole[];
