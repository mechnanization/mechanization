// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getDashboardAnalytics, getMyInspectorProfile } from '@/lib/api-client';
import { TooltipProvider } from '@/components/ui/tooltip';
import { FEATURE_KEYS, type FeatureKey } from '@mechanization/shared-schemas';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import StaffDashboard from '@/app/[tenant]/[locale]/[adminPath]/(protected)/dashboard/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  D3-201: the dashboard hides what the platform has not enabled — the fee figures and the monthly collections chart
  follow Fees, the unit-type and building cards Buildings — and shows everything when the set is not known. Mounted with
  the same stand-ins as `page-07-dashboard.test.ts`.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const session = vi.hoisted(() => ({ role: 'SUPER_ADMIN' }));
/** The municipality's own types: two system ones and one it added, which only the id can name. */
const unitTypes = vi.hoisted(() => ({
  data: [
    { id: 'apt', nameAr: 'شقة', nameEn: 'Apartment' },
    { id: 'shop', nameAr: 'محل', nameEn: 'Shop' },
    { id: 'rest', nameAr: 'مطعم', nameEn: 'Restaurant' },
    { id: 'none-yet', nameAr: 'كشك', nameEn: 'Kiosk' },
  ] as Array<{ id: string; nameAr: string; nameEn: string }> | undefined,
  error: null as string | null,
  refetch: () => {},
}));
// Stable across renders, as Next's router is: the page's load callback depends on it.
const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/t/ar/a/dashboard',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'u1', role: session.role, name: 'Rima' } }),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getDashboardAnalytics: vi.fn(),
  getMyInspectorProfile: vi.fn(),
}));
vi.mock('@/lib/building-types', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/building-types')>()),
  useBuildingTypes: () => ({ data: [], loading: false, error: null }),
}));
vi.mock('@/lib/unit-types', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/unit-types')>()),
  useUnitTypes: () => unitTypes,
}));
/** The heat map card has its own test (`page-07-heatmap.test.ts`); here only whether the page draws it. */
vi.mock('@/components/admin/heatmap/heatmap-card', async () => {
  const { createElement: h } = await import('react');
  return { HeatmapCard: () => h('p', null, 'heatmap-card') };
});
vi.mock('@/components/admin/charts', async () => {
  const { createElement: h } = await import('react');
  return {
    ChartCard: ({ title, description, table, children }: { title: string; description: string; table: { columns: string[]; rows: string[][] }; children: ReactNode }) =>
      h('section', { 'data-chart': title }, h('h3', null, title), h('p', null, description), h('p', null, table.columns.join('|')), h('p', null, table.rows.map((row) => row.join('|')).join(' / ')), children),
    ColumnChart: ({ yLabel }: { yLabel: string }) => h('p', null, yLabel),
    GroupedColumnChart: ({ yLabel, series }: { yLabel: string; series: Array<{ label: string }> }) => h('p', null, `${yLabel} ${series.map((s) => s.label).join(',')}`),
  };
});

