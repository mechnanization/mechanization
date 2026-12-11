import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  FX-09 (D3-685): the citizen form's raw controls are 16px on a phone (TYP-6)
  and 48px under touch (LAY-7). Reads the source: jsdom has no layout, so
  nothing is measured here, and no `pointer: coarse` is emulated.
*/
const read = (...parts: string[]) =>
  readFileSync(join(__dirname, '..', ...parts), 'utf8').replace(/\r\n/g, '\n');

const field = read('components', 'ui', 'field.tsx');
const unitFields = read('components', 'citizen', 'unit-fields.tsx');
const picker = read('components', 'admin', 'building-unit-picker.tsx');

/** The class tokens in the `length` characters after `marker`, or [] when it is not there. */
function tokensAfter(text: string, marker: string, length: number): string[] {
  const at = text.indexOf(marker);
  if (at < 0) return [];
  return text.slice(at, at + length).match(/[\w:[\]./-]+/g) ?? [];
}

/** The tokens of the tag that starts at `marker`, up to its `/>`. */
function inputTokens(text: string, marker: string): string[] {
  const at = text.indexOf(marker);
  if (at < 0) return [];
  const end = text.indexOf('/>', at);
  return text.slice(at, end).match(/[\w:[\]./-]+/g) ?? [];
}

function expect16px(tokens: string[], twin: string) {
  expect(tokens).toContain('text-base');
  expect(tokens).toContain(twin);
  expect(tokens).not.toContain('text-xs');
  expect(tokens).not.toContain('text-sm');
}

describe('FX-09 raw text inputs are 16px on a phone and a touch target', () => {
  const inputs: [string, () => string[]][] = [
    ['a flagged field’s reason input', () => inputTokens(field, 'id={reasonId}')],
    ['the units-reason input', () => inputTokens(unitFields, "id={`units-reason-")],
    ['the unit picker’s floor input', () => inputTokens(picker, 'type="number"')],
  ];

  it.each(inputs)('%s has text-base sm:text-xs, no bare size, and the touch floor', (_name, tokens) => {
    const found = tokens();
    expect(found.length).toBeGreaterThan(0);
    expect16px(found, 'sm:text-xs');
    expect(found).toContain('coarse:min-h-touch');
  });
});

describe('FX-09 buttons and selects have the touch floor', () => {
  it('the flagged field’s «تراجع» button', () => {
    expect(tokensAfter(field, 'flagging?.clear(path)', 500)).toContain('coarse:min-h-touch');
  });

  it('the «غير مؤكَّد» toggle', () => {
    expect(tokensAfter(field, "flagging?.set(path, '')", 400)).toContain('coarse:min-h-touch');
  });

  it.each([
    ['the structure-type select', '<SelectTrigger className="h-8 text-xs coarse:min-h-touch" aria-label'],
    ['the add-unit type select', '<SelectTrigger className="h-8 text-xs coarse:min-h-touch">'],
  ])('%s', (_name, needle) => {
    expect(picker).toContain(needle);
  });

  it.each([
    ['the add-row submit', 'onClick={onSubmit}'],
    ['the add-row cancel', 'disabled={busy}\n          onClick={onCancel}'],
    ['the duplicate «yes»', 'onClick={onConfirmDuplicates}'],
    ['the duplicate «no»', 'onClick={onDeclineDuplicates}'],
  ])('%s', (_name, marker) => {
    expect(tokensAfter(picker, marker, 260)).toContain('coarse:min-h-touch');
  });
});

describe('FX-09 the checks can fail', () => {
  it('flags the old reason input', () => {
    const old = 'id={reasonId} className="flex h-10 w-full px-3 py-2 text-xs text-foreground" />';
    const tokens = inputTokens(old, 'id={reasonId}');
    expect(tokens).not.toContain('text-base');
    expect(tokens).toContain('text-xs');
    expect(tokens).not.toContain('coarse:min-h-touch');
  });
});
