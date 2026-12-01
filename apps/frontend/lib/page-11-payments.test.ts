// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getLabels } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  getAllPayments,
  getCitizenProfile,
  getFeeFilterOptions,
  getMunicipalitySettings,
  getTenantConfig,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import PaymentsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/payments/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-11 (cleanup sprint, 2026-12-01), part 2: the net under «سجل العمليات», written against the page before its
  columns moved. It mounts the real page in both languages and pins the four figures, the method tabs, the columns and
  what each cell says for a cash payment, a claimed transfer, a part-payment held by a collector and a shared unit bill,
  the table's own words, the read it asks for, and the two ways a receipt is reached: rebuilt from a citizen's file, or
  a shared bill's receipts page. The receipt dialog is stood in for, and says which props it was given.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: () => {}, back: () => {}, prefetch: () => {} },
  search: new URLSearchParams(),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/payments',
  useSearchParams: () => nav.search,
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } }),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getAllPayments: vi.fn(),
  getFeeFilterOptions: vi.fn(),
  getMunicipalitySettings: vi.fn(),
  getTenantConfig: vi.fn(),
  getCitizenProfile: vi.fn(),
}));
const receiptProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
vi.mock('@/components/admin/payment-receipt', async () => {
  const { createElement: h } = await import('react');
  return {
    PaymentReceipt: (props: Record<string, unknown> & { open: boolean; payment: { id: string } | null }) => {
      receiptProps.last = props;
      return props.open ? h('div', { 'data-receipt': props.payment?.id }) : null;
    },
  };
});

const ROW = {
  citizenPhone: null,
  assessment: null,
  frequency: null,
  dueDate: '2026-12-31',
  currency: 'LBP',
  invoiceNumber: null,
  arrears: null,
  sharedUnit: null,
  lastPaidByCitizenId: null,
  whishTransactionRef: null,
  collectedByName: null,
  updatedAt: '2026-11-30T10:00:00.000Z',
};
const ROWS = [
  {
    ...ROW, id: '11111111-1111-1111-1111-aaaaaaaaaaaa', citizenId: 'c1', citizenName: 'Ali Nour', citizenReference: 'REF-1', title: 'Waste fee',
    amount: 1_500_000, paidAmount: 1_500_000, remaining: 0, paymentStatus: 'PAID', paymentMethod: 'CASH', paidAt: '2026-11-30T09:00:00.000Z',
  },
  {
    ...ROW, id: '22222222-2222-2222-2222-bbbbbbbbbbbb', citizenId: 'c2', citizenName: 'Huda Saleh', citizenReference: 'REF-2', title: 'Sign fee',
    amount: 900_000, paidAmount: 0, remaining: 900_000, paymentStatus: 'PENDING_REVIEW', paymentMethod: 'WHISH_MONEY', paidAt: null,
    whishTransactionRef: 'WH-778',
  },
  {
    ...ROW, id: '33333333-3333-3333-3333-cccccccccccc', citizenId: 'c3', citizenName: 'Omar Haddad', citizenReference: 'REF-3', title: 'Waste fee',
    amount: 1_500_000, paidAmount: 500_000, remaining: 1_000_000, paymentStatus: 'UNPAID', paymentMethod: 'COLLECTOR', paidAt: null,
    collectedByName: 'Samir Collector',
  },
  {
    ...ROW, id: '44444444-4444-4444-4444-dddddddddddd', citizenId: null, citizenName: null, citizenReference: null, title: 'Unit fee',
    amount: 2_000_000, paidAmount: 2_000_000, remaining: 0, paymentStatus: 'PAID', paymentMethod: 'CASH', paidAt: '2026-11-29T09:00:00.000Z',
    sharedUnit: { buildingCode: 'B-12', unitCode: 'U-3', debtorCount: 2 }, lastPaidByCitizenId: 'c4',
  },
];
const TOTALS = { collected: 4_000_000, cash: 2, whish: 0, collector: 1, awaiting: 1 };
const SETTINGS = { governorate: 'الجنوب', district: 'صور', contactPhone: '07 1', whatsappNumber: '70 1', councilDecisionRef: 'Decision 12' };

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
            createElement(TooltipProvider, null, createElement(PaymentsPage, { params: params as never })),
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
const buttonsNamed = (name: string) =>
  [...document.body.querySelectorAll('button')].filter((node) => node.textContent?.trim() === name);
async function click(node: Element | null | undefined): Promise<void> {
  expect(node).toBeTruthy();
  await act(async () => (node as HTMLElement).click());
  await settle();
}

