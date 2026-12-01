// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiRequestError, getCorrectionAffectedBills, reviewBillBasis } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import CorrectionBillsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/corrections/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-11 (cleanup sprint, 2026-12-01), part 4: the net under «فواتير تأثّرت بتصحيحات», written against the page and
  its cards before their words moved. It mounts the real page in both languages and pins the filter, the summary line,
  each card's three figures and what they say for a bill the record now supports less of, one it no longer charges and
  one it cannot work out, the units behind a difference, the recorded changes' toggle, a review before a later
  correction and a current one, the review dialog and what its save sends, and both empty states.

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
  gate: { token: 'tok', role: 'SUPER_ADMIN' },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/fees/corrections',
  useSearchParams: () => nav.search,
}));
vi.mock('@/components/admin/use-role-gate', () => ({ useRoleGate: () => nav.gate }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getCorrectionAffectedBills: vi.fn(),
  reviewBillBasis: vi.fn(),
}));

const BASE_BILL = {
  citizenId: 'c1',
  periodKey: '2026',
  status: 'UNPAID',
  dueDate: '2026-12-31',
  raisedAt: '2026-01-15T08:00:00.000Z',
  paidAmount: 0,
  billed: null,
  lines: null,
  changes: [],
  review: null,
};
const BILLS = [
  {
    ...BASE_BILL, paymentId: 'b1', citizenName: 'Ali Nour', title: 'Waste fee', amount: 1_500_000, paidAmount: 200_000,
    now: { kind: 'ASSESSED', amount: 1_200_000, assessment: null }, difference: -300_000,
    lines: {
      removed: [{ unitType: null, propertyType: 'ZZ_SHOP', propertyNumber: '45', unitArea: 120 }],
      added: [{ unitType: null, propertyType: 'ZZ_FLAT', propertyNumber: null, unitArea: null }],
    },
  },
  {
    ...BASE_BILL, paymentId: 'b2', citizenName: 'Huda Saleh', title: 'Sign fee', amount: 900_000, periodKey: 'ONCE',
    now: { kind: 'NOT_TARGETED' }, difference: null,
    review: { by: 'Rima', at: '2026-11-20T08:00:00.000Z', note: 'Told the citizen', current: false },
  },
  {
    ...BASE_BILL, paymentId: 'b3', citizenName: '', title: 'Unit fee', amount: 700_000,
    now: { kind: 'UNASSESSABLE', reason: 'no area' }, difference: null,
    review: { by: null, at: '2026-11-25T08:00:00.000Z', note: 'Leave it', current: true },
  },
];
const PAGE = { items: BILLS, total: 3, totals: { billedTooMuch: 300_000, billedTooLittle: 50_000, unassessable: 1 } };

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
            createElement(TooltipProvider, null, createElement(CorrectionBillsPage, { params: params as never })),
          ),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const buttons = (name: string) => [...document.body.querySelectorAll('button')].filter((node) => node.textContent?.trim() === name);
async function press(node: Element | null | undefined): Promise<void> {
  expect(node).toBeTruthy();
  await act(async () => (node as HTMLElement).click());
  await settle();
}

