// @vitest-environment jsdom
import { act, createElement, type ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiRequestError, getFeeExemptions, getFeeNotices } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import FeeNoticesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/notices/page';
import FeeExemptionsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/fees/exemptions/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-11 (cleanup sprint, 2026-12-01), part 4: «إشعارات الرسوم» and «قائمة الإعفاء من الرسوم» keep their rows when a
  re-read fails. Each list is mounted for real in both languages (the net: its rows show), then its query is invalidated
  against a server that no longer answers: the rows stay, with the list's own failure said above them, where the table
  used to swap them for an error state.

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
  session: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/fees/notices',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => nav.session }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getFeeNotices: vi.fn(),
  getFeeExemptions: vi.fn(),
  getFeeExemptionUnit: vi.fn(),
}));
vi.mock('@/components/admin/fee-exemptions/add-fee-exemption-sheet', () => ({ AddFeeExemptionSheet: () => null }));
vi.mock('@/components/admin/fee-exemptions/fee-exemption-unit-card', () => ({ FeeExemptionUnitCard: () => null }));

const NOTICE = {
  id: 'n1',
  title: 'Waste collection 2026',
  amount: 150_000,
  basis: 'FLAT',
  bearer: 'OWNER',
  currency: 'LBP',
  frequency: 'ANNUALLY',
  targetType: 'ALL',
  targetCategory: null,
  targetCategories: null,
  unitStates: null,
  residences: null,
  targetCitizenName: null,
  dueDate: '2026-12-31',
  instructions: null,
  issuedCount: 412,
  isActive: true,
  createdAt: '2026-01-10T08:00:00.000Z',
};
const EXEMPTION = {
  unitId: 'u1',
  unitCode: 'U-3',
  reference: 'B-12-U-3',
  unitType: null,
  building: { id: 'b1', code: 'B-12', name: null, parcelNumber: '45' },
  period: {
    id: 'e1', reason: 'MUNICIPAL', note: null, decisionRef: 'Decision 7', validUntil: null,
    grantedAt: '2026-02-01T08:00:00.000Z', grantedBy: { id: 'me', name: 'Rima' }, liftedAt: null, liftedBy: null, liftReason: null,
  },
  ended: false,
  holders: [{ citizenId: 'c1', name: 'Ali Nour', role: 'OWNER' }],
};

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(page: ComponentType<{ params: never }>, locale: 'ar' | 'en'): Promise<QueryClient> {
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
const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  vi.mocked(getFeeNotices).mockReset().mockResolvedValue({ items: [NOTICE], total: 1 } as never);
  vi.mocked(getFeeExemptions)
    .mockReset()
    .mockResolvedValue({ items: [EXEMPTION], total: 1, page: 1, pageSize: 25, today: '2026-12-01' } as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const LISTS = [
  {
    name: 'fee notices',
    page: FeeNoticesPage as ComponentType<{ params: never }>,
    row: 'Waste collection 2026',
    key: ['fee-notices', 't'],
    read: () => getFeeNotices,
    failed: (locale: 'ar' | 'en') => (locale === 'en' ? en : ar).fees.notices.loadError,
  },
  {
    name: 'fee exemptions',
    page: FeeExemptionsPage as ComponentType<{ params: never }>,
    row: 'B-12-U-3',
    key: ['fee-exemptions', 't'],
    read: () => getFeeExemptions,
    failed: (locale: 'ar' | 'en') => (locale === 'en' ? en : ar).feeExemptions.loadError,
  },
] as const;

describe.each(LISTS)('the $name list', (list) => {
  it.each(['ar', 'en'] as const)('shows its rows (the net), in %s', async (locale) => {
    await mount(list.page, locale);
    expect(text()).toContain(list.row);
  });

  it.each(['ar', 'en'] as const)('keeps its rows when a re-read fails, and says so (PAGE-11), in %s', async (locale) => {
    const client = await mount(list.page, locale);
    vi.mocked(list.read()).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: [...list.key] });
    });
    await settle();
    expect(text()).toContain(list.row);
    expect(text()).toContain(list.failed(locale));
  });
});
