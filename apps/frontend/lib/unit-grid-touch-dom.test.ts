// @vitest-environment jsdom
import { createElement, useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnitGridPicker } from '@/components/admin/unit-grid-picker';
import { ToastProvider } from '@/components/ui/toast';
import type { GridUnitDraft } from '@/lib/building-draft';
import en from '../messages/en.json';

/*
  FX-15 (D3-692, D-4, not confirmed): on a finger or a pen a tap opens the one cell's sheet, there is no drag, and the
  page scrolls over the grid. A mouse keeps drag-select.
*/
Element.prototype.scrollIntoView = () => {};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const unit = (over: Partial<GridUnitDraft>): GridUnitDraft => ({
  clientId: 'u-1',
  floor: 1,
  startCol: 1,
  endCol: 1,
  unitType: 'APARTMENT',
  colorIndex: 0,
  unitCode: '0101',
  ...over,
});

function mount(initial: GridUnitDraft[] = []) {
  const spies = { onUnitsChange: vi.fn() };
  function Host() {
    const [units, setUnits] = useState(initial);
    return createElement(UnitGridPicker, {
      locale: 'en',
      structureType: 'RESIDENTIAL_BUILDING' as never,
      defaultUnitType: 'APARTMENT',
      floorsCount: 3,
      onFloorsCountChange: () => undefined,
      gridSize: 4,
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

/** The empty cell on a floor, by its column. */
const empty = (floor: number, col: number) => {
  const cell = document.querySelector<HTMLElement>(`button[data-cell][data-floor="${floor}"][data-col="${col}"]`);
  if (!cell) throw new Error(`no empty cell at ${floor}/${col}`);
  return cell;
};

const down = (el: Element, pointerType: string, x = 100, y = 100) =>
  fireEvent.pointerDown(el, { pointerType, clientX: x, clientY: y, pointerId: 1, isPrimary: true });
const move = (x: number, y: number, pointerType: string) =>
  fireEvent.pointerMove(window, { pointerType, clientX: x, clientY: y, pointerId: 1 });
const up = (pointerType: string) => fireEvent.pointerUp(window, { pointerType, pointerId: 1 });
const sheetOpen = () => screen.queryByRole('button', { name: 'Add unit' }) !== null;
/** jsdom has no layout: say which cell is under the pointer. */
const stubPoint = (el: Element) => {
  document.elementFromPoint = () => el;
};
const widthShown = () => screen.getByRole('button', { name: 'Wider' }).parentElement!.textContent;

describe('the units step on touch', () => {
  it('opens the one-cell sheet on a tap and creates a one-column unit', () => {
    const spies = mount();
    down(empty(1, 2), 'touch');
    up('touch');
    expect(sheetOpen()).toBe(true);
    expect(widthShown()).toContain('1');
    fireEvent.click(screen.getByRole('button', { name: 'Add unit' }));
    const [created] = spies.onUnitsChange.mock.calls.at(-1)![0] as GridUnitDraft[];
    expect([created!.startCol, created!.endCol]).toEqual([2, 2]);
  });

  it('opens it on a pen tap too', () => {
    mount();
    down(empty(1, 1), 'pen');
    up('pen');
    expect(sheetOpen()).toBe(true);
  });

  it('forgives a few pixels of drift', () => {
    mount();
    down(empty(1, 1), 'touch', 100, 100);
    move(104, 103, 'touch');
    up('touch');
    expect(sheetOpen()).toBe(true);
  });

  it('opens nothing when the finger has travelled over 8px: that is a scroll', () => {
    mount();
    down(empty(1, 1), 'touch', 100, 100);
    move(100, 125, 'touch');
    up('touch');
    expect(sheetOpen()).toBe(false);
  });

  it('opens nothing when the system takes the touch for a scroll (pointercancel)', () => {
    mount();
    down(empty(1, 1), 'touch');
    fireEvent.pointerCancel(window, { pointerType: 'touch', pointerId: 1 });
    up('touch');
    expect(sheetOpen()).toBe(false);
  });

  it('never extends over the next cell on touch', () => {
    mount();
    down(empty(1, 1), 'touch', 100, 100);
    stubPoint(empty(1, 3));
    move(101, 100, 'touch');
    up('touch');
    expect(sheetOpen()).toBe(true);
    expect(widthShown()).toContain('1');
  });

  it('opens a unit’s edit sheet on a tap', () => {
    mount([unit({})]);
    fireEvent.click(screen.getAllByTitle(/0101/)[0]!);
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeNull();
  });

  it('keeps the mouse drag: three empty cells open a sheet three wide', () => {
    mount();
    down(empty(1, 1), 'mouse');
    stubPoint(empty(1, 3));
    move(300, 100, 'mouse');
    up('mouse');
    expect(sheetOpen()).toBe(true);
    expect(widthShown()).toContain('3');
  });

  it('lets a finger scroll over the grid: no touch-none on a cell, and a cell is 48px', () => {
    mount([unit({})]);
    for (const cell of [empty(1, 2), screen.getAllByTitle(/0101/)[0]!]) {
      expect(cell.className).not.toContain('touch-none');
      expect(cell.className).toContain('touch-manipulation');
      expect(cell.className).toContain('h-12');
      expect(cell.className).not.toContain('h-11');
    }
  });

  it('keeps the sheet’s controls at the finger height under coarse:', () => {
    mount([unit({})]);
    fireEvent.click(screen.getAllByTitle(/0101/)[0]!);
    for (const name of ['Narrower', 'Wider']) {
      const cls = screen.getByRole('button', { name }).className;
      expect(cls).toContain('coarse:h-12');
      expect(cls).toContain('coarse:w-12');
    }
    expect(screen.getByRole('button', { name: 'Save changes' }).className).toContain('coarse:h-12');
    const del = screen.getByRole('button', { name: 'Delete unit' }).className;
    expect(del).toContain('coarse:h-12');
    expect(del).toContain('coarse:min-w-12');
  });
});