const DATA = {
  populationTotal: 12480,
  householdsWithoutSize: 3,
  citizenRecords: 3100,
  familySizes: [
    { size: 2, households: 10 },
    { size: 4, households: 30 },
    { size: 9, households: 2 },
  ],
  grossRegisteredTotal: 13000,
  billedTotal: 2_000_000,
  propertyTotal: 900,
  unitTotal: 1500,
  outstandingTotal: 500_000,
  overdueTotal: 300_000,
  overdueCount: 42,
  collectedTotal: 1_500_000,
  pendingReviewCount: 7,
  census: {
    buildings: 713,
    unitsTotal: 1912,
    buildingsWithFilings: 600,
    unitsByType: { APARTMENT: 1200, INDEPENDENT_HOUSE: 300, SHOP: 200, CLINIC: 10, WAREHOUSE: 50, GARAGE: 40, OFFICE: 112 },
    unitsByTypeId: { shop: 200, apt: 1200, rest: 38, 'none-yet': 0 },
    buildingsByType: {},
  },
  manager: {
    units: { byStatus: { OWNER_OCCUPIED: 1022, RENTED: 488, VACANT: 465, NOT_STATED: 12 }, vacancy: { confirmed: 279, awaiting: 6, neither: 180 }, feeExempt: 64, withoutArea: 112 },
    collection: {
      byYear: [
        { year: 2024, currency: 'LBP', billed: 0, collected: 0 },
        { year: 2025, currency: 'LBP', billed: 1_000_000, collected: 530_000 },
      ],
      byMethod: [
        { method: 'CASH', currency: 'LBP', collected: 750_000 },
        { method: 'WHISH_MONEY', currency: 'LBP', collected: 250_000 },
      ],
    },
    requests: { byStatus: { IN_REVIEW: 71, COMPLETED: 120 }, averageTurnaroundDays: 4.2, averageProcessingDays: 1, open: 71, oldestOpenDays: 23 },
    damage: { byLevel: { NOT_AFFECTED: 300, SAFE_MINOR_DAMAGE: 94, RESTRICTED_USE: 58, UNSAFE_EVACUATE: 27, TOTAL_COLLAPSE: 7 }, neverAssessed: 227, uninhabitableUnits: 143 },
    survey: { byZone: [{ code: 'Z1', name: 'Sector 1', units: 200, surveyed: 199 }, { code: 'Z2', name: 'Sector 2', units: 0, surveyed: 0 }], noZone: { units: 50, surveyed: 31 } },
    visits: { weeks: [{ startsOn: '2026-12-07', days: [22, 31, 18, 27, 8, 0, null] }], visits: 100, noAnswer: 14, registrations: 40, averagePerInspectorWeek: 38 },
    nonResidents: { abroad: 45, elsewhereInLebanon: 12, notAsked: 61 },
    arrears: {
      byYear: [
        { year: 2023, billed: 700_000, collected: 400_000, cancelled: 50_000, writtenOff: 25_000, owed: 225_000, waiting: 0 },
        { year: 2024, billed: 300_000, collected: 100_000, cancelled: 0, writtenOff: 0, owed: 200_000, waiting: 80_000 },
      ],
    },
    treasury: {
      active: true,
      wallets: [
        { name: 'Main safe', type: 'CASH_BOX', currency: 'LBP', balance: 842_000 },
        { name: 'Dollar box', type: 'CASH_BOX', currency: 'USD', balance: 4150 },
      ],
      heldByCollectors: [{ currency: 'LBP', amount: 90_000 }],
      pendingExpenseRequests: 5,
      byMonth: [
        { currency: 'LBP', months: [{ month: '2026-10', income: null, expenses: null }, { month: '2026-11', income: -20_000, expenses: 60_000 }] },
        { currency: 'USD', months: [{ month: '2026-11', income: 300, expenses: 0 }] },
      ],
      lastCount: {
        date: '2026-12-13',
        wallets: [
          { name: 'Main safe', type: 'CASH_BOX', currency: 'LBP', expected: 850_000, counted: 840_000, difference: -10_000 },
          { name: 'Dollar box', type: 'CASH_BOX', currency: 'USD', expected: 4150, counted: 4155, difference: 5 },
        ],
      },
    },
  },
  duplicateFilingsExcluded: { properties: 4, units: 6 },
  monthly: [
    { month: '2026-09', collected: 200_000, overdue: 50_000 },
    { month: '2026-10', collected: 300_000, overdue: 40_000 },
    { month: '2026-11', collected: 100_000, overdue: 10_000 },
  ],
} as never;

const TYPES = unitTypes.data!;
let container: HTMLDivElement;
let root: Root;

async function mount(locale: 'ar' | 'en', features: TenantFeatureState = { state: 'unknown' }): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a' } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(QueryClientProvider, { client }, createElement(TooltipProvider, null, createElement(TenantFeaturesProvider, { value: features, children: createElement(StaffDashboard, { params: params as never }) }))),
      }),
    );
  });
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

const text = () => container.textContent ?? '';

beforeEach(() => {
  session.role = 'SUPER_ADMIN';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getDashboardAnalytics).mockResolvedValue(DATA);
  vi.mocked(getMyInspectorProfile).mockResolvedValue({ totalCitizens: 12, totalProperties: 34, totalEarnings: 34, pendingBalance: 4, paidBalance: 30 } as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  unitTypes.error = null;
  unitTypes.data = [...TYPES];
});


