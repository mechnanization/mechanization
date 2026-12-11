// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuildingUnitMatrixView } from '@/components/admin/building-unit-matrix-view';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { CENSUS_WRITE_ROLES, hasRole, VACANCY_CONFIRMER_ROLES } from '@/lib/staff-roles';
import { TenantFeaturesProvider } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  FX-19 (D3-696): the unit's actions are one primary «إضافة شخص إلى الوحدة» and a grid of tiles. Who sees them did not change
  (`canWrite`, so `CENSUS_WRITE_ROLES`; who may confirm vacancy is D-5, D3-673), and a disabled «تأكيد الشغور» now says why in
  text, tied to the button by `aria-describedby`, not only in a `title`.
*/
const STATE = vi.hoisted(() => ({ role: 'SUPER_ADMIN', unitType: 'APARTMENT', tenant: true }));
const ROUTER = vi.hoisted(() => ({ push: () => undefined, replace: () => undefined, back: () => undefined }));
const UNIT_TYPES_QUERY = vi.hoisted(() => ({ data: [] as never[] }));

const unitOf = () => ({
  id: 'unit-1',
  buildingId: 'b-1',
  floor: 2,
  sequence: 1,
  startCol: 1,
  endCol: 2,
  unitCode: 'U02',
  postedNumber: null,
  unitType: STATE.unitType,
  unitTypeId: null,
  side: null,
  unitArea: 120,
  unitStatus: 'RENTED',
  surveyStatus: 'COMPLETE',
  levels: 1,
  notes: null,
  createdAt: '2026-09-10T08:00:00.000Z',
  updatedAt: '2026-09-10T08:00:00.000Z',
  occupants: STATE.tenant
    ? [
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
      ]
    : [],
  visits: [],
  visitCount: 0,
});

const buildingOf = () => ({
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
  units: [unitOf()],
});

vi.mock('next/navigation', () => ({
  useRouter: () => ROUTER,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', async (original) => ({
  ...(await original<typeof import('@/lib/use-staff-session')>()),
  useStaffSession: () => ({ token: 'token', user: { id: 'staff-1', role: STATE.role } }),
  useStaffRole: () => STATE.role,
}));
vi.mock('@/lib/unit-types', async (original) => ({
  ...(await original<typeof import('@/lib/unit-types')>()),
  useUnitTypes: () => UNIT_TYPES_QUERY,
}));
vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<typeof import('@/lib/api-client')>()),
  getBuilding: vi.fn(async () => buildingOf()),
  getBuildingDamage: vi.fn(async () => ({ current: null, history: [] })),
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const L = {
  add: 'Add a person to this unit',
  visit: 'Log a visit',
  vacancy: 'Confirm vacant',
  /** A census writer outside `VACANCY_CONFIRMER_ROLES` reports instead (D-5, D8c, FX-25). */
  report: 'Report vacant',
  damage: 'Assess this unit',
  cases: 'Open a follow-up case',
  width: 'Adjust width',
  correction: 'Correction delete…',
  remove: 'Delete unit',
};

async function mount(role: string, opts: { unitType?: string; tenant?: boolean } = {}): Promise<void> {
  STATE.role = role;
  STATE.unitType = opts.unitType ?? 'APARTMENT';
  STATE.tenant = opts.tenant ?? true;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages: en as never,
      children: createElement(QueryClientProvider, {
        client,
        children: createElement(ToastProvider, {
          children: createElement(TooltipProvider, {
            children: createElement(TenantFeaturesProvider, {
              value: { state: 'known', enabled: ['buildings', 'cases', 'fees'] } as never,
              children: createElement(BuildingUnitMatrixView, {
                tenant: 'albazourieh',
                locale: 'en',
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
  await screen.findByText('BLD-101-U02');
}

const has = (name: string): boolean => screen.queryByRole('button', { name }) !== null;

describe('the unit’s actions on the matrix, by role', () => {
  for (const role of ['FIELD_INSPECTOR', 'COLLECTOR', 'ADMINISTRATIVE_OFFICER', 'SUPER_ADMIN']) {
    it(`${role} sees what the census write roles see`, async () => {
      await mount(role);
      const writes = hasRole(CENSUS_WRITE_ROLES, role);
      const confirms = hasRole(VACANCY_CONFIRMER_ROLES, role);
      for (const name of [L.add, L.visit, L.damage, L.cases, L.width]) expect(has(name), name).toBe(writes);
      expect(has(L.vacancy), L.vacancy).toBe(writes && confirms);
      expect(has(L.report), L.report).toBe(writes && !confirms);
      // The one-tap delete needs an empty unit, and the correction delete is SUPER_ADMIN's alone.
      expect(has(L.correction)).toBe(writes && role === 'SUPER_ADMIN');
      expect(has(L.remove)).toBe(false);
    });
  }

  it('prints why «Confirm vacant» is disabled, as text the button is described by', async () => {
    await mount('SUPER_ADMIN');
    const button = screen.getByRole('button', { name: L.vacancy });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.hasAttribute('title')).toBe(false);
    const reasonId = button.getAttribute('aria-describedby');
    expect(reasonId).toBeTruthy();
    const reason = document.getElementById(reasonId as string);
    expect(reason?.textContent).toMatch(/tenant or occupant is recorded here/);
  });

  it('has no reason and an enabled button for an empty unit, which can also be deleted', async () => {
    await mount('FIELD_INSPECTOR', { tenant: false });
    const button = screen.getByRole('button', { name: L.report });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(button.hasAttribute('aria-describedby')).toBe(false);
    expect(has(L.remove)).toBe(true);
  });

  it('gives a structural unit the width edit only', async () => {
    await mount('SUPER_ADMIN', { unitType: 'PILOTIS' });
    expect(has(L.width)).toBe(true);
    for (const name of [L.add, L.visit, L.vacancy, L.damage, L.cases]) expect(has(name), name).toBe(false);
  });
});
