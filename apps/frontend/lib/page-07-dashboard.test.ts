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
  figures, the cards of the grid (DR-10), the captions, the two charts' titles and tables and the inspector's own
  section. The charts are stood in for by their words (jsdom draws no SVG worth reading).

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

describe('the dashboard’s words, in both languages (the net)', () => {
  it.each([
    [
      'ar',
      [
        '3 أسرة بلا عدد أفراد مسجّل', '3,100 أسرة', 'متوسط 3.8 أفراد', '1,912 وحدة في 713 مبنى', '42 فاتورة · 15% من الرسوم', 'نسبة التحصيل 75%',
        'أنواع الوحدات', 'من قائمة البلدية', 'شقة', 'محل', 'مطعم',
        'المباني والوحدات', '713 مبنى · 1,912 وحدة', 'محتسبة من مسح المباني', 'سُجّلت 900 بطاقة عقارية على 600 من هذه المباني، و113 مبنى',
        'تم استبعاد 4 بطاقة عقارية و6 وحدة مسجّلة مرتين',
        'توزيع أحجام الأسر', 'عدد الأسر المسجّلة حسب عدد أفرادها', 'عدد الأفراد|عدد الأسر', '4 أفراد', 'الأسر بلا عدد أفراد تُحتسب بصفر',
        'التحصيل والمتأخرات شهرياً', 'آخر ٦ أشهر حسب تاريخ الاستحقاق — بـألف ل.ل', 'الشهر|محصّل|متأخر', 'المبالغ بـألف ل.ل محصّل,متأخر',
        'غير مسدّد', 'قيد المراجعة', 'عقارات مسجّلة', 'وحدات مسجّلة',
        'حالة الوحدات', '1,987 وحدة', 'مشغولة من المالك', 'شاغرة مؤكدة', 'شاغرة غير مؤكدة', 'غير محددة الحالة', 'بانتظار تأكيد المكتب: 6',
        'نسبة التحصيل حسب السنة', 'السنة|المطلوب|المحصّل|النسبة', '53%', 'نقداً في البلدية 75%',
        'معفاة من الرسوم: 64', 'بلا مساحة مسجّلة: 112', 'أسر مغتربة: 45 · ملفات لم يُسأل عنها: 61',
        'تقدّم المسح حسب القطاع', '230 من 250 وحدة', 'Sector 1', '99%', 'بلا قطاع', '62%',
        'الأضرار حسب المستوى', '92 مبنى متضرراً', 'وحدات غير صالحة للسكن: 143', 'لم يُكشف عليه: 227',
        'الزيارات الميدانية', '7/12', 'الاثنين', 'لا يوجد جواب 14% (14 من 100)', 'أسر سُجّلت في الفترة نفسها: 40', 'متوسط زيارات المفتّش الواحد في الأسبوع: 38',
        'متأخرات سنوات سابقة', 'المجموع', 'ملغاة: 50,000', 'مشطوبة: 25,000', 'معتمدة دون فاتورة بعد: 80,000',
        'الخزينة', 'Main safe', 'بحوزة الجباة', 'طلبات صرف معلّقة', 'الشهر|إيرادات|نفقات', 'آخر جرد يومي', 'نقص', 'زيادة',
        'طلبات المعاملات', 'متوسط الإنجاز الكلي', '4.2 يوم', 'متوسط المعالجة دون انتظار الدفع: يوم واحد', 'قيد المعالجة', 'الطلبات المفتوحة: 71', 'عمر أقدمها: 23 يوماً',
      ],
    ],
    [
      'en',
      [
        '3 households without registered size', '3,100 households', '3.8 members on average', '1,912 units in 713 buildings', '42 bills · 15% of fees billed', 'Collection Rate 75%',
        'Unit types', 'From the municipality’s own list', 'Apartment', 'Shop', 'Restaurant',
        'Buildings & Units', '713 buildings · 1,912 units', 'Counted from the building census',
        '900 property filing(s) on 600 of these buildings; 113 have none yet.', '4 duplicate property filing(s) and 6 duplicate unit filing(s)',
        'Household Size Distribution', 'Registered households by member count', 'Household Size|Households', '4 members', 'Households without registered size count as zero',
        'Monthly Collection & Arrears', 'Past 6 months by due date — in k LBP', 'Month|Collected|Overdue', 'Amounts in k LBP Collected,Overdue',
        'Unpaid Balance', 'Pending Review', 'Registered Properties', 'Registered Units',
        'Unit status', '1,987 units', 'Owner-occupied', 'Vacant, confirmed', 'Vacant, unconfirmed', 'Status not stated', 'Awaiting office confirmation: 6',
        'Collection rate by year', 'Year|Billed|Collected|Rate', '53%', 'Cash at Municipality 75%',
        'Exempt from fees: 64', 'No recorded area: 112', 'Expatriate households: 45 · Files not asked: 61',
        'Survey progress by zone', '230 of 250 units', '99%', 'In no zone', '62%',
        'Damage by level', '92 damaged buildings', 'Units not fit to live in: 143', 'Not assessed: 227',
        'Field visits', '7/12', 'Monday', 'No answer 14% (14 of 100)', 'Households registered in the same weeks: 40', 'Visits per inspector per week: 38',
        'Old debts from earlier years', 'Total', 'Cancelled: 50,000 LBP', 'Written off: 25,000 LBP', 'Approved, not billed yet: 80,000 LBP',
        'Treasury', 'Main safe', 'Dollar box', '4,150 $', 'Held by collectors', 'Pending expense requests', 'Month|Income|Expenses', 'Last daily count:', 'Short by −10,000 LBP', 'Over by +5 $',
        'A negative income is not drawn', 'Requests', 'Average total turnaround', '4.2 days', 'Average processing, not counting the wait for payment: 1 day', 'In review', 'Open requests: 71', 'Oldest: 23 days',
      ],
    ],
  ] as const)('the figures, cards and charts in %s', async (locale, words) => {
    await mount(locale);
    for (const phrase of words) expect(text(), phrase).toContain(phrase);
    expect(text()).toContain(locale === 'en' ? en.dashboard.kpiPopulation : ar.dashboard.kpiPopulation);
    expect(text()).toContain('12,480');
    // A type with no unit is left out.
    expect(text()).not.toContain(locale === 'en' ? 'Kiosk' : 'كشك');
    expect(container.querySelector('[role="meter"]')?.getAttribute('aria-valuenow')).toBe('75');
  });

  it('lists the municipality’s types largest first, and opens each figure’s own page', async () => {
    await mount('en');
    expect(text()).toMatch(/Apartment.*Shop.*Restaurant/s);
    const hrefs = [...container.querySelectorAll('dl a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/t/en/a/citizens', '/t/en/a/fees', '/t/en/a/fees', '/t/en/a/fees']);
  });

  it('says the unit types could not load, and keeps the rest of the page', async () => {
    unitTypes.data = undefined;
    unitTypes.error = en.unitTypes.loadError;
    await mount('en');
    expect(text()).toContain(en.unitTypes.loadError);
    expect(text()).toContain('12,480');
  });

  it('says «—», not 0%, for a year with nothing billed', async () => {
    await mount('en');
    expect(text()).toContain('2024|0 LBP|0 LBP|—');
  });

  it('gives each of the manager’s cards its own empty state', async () => {
    vi.mocked(getDashboardAnalytics).mockResolvedValue({
      ...(DATA as object),
      manager: {
        units: { byStatus: {}, vacancy: { confirmed: 0, awaiting: 0, neither: 0 }, feeExempt: 0, withoutArea: 0 },
        damage: { byLevel: {}, neverAssessed: 0, uninhabitableUnits: 0 },
        survey: { byZone: [], noZone: { units: 0, surveyed: 0 } },
        visits: { weeks: [], visits: 0, noAnswer: 0, registrations: 0, averagePerInspectorWeek: null },
        nonResidents: { abroad: 0, elsewhereInLebanon: 0, notAsked: 0 },
        collection: { byYear: [], byMethod: [] },
        requests: { byStatus: {}, averageTurnaroundDays: null, averageProcessingDays: null, open: 0, oldestOpenDays: null },
        arrears: { byYear: [] },
        treasury: { active: false },
      },
    } as never);
    await mount('en');
    for (const key of ['unitStatus', 'collection', 'requests', 'survey', 'damage', 'visits', 'arrears'] as const) expect(text()).toContain(en.dashboard[key].empty);
    // Not switched on is its own state, not an empty safe.
    expect(text()).toContain(en.dashboard.treasury.inactive);
    expect(text()).not.toContain(en.dashboard.treasury.pendingRequests);
  });

  it('lists each currency apart, and a month before the go-live as «—», not zero', async () => {
    await mount('en');
    // The figure is isolated, so a minus stays on its left in Arabic.
    expect(text()).toContain('November 2026 · LBP|\u2066−20,000\u2069 LBP|\u206660,000\u2069 LBP');
    expect(text()).toContain('October 2026 · LBP|—|—');
    expect(text()).toContain('November 2026 · USD|\u2066300\u2069 $|\u20660\u2069 $');
    expect(text()).toContain('Amounts in $');
  });

  it('says a count with no difference is matching', async () => {
    const data = DATA as unknown as { manager: { treasury: { lastCount: { wallets: Array<{ difference: number }> } } } };
    const treasury = data.manager.treasury;
    vi.mocked(getDashboardAnalytics).mockResolvedValue({
      ...data,
      manager: { ...data.manager, treasury: { ...treasury, lastCount: { ...treasury.lastCount, wallets: treasury.lastCount.wallets.map((wallet) => ({ ...wallet, difference: 0 })) } } },
    } as never);
    await mount('en');
    expect(text()).toContain(en.dashboard.treasury.matched);
    expect(text()).not.toContain(en.dashboard.treasury.short);
  });

  it('draws each visit day as a cell of a table, and says a day still to come', async () => {
    await mount('en');
    const card = [...container.querySelectorAll('h3')].find((h) => h.textContent === en.dashboard.visits.title)!.closest('header')!.parentElement!;
    const cells = [...card.querySelectorAll('table td')].map((cell) => cell.textContent);
    expect(cells).toEqual(['22', '31', '18', '27', '8', '0', '—Still to come']);
  });

  it('gives an auditor the same cards, with no hole', async () => {
    session.role = 'AUDITOR';
    await mount('en');
    for (const word of [en.unitTypes.title, en.dashboard.units.title, en.dashboard.analytics.familyTitle, en.dashboard.analytics.monthlyTitle]) expect(text(), word).toContain(word);
    // Not the manager's cards or line, even if an answer carried them.
    for (const key of ['unitStatus', 'collection', 'requests', 'survey', 'damage', 'visits', 'arrears', 'treasury'] as const) expect(text()).not.toContain(en.dashboard[key].title);
    expect(text()).not.toContain('Expatriate');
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
