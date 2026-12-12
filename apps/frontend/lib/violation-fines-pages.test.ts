// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ViolationFineView, ViolationTypeView } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  approveViolationFine,
  cancelViolationFine,
  createViolationType,
  getViolationFineSummary,
  getViolationFines,
  getViolationTypes,
  updateViolationType,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import ViolationFinesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/fines/page';
import ViolationTypesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/violation-types/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  «غرامات المخالفات» (BF-41, 0130): the queue the manager approves from and the list of types, mounted for real in both
  languages. What is held: the queue opens on what waits, only the manager is offered «اعتماد» and «إلغاء», a cancel needs
  its reason, a refusal is said in the dialog and the queue is read again, and a role that may not read is told so and asks
  the server for nothing.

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
  session: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/fees/fines',
  useSearchParams: () => nav.search,
}));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => nav.session }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  approveViolationFine: vi.fn(),
  cancelViolationFine: vi.fn(),
  createViolationType: vi.fn(),
  getViolationFineSummary: vi.fn(),
  getViolationFines: vi.fn(),
  getViolationTypes: vi.fn(),
  updateViolationType: vi.fn(),
  logApiError: vi.fn(),
}));

const fine = (over: Partial<ViolationFineView> = {}): ViolationFineView => ({
  id: 'f1',
  number: null,
  status: 'PENDING_APPROVAL',
  citizen: { id: 'c1', name: 'علي نور' },
  type: { id: 't1', nameAr: 'بناء مخالف', nameEn: 'Unlicensed construction' },
  amount: 2_000_000,
  currency: 'LBP',
  referenceNumber: '125/2026',
  referenceDate: null,
  violationDate: '2026-11-20',
  reason: null,
  property: { unitId: null, unitCode: null, propertyNumber: '1553' },
  recordedAt: '2026-11-21T08:00:00Z',
  recordedByName: 'Clerk Hana',
  approvedAt: null,
  approvedByName: null,
  cancelledAt: null,
  cancelledByName: null,
  cancellationReason: null,
  billId: null,
  paidAmount: null,
  ...over,
});
const SUMMARY = {
  pending: { count: 2, amount: 3_000_000 },
  approved: { count: 1, amount: 500_000, collected: 100_000, owed: 400_000 },
  cancelled: { count: 0, amount: 0 },
};
const TYPE = (over: Partial<ViolationTypeView> = {}): ViolationTypeView => ({
  id: 't1',
  nameAr: 'بناء مخالف',
  nameEn: 'Unlicensed construction',
  legalBasis: 'المرسوم الاشتراعي 118/1977، المادة 74',
  defaultAmount: 2_000_000,
  revenueArticle: null,
  isActive: true,
  sortOrder: 0,
  fineCount: 3,
  ...over,
});

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(page: typeof ViolationFinesPage, locale: 'ar' | 'en'): Promise<QueryClient> {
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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(page, { params: params as never }))),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const words = (locale: 'ar' | 'en') => (locale === 'en' ? en : ar);
const buttons = (label: string) => [...document.body.querySelectorAll('button')].filter((button) => button.textContent?.trim() === label);
async function click(element: Element | undefined): Promise<void> {
  expect(element, 'an element to press').toBeTruthy();
  await act(async () => {
    (element as HTMLElement).click();
  });
  await settle();
}
async function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'Network down.' } as never);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  nav.session = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
  nav.search = new URLSearchParams();
  vi.mocked(getViolationFines).mockReset().mockResolvedValue({ items: [fine()], total: 1 });
  vi.mocked(getViolationFineSummary).mockReset().mockResolvedValue(SUMMARY);
  vi.mocked(approveViolationFine).mockReset();
  vi.mocked(cancelViolationFine).mockReset();
  vi.mocked(getViolationTypes).mockReset().mockResolvedValue([TYPE(), TYPE({ id: 't2', nameAr: 'لافتة', nameEn: null, isActive: false, defaultAmount: null, fineCount: 0 })]);
  vi.mocked(createViolationType).mockReset();
  vi.mocked(updateViolationType).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe.each(['ar', 'en'] as const)('«غرامات المخالفات», in %s', (locale) => {
  const w = () => words(locale).violationFines;

  it('opens on what waits for approval and shows the row, the figures and the document', async () => {
    await mount(ViolationFinesPage, locale);
    expect(vi.mocked(getViolationFines).mock.calls[0]![2]).toMatchObject({ status: 'PENDING_APPROVAL' });
    expect(text()).toContain('125/2026');
    expect(text()).toContain('علي نور');
    expect(text()).toContain(locale === 'en' ? 'Unlicensed construction' : 'بناء مخالف');
    expect(text()).toContain('3,000,000');
    expect(text()).toContain('400,000');
    // The tab says how many wait, from the summary and not from the page.
    expect(text()).toContain(w().tabCount.replace('{label}', w().status.PENDING_APPROVAL).replace('{count}', '2'));
  });

  it('offers the manager «اعتماد» and «إلغاء الغرامة» on a waiting fine, and approves after a question', async () => {
    vi.mocked(approveViolationFine).mockResolvedValue(fine({ status: 'APPROVED', number: 'FIN-2612-0001' }));
    await mount(ViolationFinesPage, locale);
    await click(buttons(w().approve)[0]);
    // The question names the person, the figure and the type, and nothing is sent before it is answered.
    expect(text()).toContain(w().approveTitle);
    expect(text()).toContain('2,000,000');
    expect(approveViolationFine).not.toHaveBeenCalled();
    const confirm = buttons(w().approve).at(-1);
    await click(confirm);
    expect(approveViolationFine).toHaveBeenCalledWith('t', 'tok', 'f1');
    expect(text()).toContain(w().approved.replace('{number}', 'FIN-2612-0001'));
    // The queue and the figures are read again.
    expect(vi.mocked(getViolationFines).mock.calls.length).toBeGreaterThan(1);
  });

  it('says a refusal in the question and reads the queue again when the fine is no longer waiting', async () => {
    vi.mocked(approveViolationFine).mockRejectedValue(
      new ApiRequestError(409, { code: 'VIOLATION_FINE_NOT_PENDING', message: 'Already handled.' } as never),
    );
    await mount(ViolationFinesPage, locale);
    const reads = vi.mocked(getViolationFines).mock.calls.length;
    await click(buttons(w().approve)[0]);
    await click(buttons(w().approve).at(-1));
    expect(text()).toContain('Already handled.');
    expect(vi.mocked(getViolationFines).mock.calls.length).toBeGreaterThan(reads);
  });

  it('cancels only with a reason of the least length, and sends it trimmed', async () => {
    vi.mocked(cancelViolationFine).mockResolvedValue(fine({ status: 'CANCELLED' }));
    await mount(ViolationFinesPage, locale);
    await click(buttons(w().cancel)[0]);
    const confirm = buttons(w().cancelAction).at(-1)!;
    expect(confirm.disabled).toBe(true);
    const reason = document.getElementById('violation-fine-cancel-reason') as HTMLTextAreaElement;
    await typeInto(reason, ' abc ');
    expect(buttons(w().cancelAction).at(-1)!.disabled).toBe(true);
    await typeInto(reason, '  recorded in error  ');
    await click(buttons(w().cancelAction).at(-1));
    expect(cancelViolationFine).toHaveBeenCalledWith('t', 'tok', 'f1', 'recorded in error');
    expect(text()).toContain(w().cancelled);
  });

  it('offers an approved fine its bill and a cancel, and no approve', async () => {
    vi.mocked(getViolationFines).mockResolvedValue({
      items: [fine({ status: 'APPROVED', number: 'FIN-2612-0001', billId: 'b1', paidAmount: 500_000 })],
      total: 1,
    });
    await mount(ViolationFinesPage, locale);
    expect(buttons(w().approve)).toHaveLength(0);
    // The table and the phone's card each draw the row's buttons.
    expect(buttons(w().cancel).length).toBeGreaterThan(0);
    const link = [...document.body.querySelectorAll('a')].find((anchor) => anchor.textContent?.trim() === w().openBill);
    expect(link?.getAttribute('href')).toBe(`/t/${locale}/a/citizens/c1/payments/b1`);
    expect(text()).toContain('FIN-2612-0001');
  });

  it('offers a reader who is not the manager the list and no button on a row', async () => {
    nav.session = { token: 'tok', user: { id: 'me', role: 'AUDITOR', name: 'Nadim' } };
    await mount(ViolationFinesPage, locale);
    expect(text()).toContain('125/2026');
    expect(buttons(w().approve)).toHaveLength(0);
    expect(buttons(w().cancel)).toHaveLength(0);
  });

  it('turns a role that may not read the fines away and asks the server for nothing', async () => {
    nav.session = { token: 'tok', user: { id: 'me', role: 'COLLECTOR', name: 'Sami' } };
    await mount(ViolationFinesPage, locale);
    expect(text()).toContain(w().notAllowedTitle);
    expect(getViolationFines).not.toHaveBeenCalled();
    expect(getViolationFineSummary).not.toHaveBeenCalled();
  });

  it('keeps the rows when a re-read fails, and says so', async () => {
    const client = await mount(ViolationFinesPage, locale);
    vi.mocked(getViolationFines).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['violation-fines', 't'] });
    });
    await settle();
    expect(text()).toContain('125/2026');
    // Said in the page’s own words, never the server’s text.
    expect(text()).toContain(w().loadError);
    expect(text()).not.toContain('Network down.');
  });
});

