import { z } from 'zod';
import { typeError } from './type-error';
import { municipalToday } from './cash-policy';
import { positiveMoneyAmount } from './money-amount';
import { businessDay } from './primitives';
import { BUDGET_CODES_INCOMPLETE, budgetCodeSchema, budgetCodesComplete } from './treasury.schema';

/**
 * النفقات — money leaving a municipal wallet, and the «أمر صرف» that says why.
 * Design: docs/finance.md §5.
 *
 * Recording an expense **is** paying it: there is no draft and no approval
 * step, by product decision. A mistake is voided, never edited, so nothing here
 * describes an update.
 */

/** The state a voucher is in. Derived from `voidedAt`, never stored twice. */
export const EXPENSE_STATUSES = ['RECORDED', 'VOID'] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/**
 * Whether a paid voucher carries its payment order (حوالة). `AWAITING_ORDER` is
 * an urgent payment an accountant made first (decree 5595/1982 art. 35) that
 * the manager has not yet regularised. Derived from `orderedAt`.
 */
export const EXPENSE_ORDER_STATUSES = ['ORDERED', 'AWAITING_ORDER'] as const;
export type ExpenseOrderStatus = (typeof EXPENSE_ORDER_STATUSES)[number];

/** Where a request for a payment order stands. Derived from its decision, set once. */
export const EXPENSE_REQUEST_STATUSES = ['PENDING', 'ORDERED', 'REJECTED', 'WITHDRAWN'] as const;
export type ExpenseRequestStatus = (typeof EXPENSE_REQUEST_STATUSES)[number];

/**
 * The seeded categories' stable handles (migration 0074). A municipality's own
 * categories have no key, so code never looks those up by name.
 */
export const EXPENSE_CATEGORY_KEYS = [
  'FUEL',
  'SALARIES',
  'MAINTENANCE',
  'WASTE',
  'OFFICE_SUPPLIES',
  'ELECTRICITY',
  'FIELD_COMMISSIONS',
  'SOCIAL_AID',
  'TRANSFER_FEES',
  'CREDIT_REFUNDS',
  'MISC',
] as const;
export type ExpenseCategoryKey = (typeof EXPENSE_CATEGORY_KEYS)[number];

/**
 * The seeded categories only their own path may file a voucher under.
 *
 * «تعويضات المسح والجباية» (`FIELD_COMMISSIONS`) is «صرف عمولة»'s
 * (`StaffService.recordInspectorPayout`), because what an inspector is owed is
 * read from the payout rows that path writes beside its voucher. A commission
 * paid through the expense form, or ordered from a request, would leave the
 * wallet with no payout row: the inspector would still read as owed it, and
 * the payout dialog would pay it again. So the form, a request and an order
 * refuse it (`EXPENSE_CATEGORY_RESERVED`), and the form does not offer it.
 *
 * «ردّ رصيد دائن» (`CREDIT_REFUNDS`, 0131) is «صرف رصيد دائن»'s (`CitizenCreditsService.refund`): a credit's
 * balance is read from the uses that path writes beside its voucher, so a refund filed through the form would leave
 * the credit owed and pay it twice.
 *
 * «رواتب وأجور» is not here: a salary has no balance owed to fall out of step
 * with, and the full form is how a back-dated one is paid (§5.8).
 */
export const RESERVED_EXPENSE_CATEGORY_KEYS = ['FIELD_COMMISSIONS', 'CREDIT_REFUNDS'] as const satisfies readonly ExpenseCategoryKey[];

/** Whether only a dedicated path may file under this category (`RESERVED_EXPENSE_CATEGORY_KEYS`). */
export function isReservedExpenseCategory(key: ExpenseCategoryKey | null | undefined): boolean {
  return key != null && (RESERVED_EXPENSE_CATEGORY_KEYS as readonly string[]).includes(key);
}

/** A paid amount: greater than zero, at most two decimals, inside what `DECIMAL(14,2)` holds. */
const paidAmount = positiveMoneyAmount(999_999_999_999);

/**
 * «سجّل النفقة» — the whole act, in one request.
 *
 * The currency is deliberately absent: the server takes it from the wallet
 * being paid from, so a voucher can never claim a currency its wallet does not
 * hold. The client cannot get that pair wrong because it never states it.
 */
