// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuildingUnitMatrixView } from '@/components/admin/building-unit-matrix-view';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TenantFeaturesProvider } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  FX-20 (D3-697): below `lg` the selected unit's panel is a sheet — its title the unit code, an open form replacing the actions with
  a way back, Escape closing it and clearing the selection; from `lg` it is a side panel and no sheet opens.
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

const MEDIA = vi.hoisted(() => ({ desktop: false }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function mount(onSelectUnit = vi.fn()): Promise<ReturnType<typeof vi.fn>> {
  STATE.role = 'FIELD_INSPECTOR';
  STATE.unitType = 'APARTMENT';
  STATE.tenant = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: MEDIA.desktop,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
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
                onSelectUnit,
              }),
            }),
          }),
        }),
      }),
    }),
  );
  await waitFor(() => expect(screen.getAllByText('BLD-101-U02').length).toBeGreaterThan(0));
  return onSelectUnit;
}

const has = (name: string): boolean => screen.queryByRole('button', { name }) !== null;

describe('the selected unit on the matrix, by screen', () => {
  it('opens a sheet below lg, named by the unit code, with the actions', async () => {
    MEDIA.desktop = false;
    await mount();
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('BLD-101-U02');
    expect(has('Add a person to this unit')).toBe(true);
    expect(has('Log a visit')).toBe(true);
    expect(has('Back to actions')).toBe(false);
  });

  it('swaps the actions for the form and back, inside the sheet', async () => {
    MEDIA.desktop = false;
    await mount();
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Log a visit' }));
    await screen.findByRole('button', { name: 'Back to actions' });
    expect(has('Log a visit')).toBe(false);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to actions' }));
    await screen.findByRole('button', { name: 'Log a visit' });
    expect(has('Back to actions')).toBe(false);
  });

  it('closes on Escape and clears the selection', async () => {
    MEDIA.desktop = false;
    const onSelect = await mount();
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => expect(onSelect).toHaveBeenCalledWith(null));
  });

  it('is a side panel from lg: no sheet, the form inline under the actions', async () => {
    MEDIA.desktop = true;
    await mount();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('complementary', { name: 'Selected unit' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Log a visit' }));
    expect(has('Log a visit')).toBe(true);
    expect(has('Back to actions')).toBe(false);
  });
});
