import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  FX-28 (D3-705, TYP-6): the staff sign-in, the command palette and the census
  map's parcel search type at 16px on a phone, so Safari does not zoom on focus.
  Each one passed a bare `text-sm`, which `cn()` lets beat `Input`'s own
  `text-base` (and which a raw `<input>` never had).

  Read, not rendered: jsdom has no layout, so the class is what can be checked.
  The three controls are found by an attribute that names them, and the class
  list is read from the tag that opens there.
*/
const FRONTEND = join(__dirname, '..');
const read = (...path: string[]): string => readFileSync(join(FRONTEND, ...path), 'utf8');

/** The class list of the element whose opening tag holds `anchor`. */
function classesOf(source: string, anchor: string): string[] {
  const at = source.indexOf(anchor);
  expect(at, `no control with ${anchor}`).toBeGreaterThan(-1);
  const start = source.lastIndexOf('<', at);
  const end = source.indexOf('/>', at);
  const tag = source.slice(start, end);
  const match = /className="([^"]*)"/.exec(tag);
  expect(match, `no className on the control with ${anchor}`).not.toBeNull();
  return match![1].split(/\s+/);
}

const CONTROLS: Array<{ name: string; file: string[]; anchor: string }> = [
  { name: 'the staff sign-in email', file: ['app', '[tenant]', '[locale]', '[adminPath]', 'login', 'page.tsx'], anchor: 'id="email"' },
  { name: 'the staff sign-in password', file: ['app', '[tenant]', '[locale]', '[adminPath]', 'login', 'page.tsx'], anchor: 'id="password"' },
  { name: 'the command palette search', file: ['components', 'admin', 'command-palette.tsx'], anchor: "aria-label={locale === 'en' ? 'Search section or citizen'" },
  { name: 'the census map parcel search', file: ['components', 'admin', 'fullscreen-map.tsx'], anchor: "aria-label={locale === 'en' ? 'Search parcel number'" },
];

describe('16px on a phone for the sign-in and the two searches (FX-28, TYP-6)', () => {
  for (const { name, file, anchor } of CONTROLS) {
    it(`${name} is text-base, and text-sm only from 640px up`, () => {
      const classes = classesOf(read(...file), anchor);
      expect(classes).toContain('text-base');
      expect(classes).toContain('sm:text-sm');
      expect(classes).not.toContain('text-sm');
    });
  }

  it('the parcel search and the sign-in keep the kit\'s 48px touch height (LAY-7)', () => {
    // `Input` carries `coarse:h-12`; the override must not be a `coarse:h-*` of its own that undoes it.
    for (const { file, anchor } of CONTROLS.filter((c) => c.name !== 'the command palette search')) {
      const classes = classesOf(read(...file), anchor);
      expect(classes.filter((c) => c.startsWith('coarse:h-'))).toEqual([]);
    }
    expect(read('components', 'ui', 'input.tsx')).toContain('coarse:h-12');
    // The palette's raw input is 48px on every pointer.
    expect(classesOf(read('components', 'admin', 'command-palette.tsx'), CONTROLS[2].anchor)).toContain('h-12');
  });
});