export const recordExpenseSchema = z.object({
  categoryId: z.string().guid('اختر بند الصرف'),
  accountId: z.string().guid('اختر الحساب الذي سيُدفع منه'),
  amount: paidAmount,
  payee: z
    .string(typeError({ required: 'اكتب اسم المستفيد' }))
    .trim()
    .min(2, 'اكتب اسم المستفيد')
    .max(200, 'الاسم طويل جداً'),
  description: z
    .string(typeError({ required: 'اكتب سبب الصرف' }))
    .trim()
    .min(3, 'اكتب سبب الصرف')
    .max(1000, 'الوصف طويل جداً'),
  /** Defaults to the municipality's today when the screen leaves it out. A real calendar day (`businessDay`). */
  paidOn: businessDay.optional(),
  /** Required by the server for any back-dated voucher. */
  adjustmentReason: z.string().trim().max(500, 'السبب طويل جداً').optional(),
  invoiceNumber: z.string().trim().max(100, 'الرقم طويل جداً').optional(),
  hasPhysicalReceipt: z.boolean().optional(),
  /**
   * «دفع عاجل»: why an accountant pays before the payment order. Decree
   * 5595/1982 art. 35 allows salaries, routine petty expenses and urgent ones to
   * be paid first, the order following; anything else waits for the order
   * (`requestExpenseSchema`). Ignored for the manager, whose recording is the
   * order.
   */
  urgentReason: z.string().trim().min(5, 'اكتب سبب الدفع العاجل بوضوح').max(500, 'السبب طويل جداً').optional(),
  /** One id per press of the button, so a retry does not pay twice. */
  clientRequestId: z.string().guid().optional(),
});

export type RecordExpenseInput = z.infer<typeof recordExpenseSchema>;

/**
 * «طلب أمر صرف» — the accountant prepares an expense for the manager's payment
 * order. Nothing leaves a wallet until the order is issued (decree 5595/1982
 * art. 28 and 33: the cashier pays an order signed by the head of the
 * municipality), so there is no date here: the money leaves on the day of the
 * order.
 */
export const requestExpenseSchema = z.object({
  categoryId: z.string().guid('اختر بند الصرف'),
  accountId: z.string().guid('اختر الحساب الذي سيُدفع منه'),
  amount: paidAmount,
  payee: z
    .string(typeError({ required: 'اكتب اسم المستفيد' }))
    .trim()
    .min(2, 'اكتب اسم المستفيد')
    .max(200, 'الاسم طويل جداً'),
  description: z
    .string(typeError({ required: 'اكتب سبب الصرف' }))
    .trim()
    .min(3, 'اكتب سبب الصرف')
    .max(1000, 'الوصف طويل جداً'),
  invoiceNumber: z.string().trim().max(100, 'الرقم طويل جداً').optional(),
  hasPhysicalReceipt: z.boolean().optional(),
  /** One id per request, so a retry does not file it twice. */
  clientRequestId: z.string().guid().optional(),
});

export type RequestExpenseInput = z.infer<typeof requestExpenseSchema>;

/** The manager declines a request, with the reason the accountant will read. */
export const rejectExpenseRequestSchema = z.object({
  reason: z
    .string(typeError({ required: 'اكتب سبب الرفض' }))
    .trim()
    .min(5, 'اكتب سبباً واضحاً للرفض')
    .max(500, 'السبب طويل جداً'),
});

export type RejectExpenseRequestInput = z.infer<typeof rejectExpenseRequestSchema>;

/**
 * «صرف راتب / أجر» — a salary or wage paid to a staff member, from the staff
 * page. Design: docs/finance.md §5.8.
 *
 * Narrower than `recordExpenseSchema` on purpose: the payee and the category
 * are not the client's to state. The staff member is the route's id; the server
 * writes their name as the payee, links the account (`payeeStaffId`), and files
 * the voucher under the seeded «رواتب وأجور» (`SALARIES`). So a salary cannot be
 * filed under fuel, or paid to a name no account carries.
 *
 * Dated today, with no date field: a salary paid on another day goes through
 * the full expense form, which asks why it is back-dated.
 *
 * No reason field either: an accountant's payout goes on the urgent path with
 * `SALARY_URGENT_REASON`, which the server writes, and the manager's is the
 * payment order itself.
 */
/** `YYYY-MM`, a real month. The CHECK on `expense_vouchers.salaryPeriod` (0091) is the same pattern. */
const SALARY_PERIOD_PATTERN = /^(19|20)\d{2}-(0[1-9]|1[0-2])$/;

/** The municipality's current month, `YYYY-MM`, on its own clock. */
export function currentSalaryPeriod(now: Date = new Date()): string {
  return municipalToday(now).slice(0, 7);
}

/** How many months before the current one «صرف راتب» reaches back. */
export const SALARY_PERIOD_MONTHS_BACK = 11;

/**
 * The months a salary may be paid for, newest first: the municipality's current
 * month and the eleven before it. The dialog offers exactly these, and the server
 * refuses any other (`SALARY_PERIOD_IN_FUTURE`, `SALARY_PERIOD_TOO_OLD`), so one
 * salary per staff member per month cannot be stepped around through months long
 * past. An older salary goes through the full expense form, as an ordinary voucher.
 */
