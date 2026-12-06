import type { SubscriptionLedgerEntryView, SubscriptionPlanVersionView } from '@mechanization/shared-schemas';
import { describe, expect, it } from 'vitest';
import {
  PAYMENT_FIELD_OF_CODE,
  currencyOn,
  emptyPaymentDraft,
  formatAmount,
  emptyPlanDraft,
  isReversible,
  parseAmount,
  paymentPayload,
  paymentProblems,
  planDraftFrom,
  planInForce,
  planPayload,
  planProblems,
  reversalPayload,
  reversalProblem,
  signedAmount,
} from './platform-subscription';

/**
 * The Subscription tab's rules (D3-200): which plan is in force, what a form sends (never rounded), and which field
 * the shared schema refuses.
 */
const KEY = '5f0b8d1e-0000-4000-8000-0000000000aa';
const OP = { id: 'op', displayName: 'Operator' };
const plan = (patch: Partial<SubscriptionPlanVersionView> & Pick<SubscriptionPlanVersionView, 'id' | 'effectiveFrom'>): SubscriptionPlanVersionView => ({
  paymentModel: 'RECURRING_ONLY',
  cycle: 'MONTHLY',
  currency: 'USD',
  setupFee: 0,
  recurringAmount: 100,
  note: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  createdBy: OP,
  ...patch,
});

describe('the plan in force', () => {
  const plans = [
    plan({ id: 'c', effectiveFrom: '2026-09-01', currency: 'LBP', createdAt: '2026-08-20T00:00:00.000Z' }),
    plan({ id: 'b', effectiveFrom: '2026-03-01', createdAt: '2026-02-10T00:00:00.000Z' }),
    plan({ id: 'a', effectiveFrom: '2026-03-01', createdAt: '2026-02-15T00:00:00.000Z' }),
  ];

  it('is the latest version that has taken effect, on the day asked', () => {
    expect(planInForce(plans, '2026-02-28')).toBeNull();
    expect(planInForce(plans, '2026-03-01')?.id).toBe('a');
    expect(planInForce(plans, '2026-08-31')?.id).toBe('a');
    expect(planInForce(plans, '2026-09-01')?.id).toBe('c');
    expect(planInForce([], '2026-09-01')).toBeNull();
  });

  it('is, among versions of the same day, the one created last: a mistyped version is corrected by entering it again', () => {
    expect(planInForce(plans, '2026-04-01')?.id).toBe('a');
    expect(planInForce([...plans].reverse(), '2026-04-01')?.id).toBe('a');
  });

  it('names the currency a payment must be in on a day, from the plan then in force', () => {
    expect(currencyOn(plans, '2026-05-01')).toBe('USD');
    expect(currencyOn(plans, '2026-10-01')).toBe('LBP');
    expect(currencyOn(plans, '2026-01-01')).toBeNull();
  });
});

describe('an amount as the server returned it', () => {
  it.each([
    [0, '0.00'],
    [250, '250.00'],
    [100.5, '100.50'],
    [1234.56, '1,234.56'],
    [90000000, '90,000,000.00'],
    [999999999999.99, '999,999,999,999.99'],
  ])('%s is written %s', (amount, text) => expect(formatAmount(amount)).toBe(text));

  it('never rounds: every decimal the figure has is shown, and a Lebanese pound keeps its cents', () => {
    expect(formatAmount(1234567.891)).toBe('1,234,567.891');
    expect(formatAmount(0.005)).toBe('0.005');
    expect(formatAmount(1500000.5)).toBe('1,500,000.50');
  });

  it('is the magnitude: the sign is the caller’s', () => {
    expect(formatAmount(-12.5)).toBe('12.50');
  });
});

describe('a typed amount', () => {
  it.each([
    ['1500', 1500],
    ['1,500.50', 1500.5],
    [' 99.99 ', 99.99],
    ['٣٥٠٫٧٥', 350.75],
    ['1 000', 1000],
    ['0.5', 0.5],
  ])('%s is %s', (text, value) => expect(parseAmount(text)).toBe(value));

  it.each(['', 'abc', '12abc', '1.2.3', '-5', '١٢٣x', '.5'])('%s is not a number', (text) => expect(Number.isNaN(parseAmount(text))).toBe(true));
});

