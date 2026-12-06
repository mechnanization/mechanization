// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getLabels } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  chargeCitizen,
  getAllPayments,
  getCitizenProfile,
  getFeeFilterOptions,
  getFeeSummary,
  getMunicipalitySettings,
  getTenantConfig,
  reviewPayment,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import FeesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-11 (cleanup sprint, 2026-12-01), part 1: the net under «الرسوم والجباية», written against the page before its
  words, columns and writes moved. It mounts the real page in both languages and pins the register's heading, its
  columns, the status tabs, every row action a bill can carry (confirm or reject a declared transfer, record a payment,
  the receipt, a shared bill's receipts), the table's own words, and what three writes send and say: a decision on a
  transfer, a direct charge with its retry key, and a reprinted receipt. The header's menu, the charge and review
  dialogs, the receipt, the bill-type filter and the bulk bar are stood in for; they have their own tests.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => ({
  router: { push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} },
  search: new URLSearchParams(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/fees',
  useSearchParams: () => nav.search,
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } }),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getAllPayments: vi.fn(),
  getFeeFilterOptions: vi.fn(),
  getFeeSummary: vi.fn(),
  getMunicipalitySettings: vi.fn(),
  getTenantConfig: vi.fn(),
  getCitizenProfile: vi.fn(),
  chargeCitizen: vi.fn(),
  reviewPayment: vi.fn(),
}));
vi.mock('@/components/admin/fees/fees-header-actions', async () => {
  const { createElement: h } = await import('react');
  return {
    FeesHeaderActions: ({ onDirectCharge }: { onDirectCharge: () => void }) =>
      h('button', { type: 'button', 'data-direct-charge': true, onClick: onDirectCharge }),
  };
});
vi.mock('@/components/admin/charge-citizen-dialog', async () => {
  const { createElement: h } = await import('react');
  return {
    ChargeCitizenDialog: ({ open, onSubmit }: { open: boolean; onSubmit: (values: unknown) => void }) =>
      open
        ? h('button', {
            type: 'button',
            'data-charge': true,
            onClick: () => onSubmit({ citizenId: 'c1', title: 'رسم نفايات', amount: '1,500,000', dueDate: '2026-12-31' }),
          })
        : null,
  };
});
vi.mock('@/components/admin/fees/payment-review-dialog', async () => {
  const { createElement: h } = await import('react');
  return {
    PaymentReviewDialog: ({
      review,
      onConfirm,
    }: {
      review: { payment: { id: string }; confirmed: boolean } | null;
      onConfirm: (id: string, confirmed: boolean) => Promise<void>;
    }) =>
      review
        ? h('button', {
            type: 'button',
            'data-decide': review.confirmed ? 'confirm' : 'reject',
            onClick: () => void onConfirm(review.payment.id, review.confirmed).catch(() => {}),
          })
        : null,
  };
});
vi.mock('@/components/admin/payment-receipt', async () => {
  const { createElement: h } = await import('react');
  return {
    PaymentReceipt: ({ open, payment }: { open: boolean; payment: { id: string } | null }) =>
      open ? h('div', { 'data-receipt': payment?.id }) : null,
  };
});
vi.mock('@/components/admin/bill-type-select', () => ({ BillTypeFilter: () => null }));
vi.mock('@/components/admin/bulk-settle/bulk-settle-bar', () => ({ BulkSettleBar: () => null }));

const BILL = {
  citizenReference: 'REF-1',
  citizenPhone: '70 123 456',
  assessment: null,
  frequency: 'ANNUALLY',
  dueDate: '2026-12-31',
  currency: 'LBP',
  invoiceNumber: null,
  arrears: null,
  sharedUnit: null,
  lastPaidByCitizenId: null,
};
const ROWS = [
  { ...BILL, id: 'p-unpaid', citizenId: 'c1', citizenName: 'Ali Nour', title: 'Waste fee', amount: 1_500_000, paidAmount: 0, remaining: 1_500_000, paymentStatus: 'UNPAID' },
  { ...BILL, id: 'p-review', citizenId: 'c2', citizenName: 'Huda Saleh', title: 'Sign fee', amount: 900_000, paidAmount: 0, remaining: 900_000, paymentStatus: 'PENDING_REVIEW' },
  { ...BILL, id: 'p-paid', citizenId: 'c3', citizenName: 'Omar Haddad', title: 'Waste fee', amount: 1_500_000, paidAmount: 1_500_000, remaining: 0, paymentStatus: 'PAID' },
  {
    ...BILL, id: 'p-shared', citizenId: null, citizenName: null, title: 'Unit fee', amount: 2_000_000, paidAmount: 500_000, remaining: 1_500_000,
    paymentStatus: 'UNPAID', sharedUnit: { buildingCode: 'B-12', unitCode: 'U-3', debtorCount: 2 }, lastPaidByCitizenId: 'c4',
  },
];
const SUMMARY = { paidTotal: 1_500_000, paidCount: 1, unpaidTotal: 3_900_000, unpaidCount: 3, pendingReviewCount: 1, penaltyOwedTotal: 80_000, penaltyOwedCount: 2 };

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(locale: 'ar' | 'en'): Promise<QueryClient> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a' } });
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
            createElement(TooltipProvider, null, createElement(FeesPage, { params: params as never })),
          ),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const named = () =>
  [...document.body.querySelectorAll('[aria-label], [placeholder]')].flatMap((node) =>
    ['aria-label', 'placeholder'].map((name) => node.getAttribute(name) ?? ''),
  );
