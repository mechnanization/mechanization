// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiRequestError,
  getCitizenProfile,
  getMunicipalitySettings,
  getPaymentById,
  getStaff,
  getTenantConfig,
  settlePayment,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import SettlePaymentPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/payments/[paymentId]/settle/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-11 (cleanup sprint, 2026-12-01), part 3: the net under «تسجيل دفعة», written against the page before its reads
  left their effect and its form and summary moved out. A money screen: what it pins first is the retry key
  `settle:<paymentId>` and the success state (frontend CLAUDE.md, Writes) —

  - one payment per double press, with the body the server binds the key to (method, amount, reference, collector,
    payer, `expected`);
  - the key kept across a lost answer, so the retry sends the same one, and the bill not re-read;
  - a refusal that says the key's payment exists (`PAYMENT_IDEMPOTENCY_KEY_REUSED`) spends it, names the earlier
    receipt and re-reads the bill, the next press under a new key; `PAYMENT_FIGURES_CHANGED` keeps it and re-reads;
  - a re-read that fails holds the button (`billStale`) until a retry of the read answers;
  - after a 2xx the form stays locked, the receipt is built from the citizen's file, and a failed file read is said
    under the receipt's number with a retry of the read alone — never of the payment;

  and what a reader sees: the bill's details and remaining balance, the methods, the seeded amount, a too-large
  amount, a missing bill, a cancelled one, the collector's own form, a shared unit bill's payer. In Arabic and English.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn(), back: () => {}, prefetch: () => {} },
  role: 'SUPER_ADMIN',
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/fees/payments/p1/settle',
  useSearchParams: () => new URLSearchParams(),
}));
// One session object per role, stable across renders as the real hook's state is: the page's reads depend on it.
const sessions = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => {
    if (!sessions.has(nav.role)) {
      sessions.set(nav.role, { token: 'tok', user: { id: nav.role === 'COLLECTOR' ? 'col-1' : 'me', role: nav.role, name: 'Rima' } });
    }
    return sessions.get(nav.role);
  },
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getPaymentById: vi.fn(),
  getStaff: vi.fn(),
  getTenantConfig: vi.fn(),
  getMunicipalitySettings: vi.fn(),
  getCitizenProfile: vi.fn(),
  settlePayment: vi.fn(),
}));
const receipt = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
vi.mock('@/components/admin/payment-receipt', async () => {
  const { createElement: h } = await import('react');
  return {
    PaymentReceipt: (props: Record<string, unknown> & { open: boolean }) => {
      receipt.last = props;
      return props.open ? h('div', { 'data-receipt': true }) : null;
    },
  };
});

const BILL = {
  id: 'p1',
  citizenId: 'c1',
  citizenName: 'Ali Nour',
  citizenReference: 'REF-1',
  citizenPhone: null,
  title: 'Waste fee',
  amount: 1_500_000,
  paidAmount: 0,
  remaining: 1_500_000,
  currency: 'LBP',
  dueDate: '2026-12-31',
  paymentStatus: 'UNPAID',
  paymentMethod: null,
  invoiceNumber: 'INV-2612-0001',
  whishTransactionRef: null,
  paidAt: null,
  frequency: 'ANNUALLY',
  assessment: null,
  arrears: null,
  sharedUnit: null,
  sharedDebtors: [],
  cancellationReason: null,
  writeOff: null,
};
const RESULT = {
  paidAmount: 1_500_000,
  remaining: 0,
  paymentStatus: 'PAID',
  receiptNumber: 'RCP-2612-0007',
  occurredAt: '2026-12-01T09:00:00.000Z',
  received: 1_500_000,
  changeGiven: 0,
  replayed: false,
};
const STAFF = [
  { id: 'col-1', fullName: 'Samir Collector', role: 'COLLECTOR', isActive: true },
  { id: 'v-1', fullName: 'Vera Viewer', role: 'VIEWER', isActive: true },
  { id: 'old', fullName: 'Old Collector', role: 'COLLECTOR', isActive: false },
];
const PROFILE = { id: 'c1', fullName: 'Ali Nour', payments: [{ ...BILL, paidAmount: 1_500_000, remaining: 0, paymentStatus: 'PAID' }] };

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(locale: 'ar' | 'en', paymentId = 'p1'): Promise<void> {
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a', paymentId } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(
            ToastProvider,
            null,
            createElement(TooltipProvider, null, createElement(SettlePaymentPage, { params: params as never })),
          ),
        ),
      }),
    );
  });
  await settle();
}

