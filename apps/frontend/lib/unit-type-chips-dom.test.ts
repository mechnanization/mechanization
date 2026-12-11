// @vitest-environment jsdom
import { createElement, useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UnitTypeView } from '@mechanization/shared-schemas';
import { UnitGridPicker } from '@/components/admin/unit-grid-picker';
import { UnitTypeChips, visiblePremises } from '@/components/admin/unit-type-chips';
import { ToastProvider } from '@/components/ui/toast';
import type { GridUnitDraft } from '@/lib/building-draft';
import type { UnitTypeOption } from '@/lib/unit-types';
import en from '../messages/en.json';

/*
  FX-16 (D3-693, D-2): the unit type as at most nine chips, «Other types…» opening a searchable list in the same place,
  and PILOTIS and EMPTY_FLOOR in a row of their own. Picking saves exactly what the Select saved.
*/
Element.prototype.scrollIntoView = () => {};
afterEach(cleanup);

const names = ['Shop', 'Warehouse', 'Office', 'Clinic', 'School', 'Bakery', 'Garage', 'Workshop', 'Pharmacy', 'Studio', 'Gym', 'Salon', 'Cafe', 'Bank'];
const premise = (n: number): UnitTypeOption => ({ value: `t${n}`, label: names[n]!, unitType: 'SHOP', unitTypeId: `t${n}` });
const structural: UnitTypeOption[] = [
  { value: 'PILOTIS', label: 'Pilotis', unitType: 'PILOTIS' },
  { value: 'EMPTY_FLOOR', label: 'Empty floor', unitType: 'EMPTY_FLOOR' },
];
const optionsOf = (count: number): UnitTypeOption[] => [...Array.from({ length: count }, (_, n) => premise(n)), ...structural];

function mountChips(count: number, initial = 't0') {
  const onChange = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return createElement(UnitTypeChips, { options: optionsOf(count), value, onChange: (v: string) => { onChange(v); setValue(v); } });
  }
  render(createElement(NextIntlClientProvider, { locale: 'en', messages: en as never, children: createElement(Host) }));
  return onChange;
}

const chips = () => within(screen.getByRole('radiogroup', { name: 'Unit type' })).getAllByRole('radio');

describe('the type chips', () => {
  it('shows nine chips and «Other types…» with fourteen types', () => {
    mountChips(14);
    expect(chips()).toHaveLength(9);
    expect(screen.getByRole('button', { name: 'Other types…' })).toBeTruthy();
  });

  it('shows all five and no «Other types…» with five types', () => {
    mountChips(5);
    expect(chips()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Other types…' })).toBeNull();
  });

  it('puts a current type past the ninth in the ninth place', () => {
    const shown = visiblePremises(optionsOf(14).filter((o) => !o.unitType.startsWith('P') && o.unitType !== 'EMPTY_FLOOR'), 't12');
    expect(shown).toHaveLength(9);
    expect(shown[8]!.value).toBe('t12');
    expect(shown.slice(0, 8).map((o) => o.value)).toEqual(['t0', 't1', 't2', 't3', 't4', 't5', 't6', 't7']);
  });

  it('keeps the structural row on screen, labelled, whatever the count', () => {
    mountChips(14);
    const row = screen.getByRole('radiogroup', { name: 'Floors without homes' });
    expect(within(row).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Pilotis', 'Empty floor']);
  });

  it('searches the full list, picks one, and returns to the chips with it chosen', () => {
    const onChange = mountChips(14);
    fireEvent.click(screen.getByRole('button', { name: 'Other types…' }));
    const box = screen.getByRole('searchbox', { name: 'Search unit types' });
    expect(document.activeElement).toBe(box);
    fireEvent.change(box, { target: { value: 'ware' } });
    expect(screen.getAllByRole('radio').map((r) => r.textContent)).toEqual(['Warehouse']);
    fireEvent.click(screen.getByRole('radio', { name: 'Warehouse' }));
    expect(onChange).toHaveBeenCalledWith('t1');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Other types…' }));
  });

  it('says so when nothing matches, and «Back» returns with no change', () => {
    const onChange = mountChips(14);
    fireEvent.click(screen.getByRole('button', { name: 'Other types…' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } });
    expect(screen.getByText('No unit type matches.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(chips()).toHaveLength(9);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Other types…' }));
  });
});

describe('the units step’s sheet', () => {
  const unitTypes: UnitTypeView[] = Array.from({ length: 14 }, (_, n) => ({
    id: `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
    nameAr: names[n]!,
    nameEn: names[n]!,
    baseType: n === 0 ? 'APARTMENT' : 'SHOP',
    isSystem: false,
    isActive: true,
    sortOrder: n,
    figureKey: null,
    unitCount: 0,
  }));

  function mountGrid() {
    const onUnitsChange = vi.fn();
    const unit: GridUnitDraft = { clientId: 'u-1', floor: 1, startCol: 1, endCol: 1, unitType: 'APARTMENT', colorIndex: 0, unitCode: '0101' };
    function Host() {
      const [units, setUnits] = useState([unit]);
      return createElement(UnitGridPicker, {
        locale: 'en',
        structureType: 'RESIDENTIAL_BUILDING' as never,
        defaultUnitType: 'APARTMENT',
        floorsCount: 3,
        onFloorsCountChange: () => undefined,
        gridSize: 3,
        onGridSizeChange: () => undefined,
        units,
        unitTypes,
        onUnitsChange: (next: GridUnitDraft[]) => {
          onUnitsChange(next);
          setUnits(next);
        },
      } as never);
    }
    render(createElement(NextIntlClientProvider, { locale: 'en', messages: en as never, children: createElement(ToastProvider, { children: createElement(Host) }) }));
    return onUnitsChange;
  }

  it('saves the base and the id of the chosen type, as the Select did', () => {
    const onUnitsChange = mountGrid();
    fireEvent.click(screen.getAllByTitle(/0101/)[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Other types…' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'gara' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Garage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const saved = onUnitsChange.mock.calls.at(-1)![0][0];
    expect(saved.unitType).toBe('SHOP');
    expect(saved.unitTypeId).toBe(unitTypes[6]!.id);
  });

  it('saves a structural type with a base and no id', () => {
    const onUnitsChange = mountGrid();
    fireEvent.click(screen.getAllByTitle(/0101/)[0]!);
    fireEvent.click(screen.getByRole('radio', { name: /pilotis|طابق أعمدة/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const saved = onUnitsChange.mock.calls.at(-1)![0][0];
    expect(saved.unitType).toBe('PILOTIS');
    expect(saved.unitTypeId).toBeUndefined();
  });
});
