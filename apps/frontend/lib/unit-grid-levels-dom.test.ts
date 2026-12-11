// @vitest-environment jsdom
import { createElement, useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnitGridPicker, flattenGridUnits } from '@/components/admin/unit-grid-picker';
import { ToastProvider } from '@/components/ui/toast';
import type { GridUnitDraft } from '@/lib/building-draft';
import en from '../messages/en.json';

/*
  FX-17 (D3-694, D-6): «عدد طوابق المسكن» in the units step's sheet — a dwelling only, a duplex takes the cells above and
  grows the floor count, taken cells refuse it where the officer is looking, and a house is one unit with no steppers.
*/
Element.prototype.scrollIntoView = () => {};
afterEach(cleanup);

const unit = (over: Partial<GridUnitDraft>): GridUnitDraft => ({
  clientId: 'u-1',
  floor: 1,
  startCol: 1,
  endCol: 1,
  unitType: 'APARTMENT',
  colorIndex: 0,
  ...over,
});

function mount(initial: GridUnitDraft[], opts: { structureType?: string; floorsCount?: number } = {}) {
  const spies = { onUnitsChange: vi.fn(), onFloorsCountChange: vi.fn() };
  function Host() {
    const [units, setUnits] = useState(initial);
    return createElement(UnitGridPicker, {
      locale: 'en',
      structureType: (opts.structureType ?? 'RESIDENTIAL_BUILDING') as never,
      defaultUnitType: 'APARTMENT',
      floorsCount: opts.floorsCount ?? 3,
      onFloorsCountChange: spies.onFloorsCountChange,
      gridSize: 3,
      onGridSizeChange: () => undefined,
      units,
      onUnitsChange: (next: GridUnitDraft[]) => {
        spies.onUnitsChange(next);
        setUnits(next);
      },
    } as never);
  }
  render(
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages: en as never,
      children: createElement(ToastProvider, { children: createElement(Host) }),
    }),
  );
  return spies;
}

const open = (title: RegExp) => fireEvent.click(screen.getAllByTitle(title)[0]!);
const lastUnits = (spy: ReturnType<typeof vi.fn>): GridUnitDraft[] => spy.mock.calls.at(-1)![0];

describe('the levels segment in the units step', () => {
  it('is offered on a flat, with one, duplex and triplex, and saves the choice', () => {
    const spies = mount([unit({ unitCode: '0101' })]);
    open(/0101/);
    const group = screen.getByRole('radiogroup', { name: 'Levels of this home' });
    expect(group.querySelectorAll('[role=radio]')).toHaveLength(3);
    fireEvent.click(screen.getByRole('radio', { name: 'Duplex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(lastUnits(spies.onUnitsChange)[0]!.levels).toBe(2);
    // Floor 1 plus two levels needs three floors: no change at 3.
    expect(spies.onFloorsCountChange).not.toHaveBeenCalled();
  });

  it('grows the floor count to hold the home’s top level', () => {
    const spies = mount([unit({ unitCode: '0101', floor: 2 })]);
    open(/0101/);
    fireEvent.click(screen.getByRole('radio', { name: 'Triplex' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(spies.onFloorsCountChange).toHaveBeenCalledWith(5);
  });

  it('refuses inline, and saves nothing, when a unit is drawn on the cells above', () => {
    const spies = mount([unit({ unitCode: '0101' }), unit({ clientId: 'u-2', unitCode: '0201', floor: 2 })]);
    open(/0101/);
    fireEvent.click(screen.getByRole('radio', { name: 'Duplex' }));
    expect(screen.getByText(/already has a unit drawn there/)).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(spies.onUnitsChange).not.toHaveBeenCalled();
  });

  it('is hidden on a shop', () => {
    mount([unit({ unitCode: '0101', unitType: 'SHOP' })]);
    open(/0101/);
    expect(screen.queryByRole('radiogroup', { name: 'Levels of this home' })).toBeNull();
  });

  it('sets an existing duplex back to one level', () => {
    const spies = mount([unit({ unitCode: '0101', levels: 2 })]);
    open(/0101/);
    fireEvent.click(screen.getByRole('radio', { name: 'One level' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(lastUnits(spies.onUnitsChange)[0]!.levels).toBe(1);
  });
});

describe('a house in the units step', () => {
  it('shows no floors or columns steppers, and a 48px «add another unit»', () => {
    mount([unit({ unitType: 'INDEPENDENT_HOUSE', floor: 0, unitCode: '0001' })], { structureType: 'INDEPENDENT_HOUSE', floorsCount: 1 });
    expect(screen.queryByLabelText('More columns')).toBeNull();
    expect(screen.queryByLabelText('Number of columns')).toBeNull();
    const add = screen.getByRole('button', { name: /Add another unit/ });
    expect(add.className).toContain('h-12');
  });

  it('keeps the steppers on a building', () => {
    mount([unit({ unitCode: '0101' })]);
    expect(screen.getByLabelText('More columns')).toBeTruthy();
  });
});

describe('flattenGridUnits and levels', () => {
  it('sends levels above one and leaves one out, so a queued body keeps its old shape', () => {
    const out = flattenGridUnits([unit({ levels: 2 }), unit({ clientId: 'u-2', startCol: 2, endCol: 2 }), unit({ clientId: 'u-3', startCol: 3, endCol: 3, levels: 1 })]);
    expect(out.map((row) => row.levels)).toEqual([2, undefined, undefined]);
    expect('levels' in out[1]!).toBe(false);
  });
});
