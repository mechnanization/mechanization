// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuildingUnitMatrixView } from '@/components/admin/building-unit-matrix-view';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TenantFeaturesProvider } from '@/lib/tenant-features';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  FX-18 (D3-695): the matrix's selected-unit panel moved into its own component, with no change to what it draws. The real
  `BuildingUnitMatrixView` over a mocked API, one unit selected and each action opened in turn, in both locales; the markup
  is held in `__snapshots__/` and must not move when the panel does. Written against the code before the move, so the
  snapshot is the old markup: a diff here is a change to the screen, never a regenerated baseline.
  FX-19 (D3-696) changed the actions block on purpose (a primary and 56px tiles), so that part of the baseline was regenerated
  once, in that commit; the rest of the panel is unchanged.
  Regenerated again on purpose on 2026-12-14: the occupants are drawn as cards at every width (`compact`), as the
  table printed its columns over each other in this panel. Only classes moved, on the table and on the card list.
*/
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const unit = {
  id: 'unit-1',
  buildingId: 'b-1',
  floor: 2,
  sequence: 1,
  startCol: 1,
  endCol: 2,
  unitCode: 'U02',
  postedNumber: null,
  unitType: 'APARTMENT',
  unitTypeId: null,
  side: null,
  unitArea: 120,
  unitStatus: 'RENTED',
  surveyStatus: 'COMPLETE',
  levels: 1,
  notes: null,
  createdAt: '2026-09-10T08:00:00.000Z',
  updatedAt: '2026-09-10T08:00:00.000Z',
  occupants: [
    {
      id: 'occ-1',
      unitId: 'unit-1',
      citizenId: 'c-1',
      citizenName: 'سمير حداد',
      role: 'OWNER',
      shares: null,
      fromDate: '2026-09-10T08:00:00.000Z',
      toDate: null,
      registrationId: null,
    },
    {
      id: 'occ-2',
      unitId: 'unit-1',
      citizenId: 'c-2',
      citizenName: 'ريما نصر',
      role: 'TENANT',
      shares: null,
      fromDate: '2026-09-11T08:00:00.000Z',
      toDate: null,
      registrationId: null,
    },
  ],
  visits: [],
  visitCount: 0,
};

const building = {
  id: 'b-1',
  parcelNumber: '9101',
  codeSuffix: '101',
  code: 'BLD-101',
  name: null,
  postedNumber: null,
  structureType: 'RESIDENTIAL_BUILDING',
  lifecycleStatus: 'IN_USE',
  latitude: 33.8,
  longitude: 35.5,
  floorsCount: 3,
  basementsCount: 0,
  unitsTotal: 1,
  unitsSurveyed: 1,
  notes: null,
  zoneCode: null,
  zoneName: null,
  units: [unit],
};

// Stable across renders, as the real hooks are: `load` depends on the router, so a new object each render reloads forever.
const UNIT_TYPES_QUERY = vi.hoisted(() => ({ data: [] as never[] }));
const ROUTER = vi.hoisted(() => ({ push: () => undefined, replace: () => undefined, back: () => undefined }));

vi.mock('next/navigation', () => ({
  useRouter: () => ROUTER,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', async (original) => ({
  ...(await original<typeof import('@/lib/use-staff-session')>()),
  useStaffSession: () => ({ token: 'token', user: { id: 'staff-1', role: 'SUPER_ADMIN' } }),
  useStaffRole: () => 'SUPER_ADMIN',
}));
vi.mock('@/lib/unit-types', async (original) => ({
  ...(await original<typeof import('@/lib/unit-types')>()),
  useUnitTypes: () => UNIT_TYPES_QUERY,
}));
vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<typeof import('@/lib/api-client')>()),
  getBuilding: vi.fn(async () => building),
  getBuildingDamage: vi.fn(async () => ({ current: null, history: [] })),
  listCitizens: vi.fn(async (_tenant, _token, filter) => {
    const items = filter.search === 'Test Citizen' ? [{ id: 'c-3', fullName: 'Test Citizen', isActive: true }] : [];
    return { items, total: items.length };
  }),
}));

const ACTIONS = [
  { key: 'none', en: null, ar: null },
  { key: 'occupant', en: 'Add a person to this unit', ar: 'إضافة شخص إلى الوحدة' },
  { key: 'visit', en: 'Log a visit', ar: 'تسجيل زيارة' },
  { key: 'vacancy', en: 'Confirm vacant', ar: 'تأكيد الشغور' },
  { key: 'damage', en: 'Assess this unit', ar: 'كشف ضرر على الوحدة' },
  { key: 'case', en: 'Open a follow-up case', ar: 'فتح حالة متابعة' },
  { key: 'resize', en: 'Adjust width', ar: 'تعديل عرض الوحدة' },
] as const;