const known = (enabled: readonly FeatureKey[]): TenantFeatureState => ({ state: 'known', enabled });
const without = (...off: FeatureKey[]) => known(FEATURE_KEYS.filter((key) => !off.includes(key)));
const FEE_WORDS = [en.dashboard.kpiFees, en.dashboard.kpiOverdue, en.dashboard.kpiCollected, en.dashboard.analytics.monthlyTitle, en.dashboard.kpiUnpaid, en.dashboard.collection.title];
const CENSUS_WORDS = [en.unitTypes.title, en.dashboard.units.title, en.dashboard.unitStatus.title, en.dashboard.survey.title, en.dashboard.damage.title, en.dashboard.visits.title];

describe('the dashboard hides what the platform has not enabled', () => {
  it.each([
    ['arrears', 'arrears', 'treasury'],
    ['treasury', 'treasury', 'arrears'],
  ] as const)('draws no %s card when it is off, and keeps the other', async (feature, gone, kept) => {
    await mount('en', without(feature));
    expect(text()).not.toContain(en.dashboard[gone].title);
    expect(text()).toContain(en.dashboard[kept].title);
  });

  it('shows everything when every feature is on, and when the set is not known', async () => {
    await mount('en', known(FEATURE_KEYS));
    for (const word of [...FEE_WORDS, ...CENSUS_WORDS, en.dashboard.kpiPopulation]) expect(text(), word).toContain(word);
    act(() => root.unmount());
    root = createRoot(container);
    await mount('en');
    for (const word of [...FEE_WORDS, ...CENSUS_WORDS]) expect(text(), word).toContain(word);
  });

  it('draws no fee figure and no collections chart when Fees is off, and keeps the rest', async () => {
    await mount('en', without('fees', 'arrears', 'requests'));
    for (const word of FEE_WORDS) expect(text(), word).not.toContain(word);
    expect(text()).not.toContain('Exempt from fees');
    for (const word of [en.dashboard.kpiPopulation, ...CENSUS_WORDS, en.dashboard.analytics.familyTitle]) expect(text(), word).toContain(word);
  });

  it('draws no census card when Buildings is off, on an answer that carries no census', async () => {
    // `maskAnalytics` removes `census` with the feature, so the page must not read it.
    const { census: _census, ...masked } = DATA as unknown as Record<string, unknown>;
    vi.mocked(getDashboardAnalytics).mockResolvedValue(masked as never);
    await mount('en', without('buildings', 'cadastre', 'cases'));
    for (const word of CENSUS_WORDS) expect(text(), word).not.toContain(word);
    expect(text()).not.toContain('units in');
    expect(text()).toContain(en.dashboard.kpiPopulation);
    expect(text()).toContain(en.dashboard.kpiFees);
  });

  it.each(['reporting', 'buildings', 'cadastre'] as const)('draws no heat map when %s is off', async (feature) => {
    await mount('en', known(FEATURE_KEYS));
    expect(text()).toContain('heatmap-card');
    act(() => root.unmount());
    root = createRoot(container);
    await mount('en', without(feature));
    expect(text()).not.toContain('heatmap-card');
  });

  it('draws no heat map for an auditor', async () => {
    session.role = 'AUDITOR';
    await mount('en', known(FEATURE_KEYS));
    expect(text()).not.toContain('heatmap-card');
  });

  it('draws no requests card when Requests is off', async () => {
    await mount('en', without('requests'));
    expect(text()).not.toContain(en.dashboard.requests.turnaround);
    expect(text()).toContain(en.dashboard.collection.title);
  });

  it('draws only the register when nothing is enabled', async () => {
    await mount('en', known([]));
    for (const word of [...FEE_WORDS, ...CENSUS_WORDS]) expect(text(), word).not.toContain(word);
    for (const word of [en.dashboard.kpiPopulation, en.dashboard.analytics.familyTitle]) expect(text(), word).toContain(word);
  });
});
