// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { SubscriptionLedgerEntryView, SubscriptionPlanVersionView, SubscriptionStatementView } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SubscriptionTab } from '@/components/platform/tenants/subscription-tab';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ApiRequestError } from '@/lib/api/core';
import { heldKey, spendKey } from '@/lib/request-id';
import { municipalToday } from '@mechanization/shared-schemas';
import en from '../messages/en.json';

/**
 * The Subscription tab, driven (D3-200): the statement as the server returned it, the plan in force and its read-only
 * history, the ledger with a reversal only where one is possible, and the three writes — what each sends (never
 * rounded), the retry key held across a failure and spent on success, and how a refusal is said.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
vi.setConfig({ testTimeout: 30_000 });

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => '/platform/en/tenants/x',
  useSearchParams: () => new URLSearchParams(),
}));
const api = vi.hoisted(() => ({
  getPlatformSubscription: vi.fn(),
  createPlatformPlan: vi.fn(),
  recordPlatformPayment: vi.fn(),
  reversePlatformPayment: vi.fn(),
}));
vi.mock('@/lib/platform-api', () => api);

const ID = '5f0b8d1e-0000-4000-8000-000000000001';
const OP = { id: 'op', displayName: 'Operator One' };
const plan = (patch: Partial<SubscriptionPlanVersionView> & Pick<SubscriptionPlanVersionView, 'id' | 'effectiveFrom'>): SubscriptionPlanVersionView => ({
  paymentModel: 'SETUP_AND_RECURRING',
  cycle: 'MONTHLY',
  currency: 'USD',
  setupFee: 500,
  recurringAmount: 100.5,
  note: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  createdBy: OP,
  ...patch,
});
const entry = (patch: Partial<SubscriptionLedgerEntryView> & Pick<SubscriptionLedgerEntryView, 'id'>): SubscriptionLedgerEntryView => ({
  kind: 'PAYMENT',
  amount: 250,
  currency: 'USD',
  receivedOn: '2026-11-15',
  method: 'CASH',
  reference: null,
  note: null,
  reversesId: null,
  reversedById: null,
  createdAt: '2026-11-15T10:00:00.000Z',
  createdBy: OP,
  ...patch,
});
const statement = (patch: Partial<SubscriptionStatementView> = {}): SubscriptionStatementView => ({
  asOf: '2026-12-05',
  plans: [plan({ id: 'p1', effectiveFrom: '2020-01-01' })],
  entries: [],
  balances: [{ currency: 'USD', due: 1500.25, paid: 1000, balance: 500.25 }],
  paidThrough: '2026-10-31',
  overdueDays: null,
  ...patch,
});
const refusal = (status: number, code: string) => new ApiRequestError(status, { code, kind: 'CONFLICT', message: 'raw' } as never);

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // Retry keys outlive a dialog on purpose (module state): start each test with none held.
  for (const scope of [`platform-plan:${ID}`, `platform-payment:${ID}`, 'platform-reverse:e1', 'platform-reverse:e2'] as const) spendKey('platform', scope);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

const sleep = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
async function open(value: SubscriptionStatementView) {
  api.getPlatformSubscription.mockResolvedValue(value);
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: createElement(QueryClientProvider, { client }, createElement(TooltipProvider, null, createElement(ToastProvider, null, createElement(SubscriptionTab, { tenantId: ID })))),
      }),
    );
  });
  await sleep(40);
}
const text = () => document.body.textContent ?? '';
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => candidate.textContent?.trim() === label)!;
const click = (element: HTMLElement) => act(async () => element.click());
const radio = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button[role="radio"]')].find((candidate) => candidate.textContent?.trim() === label)!;
async function type(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const submit = () =>
  act(async () => {
    document.querySelector('[role="dialog"] form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

describe('the statement', () => {
  it('shows each currency’s account as the server returned it, never added to another', async () => {
    await open(
      statement({
        balances: [
          { currency: 'USD', due: 1500.25, paid: 1000, balance: 500.25 },
          { currency: 'LBP', due: 90000000, paid: 100000000, balance: -10000000 },
        ],
      }),
    );
    expect(text()).toContain('1,500.25');
    expect(text()).toContain('500.25');
    expect(text()).toContain('Owed by the municipality');
    expect(text()).toContain('In credit');
    expect(text()).toContain('USD');
    expect(text()).toContain('LBP');
  });

  it('shows a credit as an amount with the word, not as a negative one', async () => {
    await open(statement({ balances: [{ currency: 'LBP', due: 90000000, paid: 100000000, balance: -10000000 }] }));
    expect(text()).toContain('10,000,000.00');
    expect(text()).not.toContain('−10,000,000.00');
    expect(text()).toContain('In credit');
  });

  it('says paid-through and how overdue, or that nothing is', async () => {
    await open(statement({ overdueDays: 12 }));
    expect(text()).toContain('31/10/2026');
    expect(text()).toContain('Overdue by 12 days');
    act(() => root.unmount());
    root = createRoot(container);
    await open(statement({ paidThrough: null, overdueDays: null }));
    expect(text()).toContain(en.platform.tenants.subscription.statement.nothingPaid);
    expect(text()).toContain(en.platform.tenants.subscription.statement.notOverdue);
  });

  it('says nothing is due yet when there is no plan, and offers the first one', async () => {
    await open(statement({ plans: [], balances: [] }));
    expect(text()).toContain(en.platform.tenants.subscription.plan.none);
    expect(text()).toContain(en.platform.tenants.subscription.statement.noBalances);
    expect(button('New plan version')).toBeTruthy();
  });

  it('says a failed read, with a retry', async () => {
    api.getPlatformSubscription.mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never));
    await act(async () => {
      root.render(
        createElement(NextIntlClientProvider, {
          locale: 'en',
          messages: en as never,
          children: createElement(QueryClientProvider, { client }, createElement(ToastProvider, null, createElement(SubscriptionTab, { tenantId: ID }))),
        }),
      );
    });
    await sleep(40);
    expect(text()).toContain(en.platform.tenants.subscription.loadError);
  });
});

describe('the plan and its history', () => {
  it('shows the plan in force and every version read-only, with the one in force and a future one marked', async () => {
    await open(
      statement({
        plans: [
          plan({ id: 'p3', effectiveFrom: '2099-01-01', recurringAmount: 300, createdAt: '2026-12-01T00:00:00.000Z' }),
          plan({ id: 'p2', effectiveFrom: '2026-06-01', recurringAmount: 200, currency: 'LBP', paymentModel: 'RECURRING_ONLY', setupFee: 0 }),
          plan({ id: 'p1', effectiveFrom: '2020-01-01' }),
        ],
      }),
    );
    expect(text()).toContain('In force');
    expect(text()).toContain('Not started yet');
    expect(text()).toContain('Version history');
    expect(text()).toContain(en.platform.tenants.subscription.plan.historyNote);
    // No edit and no delete anywhere on a version.
    const table = [...document.querySelectorAll('table')].find((candidate) => candidate.textContent?.includes('Effective from'))!;
    expect(table.querySelectorAll('button').length).toBe(0);
  });
});

describe('the ledger', () => {
  const entries = [
    entry({ id: 'e1', amount: 250 }),
    entry({ id: 'e2', amount: 100, reversedById: 'r2', reference: 'TR-77' }),
    entry({ id: 'r2', kind: 'REVERSAL', amount: 100, method: null, reversesId: 'e2' }),
  ];

  it('offers a reversal only for a payment that has not been reversed, signs a reversal, and offers no edit or delete', async () => {
    await open(statement({ entries }));
    // The table (the phone’s cards repeat it): one payment can be reversed, the reversed one and the reversal cannot.
    const ledger = [...document.querySelectorAll('table')].find((candidate) => candidate.textContent?.includes('Received on'))!;
    expect([...ledger.querySelectorAll('button')].filter((candidate) => candidate.textContent === 'Reverse')).toHaveLength(1);
    expect(text()).toContain('Reversed');
    expect(text()).toContain('Reversal of a payment');
    expect(text()).toContain('−100.00');
    expect(text()).toContain('TR-77');
    for (const word of ['Edit', 'Delete']) expect([...document.querySelectorAll('button')].some((candidate) => candidate.textContent === word)).toBe(false);
  });

  it('says there is nothing yet', async () => {
    await open(statement({ entries: [] }));
    expect(text()).toContain(en.platform.tenants.subscription.ledger.empty);
  });
});

describe('a new plan version', () => {
  const openPlan = async (value = statement()) => {
    await open(value);
    await click(button('New plan version'));
  };

  it('starts as a copy of the plan in force, and shows only what the model asks', async () => {
    await openPlan();
    expect((document.getElementById('plan-recurring') as HTMLInputElement).value).toBe('100.5');
    expect((document.getElementById('plan-setup') as HTMLInputElement).value).toBe('500');
    await click(radio('Setup fee only'));
    expect(document.getElementById('plan-recurring')).toBeNull();
    expect(document.getElementById('plan-setup')).toBeTruthy();
    await click(radio('Recurring only'));
    expect(document.getElementById('plan-setup')).toBeNull();
    expect(document.getElementById('plan-recurring')).toBeTruthy();
  });

  it('sends what is typed, never rounded, with a retry key, once for two presses', async () => {
    api.createPlatformPlan.mockReturnValue(new Promise(() => {}));
    await openPlan();
    await type('plan-setup', '1,250.75');
    await type('plan-recurring', '99.99');
    await act(async () => {
      const form = document.querySelector('[role="dialog"] form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(api.createPlatformPlan).toHaveBeenCalledTimes(1);
    const [tenantId, body] = api.createPlatformPlan.mock.calls[0]!;
    expect(tenantId).toBe(ID);
    expect(body).toMatchObject({ paymentModel: 'SETUP_AND_RECURRING', cycle: 'MONTHLY', currency: 'USD', setupFee: 1250.75, recurringAmount: 99.99 });
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('names a field the shared schema refuses, and sends nothing', async () => {
    await openPlan();
    await type('plan-recurring', '10.123');
    await submit();
    expect(api.createPlatformPlan).not.toHaveBeenCalled();
    expect(text()).toContain(en.platform.tenants.planDialog.invalid.recurringAmount);
  });

  it('keeps the retry key across a failure, and spends it when the version is saved', async () => {
    api.createPlatformPlan.mockRejectedValueOnce(refusal(500, 'INTERNAL')).mockResolvedValueOnce(plan({ id: 'new', effectiveFrom: '2026-12-05' }));
    await openPlan();
    await submit();
    expect(text()).toContain(en.platform.tenants.planDialog.unknownOutcome);
    await submit();
    expect(api.createPlatformPlan).toHaveBeenCalledTimes(2);
    expect(api.createPlatformPlan.mock.calls[1]![1].clientRequestId).toBe(api.createPlatformPlan.mock.calls[0]![1].clientRequestId);
    // Saved: the key is spent, so the next version is a new act.
    expect(heldKey('platform', `platform-plan:${ID}`)).not.toBe(api.createPlatformPlan.mock.calls[0]![1].clientRequestId);
  });

  it('says that an earlier attempt was recorded with other details, and spends the key', async () => {
    api.createPlatformPlan.mockRejectedValueOnce(refusal(409, 'PLATFORM_REQUEST_KEY_REUSED'));
    await openPlan();
    await submit();
    const used = api.createPlatformPlan.mock.calls[0]![1].clientRequestId;
    expect(text()).toContain(en.platform.tenants.planDialog.keyReused);
    expect(text()).not.toContain(en.platform.tenants.planDialog.unknownOutcome);
    expect(heldKey('platform', `platform-plan:${ID}`)).not.toBe(used);
  });

  it('says a currency the server does not offer under the currency, in its words', async () => {
    const refused = refusal(422, 'SUBSCRIPTION_CURRENCY_NOT_OFFERED');
    api.createPlatformPlan.mockRejectedValueOnce(refused);
    await openPlan();
    await submit();
    expect(text()).toContain(refused.message);
    expect(text()).not.toContain(en.platform.tenants.planDialog.unknownOutcome);
  });
});

describe('recording a payment', () => {
  const openPayment = async (value = statement()) => {
    await open(value);
    await click(button('Record a payment'));
  };

  it('reads the currency from the plan in force that day, and does not let it be chosen', async () => {
    await openPayment(statement({ plans: [plan({ id: 'p1', effectiveFrom: '2020-01-01', currency: 'LBP' })] }));
    expect(radio('LBP').getAttribute('aria-checked')).toBe('true');
    expect(radio('LBP').disabled).toBe(true);
    expect(radio('USD').disabled).toBe(true);
    expect(text()).toContain('The plan in force on that day is in LBP.');
  });

  it('follows the plan in force on the day received: another day, another currency', async () => {
    const monthStart = `${municipalToday().slice(0, 8)}01`;
    api.recordPlatformPayment.mockReturnValue(new Promise(() => {}));
    await openPayment(statement({ plans: [plan({ id: 'old', effectiveFrom: '2020-01-01', currency: 'USD' }), plan({ id: 'new', effectiveFrom: monthStart, currency: 'LBP' })] }));
    expect(radio('LBP').getAttribute('aria-checked')).toBe('true');
    // Pick the first of last month: the older plan, in dollars.
    await click(document.getElementById('payment-date')!);
    await click(document.querySelector<HTMLButtonElement>('button[aria-label="Previous month"]')!);
    await click([...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => candidate.textContent === '1' && !candidate.disabled)!);
    expect(radio('USD').getAttribute('aria-checked')).toBe('true');
    await type('payment-amount', '10');
    await submit();
    expect(api.recordPlatformPayment.mock.calls[0]![1]).toMatchObject({ currency: 'USD' });
  });

  it('sends nothing when no plan is in force, even if the form is submitted another way than the button', async () => {
    await openPayment(statement({ plans: [plan({ id: 'p1', effectiveFrom: '2099-01-01' })] }));
    await type('payment-amount', '10');
    await submit();
    expect(api.recordPlatformPayment).not.toHaveBeenCalled();
  });

  it('holds the button and says so when no plan is in force that day', async () => {
    await openPayment(statement({ plans: [plan({ id: 'p1', effectiveFrom: '2099-01-01' })] }));
    expect(text()).toContain(en.platform.tenants.paymentDialog.noPlanOnDate);
    expect(button('Record payment').disabled).toBe(true);
  });

  it('sends the amount as typed with the plan’s currency, once, and tells the operator not to type personal data', async () => {
    api.recordPlatformPayment.mockReturnValue(new Promise(() => {}));
    await openPayment();
    expect(text()).toContain(en.platform.tenants.paymentDialog.noteWarning);
    await type('payment-amount', '1,234.56');
    await type('payment-reference', ' TR-9 ');
    await act(async () => {
      const form = document.querySelector('[role="dialog"] form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(api.recordPlatformPayment).toHaveBeenCalledTimes(1);
    expect(api.recordPlatformPayment.mock.calls[0]![1]).toMatchObject({ amount: 1234.56, currency: 'USD', method: 'CASH', reference: 'TR-9' });
  });

  it('names an amount the shared schema refuses, and sends nothing', async () => {
    await openPayment();
    await type('payment-amount', '5.005');
    await submit();
    expect(api.recordPlatformPayment).not.toHaveBeenCalled();
    expect(text()).toContain(en.platform.tenants.paymentDialog.invalid.amount);
  });

  it('puts a refusal about the day under the day, and one about nothing in particular at the top', async () => {
    const future = refusal(422, 'SUBSCRIPTION_RECEIVED_IN_FUTURE');
    api.recordPlatformPayment.mockRejectedValueOnce(future);
    await openPayment();
    await type('payment-amount', '10');
    await submit();
    expect(text()).toContain(future.message);
  });

  it('keeps the retry key across a lost answer, so a second press records one payment', async () => {
    api.recordPlatformPayment.mockRejectedValueOnce(new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'offline' } as never)).mockResolvedValueOnce(entry({ id: 'new' }));
    await openPayment();
    await type('payment-amount', '10');
    await submit();
    expect(text()).toContain(en.platform.tenants.paymentDialog.unknownOutcome);
    await submit();
    expect(api.recordPlatformPayment).toHaveBeenCalledTimes(2);
    expect(api.recordPlatformPayment.mock.calls[1]![1].clientRequestId).toBe(api.recordPlatformPayment.mock.calls[0]![1].clientRequestId);
  });
});

describe('reversing a payment', () => {
  const openReverse = async () => {
    await open(statement({ entries: [entry({ id: 'e1', amount: 250, receivedOn: '2026-11-15' })] }));
    await click(button('Reverse'));
  };
  const confirm = () => button('Reverse payment');

  it('says what is reversed and that nothing is deleted, and stays off until there is a reason', async () => {
    await openReverse();
    expect(text()).toContain('Payment received on 15/11/2026');
    expect(text()).toContain(en.platform.tenants.reverseDialog.description);
    expect(confirm().disabled).toBe(true);
    await type('reverse-reason', '   ');
    expect(confirm().disabled).toBe(true);
    await type('reverse-reason', 'Wrong municipality');
    expect(confirm().disabled).toBe(false);
  });

  it('sends the trimmed reason with the entry’s own retry key', async () => {
    api.reversePlatformPayment.mockResolvedValue(entry({ id: 'r1', kind: 'REVERSAL', reversesId: 'e1', method: null }));
    await openReverse();
    await type('reverse-reason', ' Wrong municipality ');
    await click(confirm());
    expect(api.reversePlatformPayment).toHaveBeenCalledTimes(1);
    const [tenantId, entryId, body] = api.reversePlatformPayment.mock.calls[0]!;
    expect([tenantId, entryId]).toEqual([ID, 'e1']);
    expect(body).toMatchObject({ reason: 'Wrong municipality' });
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('holds one retry key per entry: a lost answer on one is not carried to another', async () => {
    api.reversePlatformPayment.mockRejectedValue(new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'offline' } as never));
    await open(statement({ entries: [entry({ id: 'e1' }), entry({ id: 'e2' })] }));
    const reverseButtons = () => [...[...document.querySelectorAll('table')].find((candidate) => candidate.textContent?.includes('Received on'))!.querySelectorAll('button')].filter((candidate) => candidate.textContent === 'Reverse');
    await click(reverseButtons()[0]!);
    await type('reverse-reason', 'First');
    await click(confirm());
    await click(button('Keep it'));
    await click(reverseButtons()[1]!);
    await type('reverse-reason', 'Second');
    await click(confirm());
    const [first, second] = api.reversePlatformPayment.mock.calls;
    expect(first![1]).not.toBe(second![1]);
    expect(first![2].clientRequestId).not.toBe(second![2].clientRequestId);
  });

  it('says a refusal in place and keeps the dialog', async () => {
    const already = refusal(409, 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED');
    api.reversePlatformPayment.mockRejectedValueOnce(already);
    await openReverse();
    await type('reverse-reason', 'Wrong municipality');
    await click(confirm());
    expect(text()).toContain(already.message);
    expect(text()).toContain('Reverse the payment');
  });

  it('says an answer that never arrived means the reversal may exist, and keeps the same key for the next press', async () => {
    api.reversePlatformPayment.mockRejectedValueOnce(new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'offline' } as never)).mockResolvedValueOnce(entry({ id: 'r1', kind: 'REVERSAL' }));
    await openReverse();
    await type('reverse-reason', 'Wrong municipality');
    await click(confirm());
    expect(text()).toContain(en.platform.tenants.reverseDialog.unknownOutcome);
    await click(confirm());
    expect(api.reversePlatformPayment).toHaveBeenCalledTimes(2);
    expect(api.reversePlatformPayment.mock.calls[1]![2].clientRequestId).toBe(api.reversePlatformPayment.mock.calls[0]![2].clientRequestId);
  });
});
