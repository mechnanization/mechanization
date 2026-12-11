import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  FX-02 (D3-678): the citizen editor is a centred column (LAY-9: a form is
  `max-w-3xl`), and its duplicate-reason Textarea is 16px on a phone (TYP-6).
  Reads the source: jsdom has no layout, so widths are not measured here.
*/
const source = readFileSync(join(__dirname, '..', 'components', 'admin', 'citizen-editor.tsx'), 'utf8').replace(/\r\n/g, '\n');

/** The class list of the nth tag that starts with `marker`. */
function classesAfter(text: string, marker: string): string[] {
  const at = text.indexOf(marker);
  if (at < 0) return [];
  const open = text.indexOf('className="', at);
  const close = text.indexOf('"', open + 11);
  return text.slice(open + 11, close).split(/\s+/);
}

/** The root of the form state and of the load-error state. */
function roots(text: string): string[][] {
  return [...text.matchAll(/<div className="([^"]*\bw-full\b[^"]*\bpx-(?:3|4)\b[^"]*)">/g)].map((m) => m[1].split(/\s+/));
}

describe('FX-02 citizen editor column', () => {
  it('finds both roots: the load error and the form', () => {
    expect(roots(source)).toHaveLength(2);
  });

  it.each([0, 1])('root %i is centred and capped at max-w-3xl, with LAY-1 padding kept', (i) => {
    const classes = roots(source)[i];
    expect(classes).toContain('mx-auto');
    expect(classes).toContain('max-w-3xl');
    expect(classes).toContain('w-full');
    expect(classes.some((c) => c.startsWith('px-'))).toBe(true);
    expect(classes).toContain('lg:px-8');
  });

  it('the form root still stretches to the scroller so the bar can sit at the bottom', () => {
    expect(roots(source)[1]).toEqual(expect.arrayContaining(['flex', 'min-h-full', 'flex-col']));
  });

  it('the duplicate-reason Textarea has the 16px twin and no bare text-sm', () => {
    const classes = classesAfter(source, 'id="duplicate-cleared-reason"');
    expect(classes).toContain('text-base');
    expect(classes).toContain('sm:text-sm');
    expect(classes).not.toContain('text-sm');
    expect(classes).toContain('min-h-[56px]');
  });

  it('can fail: the old source is caught', () => {
    const old = source
      .replace('mx-auto w-full max-w-3xl', 'w-full')
      .replace('mx-auto flex min-h-full w-full max-w-3xl', 'flex min-h-full w-full')
      .replace('min-h-[56px] text-base sm:text-sm', 'min-h-[56px] text-sm');
    expect(roots(old).every((c) => c.includes('max-w-3xl'))).toBe(false);
    expect(classesAfter(old, 'id="duplicate-cleared-reason"')).toContain('text-sm');
  });
});
