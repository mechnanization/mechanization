import { z } from 'zod';
import {
  subscriptionCycleSchema,
  subscriptionPaymentMethodSchema,
  subscriptionPaymentModelSchema,
  type SubscriptionCycle,
  type SubscriptionEntryKind,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentModel,
} from './enums';
import { hasAtMostTwoDecimals, positiveMoneyAmount } from './money-amount';
import { businessDay, uuid } from './primitives';
import { typeError } from './type-error';

/**
 * A municipality's subscription, as the console records it (docs/platform-admin-plan.md
 * §8.5, §3.8, §3.9): a plan versioned by the day it takes effect, and a ledger of
 * what was paid, corrected only by a reversal. The statement (balance, paid-through,
 * overdue) is derived from both and never stored. Nothing here is shown to the
 * municipality (P13).
 */

/**
 * The currencies a plan and a payment can use (decided 2026-12-04: dollars and
 * pounds; EUR, which `CURRENCY_CODES` also holds, is not offered). The registry
 * holds only the ISO shape, so adding one is this line and no migration.
 */
export const SUBSCRIPTION_CURRENCIES = ['USD', 'LBP'] as const;
export type SubscriptionCurrency = (typeof SUBSCRIPTION_CURRENCIES)[number];
export const subscriptionCurrencySchema = z.enum(SUBSCRIPTION_CURRENCIES, {
  error: 'عملة غير متاحة للاشتراكات',
});

/** `NUMERIC(14,2)` holds twelve digits before the point. */
export const SUBSCRIPTION_AMOUNT_MAX = 999_999_999_999.99;

const optionalText = (max: number) => z.string().trim().max(max, 'النص طويل جداً').optional();

// ─────────────────────────────  Plans  ─────────────────────────────

/**
 * A new version of the plan, in force from `effectiveFrom`. Written once: a mistyped
 * version is corrected by entering it again, and the one created last wins among
 * equal dates. The two shape rules are the registry's CHECKs, held here too so a
 * form fails before the database does.
 */
export const createSubscriptionPlanSchema = z
  .object({
    effectiveFrom: businessDay,
    paymentModel: subscriptionPaymentModelSchema,
    cycle: subscriptionCycleSchema.optional(),
    currency: subscriptionCurrencySchema,
    setupFee: z
      .number(typeError({ required: 'اكتب رسم التأسيس', invalid: 'رسم التأسيس رقم' }))
      .finite('رسم التأسيس رقم')
      .min(0, 'رسم التأسيس لا يكون سالباً')
      .max(SUBSCRIPTION_AMOUNT_MAX, 'المبلغ كبير جداً')
      .refine(hasAtMostTwoDecimals, 'خانتان عشريتان على الأكثر')
      .default(0),
    recurringAmount: positiveMoneyAmount(SUBSCRIPTION_AMOUNT_MAX).optional(),
    note: optionalText(500),
    clientRequestId: uuid,
  })
  .superRefine((plan, context) => {
    const oneTime = plan.paymentModel === 'SETUP_ONLY';
    if (oneTime && (plan.cycle !== undefined || plan.recurringAmount !== undefined)) {
      context.addIssue({ code: 'custom', path: ['cycle'], message: 'رسم التأسيس وحده لا دورة له ولا مبلغاً دورياً' });
    }
    if (!oneTime && (plan.cycle === undefined || plan.recurringAmount === undefined)) {
      context.addIssue({ code: 'custom', path: ['cycle'], message: 'اختر الدورة واكتب المبلغ الدوري' });
    }
    // The database's: RECURRING_ONLY exactly when there is no setup fee.
    if ((plan.paymentModel === 'RECURRING_ONLY') !== (plan.setupFee === 0)) {
      context.addIssue({
        code: 'custom',
        path: ['setupFee'],
        message: plan.paymentModel === 'RECURRING_ONLY' ? 'الاشتراك الدوري وحده بلا رسم تأسيس' : 'اكتب رسم التأسيس',
      });
    }
  });
export type CreateSubscriptionPlanInput = z.infer<typeof createSubscriptionPlanSchema>;

// ─────────────────────────────  The ledger  ─────────────────────────────