beforeEach(() => {
  nav.search = new URLSearchParams();
  nav.router.push.mockReset();
  receiptProps.last = null;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  vi.mocked(getAllPayments).mockReset().mockResolvedValue({ items: ROWS, total: ROWS.length, totals: TOTALS } as never);
  vi.mocked(getFeeFilterOptions).mockReset().mockResolvedValue({ titles: [], statuses: [], methods: ['CASH', 'WHISH_MONEY', 'COLLECTOR'] } as never);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue(SETTINGS as never);
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue({ name: 'Bazourieh', nameAr: 'البازورية' } as never);
  vi.mocked(getCitizenProfile).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('«سجل العمليات», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the figures, the tabs, the columns and each kind of row, in %s', async (locale) => {
    const t = (locale === 'en' ? en : ar).payments;
    const labels = getLabels(locale);
    await mount(locale);
    for (const phrase of [
      t.cardTitle, t.tileCount, t.tileCollected, t.tileByMethod, t.tileByMethodHint, t.tileAwaiting, '2 / 0 / 1',
      t.methodAll, t.methodCash, t.methodWhish, t.methodCollector,
      t.colReference, t.colPayer, t.colAmount, t.colMethod, t.colReceipt, t.colStamp,
      'Ali Nour', 'REF-1', 'aaaaaaaaaaaa', labels.paymentMethod.CASH, labels.paymentMethod.WHISH_MONEY, labels.paymentMethod.COLLECTOR,
      t.claimedAmount, 'WH-778', t.heldBy.replace('{name}', 'Samir Collector'), t.awaitingConfirmation, t.partial.split('{')[0].trim(),
      t.totalRows.replace('{count}', '4'),
    ]) {
      expect(text(), phrase).toContain(phrase);
    }
    for (const phrase of [t.filterAria, t.searchAria, t.searchPlaceholder, t.copyAria]) expect(named(), phrase).toContain(phrase);
    // Three rows have money in hand and can issue a receipt; the claimed transfer cannot.
    const layouts = buttonsNamed(t.issueReceipt).length / 3;
    expect(Number.isInteger(layouts) && layouts > 0).toBe(true);
    expect(getAllPayments).toHaveBeenCalledWith(
      't', 'tok', { transactionsOnly: true, method: undefined, search: undefined, limit: 10, offset: 0 }, expect.anything(),
    );
  });

  it.each(['ar', 'en'] as const)('a receipt rebuilt from the citizen’s file, in %s', async (locale) => {
    const t = (locale === 'en' ? en : ar).payments;
    vi.mocked(getCitizenProfile).mockResolvedValue({ id: 'c1', payments: [{ id: ROWS[0].id }] } as never);
    await mount(locale);
    await click(buttonsNamed(t.issueReceipt)[0]);
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c1');
    expect(document.body.querySelector(`[data-receipt="${ROWS[0].id}"]`)).not.toBeNull();
    expect(receiptProps.last).toMatchObject({
      municipalityName: 'البازورية',
      governorate: 'الجنوب',
      district: 'صور',
      contactPhone: '07 1',
      officeWhatsapp: '70 1',
      receivedAmount: 1_500_000,
    });
  });

  it('a shared unit bill’s receipts are its own page, through the last payer’s file', async () => {
    await mount('en');
    // Three rows carry the button, the shared bill third, and the table's layout comes first in the page.
    await click(buttonsNamed(en.payments.issueReceipt)[2]);
    expect(nav.router.push).toHaveBeenCalledWith(`/t/en/a/citizens/c4/payments/${ROWS[3].id}`);
    expect(getCitizenProfile).not.toHaveBeenCalled();
  });
});

describe('«سجل العمليات»’s contract (PAGE-11)', () => {
  const ARABIC = /[؀-ۿ]/;
  const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);

  it('says nothing in Arabic on /en/', async () => {
    await mount('en');
    expect(text()).not.toMatch(ARABIC);
    expect(named().join(' ')).not.toMatch(ARABIC);
  });

  it.each([
    ['ar', ar.payments.loadError],
    ['en', en.payments.loadError],
  ] as const)('a failed re-read keeps the rows and the figures, and says so (%s)', async (locale, failed) => {
    const client = await mount(locale);
    vi.mocked(getAllPayments).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['transactions', 't'] });
    });
    await settle();
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain('2 / 0 / 1');
    expect(text()).toContain(failed);
  });

  it('a failed first read is the table’s, with no rows', async () => {
    vi.mocked(getAllPayments).mockRejectedValue(offline());
    await mount('en');
    expect(text()).not.toContain('Ali Nour');
    expect(text()).toContain(en.payments.loadError);
  });

  it.each(['ar', 'en'] as const)('a reprinted receipt is in the page’s language, with the council’s decision (%s)', async (locale) => {
    vi.mocked(getCitizenProfile).mockResolvedValue({ id: 'c1', payments: [{ id: ROWS[0].id }] } as never);
    await mount(locale);
    await click(buttonsNamed((locale === 'en' ? en : ar).payments.issueReceipt)[0]);
    expect(receiptProps.last).toMatchObject({ locale, councilDecisionRef: 'Decision 12' });
  });

  it('a bill missing from the citizen’s file says so, rather than opening nothing', async () => {
    vi.mocked(getCitizenProfile).mockResolvedValue({ id: 'c1', payments: [] } as never);
    await mount('en');
    await click(buttonsNamed(en.payments.issueReceipt)[0]);
    expect(document.body.querySelector('[data-receipt]')).toBeNull();
    expect(text()).toContain(en.billReceipts.recordNotFound);
  });
});
