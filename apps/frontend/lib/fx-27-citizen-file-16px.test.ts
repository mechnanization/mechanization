import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  FX-27 (D3-704, TYP-6, LAY-7): the citizen-file dialogs typed at 12px or 14px on
  a phone, because a caller's `text-xs` / `text-sm` beats the primitive's
  `text-base sm:text-sm` through tailwind-merge, so iOS zoomed on focus. Each
  control now carries its twin (`text-base sm:text-xs` / `text-base sm:text-sm`),
  and an `Input` that pins a height under 48px adds `coarse:h-12`.

  Read, not rendered: jsdom has no layout, so the class is what can be checked.
*/
const ADMIN = join(__dirname, '..', 'components', 'admin');
const read = (file: string): string => readFileSync(join(ADMIN, file), 'utf8');

/** The class list of the element whose opening tag is the `nth` (0-based) `<tag` in `source`. */
function classesOf(source: string, tag: string, nth: number): string[] {
  let at = -1;
  for (let i = 0; i <= nth; i += 1) {
    at = source.indexOf(`<${tag}\n`, at + 1);
    if (at === -1) at = source.indexOf(`<${tag}\r\n`, at + 1);
    expect(at, `no <${tag}> number ${nth}`).toBeGreaterThan(-1);
  }
  const match = /className=(?:"([^"]*)"|\{cn\(\s*'([^']*)')/.exec(source.slice(at));
  expect(match, `no className on <${tag}> number ${nth}`).not.toBeNull();
  return (match![1] ?? match![2]).split(/\s+/);
}

const COMPLETE = read('complete-record-dialog.tsx');
const UNVERIFIED = read('unverified-fields-dialog.tsx');

// [file, source, tag, index among that tag in the file, the size it keeps from 640px up]
const INPUTS: Array<[string, string, number, 'sm:text-xs']> = [
  ['complete-record-dialog.tsx', COMPLETE, 0, 'sm:text-xs'],
  ['complete-record-dialog.tsx', COMPLETE, 1, 'sm:text-xs'],
  ['complete-record-dialog.tsx', COMPLETE, 2, 'sm:text-xs'],
  ['unverified-fields-dialog.tsx', UNVERIFIED, 0, 'sm:text-xs'],
  ['unverified-fields-dialog.tsx', UNVERIFIED, 1, 'sm:text-xs'],
  ['citizen-detail-drawer.tsx', read('citizen-detail-drawer.tsx'), 0, 'sm:text-xs'],
];

describe('16px on a phone for the citizen-file controls (FX-27, TYP-6, LAY-7)', () => {
  it.each(INPUTS)('%s: Input #%#', (_file, source, index, twin) => {
    const classes = classesOf(source, 'Input', index);
    expect(classes).toContain('text-base');
    expect(classes).toContain(twin);
    expect(classes).not.toContain('text-xs');
    expect(classes).toContain('coarse:h-12');
  });

  it.each([
    ['duplicate-review-dialog.tsx'],
    ['after-tenancy-question.tsx'],
  ])('%s: the reason Textarea types at text-base, text-sm from 640px up', (file) => {
    const classes = classesOf(read(file), 'Textarea', 0);
    expect(classes).toContain('text-base');
    expect(classes).toContain('sm:text-sm');
    expect(classes).not.toContain('text-sm');
  });

  it('none of the five files has a bare text-xs or text-sm on an Input or Textarea', () => {
    for (const file of [
      'complete-record-dialog.tsx',
      'unverified-fields-dialog.tsx',
      'duplicate-review-dialog.tsx',
      'citizen-detail-drawer.tsx',
      'after-tenancy-question.tsx',
    ]) {
      const source = read(file);
      for (const tag of ['Input', 'Textarea']) {
        const count = source.split(new RegExp(`<${tag}\\r?\\n`)).length - 1;
        for (let i = 0; i < count; i += 1) {
          const classes = classesOf(source, tag, i);
          expect(classes, `${file} <${tag}> #${i}`).not.toContain('text-xs');
          expect(classes, `${file} <${tag}> #${i}`).not.toContain('text-sm');
        }
      }
    }
  });
});
