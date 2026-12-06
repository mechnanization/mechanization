// @vitest-environment jsdom
import { act, createElement, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { isDwellingUnitType, type UnitTypeView } from '@mechanization/shared-schemas';
import { UnitFields, BUILDING_UNIT_TYPES, type CensusUnitFacts } from '@/components/citizen/unit-fields';
import { CardUnitTypesProvider } from '@/components/citizen/card-unit-types';
import type { UnitDraft } from '@/lib/citizen-form-values';
import { toPayloadProperty } from '@/lib/citizen-form-payload';
import ar from '../messages/ar.json';

/*
  «نوع الوحدة» on a citizen's card line (BF-23): the picker offers the municipality's types, by the bases the
  card may itemise, and a choice writes the type's id with its base. With no list (an offline device that never
  read it) it offers the bases and a choice clears the id, so a stale type cannot outrank the base on the server;
  what is queued is the payload `toPayloadProperty` builds, which carries the id or leaves it out. A line linked
  to a census unit shows the census unit's type, locked.

  The select is stood in for (Radix lists do not open in jsdom): the stand-in records the value, the options
  and whether it is disabled, found by its trigger's id.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface SelectSeen {
  value: string;
  disabled: boolean;
  options: string[];
  onValueChange: (value: string) => void;
}
const selects = vi.hoisted(() => new Map<string, SelectSeen>());
vi.mock('@/components/ui/select', async () => {
  const { createElement: h, Children: C, isValidElement: valid } = await import('react');
  const optionsOf = (children: ReactNode): string[] =>
    C.toArray(children).flatMap((child) => {
      if (!valid<{ value?: string; children?: ReactNode }>(child)) return [];
      if (typeof child.props.value === 'string') return [child.props.value];
      return optionsOf(child.props.children);
    });
  return {
    Select: ({ value, onValueChange, disabled, children }: { value: string; onValueChange: (value: string) => void; disabled?: boolean; children: ReactNode }) => {
      const trigger = C.toArray(children).find((child) => valid<{ id?: string }>(child) && child.props.id);
      const id = valid<{ id?: string }>(trigger) ? trigger.props.id : undefined;
      if (id) selects.set(id, { value, disabled: Boolean(disabled), options: optionsOf(children), onValueChange });
      return h('div', null, children);
    },
    SelectTrigger: ({ id, children }: { id?: string; children: ReactNode }) => h('span', { id }, children),
    SelectValue: () => null,
    SelectContent: ({ children }: { children: ReactNode }) => h('div', null, children),
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => h('span', { 'data-value': value }, children),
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
const SHOP = type('a0000000-0000-4000-8000-000000000003', 'محل', 'SHOP', { isSystem: true, sortOrder: 3 });
const MOSQUE = type('a0000000-0000-4000-8000-000000000004', 'مسجد', 'OFFICE');
const OLD_HALL = type('a0000000-0000-4000-8000-000000000005', 'قاعة', 'OFFICE', { isActive: false });
const TYPES = [FLAT, OFFICE, SHOP, MOSQUE];

let container: HTMLDivElement;
let root: Root;
let latest: UnitDraft;

function Host(props: { start: UnitDraft; types: readonly UnitTypeView[]; census?: CensusUnitFacts; unitTypes?: readonly UnitDraft['unitType'][] }) {
  const [unit, setUnit] = useState<UnitDraft>(props.start);
  latest = unit;
  return createElement(CardUnitTypesProvider, {
    value: props.types,
    children: createElement(UnitFields, {
      idPrefix: 'x',
      unit,
      census: props.census,
      errors: {},
      asksUnitStatus: false,
      ...(props.unitTypes ? { unitTypes: props.unitTypes as never } : {}),
      onPatch: (patch: Partial<UnitDraft>) => setUnit((current) => ({ ...current, ...patch })),
    }),
  });
}

async function mount(props: Parameters<typeof Host>[0]): Promise<void> {
  await act(async () =>
    root.render(createElement(NextIntlClientProvider, { locale: 'ar', messages: ar as never, children: createElement(Host, props) })),
  );
}
const picker = () => {
  const seen = selects.get('ut-x');
  if (!seen) throw new Error('no «نوع الوحدة» select');
  return seen;
};
async function pick(value: string): Promise<void> {
  await act(async () => picker().onValueChange(value));
}

beforeEach(() => {
  selects.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('«نوع الوحدة» on a card line', () => {
  it('offers the types and writes a chosen type’s id with its base', async () => {
    await mount({ start: { unitType: 'APARTMENT', floor: '1' }, types: TYPES });
    expect(picker().options).toEqual([FLAT.id, OFFICE.id, SHOP.id, MOSQUE.id]);
    // A line with a base and no id sits on its base's system type.
    expect(picker().value).toBe(FLAT.id);

    await pick(MOSQUE.id);
    expect(latest).toMatchObject({ unitType: 'OFFICE', unitTypeId: MOSQUE.id });
    expect(picker().value).toBe(MOSQUE.id);
    expect((toPayloadProperty({ propertyType: 'BUILDING', units: [latest] }).units as UnitDraft[])[0]).toMatchObject({
      unitType: 'OFFICE',
      unitTypeId: MOSQUE.id,
    });
  });

  it('keeps a switched-off type on the line that has it, and offers it to no other', async () => {
    await mount({ start: { unitType: 'OFFICE', unitTypeId: OLD_HALL.id }, types: [...TYPES, OLD_HALL] });
    expect(picker().options).toContain(OLD_HALL.id);
    expect(picker().value).toBe(OLD_HALL.id);
    await act(async () => root.unmount());
    root = createRoot(container);
    selects.clear();
    await mount({ start: { unitType: 'OFFICE' }, types: [...TYPES, OLD_HALL] });
    expect(picker().options).not.toContain(OLD_HALL.id);
  });

  it('offers only the types whose base the card may itemise', async () => {
    const nonDwellings = BUILDING_UNIT_TYPES.filter((base) => !isDwellingUnitType(base));
    await mount({ start: { unitType: 'SHOP' }, types: TYPES, unitTypes: nonDwellings });
    expect(picker().options).toEqual([OFFICE.id, SHOP.id, MOSQUE.id]);
  });

  it('with no list, offers the bases and clears a stale id on a change, so the queued payload carries the base alone', async () => {
    await mount({ start: { unitType: 'OFFICE', unitTypeId: MOSQUE.id }, types: [] });
    expect(picker().options).toContain('SHOP');
    expect(picker().options).not.toContain(MOSQUE.id);
    // The line still says what it is filed as until someone changes it, and keeps its id for the server.
    expect(picker().value).toBe('OFFICE');
    expect((toPayloadProperty({ propertyType: 'BUILDING', units: [latest] }).units as UnitDraft[])[0]?.unitTypeId).toBe(MOSQUE.id);

    await pick('SHOP');
    expect(latest.unitType).toBe('SHOP');
    expect(latest.unitTypeId).toBeUndefined();
    const sent = JSON.parse(JSON.stringify(toPayloadProperty({ propertyType: 'BUILDING', units: [latest] }))) as { units: UnitDraft[] };
    expect(sent.units[0]).toMatchObject({ unitType: 'SHOP' });
    expect(sent.units[0]).not.toHaveProperty('unitTypeId');
  });

  it('shows a linked census unit’s type, locked', async () => {
    const census: CensusUnitFacts = {
      id: 'c0000000-0000-4000-8000-000000000001',
      unitCode: '0101',
      unitType: 'OFFICE',
      unitTypeId: MOSQUE.id,
      floor: '1',
      side: null,
      unitArea: null,
    };
    await mount({ start: { unitId: census.id, unitType: 'APARTMENT' }, types: TYPES, census });
    expect(picker().disabled).toBe(true);
    expect(picker().value).toBe(MOSQUE.id);
  });
});