const buttonNamed = (name: string) =>
  [...document.body.querySelectorAll('button, a')].filter((node) => node.textContent?.trim() === name);
async function click(node: Element | null | undefined): Promise<void> {
  expect(node).toBeTruthy();
  await act(async () => (node as HTMLElement).click());
  await settle();
}

beforeEach(() => {
  nav.search = new URLSearchParams();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  vi.mocked(getAllPayments).mockReset().mockResolvedValue({ items: ROWS, total: ROWS.length } as never);
  vi.mocked(getFeeFilterOptions).mockReset().mockResolvedValue({ titles: ['Waste fee', 'Sign fee'], statuses: ['UNPAID', 'PENDING_REVIEW', 'PAID'], methods: [] } as never);
  vi.mocked(getFeeSummary).mockReset().mockResolvedValue(SUMMARY as never);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue({ governorate: 'الجنوب', contactPhone: '07 1' } as never);
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue({ name: 'Bazourieh', nameAr: 'البازورية' } as never);
  vi.mocked(getCitizenProfile).mockReset();
  vi.mocked(chargeCitizen).mockReset();
  vi.mocked(reviewPayment).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const WORDS = {
  ar: {
    page: [
      'سجل الرسوم والمطالبات', 'المواطن', 'الرسم / المطالبة', 'تاريخ الاستحقاق', 'قيمة الرسم', 'المسدد', 'الرصيد المستحق',
      'الحالة', 'الإجراءات', 'الكل', 'Ali Nour', 'Waste fee', 'REF-1', '4 مطالبة', 'منها غرامات تأخير',
    ],
    named: ['تصفية حسب الحالة', 'بحث في الرسوم والمطالبات', 'ابحث باسم المواطن أو الرسم أو الرقم المرجعي…'],
    confirm: 'تأكيد',
    reject: 'رفض',
    settle: 'تسجيل دفعة',
    receipt: 'وصل القبض',
  },
  en: {
    page: [
      'Fees & Billing Register', 'Citizen', 'Fee / Demand', 'Due Date', 'Fee Amount', 'Paid', 'Balance Due', 'Status',
      'Actions', 'All', 'Ali Nour', 'Waste fee', 'REF-1', '4 demands', 'Of which late penalties',
    ],
    named: ['Filter by status', 'Search fees and demands', 'Search by citizen name, fee title, or reference code…'],
    confirm: 'Confirm',
    reject: 'Reject',
    settle: 'Record Payment',
    receipt: 'Receipt',
  },
} as const;

describe('«الرسوم والجباية», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the register: heading, columns, tabs, rows and their actions, in %s', async (locale) => {
    const words = WORDS[locale];
    const messages = locale === 'en' ? en : ar;
    await mount(locale);
    for (const phrase of words.page) expect(text(), phrase).toContain(phrase);
    for (const phrase of words.named) expect(named(), phrase).toContain(phrase);
    // The tabs: «الكل», then each status the register holds, in the collection story's order.
    const statusNames = getLabels(locale).paymentStatus;
    for (const status of ['UNPAID', 'PENDING_REVIEW', 'PAID'] as const) {
      expect(buttonNamed(statusNames[status]).length, status).toBeGreaterThan(0);
    }
    // `DataTable` draws the table and the phone cards both, so each action is there once per layout.
    const layouts = buttonNamed(words.confirm).length;
    expect(layouts).toBeGreaterThan(0);
    expect(buttonNamed(words.reject)).toHaveLength(layouts);
    expect(buttonNamed(words.receipt)).toHaveLength(layouts);
    // The unpaid bill and the shared unit bill take a payment; the one under review and the paid one do not.
    const settleLinks = buttonNamed(words.settle) as HTMLAnchorElement[];
    expect([...new Set(settleLinks.map((link) => link.getAttribute('href')))]).toEqual([
      '/t/' + locale + '/a/fees/payments/p-unpaid/settle',
      '/t/' + locale + '/a/fees/payments/p-shared/settle',
    ]);
    expect(settleLinks).toHaveLength(2 * layouts);
    const shared = buttonNamed(messages.common.sharedBillReceipts)[0] as HTMLAnchorElement;
    expect(shared.getAttribute('href')).toBe('/t/' + locale + '/a/citizens/c4/payments/p-shared');
    expect(text()).toContain(
      messages.common.sharedUnitBill.replace('{building}', 'B-12').replace('{unit}', 'U-3').split('{')[0].trim(),
    );
    expect(getAllPayments).toHaveBeenCalledWith('t', 'tok', { status: undefined, feeTitle: undefined, search: undefined, limit: 10, offset: 0 }, expect.anything());
  });

  it.each(['ar', 'en'] as const)('a decision on a declared transfer, in %s', async (locale) => {
    const words = WORDS[locale];
    const messages = locale === 'en' ? en : ar;
    vi.mocked(reviewPayment).mockResolvedValue(undefined as never);
    await mount(locale);
    await click(buttonNamed(words.confirm)[0]);
    await click(document.body.querySelector('[data-decide="confirm"]'));
    expect(reviewPayment).toHaveBeenCalledWith('t', 'tok', 'p-review', { confirmed: true });
    expect(text()).toContain(messages.fees.register.review.confirmed);
    // The register is read again after the decision.
    expect(vi.mocked(getAllPayments).mock.calls.length).toBeGreaterThan(1);
  });

  it.each(['ar', 'en'] as const)('a direct charge carries its held key, in %s', async (locale) => {
    const messages = locale === 'en' ? en : ar;
    vi.mocked(chargeCitizen).mockResolvedValue({ replayed: false, invoiceNumber: 'INV-1' } as never);
    await mount(locale);
    await click(document.body.querySelector('[data-direct-charge]'));
    await click(document.body.querySelector('[data-charge]'));
    expect(chargeCitizen).toHaveBeenCalledTimes(1);
    const body = vi.mocked(chargeCitizen).mock.calls[0][2];
    expect(body).toMatchObject({ citizenId: 'c1', title: 'رسم نفايات', amount: 1_500_000, dueDate: '2026-12-31' });
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(text()).toContain(messages.fees.charge.done);
  });

  it.each(['ar', 'en'] as const)('a receipt is rebuilt from the citizen’s file, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(getCitizenProfile).mockResolvedValue({ id: 'c3', payments: [{ id: 'p-paid' }] } as never);
    await mount(locale);
    await click(buttonNamed(words.receipt)[0]);
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c3');
    expect(document.body.querySelector('[data-receipt="p-paid"]')).not.toBeNull();
  });
});

