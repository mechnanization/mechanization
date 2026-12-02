// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiRequestError, getBuildingTypes, getUnitTypes } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import BuildingTypesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/buildings/types/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-09 (cleanup sprint, 2026-12-01), part 3: «أنواع المباني» and its «أنواع الوحدات» tab keep their rows when a
  re-read fails. Each tab is mounted for real in both languages (the net: its rows show), then its list is invalidated
  against a server that no longer answers: the rows stay, with the list's own failure above them, where the table used
  to swap them for an error state.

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
  usePathname: () => '/t/ar/a/buildings/types',
  useSearchParams: () => nav.search,
}));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => nav.session }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getBuildingTypes: vi.fn(),
  getUnitTypes: vi.fn(),
}));

const BUILDING_TYPE = {
  id: 'bt1', nameAr: 'مدرسة', nameEn: 'School', structureType: 'PUBLIC_INSTITUTION', defaultUnitType: 'OFFICE',
  isSystem: false, isActive: true, buildingCount: 3, sortOrder: 1,
};
const UNIT_TYPE = {
  id: 'ut1', nameAr: 'شركة كهرباء', nameEn: 'Power company', baseType: 'OFFICE', isSystem: false, isActive: true,
  unitCount: 2, sortOrder: 1, figureKey: null,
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

async function mount(locale: 'ar' | 'en', tab?: 'units'): Promise<QueryClient> {
  nav.search = new URLSearchParams(tab ? `tab=${tab}` : '');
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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(BuildingTypesPage, { params: params as never }))),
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
  vi.mocked(getBuildingTypes).mockReset().mockResolvedValue([BUILDING_TYPE] as never);
  vi.mocked(getUnitTypes).mockReset().mockResolvedValue([UNIT_TYPE] as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const TABS = [
  { name: 'building types', tab: undefined, row: 'مدرسة', key: ['building-types', 't'], read: () => getBuildingTypes, failed: (l: 'ar' | 'en') => (l === 'en' ? en : ar).buildingTypes.loadError },
  { name: 'unit types', tab: 'units' as const, row: 'شركة كهرباء', key: ['unit-types', 't'], read: () => getUnitTypes, failed: (l: 'ar' | 'en') => (l === 'en' ? en : ar).unitTypes.loadError },
] as const;

describe.each(TABS)('the $name tab', (list) => {
  it.each(['ar', 'en'] as const)('shows its rows (the net), in %s', async (locale) => {
    await mount(locale, list.tab);
    expect(text()).toContain(list.row);
  });

  it.each(['ar', 'en'] as const)('keeps its rows when a re-read fails, and says so (PAGE-09), in %s', async (locale) => {
    const client = await mount(locale, list.tab);
    vi.mocked(list.read()).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: [...list.key] });
    });
    await settle();
    expect(text()).toContain(list.row);
    expect(text()).toContain(list.failed(locale));
  });
});
