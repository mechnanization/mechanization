import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  FX-29 (D3-706, TYP-6, LAY-7): the bill-type select's two search fields were raw
  `<input class="text-xs">`, and the checks panel's and the review return form's
  `Textarea` carried a bare `text-sm`, which tailwind-merge lets beat the kit's
  `text-base sm:text-sm`; iOS zoomed on focus. Each now carries its twin, and the
  search fields are the kit `Input` with `coarse:h-12`.

  Read, not rendered: jsdom has no layout, so the class is what can be checked.
*/
const ADMIN = join(__dirname, '..', 'components', 'admin');
const read = (file: string): string => readFileSync(join(ADMIN, file), 'utf8');

/** The class list of the `nth` (0-based) `<tag` followed by a newline in `source`. */
function classesOf(source: string, tag: string, nth: number): string[] {
  let at = -1;
  for (let i = 0; i <= nth; i += 1) {
    const lf = source.indexOf(`<${tag}\n`, at + 1);
    const crlf = source.indexOf(`<${tag}\r\n`, at + 1);
    at = lf === -1 ? crlf : crlf === -1 ? lf : Math.min(lf, crlf);
    expect(at, `no <${tag}> number ${nth}`).toBeGreaterThan(-1);
  }
  const match = /className="([^"]*)"/.exec(source.slice(at));
  expect(match, `no className on <${tag}> number ${nth}`).not.toBeNull();
  return match![1].split(/\s+/);
}

const BILL_TYPE = read('bill-type-select.tsx');

describe('16px on a phone for the fees and quality controls (FX-29, TYP-6, LAY-7)', () => {
  it.each([0, 1])('bill-type-select: search Input #%i', (index) => {
    const classes = classesOf(BILL_TYPE, 'Input', index);
    expect(classes).toContain('text-base');
    expect(classes).toContain('sm:text-xs');
    expect(classes).not.toContain('text-xs');
    expect(classes).toContain('coarse:h-12');
  });

  it('bill-type-select has no raw <input> left (PRIM rules)', () => {
    expect(BILL_TYPE).not.toMatch(/<input[\s>]/);
    expect(BILL_TYPE).toContain("from '@/components/ui/input'");
  });

  it.each([['quality/checks-panel.tsx'], ['quality/review/return-form.tsx']])(
    '%s: Textarea',
    (file) => {
      const classes = classesOf(read(file), 'Textarea', 0);
      expect(classes).toContain('text-base');
      expect(classes).toContain('sm:text-sm');
      expect(classes).not.toContain('text-sm');
    },
  );
});