export function salaryPeriodWindow(now: Date = new Date()): string[] {
  const [year, month] = currentSalaryPeriod(now).split('-').map(Number) as [number, number];
  return Array.from({ length: SALARY_PERIOD_MONTHS_BACK + 1 }, (_, back) => {
    const index = year * 12 + (month - 1) - back;
    return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
  });
}

export const recordStaffSalarySchema = z.object({
  accountId: z.string().guid('اختر الحساب الذي سيُدفع منه'),
  amount: paidAmount,
  /** «عن شهر / بيان الصرف» — what the payment is for, e.g. the month. */
  description: z
    .string(typeError({ required: 'اكتب عن أي فترة يُصرف' }))
    .trim()
    .min(3, 'اكتب عن أي فترة يُصرف')
    .max(1000, 'الوصف طويل جداً'),
  /**
   * The month this salary is for, `YYYY-MM` (migration 0091). One salary per
   * staff member per month: a second one is refused (`SALARY_PERIOD_ALREADY_PAID`)
   * until the first is cancelled. Not after the municipality's current month —
   * an advance on a month not yet worked is not a salary (checked by the server,
   * on its own clock).
   */
  salaryPeriod: z.string(typeError({ required: 'اختر الشهر' })).regex(SALARY_PERIOD_PATTERN, 'اختر الشهر'),
  /** The paper behind it: a payroll sheet or a signed receipt number. */
  invoiceNumber: z.string().trim().max(100, 'الرقم طويل جداً').optional(),
  /** Required: one id per press, so a retry does not pay a salary twice. */
  clientRequestId: z.string().guid(),
});

export type RecordStaffSalaryInput = z.infer<typeof recordStaffSalarySchema>;

/**
 * The reason an accountant's salary payout carries, written by the server.
 *
 * Decree 5595/1982 art. 35 names salaries among what may be paid before the
 * payment order, so an accountant's payout is not refused for want of one: it
 * is paid on the urgent path with this reason, and waits for the manager's
 * regularisation like any urgent voucher (docs/finance.md §5.8). The manager's
 * own payout is the order and carries none. Stored exactly as written here.
 */
export const SALARY_URGENT_REASON = 'راتب — يُدفع قبل الحوالة (المادة 35)';

/**
 * The reason an accountant's commission payout carries, written by the server.
 *
 * Decision D9 (the owner, 2026-10-10): an inspector's commission is paid like a
 * salary. Decree 5595/1982 art. 35 names salaries and wages («الرواتب
 * والأجور») among what may be paid before the order, so an accountant's
 * «صرف عمولة» is paid at once on the urgent path with this reason, waits for
 * the manager's regularisation, and is not held to the urgent ceiling (D6),
 * exactly as a salary (docs/finance.md §5.6). The manager's own payout is the
 * order and carries none. Stored exactly as written here.
 */
export const COMMISSION_URGENT_REASON = 'عمولة مسح ميداني — تُدفع قبل الحوالة (المادة 35)';

/**
 * The reason an accountant's transfer-fee voucher carries, written by the server.
 *
 * A bank or Whish fee is taken by the provider as the transfer happens, so it
 * cannot wait for the payment order (decision D3): an accountant's transfer
 * pays its fee at once on the urgent path with this reason, held to the urgent
 * ceiling (D6) like any petty expense, and the voucher waits for the manager's
 * regularisation (docs/finance.md §6.4). The manager's own transfer is the
 * order and its fee carries none. Whether a fee should instead be exempt from
 * the ceiling is open (docs/open-decisions.md §18). Stored exactly as written here.
 */
export const TRANSFER_FEE_URGENT_REASON = 'رسوم تحويل — تُدفع مع المناقلة (المادة 35)';

/**
 * A budget code as an edit sends it. Unlike `budgetCodeSchema` (treasury.schema.ts),
 * empty is allowed here and means none: that is how an edit takes the codes off a
 * category (both sent empty). Left out, a code stays as it is.
 */
const budgetCodeOnEdit = z
  .string()
  .trim()
  .regex(/^(?:[0-9][0-9.]{0,15})?$/, 'الرمز أرقام، وقد تفصلها نقاط')
  .optional();

/** The fields a municipality owns on a category, shared by create and edit. */
const categoryFields = {
  name: z
    .string(typeError({ required: 'اكتب اسم البند' }))
    .trim()
    .min(2, 'اكتب اسم البند')
    .max(120, 'الاسم طويل جداً'),
  description: z.string().trim().max(500, 'الوصف طويل جداً').optional(),
  /**
   * باب وبند الموازنة. Both or neither: a chapter without its article is a
   * half-entered code no report can use, and the database refuses it.
   */
  chapterCode: budgetCodeSchema,
  itemCode: budgetCodeSchema,
};