describe('«الرسوم والجباية»’s contract (PAGE-11)', () => {
  const ARABIC = /[؀-ۿ]/;
  const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);

  it('says nothing in Arabic on /en/', async () => {
    await mount('en');
    expect(text()).not.toMatch(ARABIC);
    expect(named().join(' ')).not.toMatch(ARABIC);
  });

  it.each([
    ['ar', ar.fees.register.loadFailed],
    ['en', en.fees.register.loadFailed],
  ] as const)('a failed re-read keeps the rows and says so in the page’s language (%s)', async (locale, failed) => {
    const client = await mount(locale);
    vi.mocked(getAllPayments).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['fees-payments', 't'] });
    });
    await settle();
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain(failed);
  });

  it('a failed first read is the table’s, with no rows', async () => {
    vi.mocked(getAllPayments).mockRejectedValue(offline());
    await mount('en');
    expect(text()).not.toContain('Ali Nour');
    expect(text()).toContain(en.fees.register.table.loadError);
  });

  it('two presses of the charge make one bill', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(chargeCitizen).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('ar');
    await click(document.body.querySelector('[data-direct-charge]'));
    const press = document.body.querySelector('[data-charge]') as HTMLButtonElement;
    await act(async () => {
      press.click();
      press.click();
    });
    expect(chargeCitizen).toHaveBeenCalledTimes(1);
    await act(async () => answer({ replayed: false, invoiceNumber: 'INV-1' }));
    await settle();
  });

  it('the charge’s key outlives a lost answer, and is spent once the bill exists', async () => {
    vi.mocked(chargeCitizen)
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ replayed: true, invoiceNumber: 'INV-7' } as never)
      .mockResolvedValueOnce({ replayed: false, invoiceNumber: 'INV-8' } as never);
    await mount('en');
    await click(document.body.querySelector('[data-direct-charge]'));
    await click(document.body.querySelector('[data-charge]'));
    await click(document.body.querySelector('[data-charge]'));
    const [first, retry] = vi.mocked(chargeCitizen).mock.calls.map((call) => call[2].clientRequestId);
    expect(retry).toBe(first);
    // A replay is said as one: nothing new was billed.
    expect(text()).toContain(en.fees.charge.replayed.replace('{number}', 'INV-7'));

    await click(document.body.querySelector('[data-direct-charge]'));
    await click(document.body.querySelector('[data-charge]'));
    expect(vi.mocked(chargeCitizen).mock.calls[2][2].clientRequestId).not.toBe(first);
  });
});