const text = () => document.body.textContent ?? '';
const submitButton = (locale: 'ar' | 'en') =>
  [...document.body.querySelectorAll('button')].find(
    (node) => node.textContent?.trim() === (locale === 'en' ? en : ar).counterPayment.submit,
  ) as HTMLButtonElement;
async function press(node: Element | null | undefined): Promise<void> {
  expect(node).toBeTruthy();
  await act(async () => (node as HTMLElement).click());
  await settle();
}
async function type(id: string, value: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const refusal = (status: number, code: string, params: Record<string, unknown> = {}) =>
  new ApiRequestError(status, { code, message: code, params } as never);
const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);
const keyOf = (call: number) => vi.mocked(settlePayment).mock.calls[call][3]!.clientRequestId;

beforeEach(async () => {
  nav.role = 'SUPER_ADMIN';
  nav.router.push.mockReset();
  nav.router.replace.mockReset();
  receipt.last = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // The held key is module state that outlives a mount: each test starts from a spent one.
  const { spendKey } = await import('@/lib/request-id');
  spendKey('t', 'settle:p1');
  vi.mocked(getPaymentById).mockReset().mockResolvedValue(BILL as never);
  vi.mocked(getStaff).mockReset().mockResolvedValue({ items: STAFF } as never);
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue({ name: 'Bazourieh', nameAr: 'البازورية' } as never);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue({ governorate: 'الجنوب', councilDecisionRef: 'D-12' } as never);
  vi.mocked(getCitizenProfile).mockReset().mockResolvedValue(PROFILE as never);
  vi.mocked(settlePayment).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('«تسجيل دفعة», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the bill, the methods, the seeded amount and a cash payment to its receipt, in %s', async (locale) => {
    const t = (locale === 'en' ? en : ar).counterPayment;
    vi.mocked(settlePayment).mockResolvedValue(RESULT as never);
    await mount(locale);
    expect(getPaymentById).toHaveBeenCalledWith('t', 'tok', 'p1');
    for (const phrase of [t.title, t.method, t.amount, t.details, t.citizen, 'Ali Nour', t.charge, 'Waste fee', t.total, t.remainingDue, t.submit]) {
      expect(text(), phrase).toContain(phrase);
    }
    expect((document.getElementById('settle-amount') as HTMLInputElement).value).toBe('1,500,000');
    expect(text()).toContain(t.fullBalance.split('{')[0].trim());
    expect(getStaff).toHaveBeenCalledWith('t', 'tok');

    await press(submitButton(locale));
    expect(settlePayment).toHaveBeenCalledTimes(1);
    const [, , id, sent] = vi.mocked(settlePayment).mock.calls[0];
    const body = sent!;
    expect(id).toBe('p1');
    expect(body).toMatchObject({ method: 'CASH', amount: 1_500_000, expected: { credit: 1_500_000, change: 0 } });
    expect(body.whishTransactionRef).toBeUndefined();
    expect(body.collectedById).toBeUndefined();
    expect(body.paidByCitizenId).toBeUndefined();
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(text()).toContain(t.recordedTitle.replace('{number}', 'RCP-2612-0007'));
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c1');
    expect(document.body.querySelector('[data-receipt]')).not.toBeNull();
    expect(receipt.last).toMatchObject({
      municipalityName: locale === 'en' ? 'Bazourieh' : 'البازورية',
      governorate: 'الجنوب',
      councilDecisionRef: 'D-12',
      locale,
      recorded: { receiptNumber: 'RCP-2612-0007', received: 1_500_000, remaining: 0, method: 'CASH' },
    });
    // Locked for good: the button stays off and nothing presses again.
    expect(submitButton(locale).disabled).toBe(true);
  });

  it('one payment per double press', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(settlePayment).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('ar');
    const button = submitButton('ar');
    await act(async () => {
      button.click();
      button.click();
    });
    expect(settlePayment).toHaveBeenCalledTimes(1);
    await act(async () => answer(RESULT));
    await settle();
  });

  it('a lost answer keeps the key: the retry sends the same one, and the bill is not read again', async () => {
    vi.mocked(settlePayment).mockRejectedValueOnce(offline()).mockResolvedValueOnce({ ...RESULT, replayed: true } as never);
    await mount('en');
    await press(submitButton('en'));
    expect(getPaymentById).toHaveBeenCalledTimes(1);
    expect(submitButton('en').disabled).toBe(false);
    await press(submitButton('en'));
    expect(keyOf(1)).toBe(keyOf(0));
    // Answered from the first press, and said as such.
    expect(text()).toContain(en.counterPayment.replayedTitle.replace('{number}', 'RCP-2612-0007'));
  });

  it('a refusal that says the key’s payment exists spends it, names the receipt, and re-reads the bill', async () => {
    vi.mocked(settlePayment)
      .mockRejectedValueOnce(refusal(409, 'PAYMENT_IDEMPOTENCY_KEY_REUSED', { receiptNumber: 'RCP-2612-0003' }))
      .mockResolvedValueOnce(RESULT as never);
    vi.mocked(getPaymentById)
      .mockResolvedValueOnce(BILL as never)
      .mockResolvedValueOnce({ ...BILL, paidAmount: 500_000, remaining: 1_000_000 } as never);
    await mount('en');
    await press(submitButton('en'));
    expect(text()).toContain(en.counterPayment.earlierRecorded.replace('{number}', 'RCP-2612-0003'));
    expect(getPaymentById).toHaveBeenCalledTimes(2);
    // The typed amount stands, judged against the bill as it now is: more than is left.
    expect((document.getElementById('settle-amount') as HTMLInputElement).value).toBe('1,500,000');
    expect(submitButton('en').disabled).toBe(true);
    await type('settle-amount', '1000000');
    await press(submitButton('en'));
    expect(keyOf(1)).not.toBe(keyOf(0));
  });

  it('a changed balance keeps the key and re-reads the bill first', async () => {
    vi.mocked(settlePayment).mockRejectedValueOnce(refusal(409, 'PAYMENT_FIGURES_CHANGED')).mockResolvedValueOnce(RESULT as never);
    await mount('en');
    await press(submitButton('en'));
    expect(getPaymentById).toHaveBeenCalledTimes(2);
    await press(submitButton('en'));
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it('a re-read that fails holds the button until a retry of the read answers', async () => {
    vi.mocked(settlePayment).mockRejectedValueOnce(refusal(409, 'PAYMENT_IDEMPOTENCY_KEY_REUSED', { receiptNumber: 'RCP-1' }));
    vi.mocked(getPaymentById).mockResolvedValueOnce(BILL as never).mockRejectedValueOnce(offline()).mockResolvedValueOnce(BILL as never);
    await mount('en');
    await press(submitButton('en'));
    expect(text()).toContain(en.counterPayment.billStale);
    expect(submitButton('en').disabled).toBe(true);
    const retry = [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim() === en.common.retry);
    await press(retry);
    expect(getPaymentById).toHaveBeenCalledTimes(3);
    expect(text()).not.toContain(en.counterPayment.billStale);
    expect(submitButton('en').disabled).toBe(false);
  });

  it('a receipt that cannot be read is said under its number, and only the read is offered again', async () => {
    vi.mocked(settlePayment).mockResolvedValue(RESULT as never);
    vi.mocked(getCitizenProfile).mockRejectedValueOnce(offline()).mockResolvedValueOnce(PROFILE as never);
    await mount('en');
    await press(submitButton('en'));
    expect(text()).toContain(en.counterPayment.receiptFailedTitle.replace('{number}', 'RCP-2612-0007'));
    const again = [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim() === en.counterPayment.retryReceipt);
    await press(again);
    expect(getCitizenProfile).toHaveBeenCalledTimes(2);
    expect(settlePayment).toHaveBeenCalledTimes(1);
    expect(document.body.querySelector('[data-receipt]')).not.toBeNull();
  });

  it.each(['ar', 'en'] as const)('a missing bill, a cancelled one and too large an amount, in %s', async (locale) => {
    const t = (locale === 'en' ? en : ar).counterPayment;
    vi.mocked(getPaymentById).mockRejectedValueOnce(refusal(404, 'PAYMENT_NOT_FOUND'));
    await mount(locale);
    expect(text()).toContain(t.notFound);
    act(() => root.unmount());
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    vi.mocked(getPaymentById).mockResolvedValue({ ...BILL, paymentStatus: 'CANCELLED', cancellationReason: 'Issued twice' } as never);
    await mount(locale);
    expect(text()).toContain(t.cancelBill.cancelledTitle);
    expect(text()).toContain('Issued twice');
    act(() => root.unmount());
    root = createRoot(container);
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    vi.mocked(getPaymentById).mockResolvedValue(BILL as never);
    await mount(locale);
    await type('settle-amount', '2000000');
    expect(text()).toContain(t.tooMuch.split('(')[0].trim());
    expect(submitButton(locale).disabled).toBe(true);
  });

  it.each(['ar', 'en'] as const)('a collector records in his own name, with no staff list read, in %s', async (locale) => {
    const t = (locale === 'en' ? en : ar).counterPayment;
    nav.role = 'COLLECTOR';
    vi.mocked(settlePayment).mockResolvedValue(RESULT as never);
    await mount(locale);
    expect(getStaff).not.toHaveBeenCalled();
    expect(text()).toContain(t.selfCollector);
    expect(document.querySelector('input[value="CASH"]')).toBeNull();
    await press(submitButton(locale));
    expect(vi.mocked(settlePayment).mock.calls[0][3]).toMatchObject({ method: 'COLLECTOR', collectedById: 'col-1' });
  });

  it('a shared unit bill is paid by its responsible owner unless another is chosen, and named on the wire', async () => {
    vi.mocked(getPaymentById).mockResolvedValue({
      ...BILL,
      citizenId: null,
      citizenName: null,
      sharedUnit: { buildingCode: 'B-12', unitCode: 'U-3', debtorCount: 2 },
      sharedDebtors: [
        { citizenId: 'c7', fullName: 'Nadia Owner', responsible: true },
        { citizenId: 'c8', fullName: 'Karim Tenant', responsible: false },
      ],
    } as never);
    vi.mocked(settlePayment).mockResolvedValue(RESULT as never);
    await mount('en');
    await press(submitButton('en'));
    expect(vi.mocked(settlePayment).mock.calls[0][3]).toMatchObject({ paidByCitizenId: 'c7' });
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c7');
  });
});

describe('«تسجيل دفعة»’s contract (PAGE-11)', () => {
  const ARABIC = /[؀-ۿ]/;

  it('says nothing in Arabic on /en/', async () => {
    vi.mocked(getMunicipalitySettings).mockResolvedValue({ councilDecisionRef: 'D-12' } as never);
    await mount('en');
    expect(text()).not.toMatch(ARABIC);
    const named = [...document.body.querySelectorAll('[aria-label], [placeholder]')].flatMap((node) =>
      ['aria-label', 'placeholder'].map((name) => node.getAttribute(name) ?? ''),
    );
    expect(named.join(' ')).not.toMatch(ARABIC);
  });

  it('a recorded payment marks the register, its figures and the transactions log stale', async () => {
    for (const key of ['fees-payments', 'fees-context', 'transactions']) client.setQueryData([key, 't', 'cached'], { items: [] });
    vi.mocked(settlePayment).mockResolvedValue(RESULT as never);
    await mount('en');
    await press(submitButton('en'));
    for (const key of ['fees-payments', 'fees-context', 'transactions']) {
      expect(client.getQueryState([key, 't', 'cached'])?.isInvalidated, key).toBe(true);
    }
  });

  it('the register’s invalidation reaches the bill, and a re-read never rewrites what was typed', async () => {
    await mount('en');
    await type('settle-amount', '400000');
    vi.mocked(getPaymentById).mockResolvedValue({ ...BILL, paidAmount: 500_000, remaining: 1_000_000 } as never);
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['fees-payments', 't'] });
    });
    await settle();
    expect(getPaymentById).toHaveBeenCalledTimes(2);
    expect((document.getElementById('settle-amount') as HTMLInputElement).value).toBe('400,000');
    // The bill as it now stands: its new balance on the page (1,500,000 before), the typed sum judged against it.
    expect(text()).toContain(en.counterPayment.remainingBadge.replace('{amount}', '1,000,000 LBP'));
    expect(text()).toContain('600,000');
    expect(submitButton('en').disabled).toBe(false);
  });

  it('a background re-read that fails keeps the form, says so, and leaves the press to the bill as read', async () => {
    await mount('en');
    vi.mocked(getPaymentById).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['fees-payments', 't', 'bill', 'p1'] });
    });
    await settle();
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain(en.counterPayment.loadError);
    expect(text()).not.toContain(en.counterPayment.billStale);
    expect(submitButton('en').disabled).toBe(false);
  });
});