/** A payment received. `receivedOn` is the day the money arrived, not the day it was typed. */
export const recordSubscriptionPaymentSchema = z.object({
  amount: positiveMoneyAmount(SUBSCRIPTION_AMOUNT_MAX),
  currency: subscriptionCurrencySchema,
  receivedOn: businessDay,
  method: subscriptionPaymentMethodSchema,
  reference: optionalText(120),
  /** The one free-text field of the ledger: the screen warns not to type personal data into it. */
  note: optionalText(500),
  clientRequestId: uuid,
});
export type RecordSubscriptionPaymentInput = z.infer<typeof recordSubscriptionPaymentSchema>;

/** A reversal of a payment, with the reason. Of the same amount and currency: the registry checks. */
export const reverseSubscriptionPaymentSchema = z.object({
  reason: z
    .string(typeError({ required: 'اكتب سبب العكس' }))
    .trim()
    .min(1, 'اكتب سبب العكس')
    .max(500, 'سبب العكس طويل جداً'),
  clientRequestId: uuid,
});
export type ReverseSubscriptionPaymentInput = z.infer<typeof reverseSubscriptionPaymentSchema>;

/** The statement as of a day; today in Beirut when omitted. */
export const subscriptionStatementQuerySchema = z.object({ asOf: businessDay.optional() });
export type SubscriptionStatementQuery = z.infer<typeof subscriptionStatementQuerySchema>;

// ─────────────────────────────  The log  ─────────────────────────────

/** A page of the console's audit log (PAG-07). */
export const PLATFORM_AUDIT_PAGE_DEFAULT = 50;
export const PLATFORM_AUDIT_PAGE_MAX = 200;

export const platformAuditQuerySchema = z.object({
  tenantId: uuid.optional(),
  operatorId: uuid.optional(),
  /** For example `tenant.deactivate`: the shape the registry's CHECK holds. */
  action: z
    .string()
    .regex(/^[a-z][a-z0-9_.]{2,63}$/)
    .optional(),
  from: businessDay.optional(),
  to: businessDay.optional(),
  limit: z.coerce.number().int().min(1).max(PLATFORM_AUDIT_PAGE_MAX).default(PLATFORM_AUDIT_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).default(0),
});
export type PlatformAuditQuery = z.infer<typeof platformAuditQuerySchema>;

// ─────────────────────────────  Views  ─────────────────────────────

interface OperatorRef {
  id: string;
  displayName: string;
}

export interface SubscriptionPlanVersionView {
  id: string;
  effectiveFrom: string;
  paymentModel: SubscriptionPaymentModel;
  cycle: SubscriptionCycle | null;
  currency: SubscriptionCurrency;
  setupFee: number;
  recurringAmount: number | null;
  note: string | null;
  createdAt: string;
  createdBy: OperatorRef;
}

export interface SubscriptionLedgerEntryView {
  id: string;
  kind: SubscriptionEntryKind;
  /** Always positive; `kind` gives the sign. */
  amount: number;
  currency: SubscriptionCurrency;
  receivedOn: string;
  method: SubscriptionPaymentMethod | null;
  reference: string | null;
  note: string | null;
  /** On a reversal, the payment it reverses. */
  reversesId: string | null;
  /** On a payment, the reversal that cancelled it. */
  reversedById: string | null;
  createdAt: string;
  createdBy: OperatorRef;
}

/** One currency's account: never added to another's. */
export interface SubscriptionBalanceView {
  currency: SubscriptionCurrency;
  due: number;
  paid: number;
  /** `due − paid`: positive is owed, negative is credit. */
  balance: number;
}

/** Derived on every read from the plans and the ledger; never stored. */
export interface SubscriptionStatementView {
  asOf: string;
  /** Every version, newest first. */
  plans: SubscriptionPlanVersionView[];
  entries: SubscriptionLedgerEntryView[];
  balances: SubscriptionBalanceView[];
  /** The last day the payments cover, or null when no period is due yet or nothing is paid. */
  paidThrough: string | null;
  /** Days since the earliest unpaid due date, or null when nothing is overdue (P12: shown, never acted on). */
  overdueDays: number | null;
}

export interface PlatformAuditEntryView {
  id: string;
  createdAt: string;
  action: string;
  operator: OperatorRef | null;
  tenant: { id: string; slug: string } | null;
  entityType: string;
  entityId: string | null;
  /** Registry fields only: never a municipality's rows, a hash or a secret. */
  before: unknown;
  after: unknown;
}