beforeEach(() => {
  nav.search = new URLSearchParams();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getCorrectionAffectedBills).mockReset().mockResolvedValue(PAGE as never);
  vi.mocked(reviewBillBasis).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const WORDS = {
  ar: {
    page: [
      'بانتظار قرار', 'مع ما رُوجع', '3 فاتورة', 'زيادة عمّا يبرّره السجل', 'نقصاً', '1 لا يمكن احتسابها اليوم',
      'Ali Nour', 'مواطن', 'لمرة واحدة', 'تستحق', 'صدرت', 'في الفاتورة', 'دُفع منها', 'لو صدرت اليوم', 'الفرق',
      'الفاتورة تطلب أكثر مما يبرّره السجل بعد التصحيح.', 'محتسبة ولم تعد', 'تُحتسب اليوم ولم تكن', 'ZZ_SHOP على العقار 45 (120 م²)',
      'لا تُستحق — لم يعد يحمل شيئاً مما يُفرض عليه هذا الرسم', 'لا يمكن احتسابها: no area', 'عرض ما سُجّل منذ إصدار الفاتورة (0)',
      'لم تُراجَع بعد.', 'راجعها Rima في', '«Told the citizen» — قبل تصحيح لاحق؛ تغيّر الرقم منذ ذلك.', 'راجعها موظف في',
    ],
    filter: 'أي الفواتير',
    record: 'سجِّل القرار',
    dialog: ['تسجيل القرار', 'Waste fee على Ali Nour', 'لا تتغيّر الفاتورة.', 'ما تقرّر', 'إلغاء', 'حفظ القرار'],
    placeholder: 'مثلاً: أُبلغ المواطن بالفرق، ويُعرض طلب الاسترداد على المجلس.',
    save: 'حفظ القرار',
    saved: 'سُجّل القرار. الفاتورة لم تتغيّر.',
    emptyOpen: 'لا فاتورة بانتظار قرار',
    emptyAll: 'لم يتأثّر أي فاتورة مفتوحة بتصحيح',
    emptyBody: 'تظهر الفاتورة هنا حين يغيّر تصحيحٌ في السجل الذي صدرت عليه ما كانت ستكون عليه اليوم.',
  },
  en: {
    page: [
      'Awaiting a decision', 'Including reviewed', '3 bill(s)', 'more than the corrected record supports', ' less',
      '1 cannot be worked out today', 'Ali Nour', 'Citizen', 'one-off', 'Due', 'Raised', 'On the bill', 'Paid so far',
      'If raised today', 'Difference', 'The bill asks for more than the corrected record supports.', 'Charged, no longer held',
      'Held, not charged', 'ZZ_SHOP on parcel 45 (120 m²)', 'Not charged — holds none of what this fee is for',
      'Cannot be worked out: no area', 'Show what was recorded since the bill (0)', 'Not reviewed yet.', 'Reviewed by Rima on',
      '«Told the citizen» — before a later correction; the figure has changed since.', 'Reviewed by a staff member on',
    ],
    filter: 'Which bills',
    record: 'Record the decision',
    dialog: ['Record the decision', 'Waste fee for Ali Nour', 'The bill is not changed.', 'What was decided', 'Cancel', 'Save the decision'],
    placeholder: 'e.g. The citizen was told; the council will decide on a refund.',
    save: 'Save the decision',
    saved: 'Decision recorded. The bill is unchanged.',
    emptyOpen: 'No bill is waiting for a decision',
    emptyAll: 'No open bill was affected by a correction',
    emptyBody: 'A bill appears here when a correction to the record it was raised on changes what it would be today.',
  },
} as const;

describe('«فواتير تأثّرت بتصحيحات», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the filter, the summary and each kind of card, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    expect(getCorrectionAffectedBills).toHaveBeenCalledWith('t', 'tok', { includeReviewed: false, limit: 20, offset: 0 }, expect.anything());
    for (const phrase of words.page) expect(text(), phrase).toContain(phrase);
    expect(document.body.querySelector(`[aria-label="${words.filter}"]`)).not.toBeNull();
    // The current review leaves no button; the other two bills offer one.
    expect(buttons(words.record)).toHaveLength(2);
    const toggle = buttons(words.page.find((phrase) => phrase.endsWith('(0)'))!)[0];
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it.each(['ar', 'en'] as const)('the review dialog and what its save sends, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(reviewBillBasis).mockResolvedValue(undefined as never);
    await mount(locale);
    await press(buttons(words.record)[0]);
    for (const phrase of words.dialog) expect(text(), phrase).toContain(phrase);
    const note = document.body.querySelector('textarea') as HTMLTextAreaElement;
    expect(note.placeholder).toBe(words.placeholder);
    const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    await act(async () => {
      setValue.call(note, 'Refund to be proposed');
      note.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press(buttons(words.save)[0]);
    expect(reviewBillBasis).toHaveBeenCalledWith('t', 'tok', 'b1', { note: 'Refund to be proposed', figure: expect.any(String) });
    expect(text()).toContain(words.saved);
    expect(getCorrectionAffectedBills).toHaveBeenCalledTimes(2);
  });

  it.each(['ar', 'en'] as const)('both empty states, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(getCorrectionAffectedBills).mockResolvedValue({ items: [], total: 0, totals: { billedTooMuch: 0, billedTooLittle: 0, unassessable: 0 } } as never);
    await mount(locale);
    expect(text()).toContain(words.emptyOpen);
    expect(text()).toContain(words.emptyBody);
    act(() => root.unmount());
    root = createRoot(container);
    nav.search = new URLSearchParams('status=all');
    await mount(locale);
    expect(text()).toContain(words.emptyAll);
  });
});

describe('«فواتير تأثّرت بتصحيحات»’s contract (PAGE-11)', () => {
  const ARABIC = /[؀-ۿ]/;
  const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);

  it('says nothing in Arabic on /en/, the dialog included', async () => {
    await mount('en');
    expect(text()).not.toMatch(ARABIC);
    await press(buttons(WORDS.en.record)[0]);
    expect(text()).not.toMatch(ARABIC);
    const named = [...document.body.querySelectorAll('[aria-label], [placeholder]')].flatMap((node) =>
      ['aria-label', 'placeholder'].map((name) => node.getAttribute(name) ?? ''),
    );
    expect(named.join(' ')).not.toMatch(ARABIC);
  });

  it('offers no «تحديث» over the read (item 2)', async () => {
    await mount('ar');
    expect(buttons('تحديث')).toHaveLength(0);
    act(() => root.unmount());
    root = createRoot(container);
    await mount('en');
    expect(buttons('Refresh')).toHaveLength(0);
  });

  it.each([
    ['ar', ar.fees.corrections.loadFailed],
    ['en', en.fees.corrections.loadFailed],
  ] as const)('a failed re-read keeps the cards and says so (%s)', async (locale, failed) => {
    const client = await mount(locale);
    vi.mocked(getCorrectionAffectedBills).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['correction-affected-bills', 't'] });
    });
    await settle();
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain(failed);
  });

  it('a failed first read is said with a retry, with no cards', async () => {
    vi.mocked(getCorrectionAffectedBills).mockRejectedValue(offline());
    await mount('en');
    expect(text()).not.toContain('Ali Nour');
    expect(text()).toContain(en.fees.corrections.loadFailed);
  });
});