export const createExpenseCategorySchema = z
  .object(categoryFields)
  .refine(budgetCodesComplete, BUDGET_CODES_INCOMPLETE);

export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>;

/**
 * Editing one. `active: false` is how a category leaves the list: it is never
 * deleted, because every voucher ever filed under it still points here.
 *
 * What an edit leaves out stays as it is, so the two codes travel together: one
 * sent alone would be checked against nothing here and leave the stored pair
 * half-entered, which the database refuses with a raw error. Both empty clears them.
 */
export const updateExpenseCategorySchema = z
  .object({
    ...categoryFields,
    chapterCode: budgetCodeOnEdit,
    itemCode: budgetCodeOnEdit,
    active: z.boolean().optional(),
  })
  .refine(
    (value) =>
      (value.chapterCode === undefined) === (value.itemCode === undefined) && budgetCodesComplete(value),
    BUDGET_CODES_INCOMPLETE,
  );

export type UpdateExpenseCategoryInput = z.infer<typeof updateExpenseCategorySchema>;

/** «إلغاء سند الصرف» — the manager's cancellation, with its reason. */
export const voidExpenseSchema = z.object({
  reason: z
    .string(typeError({ required: 'اكتب سبب الإلغاء' }))
    .trim()
    .min(5, 'اكتب سبباً واضحاً للإلغاء')
    .max(500, 'السبب طويل جداً'),
});

export type VoidExpenseInput = z.infer<typeof voidExpenseSchema>;

// ───────────────────────────────  response shapes  ───────────────────────────────

export interface ExpenseCategoryView {
  id: string;
  key: ExpenseCategoryKey | null;
  name: string;
  description: string | null;
  /**
   * باب وبند الموازنة, as the municipality's own budget numbers them. Null until
   * someone enters them: the codes are the municipality's, and nothing here
   * invents one. «قطع الحساب» will read them when that report is built.
   */
  chapterCode: string | null;
  itemCode: string | null;
  active: boolean;
}

export interface ExpenseVoucherView {
  id: string;
  voucherNumber: string;
  status: ExpenseStatus;
  /** With its budget chapter and article, printed on «أمر الصرف»; both null until the municipality fills them in. */
  category: { id: string; name: string; chapterCode: string | null; itemCode: string | null };
  account: { id: string; name: string; currency: string };
  amount: number;
  currency: string;
  payee: string;
  /** The staff account a salary or commission voucher paid (0081, 0086); null on every other voucher. */
  payeeStaffId: string | null;
  /** The month a salary voucher is for, `YYYY-MM` (0091); null on every other voucher and on salaries paid before it. */
  salaryPeriod: string | null;
  description: string;
  occurredAt: string;
  invoiceNumber: string | null;
  hasPhysicalReceipt: boolean;
  adjustmentReason: string | null;
  /** The staff member's name, or null when the account has since been hidden. */
  recordedByName: string | null;
  voidedAt: string | null;
  voidedByName: string | null;
  voidReason: string | null;
  /** «أمر الصرف»: ordered, or an urgent payment still waiting for its order. */
  orderStatus: ExpenseOrderStatus;
  orderedAt: string | null;
  orderedByName: string | null;
  /** Why an accountant paid before the order (art. 35); null otherwise. */
  urgentReason: string | null;
}

export interface ExpenseListResult {
  vouchers: ExpenseVoucherView[];
  total: number;
  /** What the listed (non-void) vouchers add up to, per currency. */
  totals: Array<{ currency: string; amount: number }>;
}

export interface RecordExpenseResult {
  voucherNumber: string;
  id: string;
  /** The paying wallet's balance once the money left. */
  balanceAfter: number;
  currency: string;
  /** True when this answers a retry of a voucher already recorded. */
  replayed: boolean;
  /** `AWAITING_ORDER` for an accountant's urgent payment; `ORDERED` for the manager's. */
  orderStatus: ExpenseOrderStatus;
}

export interface ExpenseRequestView {
  id: string;
  status: ExpenseRequestStatus;
  category: { id: string; name: string };
  account: { id: string; name: string; currency: string };
  amount: number;
  currency: string;
  payee: string;
  description: string;
  invoiceNumber: string | null;
  hasPhysicalReceipt: boolean;
  /** Who prepared it — the only accountant who may withdraw it. */
  requestedById: string;
  requestedByName: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedByName: string | null;
  /** The manager's reason for a rejection; null otherwise. */
  decisionReason: string | null;
  /** The voucher the order produced, once ordered. */
  voucherId: string | null;
  voucherNumber: string | null;
}

export interface ExpenseRequestListResult {
  requests: ExpenseRequestView[];
  total: number;
}

export interface RequestExpenseResult {
  id: string;
  status: ExpenseRequestStatus;
  /** True when this answers a retry of a request already filed. */
  replayed: boolean;
}
