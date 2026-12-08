// @vitest-environment jsdom
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { UnitTypeView } from '@mechanization/shared-schemas';
import { CardUnitTypesProvider } from '@/components/citizen/card-unit-types';
import type { PropertyDraft } from '@/components/citizen/property-card';
import ar from '../messages/ar.json';

/*
  «إضافة وحدة» inside a citizen's مبنى card (BF-82): the census unit it adds is filed under the type chosen
  from the municipality's list, the same list the card's lines pick from (BF-23), so a مسجد added here is
  sent as its type and not as the base «مكتب». With no list (an offline device that never read it) the select
  offers the bases and sends no id. A tile names a unit by its type.

  The building is served from the client's cache (`peekBuilding`), so nothing is fetched; `addUnit` is the
  spy. The select is stood in for (Radix lists do not open in jsdom): the stand-in records the open «نوع
  الوحدة» select's value and options.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface SelectSeen {
  value: string;
  options: string[];
  onValueChange: (value: string) => void;
}
const seen = vi.hoisted(() => ({ select: null as SelectSeen | null }));
vi.mock('@/components/ui/select', async () => {
  const { createElement: h, Children: C, isValidElement: valid } = await import('react');
  const optionsOf = (children: ReactNode): string[] =>
    C.toArray(children).flatMap((child) => {
      if (!valid<{ value?: string; children?: ReactNode }>(child)) return [];
      if (typeof child.props.value === 'string') return [child.props.value];
      return optionsOf(child.props.children);
    });
  return {
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: ReactNode }) => {
      seen.select = { value, options: optionsOf(children), onValueChange };
      return h('div', null, children);
    },
    SelectTrigger: ({ children }: { children: ReactNode }) => h('span', null, children),
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => h('div', null, children),
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => h('span', { 'data-value': value }, children),
  };
});

const BUILDING_ID = 'b0000000-0000-4000-8000-000000000001';
const unitRow = (over: Record<string, unknown>) => ({
  id: 'u0000000-0000-4000-8000-000000000001',
  buildingId: BUILDING_ID,
  unitCode: '0001',
  unitType: 'OFFICE',
  unitTypeId: null,
  floor: 0,
  sequence: 1,
  side: null,
  unitArea: null,
  postedNumber: null,
  unitStatus: null,
  surveyStatus: 'SURVEYED',
  occupants: [],
  visits: [],
  visitCount: 0,
  ...over,
});
const building = (units: unknown[]) => ({
  id: BUILDING_ID,
  code: 'A1-100-A',
  parcelNumber: '100',
  structureType: 'RESIDENTIAL_BUILDING',
  floorsCount: 2,
  basementsCount: 0,
  zoneCode: null,
  zoneName: null,
  units,
});

const api = vi.hoisted(() => ({
  detail: null as unknown,
  addUnit: vi.fn(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return {
    ...actual,
    addUnit: api.addUnit,
    peekBuilding: () => api.detail,
    getBuildingCached: async () => api.detail,
    peekParcelBuildings: () => ({ buildings: [api.detail] }),
    getParcelBuildings: async () => ({ buildings: [api.detail] }),
  };
});

const type = (id: string, nameAr: string, baseType: UnitTypeView['baseType'], over: Partial<UnitTypeView> = {}): UnitTypeView => ({
  id,
  nameAr,
  nameEn: null,
  baseType,
  isSystem: false,
  isActive: true,
  sortOrder: 50,
  figureKey: null,
  unitCount: 0,
  ...over,
});
const FLAT = type('a0000000-0000-4000-8000-000000000001', 'شقة', 'APARTMENT', { isSystem: true, sortOrder: 1 });
const OFFICE = type('a0000000-0000-4000-8000-000000000002', 'مكتب', 'OFFICE', { isSystem: true, sortOrder: 2 });
const HOUSE = type('a0000000-0000-4000-8000-000000000003', 'منزل مستقل', 'INDEPENDENT_HOUSE', { isSystem: true, sortOrder: 3 });
const MOSQUE = type('a0000000-0000-4000-8000-000000000004', 'مسجد', 'OFFICE');
const TYPES = [FLAT, OFFICE, HOUSE, MOSQUE];

let container: HTMLDivElement;
let root: Root;

async function mount(types: readonly UnitTypeView[]): Promise<void> {
  const { BuildingUnitPicker } = await import('@/components/admin/building-unit-picker');
  const draft = { propertyType: 'BUILDING', propertyNumber: '100', buildingId: BUILDING_ID, units: [] } as unknown as PropertyDraft;
  await act(async () =>
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'ar',
        messages: ar as never,
        children: createElement(CardUnitTypesProvider, {
          value: types,
          children: createElement(BuildingUnitPicker, { tenant: 't', token: 'x', draft, onChange: () => undefined, locale: 'ar' }),
        }),
      }),
    ),
  );
}

function buttonNamed(name: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((candidate) => candidate.textContent?.trim() === name);
  if (!button) throw new Error(`no «${name}» button`);
  return button;
}
async function click(name: string): Promise<void> {
  await act(async () => buttonNamed(name).click());
}
const select = (): SelectSeen => {
  if (!seen.select) throw new Error('no «نوع الوحدة» select');
  return seen.select;
};

beforeEach(() => {
  seen.select = null;
  api.addUnit.mockReset();
  api.addUnit.mockImplementation(async (_tenant: string, _token: string, _id: string, input: { floor: number; unitType: string; unitTypeId?: string }) =>
    unitRow({ id: 'u0000000-0000-4000-8000-000000000099', unitCode: '0002', sequence: 2, floor: input.floor, unitType: input.unitType, unitTypeId: input.unitTypeId ?? null }),
  );
  api.detail = building([unitRow({ unitTypeId: MOSQUE.id })]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('«إضافة وحدة» on a citizen’s مبنى card', () => {
  it('offers the municipality’s types, no منزل مستقل, and sends a chosen type’s id with its base', async () => {
    await mount(TYPES);
    await click('إضافة وحدة إلى هذا المبنى');
    expect(select().options).toEqual([FLAT.id, OFFICE.id, MOSQUE.id]);
    // The structure's suggestion (a flat in a residential building) sits on its system type.
    expect(select().value).toBe(FLAT.id);

    await act(async () => select().onValueChange(MOSQUE.id));
    await click('إضافة');
    expect(api.addUnit).toHaveBeenCalledTimes(1);
    expect(api.addUnit.mock.calls[0]?.[3]).toMatchObject({ unitType: 'OFFICE', unitTypeId: MOSQUE.id });
  });

  it('with no list, offers the bases and sends the base alone', async () => {
    await mount([]);
    await click('إضافة وحدة إلى هذا المبنى');
    expect(select().options).toContain('SHOP');
    expect(select().options).not.toContain('INDEPENDENT_HOUSE');
    expect(select().value).toBe('APARTMENT');

    await act(async () => select().onValueChange('OFFICE'));
    await click('إضافة');
    const sent = api.addUnit.mock.calls[0]?.[3] as Record<string, unknown>;
    expect(sent).toMatchObject({ unitType: 'OFFICE' });
    expect(sent).not.toHaveProperty('unitTypeId');
  });

  it('names a tile by its unit’s type', async () => {
    await mount(TYPES);
    expect(container.textContent).toContain('مسجد');
  });
});
