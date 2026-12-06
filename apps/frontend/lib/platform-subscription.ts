import {
  createSubscriptionPlanSchema,
  normalizeDigits,
  recordSubscriptionPaymentSchema,
  reverseSubscriptionPaymentSchema,
  type CreateSubscriptionPlanInput,
  type RecordSubscriptionPaymentInput,
  type ReverseSubscriptionPaymentInput,
  type SubscriptionCurrency,
  type SubscriptionCycle,
  type SubscriptionLedgerEntryView,
  type SubscriptionPaymentMethod,
  type SubscriptionPaymentModel,
  type SubscriptionPlanVersionView,
} from '@mechanization/shared-schemas';

/**
 * What the Subscription tab decides, as plain functions (docs/platform-admin-plan.md §8.5). The shared schemas
 * stay the authority on what is valid: these run them over what a form holds and say which **field** failed. The
 * schemas' own Arabic messages are never shown. Amounts are never rounded here: what the operator typed is what is
 * sent (two decimals at most, which the schema refuses to exceed), and what the server answers is shown as returned.
 */

/**
 * The plan in force on `day`: the version with the latest `effectiveFrom` not after it, and among equal dates the
 * one created last (the server's rule: a mistyped version is corrected by entering it again). Null before the first
 * plan takes effect.
 */
export function planInForce(plans: readonly SubscriptionPlanVersionView[], day: string): SubscriptionPlanVersionView | null {
  let best: SubscriptionPlanVersionView | null = null;
  for (const plan of plans) {
    if (plan.effectiveFrom > day) continue;
    if (!best || plan.effectiveFrom > best.effectiveFrom || (plan.effectiveFrom === best.effectiveFrom && plan.createdAt > best.createdAt)) best = plan;
  }
  return best;
}

/** What a typed amount means: Latin or Arabic-Indic digits, a point or «٫», thousands separators dropped; anything else is NaN. */
export function parseAmount(text: string): number {
  const cleaned = normalizeDigits(text.trim()).replace(/[٫]/g, '.').replace(/[,،٬\s]/g, '');
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

/**
 * An amount as the server returned it, in Latin digits with thousands separators and **never rounded**: two decimals
 * at least (money), and every decimal the figure has beyond that. `Money`, the staff portal's, rounds Lebanese pounds
 * to whole ones; a subscription amount may carry cents in either currency, and the operator reads what was recorded.
 */
export function formatAmount(amount: number): string {
  const decimals = (String(Math.abs(amount)).split('.')[1] ?? '').length;
  return Math.abs(amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.min(Math.max(2, decimals), 20) });
}

/** The minus sign money is written with (U+2212), as the rest of the app writes it. */
export const MINUS = '−';

/** The field each failed rule belongs to, from the shared schema's own verdict. */
function fieldsOf(issues: ReadonlyArray<{ path: readonly PropertyKey[] }>): Set<string> {
  return new Set(issues.map((issue) => String(issue.path[0] ?? '')));
}

// ─────────────────────────────  The plan form  ─────────────────────────────

export interface PlanDraft {
  effectiveFrom: string;
  paymentModel: SubscriptionPaymentModel;
  cycle: SubscriptionCycle;
  currency: SubscriptionCurrency;
  setupFee: string;
  recurringAmount: string;
  note: string;
}

export type PlanField = 'effectiveFrom' | 'paymentModel' | 'cycle' | 'currency' | 'setupFee' | 'recurringAmount' | 'note';

export const emptyPlanDraft = (today: string, currency: SubscriptionCurrency = 'USD'): PlanDraft => ({
  effectiveFrom: today,
  paymentModel: 'SETUP_AND_RECURRING',
  cycle: 'MONTHLY',
  currency,
  setupFee: '',
  recurringAmount: '',
  note: '',
});

/** A new version starts as a copy of the one in force, so a changed price is one field edited. */
export function planDraftFrom(plan: SubscriptionPlanVersionView, today: string): PlanDraft {
  return {
    effectiveFrom: today,
    paymentModel: plan.paymentModel,
    cycle: plan.cycle ?? 'MONTHLY',
    currency: plan.currency,
    setupFee: plan.paymentModel === 'RECURRING_ONLY' ? '' : String(plan.setupFee),
    recurringAmount: plan.recurringAmount === null ? '' : String(plan.recurringAmount),
    note: '',
  };
}

/**
 * What the draft sends. The model decides what is asked: a one-time plan has no cycle and no recurring amount, a
 * recurring-only plan has no setup fee (the registry's own CHECKs, which the schema holds too).
 */
