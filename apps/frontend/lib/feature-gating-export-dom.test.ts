// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { getZones } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ExportTemplateDialog } from '@/components/admin/arrears/export-template-dialog';
import { BuildingFilterBar } from '@/components/admin/buildings/building-filter-bar';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  D3-201: a sector is Cadastre's. The arrears template, cut by a zone or by a building, is cut by a building alone without
  Cadastre and asks for no zone; the census ledger's filter bar draws its sector select only with Cadastre. The real
  dialog and the real bar.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch() {} }),
  usePathname: () => '/t/en/a',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getZones: vi.fn(),
  getParcelBuildings: vi.fn(async () => ({ buildings: [] })),
}));

let container: HTMLDivElement;
let root: Root;
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });
const scopeControl = () => document.body.querySelector(`[aria-label="${en.arrears.export.scope}"]`);

async function mountWith(features: TenantFeatureState | null, element: ReturnType<typeof createElement>): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, features ? createElement(TenantFeaturesProvider, { value: features, children: element }) : element)),
        ),
      }),
    );
  });
  for (let turn = 0; turn < 10; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getZones).mockReset();
  vi.mocked(getZones).mockResolvedValue({ zones: [{ id: 'z1', code: 'Z1', name: 'North', color: '#336699' }] } as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const dialog = () => createElement(ExportTemplateDialog, { open: true, onOpenChange: () => {}, tenant: 't', base: '/t/en/a', token: 'tok', onExported: () => {} });

describe('the arrears template’s scope', () => {
  it.each([
    ['Cadastre on', known('buildings', 'fees', 'arrears', 'cadastre')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
  ])('offers a zone or a building, and reads the zones (%s)', async (_label, features) => {
    await mountWith(features, dialog());
    expect(getZones).toHaveBeenCalled();
    expect(scopeControl(), 'the zone or building switch').toBeTruthy();
    expect(document.body.querySelector('#arrears-export-zone')).toBeTruthy();
  });

  it.each([
    ['Cadastre off', known('buildings', 'fees', 'arrears')],
    ['still loading', { state: 'loading' } as TenantFeatureState],
  ])('is cut by a building alone and reads no zones (%s)', async (_label, features) => {
    await mountWith(features, dialog());
    expect(getZones).not.toHaveBeenCalled();
    expect(scopeControl(), 'the zone or building switch').toBeNull();
    expect(document.body.querySelector('#arrears-export-zone')).toBeNull();
    // the building field is what is left to fill in
    expect(document.body.textContent).toContain(en.arrears.export.parcel);
  });
});

describe('the census ledger’s sector filter', () => {
  const bar = (sectorShown: boolean) =>
    createElement(BuildingFilterBar, {
      locale: 'en',
      values: { zoneId: '', structureType: '', buildingTypeId: '', lifecycleStatus: '', surveyStatus: '', damageLevel: '', withoutEntrance: false, parcelInput: '' } as never,
      zones: [{ id: 'z1', code: 'Z1', name: 'North', color: '#336699' }] as never,
      sectorShown,
      filterOptions: undefined,
      types: [],
      activeFilters: 0,
      onFilter: () => {},
      onToggleEntrance: () => {},
      onParcelInput: () => {},
      onClear: () => {},
    });

  it('draws the select with Cadastre and not without', async () => {
    await mountWith(null, bar(true));
    expect(container.textContent).toContain(en.buildingsLedger.filter.allSectors);
    act(() => root.unmount());
    root = createRoot(container);
    await mountWith(null, bar(false));
    expect(container.textContent).not.toContain(en.buildingsLedger.filter.allSectors);
    // the other filters are untouched
    expect(container.textContent).toContain(en.buildingsLedger.filter.allStructures);
  });
});
