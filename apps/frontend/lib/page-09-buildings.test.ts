// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getLabels } from '@mechanization/shared-schemas';
import { ApiRequestError, deleteBuilding, getBuildingFilterOptions, getBuildings, getZones } from '@/lib/api-client';
import { downloadCsv } from '@/lib/csv';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import BuildingsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/buildings/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-09 (cleanup sprint, 2026-12-01), part 1: the net under «سجل المباني», written against the page before its
  words, columns, filter bar and export moved. It mounts the real page in both languages and pins the five figures and
  the out-of-scope caption, the columns and what each cell says for a building in use, one under construction with a
  retired code and a door number, and one never surveyed or assessed, the row actions, the filter bar, the survey
  filter's caption, the CSV export (its header and rows, as `buildCsv` receives them), and a deletion.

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
  session: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/buildings',
  useSearchParams: () => nav.search,
}));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => nav.session }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getBuildings: vi.fn(),
  getBuildingFilterOptions: vi.fn(),
  getZones: vi.fn(),
  deleteBuilding: vi.fn(),
}));
vi.mock('@/lib/building-types', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/building-types')>()),
  useBuildingTypes: () => ({ data: [] }),
}));
vi.mock('@/lib/csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/csv')>()),
  downloadCsv: vi.fn(),
}));
vi.mock('@/components/admin/building-queue-notice', () => ({ BuildingQueueNotice: () => null }));

const ROW = {
  name: null,
  postedNumber: null,
  sharedParcelNumbers: [],
  zoneName: 'East',
  buildingTypeId: null,
  floorsCount: 3,
  latitude: 33.1,
  longitude: 35.2,
  notes: null,
  matchedPreviousCode: null,
};
const ROWS = [
  {
    ...ROW, id: 'b1', code: 'A1-411-H', name: 'Haddad block', parcelNumber: '411', sharedParcelNumbers: ['412'],
    structureType: 'RESIDENTIAL_BUILDING', lifecycleStatus: 'IN_USE', unitsTotal: 8, unitsSurveyed: 6, damageLevel: 'SAFE_MINOR_DAMAGE',
  },
  {
    ...ROW, id: 'b2', code: 'A1-90-B', postedNumber: '17', matchedPreviousCode: 'A1-88-B', parcelNumber: '90', zoneName: null,
    structureType: 'COMMERCIAL_CENTER', lifecycleStatus: 'UNDER_CONSTRUCTION', unitsTotal: 4, unitsSurveyed: 0, damageLevel: 'UNSAFE_EVACUATE',
  },
  {
    ...ROW, id: 'b3', code: 'A2-7-C', parcelNumber: '7', structureType: 'INDEPENDENT_HOUSE', lifecycleStatus: 'IN_USE',
    unitsTotal: 0, unitsSurveyed: 0, damageLevel: null,
  },
];
const SUMMARY = { buildings: 3, unitsSurveyed: 6, unitsTotal: 12, damaged: 1, unitsUnsurveyed: 6, withoutEntrance: 2, unitsOutOfScope: 4 };
const PAGE = { buildings: ROWS, total: 3, summary: SUMMARY };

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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(BuildingsPage, { params: params as never }))),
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
const buttons = (name: string) =>
  [...document.body.querySelectorAll('button')].filter((node) => node.textContent?.trim() === name || node.getAttribute('aria-label') === name);
async function press(node: Element | null | undefined): Promise<void> {
  expect(node).toBeTruthy();
  await act(async () => (node as HTMLElement).click());
  await settle();
}

