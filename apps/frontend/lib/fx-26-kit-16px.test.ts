import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  FX-26 (D3-703, TYP-6, LAY-7): the kit's two typed searches, `SearchField` and
  `FilterInput`, were `text-xs` at every width, so a phone showed 12px and Safari
  zoomed on focus. `SearchField` passes its class to `Input`, where `cn()` drops
  `Input`'s own `text-base`; `FilterInput` is a raw `<input>` that never had one.
  The twin is `text-base sm:text-sm` for `SearchField` (14px from 640px up: that is
  what it rendered, because `Input`'s own `sm:text-sm` survived the merge, so the
  ticket's `sm:text-xs` would have shrunk it) and `text-base sm:text-xs` for
  `FilterInput` (12px from 640px up, as before).

  Read, not rendered: jsdom has no layout, so the class is what can be checked.
*/
const FRONTEND = join(__dirname, '..');
const read = (...path: string[]): string => readFileSync(join(FRONTEND, ...path), 'utf8');

/** The class list of the element whose opening tag starts at `opening`. */
function classesOf(source: string, opening: string): string[] {
  const at = source.indexOf(opening);
  expect(at, `no ${opening} in the source`).toBeGreaterThan(-1);
  const match = /className=(?:"([^"]*)"|\{cn\(\s*'([^']*)')/.exec(source.slice(at));
  expect(match, `no className on ${opening}`).not.toBeNull();
  return (match![1] ?? match![2]).split(/\s+/);
}

const SEARCH_FIELD = read('components', 'ui', 'search-field.tsx');
const FILTER_CONTROLS = read('components', 'ui', 'filter-controls.tsx');
const FILTER_INPUT = FILTER_CONTROLS.slice(FILTER_CONTROLS.indexOf('export function FilterInput'));

describe('16px on a phone for the kit searches (FX-26, TYP-6)', () => {
  it('SearchField types at text-base, and text-sm only from 640px up', () => {
    const classes = classesOf(SEARCH_FIELD, '<Input');
    expect(classes).toContain('text-base');
    expect(classes).toContain('sm:text-sm');
    expect(classes).not.toContain('text-xs');
    expect(classes).not.toContain('text-sm');
  });

  it('FilterInput types at text-base, and text-xs only from 640px up', () => {
    const classes = classesOf(FILTER_INPUT, '<input');
    expect(classes).toContain('text-base');
    expect(classes).toContain('sm:text-xs');
    expect(classes).not.toContain('text-xs');
  });
});

describe('48px under a coarse pointer for the kit searches (FX-26, LAY-7)', () => {
  it('SearchField keeps Input\'s coarse:h-12 and adds no coarse:h-* of its own', () => {
    expect(read('components', 'ui', 'input.tsx')).toContain('coarse:h-12');
    expect(classesOf(SEARCH_FIELD, '<Input').filter((c) => c.startsWith('coarse:h-'))).toEqual([]);
  });

  it('FilterInput is coarse:h-12, a raw input that Input does not cover', () => {
    expect(classesOf(FILTER_INPUT, '<input')).toContain('coarse:h-12');
  });

  it('both clear buttons sit on top-1/2, so they stay centred at 36px and 48px', () => {
    for (const source of [SEARCH_FIELD, FILTER_INPUT]) {
      const at = source.indexOf('aria-label={clearLabel}');
      expect(at).toBeGreaterThan(-1);
      expect(classesOf(source.slice(at), 'className')).toEqual(
        expect.arrayContaining(['top-1/2', '-translate-y-1/2']),
      );
    }
  });
});

describe('no caller overrides the kit searches\' text size (FX-26)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      if (name === 'node_modules' || name === '.next') return [];
      const full = join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : /\.tsx$/.test(name) && !/\.test\./.test(name) ? [full] : [];
    });

  it('a <SearchField> or <FilterInput> never passes a text-* class', () => {
    const offenders: string[] = [];
    for (const dir of ['components', 'app']) {
      for (const file of walk(join(FRONTEND, dir))) {
        const source = readFileSync(file, 'utf8');
        for (const m of source.matchAll(/<(SearchField|FilterInput)\b[^>]*?className=(?:"([^"]*)"|\{?'([^']*)')/gs)) {
          const classes = (m[2] ?? m[3] ?? '').split(/\s+/);
          if (classes.some((c) => /^(sm:|md:|lg:)?text-(xs|sm|base|lg|xl|\[)/.test(c))) offenders.push(`${file}: ${m[1]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});
