// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatePicker } from '@/components/ui/date-picker';

/*
  Where the calendar opens. It stays below its field, unless the viewport ends before the panel does and there is
  more room above (the «تاريخ الاستحقاق» field at the bottom of «إصدار مطالبة»'s card, whose calendar was cut off).
  jsdom lays nothing out, so the field's box, the panel's height and the viewport are set by hand.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PANEL_HEIGHT = 330;
const VIEWPORT = 800;

let field = { top: 0, bottom: 0 };
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ ...field, left: 0, right: 0, width: 0, height: field.bottom - field.top, x: 0, y: field.top, toJSON: () => ({}) }) as DOMRect,
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.getAttribute('role') === 'dialog' ? PANEL_HEIGHT : 0;
  });
  vi.stubGlobal('innerHeight', VIEWPORT);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount() {
  act(() => {
    root.render(createElement(DatePicker, { id: 'due', value: '', onChange: () => {}, locale: 'ar' }));
  });
}

function toggle() {
  act(() => {
    container.querySelector<HTMLButtonElement>('#due')?.click();
  });
}

function panel(): HTMLElement {
  const found = container.querySelector<HTMLElement>('[role="dialog"]');
  if (!found) throw new Error('the calendar is not open');
  return found;
}

describe('where the calendar opens', () => {
  it('opens below a field with room under it', () => {
    field = { top: 160, bottom: 200 };
    mount();
    toggle();
    expect(panel().className).toContain('mt-2');
    expect(panel().className).not.toContain('bottom-full');
  });

  it('opens above a field low in the page, where the panel would run past the viewport', () => {
    field = { top: 700, bottom: 740 };
    mount();
    toggle();
    expect(panel().className).toContain('bottom-full');
    expect(panel().className).not.toContain('mt-2');
  });

  it('stays below when there is no more room above than below', () => {
    // 60px above, 100px below: neither fits the panel, and below is the roomier.
    vi.stubGlobal('innerHeight', 240);
    field = { top: 60, bottom: 100 };
    mount();
    toggle();
    expect(panel().className).toContain('mt-2');
    expect(panel().className).not.toContain('bottom-full');
  });

  it('measures again each time it opens', () => {
    field = { top: 700, bottom: 740 };
    mount();
    toggle();
    expect(panel().className).toContain('bottom-full');
    toggle();
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    field = { top: 160, bottom: 200 };
    toggle();
    expect(panel().className).toContain('mt-2');
    expect(panel().className).not.toContain('bottom-full');
  });
});
