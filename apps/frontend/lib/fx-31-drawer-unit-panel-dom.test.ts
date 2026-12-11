// @vitest-environment jsdom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BuildingUnitMatrixDrawer } from '@/components/admin/building-unit-matrix-drawer';
import { BuildingUnitMatrixView } from '@/components/admin/building-unit-matrix-view';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { updateUnit } from '@/lib/api-client';
import { CENSUS_WRITE_ROLES, hasRole, VACANCY_CONFIRMER_ROLES } from '@/lib/staff-roles';
import { TenantFeaturesProvider } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  FX-31 (D3-708): the cases page's drawer renders the matrix's unit panel instead of its own copy, so the two offer the
  same actions to the same roles. Pinned here, per role, on the same unit: a role the matrix gives an action, the drawer
  gives; the one difference is the width edit, which needs the matrix's grid (the drawer lists units, it does not draw
  them), and the unit's area, which the drawer gains.
*/
const STATE = vi.hoisted(() => ({ role: 'SUPER_ADMIN', tenant: true }));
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
  useParams: () => ({ adminPath: 'admin-portal' }),
}));
vi.mock('@/lib/use-staff-session', async (original) => ({
  ...(await original<typeof import('@/lib/use-staff-session')>()),
  useStaffSession: () => ({ token: 'token', user: { id: 'staff-1', role: STATE.role } }),
  useStaffRole: () => STATE.role,
  useStaffViewer: () => ({ id: 'staff-1' }),
}));
vi.mock('@/lib/unit-types', async (original) => ({
  ...(await original<typeof import('@/lib/unit-types')>()),
  useUnitTypes: () => UNIT_TYPES_QUERY,
}));
vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<typeof import('@/lib/api-client')>()),
  getBuilding: vi.fn(async () => buildingOf()),
  getBuildingDamage: vi.fn(async () => ({ current: null, history: [] })),
  updateUnit: vi.fn(async () => ({})),
}));

beforeEach(() => {
  vi.mocked(updateUnit).mockClear();
  // jsdom has no matchMedia: a wide screen, motion allowed.
  window.HTMLElement.prototype.scrollIntoView = () => undefined;
  window.matchMedia = ((query: string) => ({
    matches: query.includes('min-width'),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
    onchange: null,
  })) as never;
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const L = {
  add: 'Add a person to this unit',
  visit: 'Log a visit',
  vacancy: 'Confirm vacant',
  report: 'Report vacant',
  damage: 'Assess this unit',
  cases: 'Open a follow-up case',
  width: 'Adjust width',
  correction: 'Correction delete…',
  remove: 'Delete unit',
  saveArea: 'Save area',
};
const SHARED = [L.add, L.visit, L.vacancy, L.report, L.damage, L.cases, L.correction, L.remove];

const providers = (child: ReturnType<typeof createElement>) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(NextIntlClientProvider, {
    locale: 'en',
    messages: en as never,
    children: createElement(QueryClientProvider, {
      client,
      children: createElement(ToastProvider, {
        children: createElement(TooltipProvider, {
          children: createElement(TenantFeaturesProvider, {
            value: { state: 'known', enabled: ['buildings', 'cases', 'fees'] } as never,
            children: child,
          }),
        }),
      }),
    }),
  });
};

async function mountMatrix(role: string, tenant = true): Promise<void> {
  STATE.role = role;
  STATE.tenant = tenant;
  render(
    providers(
      createElement(BuildingUnitMatrixView, {
        tenant: 'albazourieh',
        locale: 'en',
        adminPath: 'admin-portal',
        buildingId: 'b-1',
        selectedUnitId: 'unit-1',
        onSelectUnit: () => undefined,
      }),
    ),
  );
  await screen.findByText('BLD-101-U02');
}

async function mountDrawer(role: string, tenant = true): Promise<void> {
  STATE.role = role;
  STATE.tenant = tenant;
  render(
    providers(
      createElement(BuildingUnitMatrixDrawer, {
        open: true,
        onClose: () => undefined,
        tenant: 'albazourieh',
        token: 'token',
        buildingId: 'b-1',
        canWrite: hasRole(CENSUS_WRITE_ROLES, role),
        focusUnitId: 'unit-1',
        locale: 'en',
      }),
    ),
  );
  await screen.findByText('BLD-101-U02');
}

const has = (name: string): boolean => screen.queryByRole('button', { name }) !== null;
const offered = (): string[] => SHARED.filter(has);

describe('the cases drawer offers a unit what the matrix offers it, role by role (FX-31)', () => {
  for (const role of ['FIELD_INSPECTOR', 'COLLECTOR', 'ADMINISTRATIVE_OFFICER', 'SUPER_ADMIN', 'VIEWER']) {
    it(`${role}: the same actions on the same unit`, async () => {
      await mountMatrix(role);
      const onMatrix = offered();
      cleanup();
      await mountDrawer(role);
      expect(offered()).toEqual(onMatrix);

      // And they are the ones the role's rights say (D-5: only the confirming roles confirm; the rest report).
      const writes = hasRole(CENSUS_WRITE_ROLES, role);
      const confirms = hasRole(VACANCY_CONFIRMER_ROLES, role);
      expect(has(L.add)).toBe(writes);
      expect(has(L.vacancy)).toBe(writes && confirms);
      expect(has(L.report)).toBe(writes && !confirms);
    });
  }

  it('leaves out the width edit, which needs the matrix’s grid, and keeps it on the matrix', async () => {
    await mountMatrix('SUPER_ADMIN');
    expect(has(L.width)).toBe(true);
    cleanup();
    await mountDrawer('SUPER_ADMIN');
    expect(has(L.width)).toBe(false);
  });

  it('gains the unit’s area, editable for the roles that write and read-only for a viewer', async () => {
    await mountDrawer('FIELD_INSPECTOR');
    expect((screen.getByDisplayValue('120') as HTMLInputElement).readOnly).toBe(false);
    cleanup();
    await mountDrawer('VIEWER');
    expect((screen.getByDisplayValue('120') as HTMLInputElement).readOnly).toBe(true);
  });

  it('says why «Confirm vacant» is disabled as text the button is described by (CTL-8)', async () => {
    await mountDrawer('SUPER_ADMIN');
    const button = screen.getByRole('button', { name: L.vacancy });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.hasAttribute('title')).toBe(false);
    const reason = document.getElementById(button.getAttribute('aria-describedby') as string);
    expect(reason?.textContent).toMatch(/tenant or occupant is recorded here/);
  });

  it('writes the area once when «Save area» is pressed twice before the first answer', async () => {
    let release: () => void = () => undefined;
    vi.mocked(updateUnit).mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve({} as never);
        }),
    );
    await mountDrawer('FIELD_INSPECTOR');
    fireEvent.change(screen.getByDisplayValue('120'), { target: { value: '95' } });
    const save = screen.getByRole('button', { name: L.saveArea });
    // Both presses inside one batch: React has not re-rendered `busy` between them, so only the ref can stop the second.
    act(() => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    expect(updateUnit).toHaveBeenCalledTimes(1);
    expect(vi.mocked(updateUnit).mock.calls[0]?.[3]).toEqual({ unitArea: 95 });
    release();
    await waitFor(() => expect(screen.queryByRole('button', { name: L.saveArea })).not.toBeNull());
  });
});