beforeEach(() => {
  nav.search = new URLSearchParams();
  nav.router.push.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  vi.mocked(getBuildings).mockReset().mockResolvedValue(PAGE as never);
  vi.mocked(getBuildingFilterOptions).mockReset().mockResolvedValue({
    structureTypes: ['RESIDENTIAL_BUILDING', 'COMMERCIAL_CENTER'],
    buildingTypeIds: [],
    lifecycleStatuses: ['IN_USE', 'UNDER_CONSTRUCTION'],
    surveyStatuses: ['NOT_SURVEYED', 'COMPLETE'],
    damageLevels: ['SAFE_MINOR_DAMAGE', 'UNSAFE_EVACUATE'],
  } as never);
  vi.mocked(getZones).mockReset().mockResolvedValue({ zones: [{ id: 'z1', name: 'East' }] } as never);
  vi.mocked(deleteBuilding).mockReset();
  vi.mocked(downloadCsv).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const WORDS = {
  ar: {
    page: [
      'تصدير CSV', 'مبنى جديد', 'عدد المباني', 'الوحدات الممسوحة', '6 من 12', 'مبانٍ متضررة', 'وحدات غير ممسوحة', 'بلا مدخل مُثبت',
      '4 وحدة مستثناة من هذه الأرقام (مبانٍ لا يمكن أن تؤوي أسراً)', 'سجل المباني', 'الرمز', 'الاسم', 'العقار', 'القطاع', 'المنشأة',
      'المسح', 'الحالة الإنشائية', 'إجراء', 'كان ', 'مكتوب: ', 'بلا قطاع', 'لا مصفوفة بعد', 'لم يُكشف عليه', '(75%)', 'تصفية:', 'بلا مدخل', '3 مبنى',
    ],
    named: ['فتح مصفوفة الوحدات', 'تعديل', 'حذف', 'بحث في المباني', 'ابحث بالرمز أو الاسم أو الرقم المكتوب أو رقم العقار…', 'رقم العقار'],
    exportBtn: 'تصدير CSV',
    header: ['الرمز', 'الاسم', 'الرقم المكتوب', 'رقم العقار', 'العقارات المشتركة', 'القطاع', 'نوع المنشأة', 'الحالة الإنشائية', 'عدد الطوابق', 'عدد الوحدات', 'الممسوحة', 'غير الممسوحة', 'حالة الضرر', 'خط العرض', 'خط الطول', 'ملاحظات'],
    exported: ['تم تصدير سجل المباني', '3 مبنى، وفق الفلاتر المطبّقة.'],
    delete: 'حذف',
    deleteDialog: ['حذف المبنى', 'سيُحذف المبنى', 'مع', '8 وحدة تابعة له. يُرفض الحذف إذا كان أحد مسجَّلاً كساكن', 'إلغاء'],
    deleted: 'تم حذف المبنى',
    surveyCaption: 'فلتر المسح يعرض كل مبنى فيه وحدة واحدة على الأقل بهذه الحالة — وحدة واحدة غير ممسوحة تكفي.',
  },
  en: {
    page: [
      'Export CSV', 'New Building', 'Buildings', 'Units surveyed', '6 of 12', 'Damaged buildings', 'Unsurveyed units', 'No entrance placed',
      '4 units excluded from these figures (buildings that cannot hold households)', 'Census Ledger', 'Code', 'Name', 'Parcel', 'Sector',
      'Structure', 'Surveyed', 'Condition', 'Actions', 'Was ', 'Door: ', 'Unassigned', 'No matrix yet', 'Not assessed', '(75%)', 'Filter:', 'No entrance', '3 buildings',
    ],
    named: ['Open the unit matrix', 'Edit', 'Delete', 'Search buildings', 'Search by code, name, posted number or parcel…', 'Parcel #'],
    exportBtn: 'Export CSV',
    header: ['Code', 'Name', 'Posted number', 'Parcel', 'Shared parcels', 'Sector', 'Structure', 'Construction status', 'Floors', 'Units', 'Surveyed', 'Unsurveyed', 'Condition', 'Latitude', 'Longitude', 'Notes'],
    exported: ['Census exported', '3 building(s), matching the current filters.'],
    delete: 'Delete',
    deleteDialog: ['Delete Building', 'Building A1-411-H', 'and its 8 unit(s) will be deleted. This is refused if', 'Cancel'],
    deleted: 'Building deleted',
    surveyCaption: 'A survey filter shows every building with at least one unit in that state — one unsurveyed flat is enough.',
  },
} as const;

describe('«سجل المباني», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the figures, the columns, each kind of row and the filters, in %s', async (locale) => {
    const words = WORDS[locale];
    const labels = getLabels(locale);
    await mount(locale);
    for (const phrase of [
      ...words.page, 'A1-411-H', 'Haddad block', '+412', 'A1-88-B', '17', labels.structureType.RESIDENTIAL_BUILDING,
      labels.buildingLifecycle.UNDER_CONSTRUCTION, labels.damageLevel.SAFE_MINOR_DAMAGE, labels.damageLevel.UNSAFE_EVACUATE,
    ]) {
      expect(text(), phrase).toContain(phrase);
    }
    for (const phrase of words.named) expect(named(), phrase).toContain(phrase);
    expect(getBuildings).toHaveBeenCalledWith('t', 'tok', expect.objectContaining({ limit: 25, offset: 0 }), expect.anything());

    await press(buttons(words.named[0])[0]);
    expect(nav.router.push).toHaveBeenCalledWith(`/t/${locale}/a/buildings/b1/matrix`);
  });

  it.each(['ar', 'en'] as const)('the survey filter says what it narrows to, in %s', async (locale) => {
    nav.search = new URLSearchParams('survey=NOT_SURVEYED');
    await mount(locale);
    expect(text()).toContain(WORDS[locale].surveyCaption);
    expect(getBuildings).toHaveBeenCalledWith('t', 'tok', expect.objectContaining({ surveyStatus: 'NOT_SURVEYED' }), expect.anything());
  });

  it.each(['ar', 'en'] as const)('the CSV export: its header, its rows and its toast, in %s', async (locale) => {
    const words = WORDS[locale];
    const labels = getLabels(locale);
    await mount(locale);
    await press(buttons(words.exportBtn)[0]);
    expect(getBuildings).toHaveBeenCalledWith('t', 'tok', expect.objectContaining({ limit: 500, offset: 0 }));
    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [filename, content] = vi.mocked(downloadCsv).mock.calls[0];
    expect(filename).toMatch(/^building-census-t-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = content.replace(/^﻿/, '').split(/\r?\n/);
    // `csvCell` quotes every cell.
    expect(lines[0]).toBe(words.header.map((cell) => `"${cell}"`).join(','));
    expect(lines[1]).toContain('"A1-411-H","Haddad block","","411","412","East",');
    expect(lines[1]).toContain(labels.damageLevel.SAFE_MINOR_DAMAGE);
    expect(lines[2]).toContain(labels.buildingLifecycle.UNDER_CONSTRUCTION);
    for (const phrase of words.exported) expect(text(), phrase).toContain(phrase);
  });

  it.each(['ar', 'en'] as const)('a deletion, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(deleteBuilding).mockResolvedValue(undefined as never);
    await mount(locale);
    await press(buttons(words.delete)[0]);
    for (const phrase of words.deleteDialog) expect(text(), phrase).toContain(phrase);
    const confirm = [...document.body.querySelectorAll('[role="alertdialog"] button, [role="dialog"] button')].find(
      (node) => node.textContent?.trim() === words.delete,
    );
    await press(confirm);
    expect(deleteBuilding).toHaveBeenCalledWith('t', 'tok', 'b1');
    expect(text()).toContain(words.deleted);
  });
});