describe('the plan form', () => {
  const today = '2026-12-05';
  const draft = (patch: Record<string, string> = {}) => ({ ...emptyPlanDraft(today), setupFee: '500', recurringAmount: '100', ...patch });

  it('starts today, in dollars, monthly, with a setup fee and a recurring amount', () => {
    expect(emptyPlanDraft(today)).toMatchObject({ effectiveFrom: today, paymentModel: 'SETUP_AND_RECURRING', cycle: 'MONTHLY', currency: 'USD' });
  });

  it('sends what is typed and never rounds it', () => {
    expect(planPayload(draft({ setupFee: '500.25', recurringAmount: '99.99' }), KEY)).toEqual({
      effectiveFrom: today,
      paymentModel: 'SETUP_AND_RECURRING',
      cycle: 'MONTHLY',
      recurringAmount: 99.99,
      currency: 'USD',
      setupFee: 500.25,
      clientRequestId: KEY,
    });
  });

  it('asks only what the model asks: a one-time plan has no cycle or recurring amount, a recurring plan no setup fee', () => {
    const oneTime = planPayload(draft({ paymentModel: 'SETUP_ONLY' }), KEY);
    expect('cycle' in oneTime || 'recurringAmount' in oneTime).toBe(false);
    expect(planProblems(draft({ paymentModel: 'SETUP_ONLY' }))).toEqual({});
    const recurring = planPayload(draft({ paymentModel: 'RECURRING_ONLY', setupFee: '500' }), KEY);
    expect(recurring.setupFee).toBe(0);
    expect(planProblems(draft({ paymentModel: 'RECURRING_ONLY', setupFee: '' }))).toEqual({});
  });

  it('names every field the shared schema refuses', () => {
    expect(planProblems(draft())).toEqual({});
    expect(planProblems(draft({ setupFee: '' }))).toEqual({ setupFee: true });
    expect(planProblems(draft({ setupFee: '0' }))).toEqual({ setupFee: true });
    expect(planProblems(draft({ recurringAmount: '' }))).toEqual({ recurringAmount: true });
    expect(planProblems(draft({ recurringAmount: '0' }))).toEqual({ recurringAmount: true });
    expect(planProblems(draft({ recurringAmount: '10.123' }))).toEqual({ recurringAmount: true });
    expect(planProblems(draft({ effectiveFrom: '2026-02-30' }))).toEqual({ effectiveFrom: true });
    expect(planProblems(draft({ note: 'x'.repeat(501) }))).toEqual({ note: true });
  });

  it('starts a new version as a copy of the one in force, from today', () => {
    const current = plan({ id: 'a', effectiveFrom: '2026-03-01', paymentModel: 'SETUP_AND_RECURRING', setupFee: 250, recurringAmount: 40, cycle: 'QUARTERLY', currency: 'LBP', note: 'old' });
    expect(planDraftFrom(current, today)).toEqual({ effectiveFrom: today, paymentModel: 'SETUP_AND_RECURRING', cycle: 'QUARTERLY', currency: 'LBP', setupFee: '250', recurringAmount: '40', note: '' });
    expect(planDraftFrom(plan({ id: 'b', effectiveFrom: '2026-03-01' }), today).setupFee).toBe('');
  });
});

describe('the payment form', () => {
  const today = '2026-12-05';
  const draft = (patch: Record<string, string> = {}) => ({ ...emptyPaymentDraft(today, 'USD'), amount: '250', ...patch });

  it('starts today, in cash, in the currency it is given', () => {
    expect(emptyPaymentDraft(today, 'LBP')).toMatchObject({ receivedOn: today, method: 'CASH', currency: 'LBP', amount: '' });
  });

  it('sends the amount as typed, with the optional texts only when there are some', () => {
    expect(paymentPayload(draft({ amount: '1,234.56' }), KEY)).toEqual({ amount: 1234.56, currency: 'USD', receivedOn: today, method: 'CASH', clientRequestId: KEY });
    expect(paymentPayload(draft({ reference: ' TR-9 ', note: ' wire ' }), KEY)).toMatchObject({ reference: 'TR-9', note: 'wire' });
  });

  it('names the fields the shared schema refuses', () => {
    expect(paymentProblems(draft())).toEqual({});
    expect(paymentProblems(draft({ amount: '' }))).toEqual({ amount: true });
    expect(paymentProblems(draft({ amount: '0' }))).toEqual({ amount: true });
    expect(paymentProblems(draft({ amount: '5.005' }))).toEqual({ amount: true });
    expect(paymentProblems(draft({ receivedOn: '' }))).toEqual({ receivedOn: true });
    expect(paymentProblems(draft({ reference: 'x'.repeat(121) }))).toEqual({ reference: true });
  });

  it('puts the server’s date and currency refusals on the field they are about', () => {
    expect(PAYMENT_FIELD_OF_CODE.SUBSCRIPTION_NO_PLAN_ON_DATE).toBe('receivedOn');
    expect(PAYMENT_FIELD_OF_CODE.SUBSCRIPTION_RECEIVED_IN_FUTURE).toBe('receivedOn');
    expect(PAYMENT_FIELD_OF_CODE.SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH).toBe('currency');
  });
});

describe('the ledger', () => {
  const entry = (patch: Partial<SubscriptionLedgerEntryView>): SubscriptionLedgerEntryView => ({
    id: 'e',
    kind: 'PAYMENT',
    amount: 100,
    currency: 'USD',
    receivedOn: '2026-12-01',
    method: 'CASH',
    reference: null,
    note: null,
    reversesId: null,
    reversedById: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    createdBy: OP,
    ...patch,
  });

  it('offers a reversal only for a payment that has not been reversed', () => {
    expect(isReversible(entry({}))).toBe(true);
    expect(isReversible(entry({ reversedById: 'r' }))).toBe(false);
    expect(isReversible(entry({ kind: 'REVERSAL', reversesId: 'p', method: null }))).toBe(false);
  });

  it('counts a reversal as taking away what the payment gave', () => {
    expect(signedAmount(entry({ amount: 12.5 }))).toBe(12.5);
    expect(signedAmount(entry({ kind: 'REVERSAL', amount: 12.5 }))).toBe(-12.5);
  });

  it('asks for a reason, trimmed, and nothing else', () => {
    expect(reversalPayload('  wrong municipality ', KEY)).toEqual({ reason: 'wrong municipality', clientRequestId: KEY });
    expect(reversalProblem('')).toBe(true);
    expect(reversalProblem('   ')).toBe(true);
    expect(reversalProblem('x'.repeat(501))).toBe(true);
    expect(reversalProblem('wrong municipality')).toBe(false);
  });
});