describe.each(['ar', 'en'] as const)('«أنواع المخالفات», in %s', (locale) => {
  const w = () => words(locale).violationTypes;

  it('lists every type, switched off ones too, with how many fines each holds', async () => {
    await mount(ViolationTypesPage, locale);
    expect(vi.mocked(getViolationTypes).mock.calls[0]![2]).toMatchObject({ includeInactive: true });
    expect(text()).toContain('بناء مخالف');
    expect(text()).toContain('لافتة');
    expect(text()).toContain(w().inactive);
    expect(text()).toContain('المرسوم الاشتراعي 118/1977');
  });

  it('switches a type off after a question', async () => {
    vi.mocked(updateViolationType).mockResolvedValue(TYPE({ isActive: false }));
    await mount(ViolationTypesPage, locale);
    await click(buttons(w().deactivate)[0]);
    expect(updateViolationType).not.toHaveBeenCalled();
    await click(buttons(w().deactivate).at(-1));
    expect(updateViolationType).toHaveBeenCalledWith('t', 'tok', 't1', { isActive: false });
  });

  it('adds a type, asking for the name first', async () => {
    vi.mocked(createViolationType).mockResolvedValue(TYPE({ id: 't3', nameAr: 'إشغال الرصيف' }));
    await mount(ViolationTypesPage, locale);
    await click(buttons(w().add)[0]);
    await click(buttons(w().add).at(-1));
    expect(text()).toContain(w().nameRequired);
    expect(createViolationType).not.toHaveBeenCalled();
    await typeInto(document.getElementById('violation-type-name') as HTMLInputElement, 'إشغال الرصيف');
    await typeInto(document.getElementById('violation-type-amount') as HTMLInputElement, '250000');
    await click(buttons(w().add).at(-1));
    expect(createViolationType).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createViolationType).mock.calls[0]![2]).toMatchObject({ nameAr: 'إشغال الرصيف', defaultAmount: 250_000 });
  });

  it('offers a role that is not the manager the list and no button', async () => {
    nav.session = { token: 'tok', user: { id: 'me', role: 'ACCOUNTANT', name: 'Hala' } };
    await mount(ViolationTypesPage, locale);
    expect(text()).toContain('بناء مخالف');
    expect(buttons(w().add)).toHaveLength(0);
    expect(buttons(w().edit)).toHaveLength(0);
    expect(buttons(w().deactivate)).toHaveLength(0);
  });
});
