// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getDashboardAnalytics, getMyInspectorProfile } from '@/lib/api-client';
import { TooltipProvider } from '@/components/ui/tooltip';
import StaffDashboard from '@/app/[tenant]/[locale]/[adminPath]/(protected)/dashboard/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-07 (cleanup sprint, 2026-12-01), part 2: the net under «لوحة التحكم», written against the page before its
  reads, words and split moved. It mounts the real page in both languages and pins what a reader sees: the four
  figures and their rows, the unit tiles, the captions, the two charts' titles and tables, the shortcuts and the
  inspector's own section. The charts are stood in for by their words (jsdom draws no SVG worth reading).

  The test runner's React is 18.3, which has no `use`; Next's bundled one does. `use` is stood in for here, reading
  params that are already resolved.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const session = vi.hoisted(() => ({ role: 'SUPER_ADMIN' }));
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
    buildingsByType: {},
  },
  duplicateFilingsExcluded: { properties: 4, units: 6 },
  monthly: [
    { month: '2026-09', collected: 200_000, overdue: 50_000 },
    { month: '2026-10', collected: 300_000, overdue: 40_000 },
    { month: '2026-11', collected: 100_000, overdue: 10_000 },
  ],
} as never;

let container: HTMLDivElement;
let root: Root;

async function mount(locale: 'ar' | 'en'): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a' } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(QueryClientProvider, { client }, createElement(TooltipProvider, null, createElement(StaffDashboard, { params: params as never }))),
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
  // Both sections open, so the unit tiles and the charts are mounted.
  localStorage.setItem('mechanization.dashboard.folds', '[]');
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
  localStorage.clear();
});

describe('the dashboard’s words, in both languages (the net)', () => {
  it.each([
    [
      'ar',
      [
        '3 أسرة بلا عدد أفراد مسجّل', 'فواتير تجاوزت الاستحقاق', 'حصّتها من الرسوم', 'من إجمالي الرسوم',
        'المباني والوحدات', '713 مبنى · 1,912 وحدة', 'شقق سكنية', 'منازل مستقلة', 'أقسام ووحدات تجارية', 'مستوصفات وعيادات',
        'مستودعات', 'كراجات', 'مكاتب', 'محتسبة من مسح المباني', 'سُجّلت 900 بطاقة عقارية على 600 من هذه المباني، و113 مبنى',
        'تم استبعاد 4 بطاقة عقارية و6 وحدة مسجّلة مرتين',
        'التحليلات', 'توزيع أحجام الأسر، والتحصيل الشهري', 'توزيع أحجام الأسر', 'عدد الأسر المسجّلة حسب عدد أفرادها',
        'عدد الأفراد|عدد الأسر', 'التحصيل والمتأخرات شهرياً', 'آخر ٦ أشهر حسب تاريخ الاستحقاق — بـألف ل.ل', 'الشهر|محصّل|متأخر',
        'المبالغ بـألف ل.ل محصّل,متأخر', 'الانتقال السريع', 'المواطنون', 'السجل الكامل، الإضافة والتعديل', 'الرسوم والمدفوعات',
        'إصدار الرسوم وتأكيد الدفعات', 'الخريطة', 'العقارات المسجّلة على السجل العقاري', 'القطاعات', 'تقسيم البلدية إلى مناطق',
        '3.8 أفراد', '4 أفراد', 'الأسر بلا عدد أفراد تُحتسب بصفر',
      ],
    ],
    [
      'en',
      [
        '3 households without registered size', 'Overdue Invoices', 'Share of Total Fees', 'Total Billed',
        'Buildings & Units', '713 buildings · 1,912 units', 'Residential Apartments', 'Standalone Houses', 'Commercial Units & Shops',
        'Clinics & Dispensaries', 'Warehouses', 'Garages', 'Offices', 'Counted from the building census',
        '900 property filing(s) on 600 of these buildings; 113 have none yet.', '4 duplicate property filing(s) and 6 duplicate unit filing(s)',
        'Analytics', 'Household size distribution and monthly collection', 'Household Size Distribution', 'Registered households by member count',
        'Household Size|Households', 'Monthly Collection & Arrears', 'Past 6 months by due date — in k LBP', 'Month|Collected|Overdue',
        'Amounts in k LBP Collected,Overdue', 'Quick Access', 'Citizens', 'Full registry, search and edit', 'Fees & Billing',
        'Issue bills and verify payments', 'Cadastral Map', 'Properties mapped on cadastre', 'Zones', 'Municipal district zones',
        '3.8 members', '4 members', 'Households without registered size count as zero',
      ],
    ],
  ] as const)('the figures, sections, charts and shortcuts in %s', async (locale, words) => {
    await mount(locale);
    for (const phrase of words) expect(text(), phrase).toContain(phrase);
    expect(text()).toContain(locale === 'en' ? en.dashboard.kpiPopulation : ar.dashboard.kpiPopulation);
    expect(text()).toContain('12,480');
    expect(text()).toContain('15%');
    expect(text()).toContain('75%');
  });

  it.each([
    ['ar', ['نشاطك الميداني وأرباح العمولات المستحقة', 'المواطنون المسجلون بواسطتك', 'الوحدات المحتسبة المسجلة بواسطتك', 'إجمالي أرباحك ($1/عقار)', 'الرصيد المتبقي (المعلق)', 'المدفوع: $30', 'عرض ملفي وأرباحي بالكامل']],
    ['en', ['My Field Survey Activity & Earnings', 'Citizens Registered by You', 'Billable Units Registered by You', 'Total Commission ($1/prop)', 'Pending Balance', 'Paid: $30', 'View My Full Profile & Payouts']],
  ] as const)('the inspector’s own section in %s', async (locale, words) => {
    session.role = 'FIELD_INSPECTOR';
    await mount(locale);
    for (const phrase of words) expect(text(), phrase).toContain(phrase);
    expect(text()).toContain('34');
  });

  it('the trend caption compares the two last complete months', async () => {
    await mount('en');
    expect(text()).toMatch(/Oct vs Sep/);
  });
});

describe('the dashboard against the page contract (PAGE-07)', () => {
  it('says nothing in Arabic on the English page: the error, the household table, the fold labels and the amounts', async () => {
    await mount('en');
    expect(text()).not.toMatch(/[؀-ۿ]/);
    expect(text()).toContain('8 members or more');
    expect(container.querySelector('button[aria-expanded] .sr-only')?.textContent).toBe(en.dashboard.fold.collapse);
    expect(text()).toContain('500,000 LBP');
  });

  it('offers no refresh over its read (item 2)', async () => {
    await mount('en');
    expect(text()).not.toMatch(/Refresh/);
    expect(container.querySelector('svg.lucide-refresh-cw')).toBeNull();
  });

  it.each([
    ['ar', ar.dashboard.loadFailed],
    ['en', en.dashboard.loadFailed],
  ] as const)('a failed first read is an error in the page’s language, in %s', async (locale, words) => {
    vi.mocked(getDashboardAnalytics).mockRejectedValue(new Error('down'));
    await mount(locale);
    expect(text()).toContain(words);
  });

  it('a field inspector whose own figures fail to load is told so, not shown zeros', async () => {
    session.role = 'FIELD_INSPECTOR';
    vi.mocked(getMyInspectorProfile).mockRejectedValue(new Error('down'));
    await mount('en');
    expect(text()).toContain(en.dashboard.inspector.loadFailed);
    expect(text()).not.toContain('$0.00');
  });
});