export function planPayload(draft: PlanDraft, clientRequestId: string): CreateSubscriptionPlanInput {
  const oneTime = draft.paymentModel === 'SETUP_ONLY';
  const note = draft.note.trim();
  return {
    effectiveFrom: draft.effectiveFrom,
    paymentModel: draft.paymentModel,
    ...(oneTime ? {} : { cycle: draft.cycle, recurringAmount: parseAmount(draft.recurringAmount) }),
    currency: draft.currency,
    setupFee: draft.paymentModel === 'RECURRING_ONLY' ? 0 : parseAmount(draft.setupFee),
    ...(note ? { note } : {}),
    clientRequestId,
  };
}

export function planProblems(draft: PlanDraft): Partial<Record<PlanField, true>> {
  const parsed = createSubscriptionPlanSchema.safeParse(planPayload(draft, '00000000-0000-4000-8000-000000000000'));
  const problems: Partial<Record<PlanField, true>> = {};
  if (!parsed.success) for (const field of fieldsOf(parsed.error.issues)) problems[field as PlanField] = true;
  return problems;
}

// ─────────────────────────────  The payment form  ─────────────────────────────

export interface PaymentDraft {
  amount: string;
  currency: SubscriptionCurrency;
  receivedOn: string;
  method: SubscriptionPaymentMethod;
  reference: string;
  note: string;
}

export type PaymentField = 'amount' | 'currency' | 'receivedOn' | 'method' | 'reference' | 'note';

export const emptyPaymentDraft = (today: string, currency: SubscriptionCurrency): PaymentDraft => ({ amount: '', currency, receivedOn: today, method: 'CASH', reference: '', note: '' });

export function paymentPayload(draft: PaymentDraft, clientRequestId: string): RecordSubscriptionPaymentInput {
  const reference = draft.reference.trim();
  const note = draft.note.trim();
  return {
    amount: parseAmount(draft.amount),
    currency: draft.currency,
    receivedOn: draft.receivedOn,
    method: draft.method,
    ...(reference ? { reference } : {}),
    ...(note ? { note } : {}),
    clientRequestId,
  };
}

export function paymentProblems(draft: PaymentDraft): Partial<Record<PaymentField, true>> {
  const parsed = recordSubscriptionPaymentSchema.safeParse(paymentPayload(draft, '00000000-0000-4000-8000-000000000000'));
  const problems: Partial<Record<PaymentField, true>> = {};
  if (!parsed.success) for (const field of fieldsOf(parsed.error.issues)) problems[field as PaymentField] = true;
  return problems;
}

/** The currency a payment received on `day` must be in: the currency of the plan in force then (P10). Null with no plan yet. */
export function currencyOn(plans: readonly SubscriptionPlanVersionView[], day: string): SubscriptionCurrency | null {
  return planInForce(plans, day)?.currency ?? null;
}

// ─────────────────────────────  The ledger  ─────────────────────────────

/** A payment that has not been reversed: the only entry that can be. A reversal is final, and nothing is ever edited or deleted. */
export const isReversible = (entry: Pick<SubscriptionLedgerEntryView, 'kind' | 'reversedById'>): boolean => entry.kind === 'PAYMENT' && entry.reversedById === null;

/** The amount as the ledger counts it: a reversal takes away what the payment gave. */
export const signedAmount = (entry: Pick<SubscriptionLedgerEntryView, 'kind' | 'amount'>): number => (entry.kind === 'REVERSAL' ? -entry.amount : entry.amount);

export function reversalPayload(reason: string, clientRequestId: string): ReverseSubscriptionPaymentInput {
  return { reason: reason.trim(), clientRequestId };
}

export const reversalProblem = (reason: string): boolean => !reverseSubscriptionPaymentSchema.safeParse(reversalPayload(reason, '00000000-0000-4000-8000-000000000000')).success;

/** The refusals that belong to one field of a form, by the server's code. */
export const PLAN_FIELD_OF_CODE: Readonly<Record<string, PlanField>> = { SUBSCRIPTION_CURRENCY_NOT_OFFERED: 'currency' };
export const PAYMENT_FIELD_OF_CODE: Readonly<Record<string, PaymentField>> = {
  SUBSCRIPTION_NO_PLAN_ON_DATE: 'receivedOn',
  SUBSCRIPTION_RECEIVED_IN_FUTURE: 'receivedOn',
  SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH: 'currency',
};
