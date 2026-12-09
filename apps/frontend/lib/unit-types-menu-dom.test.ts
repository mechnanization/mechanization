// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLabels, type UnitTypeView } from '@mechanization/shared-schemas';
import { UnitTypesMenu } from '@/components/admin/fees/tiered-matrix-cells';
import { emptyBracket, typeRefOf, type BracketDraft } from '@/lib/fee-notice-draft';

/*
  The unit-type menu of «جدول الفئات» (BF-86), mounted: the municipality's own types are in it beside the bases, ticking
  one names it on the bracket, a type that is not a dwelling cannot be put on a bracket of several levels, and with no
  list read the menu is the seven bases it always was. What it cannot say is how it looks.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// Radix's popper measures with these; jsdom has neither.
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = () => {};

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
type Locale = 'ar' | 'en';

const type = (over: Partial<UnitTypeView> & Pick<UnitTypeView, 'id' | 'nameAr' | 'baseType'>): UnitTypeView => ({
  nameEn: null,
  isSystem: false,
  isActive: true,
  sortOrder: 100,
  figureKey: null,
  unitCount: 0,
  ...over,
});

const MOSQUE = type({ id: '3f2b8c1e-5d4a-4e6b-9a7c-1b2d3e4f5a6b', nameAr: 'مسجد', nameEn: 'Mosque', baseType: 'OFFICE', unitCount: 3 });
const VILLA = type({ id: '8a1c4d2e-6b3f-4c5d-8e7f-9a0b1c2d3e4f', nameAr: 'فيلا', nameEn: 'Villa', baseType: 'INDEPENDENT_HOUSE' });
const OLD = type({ id: 'c0ffee00-1111-4222-8333-444455556666', nameAr: 'نادٍ قديم', baseType: 'OFFICE', isActive: false, unitCount: 2 });
const GONE = type({ id: 'd1d1d1d1-2222-4333-8444-555566667777', nameAr: 'نوع محذوف', baseType: 'OFFICE', isActive: false, unitCount: 0 });
const LIST = [MOSQUE, VILLA, OLD, GONE];

let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  document.body.innerHTML = '';
});

async function mount(
  value: BracketDraft,
  types: readonly UnitTypeView[],
  onChange = vi.fn(),
  locale: Locale = 'ar',
) {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        messages: messages[locale],
        children: createElement(UnitTypesMenu, { id: 'menu', value, invalid: false, locale, types, onChange }),
      }),
    );
  });
  return onChange;
}

async function open() {
  const trigger = document.getElementById('menu')!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
}

const items = () => [...document.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')];
const itemNamed = (name: string) => items().find((item) => item.textContent?.includes(name));
const click = (element: HTMLElement) =>
  act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

describe('the unit-type menu of «جدول الفئات»', () => {
  it('offers the municipality\'s types, a switched-off one only while units hold it, and names each whole category', async () => {
    await mount({ ...emptyBracket(), unitTypes: [] }, LIST);
    await open();
    const names = items().map((item) => item.textContent ?? '');
    expect(names.some((name) => name.includes('مسجد'))).toBe(true);
    expect(names.some((name) => name.includes('فيلا'))).toBe(true);
    // Switched off but holding units: still there, and said so. Switched off and empty: gone.
    expect(names.some((name) => name.includes('نادٍ قديم') && name.includes('(متوقف)'))).toBe(true);
    expect(names.some((name) => name.includes('نوع محذوف'))).toBe(false);
    // The bases are «كل «…»» once the list is there, so a category is not mistaken for one of its types.
    expect(names.filter((name) => name.startsWith('كل «'))).toHaveLength(7);
  });

  it('names the type on the bracket when it is ticked, keeping what the bracket already had', async () => {
    const value: BracketDraft = { ...emptyBracket(), unitTypes: ['SHOP'] };
    const onChange = await mount(value, LIST);
    await open();
    await click(itemNamed('مسجد')!);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]![0]).toEqual({ unitTypes: ['SHOP'], types: [typeRefOf(MOSQUE)] });
  });

  it('takes a type off the bracket when it is ticked again', async () => {
    const value: BracketDraft = { ...emptyBracket(), unitTypes: [], types: [typeRefOf(MOSQUE), typeRefOf(VILLA)] };
    const onChange = await mount(value, LIST);
    await open();
    const mosque = itemNamed('مسجد')!;
    expect(mosque.getAttribute('aria-checked')).toBe('true');
    await click(mosque);
    expect(onChange.mock.calls[0]![0]).toEqual({ unitTypes: [], types: [typeRefOf(VILLA)] });
  });

  it('keeps a type that is not a dwelling off a bracket of several levels, and still lets a dwelling\'s on', async () => {
    await mount({ ...emptyBracket(), unitTypes: [], levels: '2' }, LIST);
    await open();
    expect(itemNamed('مسجد')!.getAttribute('aria-disabled')).toBe('true');
    expect(itemNamed('فيلا')!.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('says what it names in the button: the bases as their group, then the types', async () => {
    await mount({ ...emptyBracket(), unitTypes: ['SHOP'], types: [typeRefOf(MOSQUE)] }, LIST, vi.fn(), 'en');
    const button = document.getElementById('menu')!;
    const shop = getLabels('en').unitType.SHOP;
    expect(button.textContent).toBe(`${shop}, Mosque`);
    expect(button.getAttribute('title')).toBe(`${shop}, Mosque`);
  });

  it('is the bases it always was when no list has been read', async () => {
    await mount({ ...emptyBracket(), unitTypes: [] }, []);
    await open();
    const names = items().map((item) => item.textContent ?? '');
    expect(names).toHaveLength(7);
    expect(names.some((name) => name.startsWith('كل «'))).toBe(false);
  });
});
