/**
 * Error codes: the one vocabulary the API speaks when it refuses something.
 *
 * The backend throws a DomainError carrying one of these codes; the frontend
 * looks the code up in `messages/{ar,en}.json` under `errors` and shows that
 * text. The English message a DomainError also carries is for logs only and is
 * never meant to reach a screen. A code is a stable machine identifier: rename
 * one only together with both dictionaries, and never reuse a retired one for a
 * different meaning.
 *
 * Adding a code: add it here, add `errors.<CODE>` to both message files (the
 * frontend test fails if either is missing or their placeholders differ), then
 * throw it. Message parameters travel in `params`; never put a national ID, a
 * phone number or a رقم مرجعي in one unless the screen already shows it.
 */

/**
 * What kind of refusal it is, which decides the HTTP status. Every DomainError
 * subclass has one. A thrown error that has not been given a specific code yet
 * sends its kind as its code.
 */
export const ERROR_KINDS = [
  'NOT_FOUND',
  'CONFLICT',
  'VALIDATION_FAILED',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'TENANT_MISMATCH',
  'TENANT_NOT_PROVISIONED',
  'HTTP_ERROR',
  'INTERNAL_ERROR',
] as const;

export type ErrorKind = (typeof ERROR_KINDS)[number];

/** Specific codes, each with `errors.<CODE>` in both message files. */
export const ERROR_CODES = [
  // Fees and payments
  'FEE_NO_MATCHING_CITIZENS',
  'FEE_NOTHING_TO_CHARGE',
  'FEE_CITIZEN_ARCHIVED',
  'FEE_DUE_DATE_INVALID',
  // A notice's period is a year before the old-debts cutoff (`params.year`, `params.cutoffYear`): those years are
  // entered as old debts, and a notice would bill them a second time (docs/old-debts-plan.md §8).
  'FEE_PERIOD_BEFORE_ARREARS_CUTOFF',
  'FEE_NOTICE_NOT_FOUND',
  // A notice's stored scope (`fee_notices.scope`) this build cannot read: a key it does not know (written by a newer
  // build) or a value out of shape. The notice is billed by nobody rather than unfiltered (BF-02). `params.noticeId`,
  // `params.keys` the unknown keys if any.
  'FEE_NOTICE_SCOPE_UNREADABLE',
  // The payers' export would hold more people than `FEE_PREVIEW_PAYERS_EXPORT_MAX` (BF-33a). `params.total`, `params.max`.
  'FEE_PREVIEW_EXPORT_TOO_LARGE',
  'PAYMENT_NOT_FOUND',
  'PAYMENT_ALREADY_PAID',
  'PAYMENT_ALREADY_UNDER_REVIEW',
  // A citizen reports a Whish Money transfer only, with its reference; cash is paid at the office (open-decisions §21).
  'PAYMENT_DECLARATION_WHISH_ONLY',
  // Staff side: a counter payment or a reversal on a bill whose citizen claim is still under review.
  'PAYMENT_CLAIM_UNDER_REVIEW',
  'PAYMENT_STATE_CHANGED',
  'PAYMENT_NO_PENDING_REVIEW',
  'PAYMENT_NOTHING_OUTSTANDING',
  'CHARGE_ALREADY_PAID',
  'CHARGE_PAYMENT_PENDING',
  'CHARGE_CHANGED_DURING_CHECKOUT',
  // Paying online through Whish is paused until the provider is wired (open-decisions §21).
  'ONLINE_PAYMENT_UNAVAILABLE',
  'PAYMENT_CURRENCY_MISMATCH',
  'EXCHANGE_RATE_MISSING',
  'EXCHANGE_RATE_OVERRIDE_FORBIDDEN',
  'EXCHANGE_RATE_NOT_SET',
  'PAYMENT_BACKDATE_FORBIDDEN',
  'PAYMENT_RATE_REASON_REQUIRED',
  'PAYMENT_BACKDATE_REASON_REQUIRED',
  'PAYMENT_AMOUNT_NOT_POSITIVE',
  'PAYMENT_DATE_BEFORE_INVOICE',
  'PAYMENT_TENDER_EXCEEDS_BALANCE',
  'PAYMENT_EXCEEDS_BALANCE',
  'TRANSACTION_NOT_FOUND',
  'TRANSACTION_ALREADY_REVERSED',
  'TRANSACTION_IS_REVERSAL',
  'PAYMENT_IDEMPOTENCY_KEY_REUSED',
  // A collector settles only into his own custody: method COLLECTOR, himself named (finance audit B1).
  'COLLECTOR_CANNOT_SELECT_METHOD',
  // A Whish reference already on a receipt still standing (`params.receiptNumber`).
  'PAYMENT_EXTERNAL_REF_REUSED',
  // Confirming from the review queue a bill whose Whish checkout was set aside as MISMATCHED:
  // the clerk refuses the claim and records what the provider shows (`params.reference`, the provider's
  // transaction number, or the checkout's own when the provider sent none).
  'PAYMENT_CHECKOUT_MISMATCHED',
  // A counter rate further from the official one than the tolerance (`params.deviation`, `params.tolerance`).
  'EXCHANGE_RATE_OVERRIDE_BEYOND_TOLERANCE',
  // A bill cancelled by the manager takes no payment, claim or checkout.
  'PAYMENT_BILL_CANCELLED',
  // A shared unit bill (0099) is paid by one of its debtors, named.
  'SHARED_BILL_PAYER_REQUIRED',
  'SHARED_BILL_PAYER_NOT_DEBTOR',
  // Retired by BF-13 (D15): another citizen may now pay one's own bill. Kept, a code is API; nothing throws it.
  'SHARED_BILL_PAYER_ON_OWN_BILL',
  // A debtor's claim or online payment on a shared unit bill: it is paid at the office.
  'SHARED_BILL_PAY_AT_OFFICE',
  // Cancelling a bill that has money on it, or one already cancelled.
  'BILL_CANCEL_HAS_PAYMENTS',
  'BILL_ALREADY_CANCELLED',
  // «شطب» (0107, docs/old-debts-plan.md decision 10): a bill already written off takes no write-off,
  // cancellation, payment, claim or checkout, and none of its receipts is reversed while it stands.
  'BILL_ALREADY_WRITTEN_OFF',
  'PAYMENT_BILL_WRITTEN_OFF',
  'PAYMENT_REVERSAL_BILL_WRITTEN_OFF',
  // BF-13: part of the receipt paid a charge written off since («شطب» of one charge); `details.chargeId`.
  'PAYMENT_REVERSAL_CHARGE_WRITTEN_OFF',
  // BF-13: a payer named on a citizen's own bill is that citizen; the payer is left out instead.
  'PAYMENT_PAYER_IS_BILL_CITIZEN',
  // BF-13: «شطب» of one charge — no such charge; or it is not open (`params.status`: PAID, CANCELLED, WRITTEN_OFF).
  'FEE_CHARGE_NOT_FOUND',
  'FEE_CHARGE_NOT_OPEN',
  // BF-75: a unit delete, a building delete, «حذف تصحيحي» or «دمج كدوبلكس» would strand a unit's charges, in any
  // status (`fee_charges.unitId` is RESTRICT, 0129); `params.unitCode` names the first unit charged.
  'UNIT_HAS_CHARGES',
  // BF-81: the same four paths would strand a violation fine tied to the unit, in any status, approved or not
  // (`violation_fines.unitId` is RESTRICT, 0130); `params.unitCode` names the first unit fined.
  'UNIT_HAS_VIOLATION_FINES',
  // BF-74 (S7): «تخفيض البند» — the new amount is not below the charge's (`params.amount`); the charge is
  // cancelled or written off; the bill takes no change (cancelled, written off, awaiting a claim's review).
  'FEE_CHARGE_LOWER_NOT_BELOW',
  'FEE_CHARGE_LOWER_NOT_ALLOWED',
  // BF-74: a credit — none open to use (`CREDIT_NONE_OPEN`); the bill owes nothing or takes no credit
  // (`CREDIT_BILL_NOT_PAYABLE`: no charges, another currency, not the credit holder's own bill);
  // a refund above the credit's balance (`params.balance`); no such credit; a retry key used for another act.
  'CREDIT_NONE_OPEN',
  'CREDIT_BILL_NOT_PAYABLE',
  'CREDIT_REFUND_ABOVE_BALANCE',
  'CREDIT_REFUND_CURRENCY_MISMATCH',
  'CREDIT_NOT_FOUND',
  'CREDIT_REQUEST_REUSED',
  // BF-83: «دمج ملفين» carried the credit to another file while this act waited for it; reopen the file it is on.
  'CREDIT_MOVED',
  // BF-74: part of this receipt paid a charge lowered since into a credit; reversing it would take back money the
  // credit already holds (`details.chargeId`).
  'PAYMENT_REVERSAL_CHARGE_CREDITED',
  // Nothing is left on the bill to write off: it is paid.
  'BILL_WRITE_OFF_NOTHING_LEFT',
  // The council's decision is dated after today (`params.today`).
  'BILL_WRITE_OFF_DECISION_IN_FUTURE',
  // A retry key already used to issue a different notice.
  'FEE_NOTICE_REQUEST_REUSED',
  // «تكليف مالي»: a retry key already used for a different one-off charge (0102). `params.invoiceNumber`
  // names the bill the key raised.
  'FEE_CHARGE_REQUEST_REUSED',
  // An active notice would bill the same people for the same period (`FeeNoticeDuplicate`), not
  // confirmed in `acknowledgedDuplicates`. `params.title` is the first one's title, `params.count`
  // how many; `details.duplicates` lists them.
  'FEE_NOTICE_DUPLICATE',
  // A single counter payment whose credit or change, worked out under the bill's lock, is not what the
  // screen showed (`expected`): `params.credit`, `params.change` and `params.currency` are the server's.
  'PAYMENT_FIGURES_CHANGED',
  // Counter change worth more than the manager's large-exchange threshold, with no reason given.
  // `params.threshold` is the threshold and `params.currency` the foreign currency it is counted in.
  'PAYMENT_LARGE_CHANGE_REASON_REQUIRED',
  // Several of one citizen's bills settled in one press (docs/finance.md §3.7)
  'BULK_SETTLE_CITIZEN_MISMATCH',
  // A selected bill was settled since it was ticked (`params.invoice`: its INV- number, or its title).
  'BULK_SETTLE_SOME_ALREADY_PAID',
  // The notes do not cover every selected bill (`params.shortBy`, `params.currency`).
  'BULK_SETTLE_TENDER_SHORT',
  // Notes in one currency above what is owed in it (`params.amount`, `params.due`, `params.currency`).
  'BULK_SETTLE_TENDER_EXCEEDS',
  // A bill in neither the municipality's currency nor the notes' foreign one (`params.currency`).
  'BULK_SETTLE_CURRENCY_UNSUPPORTED',
  'BULK_SETTLE_RATE_NOT_SET',
  // A retry key already used to settle another set of bills.
  'BULK_SETTLE_REQUEST_REUSED',
  // A selected bill is a Whish claim waiting for review (`params.invoice`): confirm it, do not take the money again.
  'BULK_SETTLE_BILL_PENDING_REVIEW',
  // What the bills owe in a currency is not what the clerk was shown (`params.currency`, `params.expected`, `params.due`).
  'BULK_SETTLE_DUE_CHANGED',
  'PAYMENT_SETTLEMENT_NOT_FOUND',
  'INVOICE_NOT_FOUND',
  'INVOICE_NOT_OPEN',
  'INVOICE_NOT_CHARGED',
  'INVOICE_FIGURE_CHANGED',
  'CITIZENS_ONLY',
  // Ownership, tenancy and occupancy
  'PROPERTY_CARD_NOT_FOUND',
  'OWNERSHIP_ALREADY_ENDED',
  'OWNERSHIP_CARD_NOT_OWNER',
  'CARD_UNITS_CHANGED',
  'OWNERSHIP_SELECT_UNITS',
  'OCCUPANCY_NOT_FOUND',
  'OCCUPANCY_NOT_OWNERSHIP',
  'OWNER_CARD_COVERS_STRUCTURE',
  'OWNER_NOT_FOUND',
  'OWNERSHIP_NONE_ACTIVE',
  'OWNER_HAS_LINKED_TENANTS',
  'OWNERSHIP_END_BEFORE_START',
  'NEW_OWNER_ONLY_ON_SALE',
  'NEW_OWNER_IS_CURRENT',
  'NEW_OWNER_NOT_FOUND',
  'OWNERSHIP_AFTER_STATUS_REQUIRED',
  'NEW_OWNER_REQUIRED_FOR_STATUS',
  'VACANCY_BASIS_REQUIRED',
  'OWNERSHIP_CHANGED_CONCURRENTLY',
  'CARD_UNITS_CHANGED_CONCURRENTLY',
  'CITIZEN_REQUIRED',
  'TENANCY_ENDED_CANNOT_LINK',
  'CITIZEN_NOT_FOUND',
  'OWNER_CARD_HAS_NO_LANDLORD',
  'LANDLORD_IS_FILER',
  'LANDLORD_DOES_NOT_MATCH',
  'CARD_LINKED_TO_OTHER_LANDLORD',
  'CITIZEN_FILE_DISABLED',
  'LANDLORD_LINK_CHANGED_CONCURRENTLY',
  'OCCUPANCY_ENDED_CANNOT_LINK',
  'OWNER_CANNOT_HAVE_LANDLORD',
  'LANDLORD_IS_SELF',
  'LANDLORD_NOT_OWNER_OF_UNIT',
  'LANDLORD_RECORDED_AFTER_TENANT',
  'TENANT_CARD_NOT_FOUND',
  'UNIT_ON_CARD_WITH_OTHER_CAPACITY',
  'TENANT_CARD_LINKED_TO_OTHER_OWNER',
  'TENANT_CARD_UNITS_UNSET',
  'UNIT_SPLIT_FAILED',
  'UNIT_NO_LONGER_EXISTS',
  'LANDLORD_LINK_CHANGED_DURING_UPDATE',
  'TENANCY_ENDED_LINK_KEPT',
  'DISMISS_CANDIDATES_REQUIRED',
  'OWNERSHIP_END_REASON_INVALID',
  'TENANCY_END_REASON_INVALID',
  'OCCUPANCY_ALREADY_ENDED',
  'TENANCY_ALREADY_ENDED',
  'CARD_IS_OWNER_CARD',
  'UNIT_NOT_ON_CARD',
  'TENANCY_SELECT_UNITS',
  'TENANCY_NONE_ACTIVE',
  'OCCUPANCY_END_BEFORE_START',
  'UNIT_STATUS_AFTER_EXIT_REQUIRED',
  'NON_RESIDENT_OWNER_CANNOT_OCCUPY',
  'OCCUPANCY_CHANGED_CONCURRENTLY',
  // «فحص الرابط» on a claim that is no longer open: linked, dismissed, ended, or naming nobody registered (GOD-13).
  'LANDLORD_LINK_NOT_OPEN',
  // Why a landlord link cannot be made yet (ERR-04): each `LinkBlock` of the proposal carries one as its
  // `refusal`, and making the link throws the same. `hasUnit` / `unitCode`, and `hasOwners` / `owners`
  // (the names the building's record holds) where the message says them.
  'LANDLORD_LINK_NOT_ON_SURVEY',
  'LANDLORD_LINK_NO_UNITS',
  'LANDLORD_LINK_UNIT_VACANT',
  'LANDLORD_LINK_OWNER_NO_FILE',
  'LANDLORD_LINK_OWNER_CARD_UNLINKED',
  'LANDLORD_LINK_OWNER_OCCUPIES_UNIT',
  'LANDLORD_LINK_UNIT_OWNED_BY_OTHER',
  'LANDLORD_LINK_RECONCILE_FAILED',
  // «توزيع الرسم على المالكين» (migration 0075)
  'OWNER_BILLING_NOT_CO_OWNED',
  'OWNER_BILLING_STRUCTURAL_UNIT',
  'OWNER_BILLING_RESPONSIBLE_NOT_OWNER',
  'OWNER_BILLING_RESPONSIBLE_NOT_BILLED',
  'OWNER_BILLING_SHARES_NOT_OWNER',
  'OWNER_BILLING_SHARES_MISSING',
  // «معفاة من الرسوم» (migration 0077)
  'FEE_EXEMPTION_STRUCTURAL_UNIT',
  // «قائمة الإعفاء من الرسوم» (migration 0104): a last day before today (`params.validUntil`, `params.today`),
  // a lift with no reason in words, and a unit with an exemption history that a delete would erase
  // (`params.unitCode`; the building delete names the first such unit).
  'FEE_EXEMPTION_VALID_UNTIL_PAST',
  'FEE_EXEMPTION_LIFT_REASON_REQUIRED',
  'UNIT_HAS_FEE_EXEMPTION_HISTORY',
  // «أنواع المباني» (migration 0106): a type that does not exist; one switched off, on a new building
  // (`params.name`); a name another type has (`params.name`); a system type's structure, which never
  // changes; a custom type's structure while buildings are filed under it (`params.count`).
  'BUILDING_TYPE_NOT_FOUND',
  'BUILDING_TYPE_INACTIVE',
  'BUILDING_TYPE_NAME_TAKEN',
  'BUILDING_TYPE_SYSTEM_STRUCTURE',
  'BUILDING_TYPE_STRUCTURE_IN_USE',
  // «أنواع الوحدات» (migration 0109): a type that does not exist; one switched off, on a new unit
  // (`params.name`); a name another type has (`params.name`); a system type's base, which never
  // changes; a custom type's base while units are filed under it (`params.count`).
  'UNIT_TYPE_NOT_FOUND',
  'UNIT_NOT_HELD_BY_CITIZEN',
  // A bracket for more than one level that names a municipality type whose base is not a dwelling (per-type brackets): `params.name`,
  // the type's name — the schema judges a named base itself, but cannot know a type's.
  'FEE_MATRIX_TYPE_SINGLE_LEVEL',
  'UNIT_TYPE_INACTIVE',
  'UNIT_TYPE_NAME_TAKEN',
  'UNIT_TYPE_SYSTEM_BASE',
  'UNIT_TYPE_BASE_IN_USE',
  // «أنواع الرسوم» (migration 0127, BF-28): a type that does not exist; a name another type has
  // (`params.name`); a frequency change on a type notices were issued for (`params.count`, S5);
  // a notice under a type switched off, or recurring otherwise than its type (BF-29: `params.name`, `params.frequency`).
  'FEE_TYPE_NOT_FOUND',
  'FEE_TYPE_NAME_TAKEN',
  'FEE_TYPE_FREQUENCY_IN_USE',
  'FEE_TYPE_INACTIVE',
  'FEE_TYPE_FREQUENCY_MISMATCH',
  // Art. 109 per billing (0134, BF-89): the penalty asked for on a notice whose fee type switches it off
  // (`params.name`); the municipality's rate moved by anyone but the manager.
  'FEE_LATE_PENALTY_TYPE_OFF',
  'LATE_PENALTY_RATE_MANAGER_ONLY',
  'PUBLIC_HOLIDAY_NOT_FOUND',
  'PUBLIC_HOLIDAY_DAY_TAKEN',
  // «غرامة مخالفة» (migration 0130, BF-41): a fine or a violation type that does not exist; a name taken
  // (`params.name`); a type switched off; a fine already approved or cancelled (`params.status`); the person who
  // recorded a fine approving it (when the switch is on); a property the person does not hold; a retry key another
  // fine used (`details.fineId`); a fine cancelled while money is on its bill.
  'VIOLATION_TYPE_NOT_FOUND',
  'VIOLATION_TYPE_NAME_TAKEN',
  'VIOLATION_TYPE_INACTIVE',
  'VIOLATION_FINE_NOT_FOUND',
  'VIOLATION_FINE_NOT_PENDING',
  'VIOLATION_FINE_ALREADY_CANCELLED',
  'VIOLATION_FINE_SELF_APPROVAL',
  'VIOLATION_FINE_PROPERTY_NOT_HELD',
  'VIOLATION_FINE_REQUEST_REUSED',
  /** A filing attached to a file conflicts with a card on its earlier filing (BF-62): `reason` ROLE, LINK or TOO_MANY. */
  'FILING_EARLIER_CARDS_CONFLICT',
  // «تركة (ورثة المرحوم)» (migration 0076)
  'ESTATE_OWNS_ONLY',
  // One home on several levels, and a house that grows (migration 0095, decision D28)
  'UNIT_LEVELS_NOT_DWELLING',
  'UNIT_LEVELS_BLOCKED',
  'UNIT_LEVELS_MAX',
  'UNIT_ON_UPPER_LEVEL',
  'HOUSE_GROWTH_UNANSWERED',
  'HOUSE_GROWTH_NOT_ABOVE',
  'HOUSE_CARD_ON_MULTI_UNIT_BUILDING',
  // Corrections
  'UNIT_CORRECTION_PREVIEW_STALE',
  'UNIT_CONFIRM_CODE_MISMATCH',
  'UNIT_CORRECTION_UNVERIFIED',
  'UNIT_CORRECTION_BUSY',
  'UNIT_NOT_FOUND',
  // Why «حذف تصحيحي» cannot go ahead (ERR-04): `unitCorrectionBlockerRefusal(blocker)`; `count`, or the citizen's `name`.
  'UNIT_CORRECTION_DAMAGE_ASSESSMENT',
  'UNIT_CORRECTION_LINK_NAMES_OTHER_UNITS',
  'UNIT_CORRECTION_UNREADABLE_LANDLORD_LINK',
  // Cases (حالات), converted during PAG-02 (the backend guide: fix a prose throw where you touch its file).
  'CASE_NOT_FOUND',
  'CASE_TYPE_SET_BY_RULE',
  'CASE_TYPE_RULE_LOCKED',
  'CASE_ALREADY_OPEN_ON_UNIT',
  'CASE_CITIZEN_INACTIVE',
  // «دمج كدوبلكس» (D28)
  'DUPLEX_MERGE_NO_UPPER',
  // Retired by ERR-04, never sent since: its `reason` param was an Arabic sentence, shown as is on /en/.
  // The blocker's own code below replaced it. Kept because a code is never given a new meaning.
  'DUPLEX_MERGE_BLOCKED',
  // Why two flats cannot be merged as a duplex (ERR-04): `duplexMergeBlockerRefusal(blocker)`; `max`, `count` or `name`.
  'DUPLEX_MERGE_NOT_FLATS',
  'DUPLEX_MERGE_TOO_MANY_LEVELS',
  'DUPLEX_MERGE_OTHER_HOUSEHOLD',
  'DUPLEX_MERGE_CARD_WITHOUT_LOWER',
  'DUPLEX_MERGE_STANDING_VACANCY',
  'DUPLEX_MERGE_BILLING_DIFFERS',
  'DUPLEX_MERGE_AREA_UNKNOWN',
  'DUPLEX_MERGE_DAMAGE_ASSESSMENT',
  'DUPLEX_MERGE_LINK_NAMES_OTHER_UNITS',
  'DUPLEX_MERGE_UNREADABLE_LANDLORD_LINK',
  'PARCEL_HAS_OTHER_BUILDINGS',
  'PARCEL_CHANGED_CONCURRENTLY',
  'BUILDING_CODE_TAKEN',
  'BUILDING_NOT_FOUND',
  'PARCEL_NUMBER_REQUIRED',
  'PARCEL_NUMBER_UNCHANGED',
  // Citizen files: duplicates, edits, status, merges
  'CITIZEN_DUPLICATE_BLOCKED',
  'CITIZEN_POSSIBLE_DUPLICATE',
  'PHONE_BELONGS_TO_OTHER',
  'CITIZEN_FILE_STALE_MERGED',
  'CITIZEN_EDITED_BY_OTHER',
  'CITIZEN_EDITED_SINCE_OPENED',
  'EDIT_REASON_REQUIRED',
  'PROPERTY_TYPE_NOT_ACCEPTED',
  'TENANCY_ENDED_SINCE_OPENED',
  'PROPERTY_NOT_IN_LATEST_FILING',
  'REMOVAL_REASON_FOR_KEPT_CARD',
  'SALE_REASON_OWNER_ONLY',
  'OWNER_HAS_LINKED_TENANTS_ON_SAVE',
  // A save that deletes a card or a flat a municipal request names (0092); end it instead (`params.requests`, `params.count`).
  'PROPERTY_NAMED_BY_REQUEST',
  'CITIZEN_FILE_CHANGED_DURING_SAVE',
  'TENANCY_ENDED_ON_CARD_SINCE_OPENED',
  // The two rules migration 0072 keeps on a citizen's numbers.
  'CITIZEN_NO_PHONE_HAS_NUMBER',
  'CITIZEN_CONTACT_PHONE_IS_OWN',
  // Retired 2026-10-05 with the citizen hard delete (a citizen is archived,
  // never deleted). Kept because a code is never given a new meaning.
  'CITIZEN_IN_MERGE',
  'CITIZEN_HAS_RECORDS',
  'MERGE_PREVIEW_STALE',
  'MERGE_NOT_FOUND',
  'MERGE_ABSORBED_CHANGED',
  'CITIZEN_MERGED_AWAY',
  // Why «دمج ملفين» cannot go ahead (ERR-04): each `CitizenMergeBlock` carries one as its `refusal`, and the
  // merge throws the first. `label` is the flat's code or the card's رقم العقار (`hasLabel` no: none known);
  // `keptRole` / `otherRole` an occupancy (OWNER, TENANT, FREE_OCCUPANT, else «شاغل»); `property` a رقم العقار.
  'MERGE_SAME_FILE',
  'MERGE_FILE_INACTIVE',
  'MERGE_FILE_ALREADY_MERGED',
  'MERGE_PERSON_AND_BODY',
  'MERGE_ROLE_CONFLICT_ON_CARDS',
  'MERGE_ROLE_CONFLICT_ON_UNITS',
  'MERGE_LINK_WROTE_CARD',
  'MERGE_LINK_WROTE_OCCUPANCY',
  'MERGE_SELF_LINK',
  'MERGE_TOO_MANY_CARDS',
  'MERGE_ESTATE_HAS_TENANCY',
  'MERGE_KEPT_FILE_NOT_RESIDENT',
  // Why its undo cannot go ahead. `UNMERGE_MERGED_AGAIN` names the later file (`name`, `hasReference`, `reference`).
  'UNMERGE_ALREADY_UNDONE',
  'UNMERGE_MERGED_AGAIN',
  'UNMERGE_UNKNOWN_FORMAT',
  'UNMERGE_CHANGED_SINCE',
  // A passport number another file already holds (`users` is unique on the document). Names nobody.
  'CITIZEN_IDENTITY_DOC_TAKEN',
  // A new filing for a file that is archived (`isActive` false): reactivate it first. `details.citizenId`.
  'CITIZEN_FILE_ARCHIVED',
  // Property entries (domain invariants)
  'OWNER_NAME_REQUIRED',
  'LANDLORD_PHONE_REQUIRED',
  'LOCATION_INCOMPLETE',
  'LOCATION_OUTSIDE_LEBANON',
  // Treasury (docs/finance.md)
  'TREASURY_NOT_ACTIVE',
  'TREASURY_ALREADY_ACTIVE',
  'TREASURY_ACCOUNT_NOT_FOUND',
  'TREASURY_ACCOUNT_MISSING',
  'TREASURY_OPENING_BALANCES_INCOMPLETE',
  'TREASURY_INSUFFICIENT_FUNDS',
  // An outflow dated on an earlier day that would leave that day's close, or a later one, below
  // zero although the wallet holds enough now (`params.date`, the first such day, and its close).
  'TREASURY_INSUFFICIENT_FUNDS_ON_DAY',
  'EXPENSE_NOT_FOUND',
  'EXPENSE_ALREADY_VOID',
  'EXPENSE_CATEGORY_NOT_FOUND',
  'EXPENSE_CATEGORY_INACTIVE',
  'EXPENSE_DATE_IN_FUTURE',
  'EXPENSE_DATE_BEFORE_GO_LIVE',
  'EXPENSE_BACKDATE_REASON_REQUIRED',
  'EXPENSE_CATEGORY_CODE_TAKEN',
  'SALARY_PAYEE_NOT_FOUND',
  'INSPECTOR_PAYOUT_WALLET_REQUIRED',
  'INSPECTOR_PAYOUT_WALLET_NOT_USD',
  'INSPECTOR_PAYOUT_DATE_NOT_ALLOWED',
  'INSPECTOR_PAYOUT_REQUEST_REUSED',
  // Before go-live a payout is a figure with no wallet, voucher or order: the manager's alone (finance.md §5.6).
  'INSPECTOR_PAYOUT_BEFORE_LIVE_MANAGER_ONLY',
  // A payout recorded before go-live and dated after today.
  'INSPECTOR_PAYOUT_DATE_IN_FUTURE',
  // An accountant paying a commission to himself on the urgent path (decision D9, the D8 rule).
  'COMMISSION_SELF_PAYOUT',
  // A بند only its own path may file under: «تعويضات المسح والجباية» is the payout's (`params.category`).
  'EXPENSE_CATEGORY_RESERVED',
  'INCOME_VOUCHER_NOT_FOUND',
  'INCOME_VOUCHER_ALREADY_VOIDED',
  'INCOME_CATEGORY_NOT_FOUND',
  'INCOME_CATEGORY_INACTIVE',
  'INCOME_CATEGORY_CODE_TAKEN',
  'INCOME_ACCOUNT_NOT_RECEIVING',
  'INCOME_DATE_IN_FUTURE',
  'INCOME_DATE_BEFORE_GO_LIVE',
  'INCOME_BACKDATE_REASON_REQUIRED',
  'TREASURY_INSUFFICIENT_FUNDS_FOR_VOID',
  'TRANSFER_NOT_FOUND',
  'TRANSFER_ALREADY_VOID',
  'CUSTODY_ACCOUNT_NOT_FOUND',
  'COLLECTOR_NOT_FOUND',
  'CUSTODY_EXCEEDS_HELD',
  'CUSTODY_SELF_RECEIPT',
  'SALARY_SELF_PAYOUT',
  'TREASURY_REQUEST_KEY_REUSED',
  'PAYMENT_DATE_BEFORE_GO_LIVE',
  'EXPENSE_ACCOUNT_NOT_PAYABLE',
  'EXPENSE_ORDER_REQUIRED',
  'EXPENSE_ALREADY_ORDERED',
  'EXPENSE_REQUEST_NOT_FOUND',
  'EXPENSE_REQUEST_ALREADY_DECIDED',
  'EXPENSE_REQUEST_NOT_YOURS',
  // A retried «سجّل الإيراد» whose voucher has been cancelled since (`params.voucherNumber`).
  // Not INCOME_VOUCHER_ALREADY_VOIDED, which refuses cancelling a voucher twice.
  'INCOME_ALREADY_VOID',
  // An accountant's urgent payment (art. 35) above the manager's ceiling (`params.ceiling`, `params.currency`).
  'EXPENSE_URGENT_OVER_CEILING',
  // Someone other than the manager changing the urgent-payment ceiling in الإعدادات.
  'URGENT_EXPENSE_CEILING_FORBIDDEN',
  // A second salary for one staff member and one month (`params.period`, `params.voucherNumber`).
  'SALARY_PERIOD_ALREADY_PAID',
  // A salary for a month after the municipality's current one: an advance is not a salary (`params.period`).
  'SALARY_PERIOD_IN_FUTURE',
  // A salary for a month before the window «صرف راتب» offers (`params.period`, `params.oldest`).
  'SALARY_PERIOD_TOO_OLD',
  // An accountant's salary payout above the manager's salary ceiling (`params.ceiling`, `params.currency`).
  'SALARY_OVER_CEILING',
  // Someone other than the manager changing the official rate or the two currencies.
  'FINANCE_SETTINGS_MANAGER_ONLY',
  // The base or second currency changed once the treasury is live: every wallet and rate is read in them.
  'CURRENCIES_LOCKED_AFTER_GO_LIVE',
  // A query-string value that does not parse (presentation/controllers/query-params.ts)
  'INVALID_QUERY_DATE',
  'INVALID_QUERY_VALUE',
  'TRANSFER_SAME_ACCOUNT_FORBIDDEN',
  'TRANSFER_CURRENCY_MISMATCH',
  'EXCHANGE_SAME_CURRENCY_FORBIDDEN',
  'EXCHANGE_RATE_TOLERANCE_EXCEEDED',
  'EXCHANGE_PAIR_UNSUPPORTED',
  'TRANSFER_ACCOUNT_NOT_ALLOWED',
  'TRANSFER_ALREADY_REVIEWED',
  'TRANSFER_NOT_FLAGGED',
  'TRANSFER_DATE_IN_FUTURE',
  'TRANSFER_DATE_BEFORE_GO_LIVE',
  'TRANSFER_BACKDATE_REASON_REQUIRED',
  'EXPENSE_IS_TRANSFER_FEE',
  'TREASURY_ACCOUNT_CURRENCY_UNSUPPORTED',
  // «إضافة حساب» naming a wallet of that kind and currency that already exists (`params.name`).
  'TREASURY_ACCOUNT_NAME_TAKEN',
  'EXCHANGE_RULE_MANAGER_ONLY',
  // The daily count and closing the day (docs/finance.md §7)
  'COUNT_DATE_IN_FUTURE',
  'COUNT_VARIANCE_REASON_REQUIRED',
  'COUNT_EXPECTED_CHANGED',
  // A close whose dialog listed counts that were since recorded, replaced or added (`params.count`).
  'COUNT_CHANGED_SINCE_LOADED',
  'COUNT_MISSING_FOR_ACTIVE_ACCOUNTS',
  'DAY_ALREADY_CLOSED',
  'DAY_NOT_CLOSED',
  'DAY_NOT_OVER',
  'DAY_BEFORE_GO_LIVE',
  'CLOSURE_OUT_OF_CHRONOLOGICAL_ORDER',
  'UNRESOLVED_ACTIVE_DAYS_EXIST',
  'CLOSED_DAY_MUTATION_BLOCKED',
  'REOPEN_REASON_REQUIRED',
  'ONLY_LATEST_CLOSED_DAY_CAN_BE_REOPENED',
  // Municipal requests (docs/municipal-requests-plan.md)
  'REQUEST_NOT_FOUND',
  // A type the municipality has not switched on (`params.type` is the enum value).
  'REQUEST_TYPE_NOT_OFFERED',
  'REQUEST_PROPERTY_REQUIRED',
  // A card or unit line that is not the citizen's own, or no longer current.
  'REQUEST_PROPERTY_NOT_YOURS',
  // One open request per citizen, type and card (`params.number` is the open one, when known).
  'REQUEST_ALREADY_OPEN',
  // The same retry key sent for a different request (`params.number` is the first).
  'REQUEST_KEY_REUSED',
  // The request is no longer where this act starts (`params.status`).
  'REQUEST_STATE_CHANGED',
  // A request whose fee bill is raised and unpaid cannot be cancelled or rejected yet.
  'REQUEST_BILL_OPEN',
  'REQUEST_FREE_NO_BILL',
  'REQUEST_IDENTITY_COPY_REQUIRED',
  // A براءة ذمة refused while the property owes (`params.total`, in pounds).
  'REQUEST_CLEARANCE_DUES_OUTSTANDING',
  'REQUEST_CLEARANCE_NO_PROPERTY_NUMBER',
  'REQUEST_ATTACHMENT_NOT_FOUND',
  'REQUEST_ATTACHMENT_UNSUPPORTED',
  'REQUEST_ATTACHMENT_EMPTY',
  // `params.max`: how many papers one request may carry.
  'REQUEST_ATTACHMENT_LIMIT',
  'REQUEST_ATTACHMENTS_CLOSED',
  // Request forms (docs/request-forms-plan.md, open decisions §29).
  'REQUEST_FORM_NOT_FOUND',
  // A form that is switched off, archived, or has no published version.
  'REQUEST_FORM_NOT_OFFERED',
  // The form was republished after the screen loaded: reload and answer again.
  'REQUEST_FORM_VERSION_STALE',
  // `details.issues`: one entry per answer, each with the field key and a stable issue code.
  'REQUEST_ANSWERS_INVALID',
  // A file question with no paper (`params.field` is its label).
  'REQUEST_FORM_FILE_REQUIRED',
  // A linked question whose value the citizen's file does not hold: a clerk completes the file first (F4, `params.field`).
  'REQUEST_FORM_LINKED_FIELD_EMPTY',
  // The draft was saved by someone else since this screen loaded.
  'REQUEST_FORM_EDIT_CONFLICT',
  // The draft cannot be published yet (`details.issues`).
  'REQUEST_FORM_NOT_PUBLISHABLE',
  // A form that has requests is archived, never deleted (F7).
  'REQUEST_FORM_HAS_REQUESTS',
  // A built-in form stands for a request type and is switched off, never deleted.
  'REQUEST_FORM_SYSTEM',
  // Two questions of one version with one key (`params.key`).
  'REQUEST_FORM_FIELD_KEY_TAKEN',
  'FILE_UPLOAD_FAILED',
  'FILE_OPEN_FAILED',
  // Old debts, «متأخرات سنوات سابقة» (0108, docs/old-debts-plan.md).
  // No cutoff year set yet: every import is refused until the manager sets it.
  'ARREARS_CUTOFF_NOT_SET',
  // A year that is not before the cutoff (`params.year`, `params.cutoffYear`): the system bills it.
  'ARREARS_YEAR_NOT_BEFORE_CUTOFF',
  // The same citizen, رقم العقار, unit, year, fee and component already has a live line
  // (the index's last word; the import names the line itself in its verdicts).
  'ARREARS_LINE_DUPLICATE',
  // A «للمطابقة» line linked onto a file whose debts on that رقم العقار are entered the
  // other way: a «رصيد إجمالي» beside itemised lines, or the reverse (`MIXED_WITH_LUMP_SUM`).
  'ARREARS_LINE_MODE_CONFLICT',
  // The batch is no longer a draft (`params.status`): only a draft takes lines or is submitted.
  'ARREARS_BATCH_NOT_DRAFT',
  // Maker ≠ checker, reserved: open-decisions §23.3 has not decided it yet.
  'ARREARS_APPROVER_IS_PREPARER',
  // The control total is not the sum of the batch's lines (`params.controlTotal`, `params.linesTotal`).
  'ARREARS_CONTROL_TOTAL_MISMATCH',
  // Old debts are in LBP at face value (decision 13); `params.currency` is what was sent.
  'ARREARS_CURRENCY_NOT_LBP',
  'ARREARS_BATCH_NOT_FOUND',
  'ZONE_NOT_FOUND',
  // The export found no citizen in the zone or building who is not already in a batch.
  'ARREARS_EXPORT_NOTHING_LEFT',
  // An export's retry key already used for another zone, building or count.
  'ARREARS_EXPORT_REQUEST_REUSED',
  // A non-dry import with rows the dry run refuses (`params.count`): nothing was written.
  'ARREARS_IMPORT_HAS_REFUSED_ROWS',
  // A batch's file holds more rows than one import takes (`params.max`).
  'ARREARS_IMPORT_TOO_MANY_ROWS',
  // Submit, approve, return: the batch is not in the state the act needs (`params.status`).
  'ARREARS_BATCH_NOT_SUBMITTED',
  // The batch sheet is for an approved batch: a draft, a submitted or a discarded one has none to sign.
  'ARREARS_BATCH_NOT_APPROVED',
  // A batch with no line is not submitted.
  'ARREARS_BATCH_EMPTY',
  // Only the preparer, or the manager, acts on a draft batch.
  'ARREARS_BATCH_NOT_YOURS',
  // Approval re-ran the checks that change with time and some line fails (`details.problems`): the manager
  // returns the batch, and the preparer imports it again.
  'ARREARS_APPROVAL_CHECKS_FAILED',
  'ARREARS_LINE_NOT_FOUND',
  // A line is linked once, from «للمطابقة», on an approved batch.
  'ARREARS_LINE_NOT_WAITING',
  // A single line refused by the same checks as an imported one (`details.issues`).
  'ARREARS_LINE_REFUSED',
  // A debt older than the prescription period is never entered or linked (decision 14).
  'ARREARS_LINE_PRESCRIBED',
  // A single line's retry key already used for another line (`params.batchId`).
  'ARREARS_LINE_REQUEST_REUSED',
  // The cutoff year is set once and then fixed: a batch has been approved, so moving it would let one year be old
  // debt in one batch and billed by a notice in another (`params.cutoffYear` is the year it stays).
  'ARREARS_CUTOFF_LOCKED',
  // Fixed messages the filter and the tenant layer already send
  'INTERNAL_ERROR',
  'TENANT_MISMATCH',
  'TENANT_NOT_PROVISIONED',
  // Sessions
  'AUTHENTICATION_REQUIRED',
  'SESSION_INVALID',
  'SESSION_ENDED',
  'ORIGIN_NOT_ALLOWED',
  // A staff member's own account («أمان الحساب»): the password typed to confirm a change is wrong.
  'STAFF_CURRENT_PASSWORD_INCORRECT',
  // A staff write named an id that is not a staff account (a citizen's, or none): `users` holds both kinds,
  // so the repository's staff writes match `kind = 'STAFF'` in the WHERE and refuse anything else (audit SEC-11).
  'STAFF_NOT_FOUND',
  // A staff second factor (TOTP): a wrong code (401), a right one already used (409), and wrong
  // codes having locked the account; `params.minutes` is how long is left, rounded up (403).
  'TOTP_CODE_INVALID',
  'TOTP_CODE_REUSED',
  'TOTP_LOCKED',
  // Changing one's own second factor (audit SEC-02): a factor is confirmed and its current code was not sent
  // (422); a confirmation with no enrolment open (409); the enrolment was started again since this one was
  // shown, so its code no longer applies (409).
  'TOTP_CODE_REQUIRED',
  'TOTP_ENROLMENT_NOT_STARTED',
  'TOTP_ENROLMENT_CHANGED',
  // The phone-code sign-in (`citizen/otp/*`) while no SMS provider is live; the portal signs in by رقم مرجعي.
  'CITIZEN_OTP_UNAVAILABLE',
  // A non-public route that declares neither `@Roles` nor `@SelfService`: `RolesGuard` fails closed (SEC-10).
  // A wiring mistake, so the words are a plain refusal (403).
  'ROUTE_ACCESS_UNDECLARED',
  // News on Day3ati, the partner API (task «Day3ati HTTP client and error handling»). The first two are the
  // user's role and account (403); the next three are the municipality's setup or the service (409); the rest
  // are the call itself: `NEWS_INVALID_INPUT` carries `details: [{ path, message }]` for the form (422), as
  // every validation refusal does. `NEWS_REQUEST_REFUSED` is any other refusal, with `details.status`.
  'NEWS_FORBIDDEN',
  'NEWS_NOT_A_MEMBER',
  'NEWS_MODULE_DISABLED',
  'NEWS_VILLAGE_NOT_LINKED',
  'NEWS_UNAVAILABLE',
  'NEWS_INVALID_INPUT',
  'NEWS_NOT_FOUND',
  'NEWS_REQUEST_REFUSED',
  // Scheduling an article that is already published (Day3ati's `news.already_published`, 409).
  'NEWS_ARTICLE_ALREADY_PUBLISHED',
  // The Home content of Day3ati's residents' app: notices, useful numbers, polls (MECH Sprint 6). The same
  // families as News above; the last two are its own: the account's Day3ati role lacks `community.manage` (403),
  // and a poll's answers changed after someone voted (Day3ati's `community.poll_has_votes`, 409).
  'HOME_CONTENT_FORBIDDEN',
  'HOME_CONTENT_NOT_A_MEMBER',
  'HOME_CONTENT_MODULE_DISABLED',
  'HOME_CONTENT_VILLAGE_NOT_LINKED',
  'HOME_CONTENT_UNAVAILABLE',
  'HOME_CONTENT_INVALID_INPUT',
  'HOME_CONTENT_NOT_FOUND',
  'HOME_CONTENT_REQUEST_REFUSED',
  'HOME_CONTENT_NOT_AN_EDITOR',
  'HOME_CONTENT_POLL_HAS_VOTES',
  // Raised by the portal itself when no response arrives or it cannot be read
  'NETWORK_ERROR',
  'UNKNOWN',
  'SESSION_REFRESH_UNAVAILABLE',
  // Converted from prose throws (ARCH-12, ARCH-13, ARCH-14, ERR-03; 2026-11-28).
  // Requests and query values
  'REQUEST_BODY_INVALID',
  // Municipalities (the registry)
  'TENANT_NOT_FOUND',
  'TENANT_NOT_ACCEPTING',
  'TENANT_REGISTRY_INCONSISTENT',
  'TENANT_SLUG_LENGTH',
  'TENANT_SLUG_CHARACTERS',
  // The System Admin console: sign-in, municipalities, features, subscriptions (docs/platform-admin-plan.md §8.7).
  // A wrong operator sign-in never says which part was wrong.
  'PLATFORM_LOGIN_INVALID',
  'PLATFORM_TENANT_NOT_FOUND',
  // Another write changed the municipality since the screen loaded it (`params.updatedAt` is the current one).
  'PLATFORM_TENANT_CHANGED_SINCE_LOADED',
  // The slug typed to confirm a deactivation or reactivation is not the municipality's.
  'PLATFORM_CONFIRMATION_MISMATCH',
  // A retry of a provisioning that did not fail (`params.status`).
  'PLATFORM_PROVISIONING_NOT_FAILED',
  // A set of features in which one that is on needs one that is off (`details.problems`).
  'PLATFORM_FEATURE_SET_INVALID',
  // A municipality created by a tier whose features are not decided yet (`TIER_PRESETS` has no entry; `params.tier`).
  'PLATFORM_TIER_NOT_DEFINED',
  // A disable that hides open work the operator did not confirm, or whose counts moved since (`details.openWork`).
  'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED',
  // The same retry key sent for a different body (`params.entity`).
  'PLATFORM_REQUEST_KEY_REUSED',
  'TENANT_SLUG_RESERVED',
  'TENANT_SLUG_TAKEN',
  'TENANT_REFERENCE_PREFIX_FROZEN',
  'TENANT_ALREADY_INACTIVE',
  'TENANT_ALREADY_ACTIVE',
  'SUBSCRIPTION_CURRENCY_NOT_OFFERED',
  // No plan is in force on the day a payment was received (`params.date`).
  'SUBSCRIPTION_NO_PLAN_ON_DATE',
  // A payment in another currency than the plan in force (`params.expected`, `params.sent`).
  'SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH',
  'SUBSCRIPTION_RECEIVED_IN_FUTURE',
  'SUBSCRIPTION_ENTRY_NOT_FOUND',
  // Only a payment is reversed, never a reversal.
  'SUBSCRIPTION_ENTRY_NOT_A_PAYMENT',
  // `params.reversalId`.
  'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED',
  // Sign-in, accounts and access (identity, staff, OTP)
  'LOGIN_CREDENTIALS_INVALID',
  'PASSWORD_RESET_LINK_INVALID',
  'PASSWORD_RESET_EMAIL_DISABLED',
  'CITIZEN_SIGN_IN_INVALID',
  'REFERENCE_NUMBER_INCORRECT',
  'REGISTRATION_NUMBER_NOT_FOUND',
  'CITIZEN_CHOICE_INVALID',
  'ACCOUNT_DEACTIVATED',
  'STAFF_ONLY_ACTION',
  'ROLE_NOT_PERMITTED',
  'INSPECTOR_PROFILE_FORBIDDEN',
  'DELETED_STAFF_NOT_FOUND',
  'STAFF_EMAIL_TAKEN',
  'EMAIL_TAKEN',
  'STAFF_EMAIL_REQUIRED',
  'STAFF_SELF_ROLE_CHANGE',
  'STAFF_SELF_DEACTIVATE',
  'STAFF_SELF_DELETE',
  'STAFF_DELETE_HAS_PENDING_EARNINGS',
  'STAFF_ACCOUNT_DELETED',
  'OTP_TOO_MANY_SENT',
  'OTP_SEND_FAILED',
  'OTP_CODE_EXPIRED',
  'OTP_TOO_MANY_ATTEMPTS',
  'OTP_CODE_INCORRECT',
  'SMS_FALLBACK_NOT_CONFIGURED',
  // Inspector commissions (ERR-03): `payoutRefusal` in payout-policy.ts
  'INSPECTOR_PAYOUT_NOTHING_OWED',
  'INSPECTOR_PAYOUT_EXCEEDS_OWED',
  'INSPECTOR_PAYOUT_OVER_OWED',
  'PAYOUT_DATE_INVALID',
  // Buildings and units (BuildingsService, UnitsService, UnitVisitsService, OccupancyWritesService)
  'BUILDING_ID_ON_OTHER_PARCEL',
  'BUILDING_DUPLICATE_ON_PARCEL',
  'BUILDING_FLOORS_EXCLUDE_UNITS',
  'BUILDING_EDITED_SINCE_OPENED',
  'BUILDING_DELETE_HAS_OCCUPANCIES',
  'BUILDING_DELETE_HAS_PAST_OCCUPANCIES',
  'HOUSE_WITH_SEVERAL_UNITS',
  'UNIT_STATUS_EMPTY_HAS_OCCUPANTS',
  'UNIT_STATUS_OWNER_SIDE_HAS_OCCUPANTS',
  'UNIT_VACANT_HAS_OCCUPANTS',
  'UNIT_SEASONAL_NOT_VACANT',
  'NON_RESIDENT_DWELLING_OCCUPANT',
  'OWNER_DOES_NOT_LIVE_THERE',
  'NON_RESIDENT_TENANT_ON_DWELLING',
  'OWNER_OCCUPIED_BY_NON_RESIDENT',
  'STRUCTURAL_UNIT_NO_OCCUPANT',
  'STRUCTURAL_UNIT_NO_VACANCY',
  'STRUCTURAL_UNIT_NO_STATUS',
  'UNIT_STRUCTURAL_CONVERSION_BLOCKED',
  'UNIT_VACANCY_STANDING',
  'UNIT_VACANCY_ALREADY_CONFIRMED',
  'UNIT_VACANCY_ALREADY_REPORTED',
  'UNIT_NO_STANDING_VACANCY',
  'VACANCY_END_BEFORE_CONFIRMATION',
  'UNIT_VACANCY_USE_CONFIRMATION',
  'UNIT_VACANCY_CONFIRMED_EDIT',
  'VISIT_REPEATED',
  'MATRIX_UNIT_LEFT_BUILDING',
  'UNIT_GENERATION_TOO_MANY',
  'UNIT_PLAN_ABOVE_TOP_FLOOR',
  'UNIT_SAME_TYPE_ON_FLOOR',
  'UNIT_SEQUENCE_TAKEN',
  'UNIT_POSITION_TAKEN',
  'UNIT_SPAN_BLOCKED',
  'UNIT_DELETE_HAS_OCCUPANCIES',
  'UNIT_DELETE_HAS_PAST_OCCUPANCIES',
  'UNIT_DELETE_HAS_CARDS',
  'UNIT_DELETE_HAS_DAMAGE',
  'UNIT_DELETE_HAS_VISITS',
  'UNIT_DELETE_HAS_VACANCIES',
  // Property cards (domain invariants in property-entry.entity.ts)
  'PROPERTY_CANNOT_HAVE_UNITS',
  'PROPERTY_BUILDING_NEEDS_UNIT',
  'PROPERTY_UNIT_TYPE_REQUIRED',
  'PROPERTY_UNIT_FLOOR_REQUIRED',
  'PROPERTY_UNIT_AREA_REQUIRED',
  'PROPERTY_HOUSE_AREA_REQUIRED',
  'PROPERTY_HOUSE_NO_FLOOR',
  'PROPERTY_HOUSE_TYPE_ONLY',
  'PROPERTY_LAND_TYPE_REQUIRED',
  'PROPERTY_LAND_AREA_REQUIRED',
  'PROPERTY_LAND_SHARES_REQUIRED',
  'PROPERTY_LAND_NO_BUILDING_DETAILS',
  'PROPERTY_TENT_LOCATION_REQUIRED',
  'PROPERTY_TENT_NO_BUILDING_DETAILS',
  // Registrations, review and data quality
  'REFERENCE_NUMBER_GENERATION_FAILED',
  'RECORD_ALREADY_EXISTS',
  'PHONE_NUMBER_INVALID',
  'REFERENCE_NUMBER_INVALID',
  'REGISTRATION_NOT_FOUND',
  'REVIEW_OWN_RECORD',
  'RECORD_ALREADY_RETURNED',
  'QUALITY_CHECK_NOT_FOUND',
  'QUALITY_CHECK_DONE',
  'QUALITY_CHECK_ASSIGN_TO_FILER',
  'QUALITY_CHECK_STAFF_INACTIVE',
  'QUALITY_CHECK_ROLE_CANNOT_CHECK',
  'QUALITY_CHECK_OWN_RECORD',
  'QUALITY_CHECK_ASSIGNED_TO_OTHER',
  'QUALITY_ALREADY_DISMISSED',
  'QUALITY_DISMISSAL_NOT_FOUND',
  // Files, documents and the cadastre
  'DOCUMENT_TOO_MANY_FILES',
  'DOCUMENT_UNEXPECTED_FILE',
  'DOCUMENT_PROPERTY_NOT_IN_REQUEST',
  'DOCUMENT_NOT_FOUND',
  'DOCUMENT_NEEDS_PROPERTY',
  'IDENTITY_DOCUMENT_ON_PROPERTY',
  'DOCUMENT_TYPE_UNSUPPORTED',
  'DOCUMENT_EMPTY',
  'DOCUMENT_TOO_LARGE',
  'CADASTRE_FILE_MISSING',
  'CADASTRE_FILE_NOT_JSON',
  'CADASTRE_FILE_NOT_FEATURE_COLLECTION',
  'CADASTRE_FILE_EMPTY',
  // Sectors (zones)
  'ZONE_CODE_TAKEN',
  'ZONE_PARCELS_NOT_IN_REGISTRY',
  'ZONE_PARCELS_OUTSIDE_BOUNDARY',
  'ZONE_PARCELS_IN_OTHER_ZONE',
  // Census retry keys (0117, SUBMIT-08)
  'CASE_REQUEST_KEY_REUSED',
  'VISIT_REQUEST_KEY_REUSED',
  'DAMAGE_REQUEST_KEY_REUSED',
  // Complaints on Day3ati (MECH Sprint 4). The first two are the signed-in account's role on Day3ati (403);
  // the next three are the municipality's setup or the service (409); `COMPLAINTS_INVALID_INPUT` carries
  // `details: [{ path, message, code? }]` for the form (422); `COMPLAINTS_REQUEST_REFUSED` is any other
  // refusal, with `details.status` and `details.partnerCode`.
  'COMPLAINTS_FORBIDDEN',
  'COMPLAINTS_NOT_A_MEMBER',
  'COMPLAINTS_MODULE_DISABLED',
  'COMPLAINTS_VILLAGE_NOT_LINKED',
  'COMPLAINTS_UNAVAILABLE',
  'COMPLAINTS_INVALID_INPUT',
  'COMPLAINTS_NOT_FOUND',
  'COMPLAINTS_REQUEST_REFUSED',
  // This API's own (403): the account is not switched on to handle complaints, or Day3ati has not accepted
  // it as a complaints officer yet.
  'COMPLAINTS_NOT_AN_OFFICER',
  'COMPLAINTS_ACCOUNT_NOT_READY',
  // «يعالج الشكاوى» on an account whose role may not carry it (409). Retired with the switch on 2026-12-02;
  // kept, as every code is, so an older screen still words it.
  'STAFF_COMPLAINTS_ROLE_NOT_ELIGIBLE',
  // The Day3ati role chosen in the staff form (0124). A role on an account whose role may hold none
  // («مشاهد فقط») (409); a key Day3ati does not list for this municipality (409); Day3ati not connected for
  // it — the settings unset or no village (409); its role list could not be read (409).
  'STAFF_DAY3ATI_ROLE_NOT_ELIGIBLE',
  'STAFF_DAY3ATI_ROLE_NOT_OFFERED',
  'STAFF_DAY3ATI_NOT_CONNECTED',
  'STAFF_DAY3ATI_ROLES_UNAVAILABLE',
  // This API's own (403): a News route called by an account whose Day3ati role does not write News.
  'NEWS_NOT_AN_EDITOR',
  // One act Day3ati refused (its `complaints.*` codes), each worded by the screen (409).
  'COMPLAINTS_ORDER_MISMATCH',
  'COMPLAINTS_STATUS_REPLACEMENT_REFUSED',
  'COMPLAINTS_STATUS_INITIAL_REFUSED',
  'COMPLAINTS_STATUS_LAST_RESOLVED',
  'COMPLAINTS_MEMBER_NOT_STAFF',
  'COMPLAINTS_TEAM_INACTIVE',
  'COMPLAINTS_SAME_STATUS',
  'COMPLAINTS_STATUS_UNAVAILABLE',
  'COMPLAINTS_ASSIGNEE_NEEDS_TEAM',
  'COMPLAINTS_ASSIGNEE_NOT_IN_TEAM',
  'COMPLAINTS_REPORT_MERGED',
  'COMPLAINTS_MERGE_TARGET_NOT_FOUND',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

/** Values a message interpolates. Formatting (digits, grouping) is the frontend's job. */
export type ErrorParams = Readonly<Record<string, string | number>>;

/**
 * A refusal as data (ERR-04): the code and the values its message fills in,
 * exactly what an error response carries as `code` and `params`. A preview
 * that lists why an act cannot go ahead (a landlord link, «دمج ملفين», its
 * undo, «حذف تصحيحي», «دمج كدوبلكس») gives each block one, so the screen words
 * it from the message files like any refusal, and the act, pressed anyway,
 * throws the same code. A block's `message`, the server's Arabic sentence, is
 * kept beside it only until ERR-05 renders the codes.
 */
export interface BlockRefusal {
  code: ErrorCode;
  params: ErrorParams;
}

/** The JSON body of every error response. */
export interface ApiErrorBody {
  /** The specific code, or the kind when the throw site has no specific code yet. */
  code: ErrorCode | ErrorKind;
  kind: ErrorKind;
  /** For logs and debugging. Shown only for an error with no specific code. */
  message: string;
  params?: ErrorParams;
  details?: unknown;
  correlationId?: string;
}

const SPECIFIC = new Set<string>(ERROR_CODES);

/** Whether `code` is a specific code (one the dictionaries translate) rather than a kind. */
export function isSpecificErrorCode(code: string | undefined): code is ErrorCode {
  return code !== undefined && SPECIFIC.has(code);
}