/** The panel's root: the box the unit's code line sits in. */
function panelOf(): HTMLElement {
  const panel = screen.getByText('BLD-101-U02').closest('div.space-y-4');
  expect(panel).not.toBeNull();
  return panel as HTMLElement;
}

/** The panel's markup, with React's `useId` numbers (which depend on what the file rendered before) taken out. */
const markupOf = (panel: HTMLElement): string => panel.outerHTML.replace(/:r[0-9a-z]+:/g, ':id:');

describe('the selected unit’s panel on the matrix', () => {
  /*
    One mount per locale, the actions opened one after another in it: pressing another action's button replaces the open
    one, as it does for an officer. (Mounting the view afresh for each action is what a second test does not survive:
    the run hangs once an action's form has been opened and unmounted.)
  */
  for (const locale of ['en', 'ar'] as const) {
    it(`draws the same markup under every action (${locale})`, async () => {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const features = { state: 'known', enabled: ['buildings', 'cases', 'fees'] } as never;
      render(
        createElement(NextIntlClientProvider, {
          locale,
          messages: (locale === 'en' ? en : ar) as never,
          children: createElement(QueryClientProvider, {
            client,
            children: createElement(ToastProvider, {
              children: createElement(TooltipProvider, {
                children: createElement(TenantFeaturesProvider, {
                  value: features,
                  children: createElement(BuildingUnitMatrixView, {
                    tenant: 'albazourieh',
                    locale,
                    adminPath: 'admin-portal',
                    buildingId: 'b-1',
                    selectedUnitId: 'unit-1',
                    onSelectUnit: () => undefined,
                  }),
                }),
              }),
            }),
          }),
        }),
      );
      // The panel is drawn once the building has loaded: its code line is the first thing in it.
      await screen.findByText('BLD-101-U02');
      for (const action of ACTIONS) {
        if (action[locale]) fireEvent.click(await screen.findByRole('button', { name: action[locale] }));
        expect(markupOf(panelOf())).toMatchSnapshot(action.key);
      }

      const areaEditor = document.getElementById('unit-area-unit-1');
      expect(areaEditor?.closest('[hidden]')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: locale === 'en' ? ACTIONS[1].en : ACTIONS[1].ar }));
      const search = screen.getByRole('textbox', { name: locale === 'en' ? /Find the citizen/ : /ابحث عن المواطن/ });
      expect(areaEditor?.closest('[hidden]')).not.toBeNull();
      expect(document.getElementById('occupant-role')).toBeNull();
      expect(document.getElementById('occupant-unit-area')).toBeNull();

      fireEvent.change(search, { target: { value: 'Missing Citizen' } });
      await screen.findByText(locale === 'en' ? 'No match in the register.' : 'لا نتيجة في السجل.');
      expect(document.querySelector('a[href*="unitId=unit-1"][href*="residence=ESTATE"]')).not.toBeNull();
      expect(document.getElementById('occupant-role')).toBeNull();
      expect(document.getElementById('occupant-unit-area')).toBeNull();

      fireEvent.change(search, { target: { value: 'Test Citizen' } });
      const match = await screen.findByRole('button', { name: 'Test Citizen' });
      expect(screen.getByText(locale === 'en'
        ? 'Not one of these? Open a new file for this unit:'
        : 'ليس بينهم؟ افتح ملفاً جديداً لهذه الوحدة:')).toBeTruthy();
      expect(document.querySelector('a[href*="unitId=unit-1"][href*="residence=RESIDENT"]')).not.toBeNull();
      fireEvent.click(match);
      expect(document.getElementById('occupant-role')).toBe(document.activeElement);
      expect(document.getElementById('occupant-unit-area')).toBeNull();
      expect(screen.getByText(locale === 'en' ? /Recorded area: 120/ : /المساحة المسجَّلة: 120/)).toBeTruthy();

      fireEvent.click(screen.getByRole('button', { name: locale === 'en' ? 'Change' : 'تغيير' }));
      expect(document.getElementById('occupant-role')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: locale === 'en' ? ACTIONS[1].en : ACTIONS[1].ar }));
      expect(areaEditor?.closest('[hidden]')).toBeNull();
    });
  }
});