describe('«سجل المباني»’s contract (PAGE-09)', () => {
  const ARABIC = /[؀-ۿ]/;
  const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);

  it('says nothing in Arabic on /en/, the delete dialog included', async () => {
    await mount('en');
    expect(text()).not.toMatch(ARABIC);
    expect(named().join(' ')).not.toMatch(ARABIC);
    await press(buttons('Delete')[0]);
    expect(text()).not.toMatch(ARABIC);
  });

  it.each([
    ['ar', ar.buildingsLedger.loadFailed],
    ['en', en.buildingsLedger.loadFailed],
  ] as const)('a failed re-read keeps the rows and the figures, and says so (%s)', async (locale, failed) => {
    const client = await mount(locale);
    vi.mocked(getBuildings).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['buildings', 't'] });
    });
    await settle();
    expect(text()).toContain('A1-411-H');
    expect(text()).toContain(WORDS[locale].page.find((phrase) => /6 (من|of) 12/.test(phrase))!);
    expect(text()).toContain(failed);
  });

  it('a failed first read is the table’s, with no rows', async () => {
    vi.mocked(getBuildings).mockRejectedValue(offline());
    await mount('en');
    expect(text()).not.toContain('A1-411-H');
    expect(text()).toContain(en.buildingsLedger.table.loadError);
  });

  it('reads the census for one export per double press', async () => {
    let answer: (value: unknown) => void = () => {};
    await mount('en');
    vi.mocked(getBuildings).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    const exportButton = buttons('Export CSV')[0];
    await act(async () => {
      exportButton.click();
      exportButton.click();
    });
    expect(vi.mocked(getBuildings).mock.calls.filter((call) => call[2]?.limit === 500)).toHaveLength(1);
    await act(async () => answer(PAGE));
    await settle();
    expect(downloadCsv).toHaveBeenCalledTimes(1);
  });
});
