import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
  TYP-6 guard (D3-707 FX-30): a text-entry control is 16px on phones, or Safari
  zooms the page on focus. `Input` and `Textarea` already write `text-base
  sm:text-sm`; the break is a caller's `className` (tailwind-merge drops the
  primitive's `text-base` for a bare `text-xs`) or a raw `<input>` that sets
  no size at all.

  This reads every `*.tsx` under `components/` and `app/`, strips comments,
  finds the opening tags of the text-entry controls, and fails on:
    - a bare `text-xs`, `text-sm` or `text-[<16px]` with no bare 16px twin
      (`text-base`, `text-[16px]`, `text-[1rem]`);
    - a raw `<input>` or `<textarea>` that sets no text size at all.
  A prefixed size (`sm:text-xs`) is the twin's other half and never counts.

  Read, not rendered: the runner only collects `lib/**`, and 16px is a class
  fact, not a layout one. Target size (48px) needs a browser and is not here.
  Limit: a `className={someVariable}` cannot be read from the tag, so it is
  skipped; the fix for a shared class string is the twin in the string.
*/

const ROOT = join(__dirname, '..');
const TAGS = ['Input', 'Textarea', 'SearchField', 'CurrencyInput', 'input', 'textarea'];
const RAW = new Set(['input', 'textarea']);
const NON_TEXT_TYPES = ['checkbox', 'radio', 'hidden', 'file', 'range', 'color', 'submit', 'button'];

type Offender = { line: number; tag: string; why: string };

/** Blank out comments, keeping every newline so line numbers survive. Strings are skipped, so `//` in a URL stays. */
function stripComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      while (i < src.length && src[i] !== '\n') i += 1;
    } else if (c === '/' && next === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) {
        if (src[i] === '\n') out += '\n';
        i += 1;
      }
      i += 2;
    } else if (c === '"' || c === "'") {
      // A quote ends at its pair or at the line's end: an apostrophe in JSX text must not swallow the file.
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, src[j] === c ? j + 1 : j);
      i = src[j] === c ? j + 1 : j;
    } else if (c === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== '`') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/** The text of an opening tag, from `<` to its closing `>`, braces counted and quoted `>` skipped. */
function readTag(src: string, start: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = start; i < src.length; i += 1) {
    const c = src[i];
    if (quote) {
      if (c === '\\') i += 1;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth += 1;
    else if (c === '}') depth -= 1;
    else if (c === '>' && depth === 0) return src.slice(start, i + 1);
  }
  return src.slice(start);
}

const BARE = '(?<![\\w:\\[-])';
const SMALL = new RegExp(`${BARE}text-(?:xs|sm)(?![\\w-])|${BARE}text-\\[(?:\\d{1,2}(?:\\.\\d+)?)(?:px|rem)\\]`, 'g');
const TWIN = new RegExp(`${BARE}text-base(?![\\w-])|${BARE}text-\\[(?:16px|1rem)\\]`);
const ANY_SIZE = new RegExp(`${BARE}text-(?:xs|sm|base|lg|[2-9]?xl)(?![\\w-])|${BARE}text-\\[\\d`);

function smallArbitrary(token: string): boolean {
  const m = /^text-\[([\d.]+)(px|rem)\]$/.exec(token);
  if (!m) return true; // text-xs / text-sm
  const px = m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
  return px < 16;
}

function scanSource(source: string): Offender[] {
  const src = stripComments(source);
  const found: Offender[] = [];
  const open = new RegExp(`<(${TAGS.join('|')})(?=[\\s/>])`, 'g');
  for (let m = open.exec(src); m; m = open.exec(src)) {
    const tag = readTag(src, m.index);
    const type = new RegExp(`type=\\{?["'\`](${NON_TEXT_TYPES.join('|')})["'\`]`).exec(tag);
    if (type) continue;
    const line = src.slice(0, m.index).split('\n').length;
    const small = (tag.match(SMALL) ?? []).filter(smallArbitrary);
    if (small.length > 0 && !TWIN.test(tag)) {
      found.push({ line, tag: m[1], why: `${small[0]} with no text-base twin` });
    } else if (RAW.has(m[1]) && !ANY_SIZE.test(tag) && !/className=\{[A-Za-z_$][\w$.]*\}/.test(tag)) {
      found.push({ line, tag: m[1], why: 'a raw element with no text size' });
    }
  }
  return found;
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

describe('TYP-6: every text-entry control is 16px on phones', () => {
  const files = [...walk(join(ROOT, 'components')), ...walk(join(ROOT, 'app'))];

  it('scans the tree it claims to (not an empty walk)', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('finds no control under 16px, and no allowlist', () => {
    const lines: string[] = [];
    for (const file of files) {
      for (const o of scanSource(readFileSync(file, 'utf8'))) {
        lines.push(
          `${relative(join(ROOT, '..', '..'), file).replace(/\\/g, '/')}:${o.line} <${o.tag}> ${o.why}`,
        );
      }
    }
    expect(
      lines,
      `TYP-6: inputs are 16px on phones. Write the twin, text-base sm:text-xs (or sm:text-sm), so Safari does not zoom on focus:\n${lines.join('\n')}`,
    ).toEqual([]);
  });
});

describe('the scanner fails only for the right reason (code-quality rule 12)', () => {
  const tags = (source: string) => scanSource(source).map((o) => o.tag);

  it('a bare text-xs on an Input fails', () => {
    expect(tags('<Input className="h-8 text-xs" />')).toEqual(['Input']);
  });

  it('text-sm and text-[13px] fail too, and an Input with no override passes', () => {
    expect(tags('<Textarea className="text-sm" />')).toEqual(['Textarea']);
    expect(tags('<Input className="text-[13px]" />')).toEqual(['Input']);
    expect(tags('<Input className="h-8 w-20" />')).toEqual([]);
  });

  it('the twin passes, in every spelling', () => {
    expect(tags('<Input className="text-base sm:text-xs" />')).toEqual([]);
    expect(tags('<input className="text-[16px] sm:text-sm" />')).toEqual([]);
    expect(tags('<input className="text-[1rem] sm:text-[13px]" />')).toEqual([]);
    expect(tags('<Input className="text-[16px]" />')).toEqual([]);
  });

  it('a prefixed size alone is not a twin: sm:text-xs with no base size fails on a raw input', () => {
    expect(tags('<input className="sm:text-xs" />')).toEqual(['input']);
  });

  it('a raw input or textarea with no size at all fails; one with a size passes', () => {
    expect(tags('<input className="h-9 w-full rounded" />')).toEqual(['input']);
    expect(tags('<textarea className="h-9" />')).toEqual(['textarea']);
    expect(tags('<input className="h-9 text-base" />')).toEqual([]);
  });

  it('an input written in a comment passes, and so does a quoted size next to a larger control', () => {
    expect(tags('// the <input className="text-xs"> is a textarea here\nconst a = 1;')).toEqual([]);
    expect(tags('{/* <input className="text-xs" /> */}\n<p />')).toEqual([]);
    expect(tags('/* sm:text-sm */\n<Input className="text-lg" />')).toEqual([]);
  });

  it('a checkbox, radio, hidden, file, range, color, submit and button pass', () => {
    for (const type of NON_TEXT_TYPES) {
      expect(tags(`<input type="${type}" className="text-xs" />`), type).toEqual([]);
    }
    expect(tags('<input type={"checkbox"} className="text-xs" />')).toEqual([]);
  });

  it('a text-like type still fails', () => {
    expect(tags('<input type="number" className="text-xs" />')).toEqual(['input']);
  });

  it('reads past a quoted > and a braced arrow function to the real end of the tag', () => {
    const source = '<Input\n  className="[&>svg]:size-4 text-xs"\n  onChange={(e) => set(e.target.value)}\n/>';
    expect(scanSource(source)).toEqual([{ line: 1, tag: 'Input', why: 'text-xs with no text-base twin' }]);
  });

  it('a size set through cn() and a condition is read as written', () => {
    expect(tags("<Input className={cn('h-8', wide && 'text-xs')} />")).toEqual(['Input']);
    expect(tags("<Input className={cn('h-8 text-base', wide && 'sm:text-xs')} />")).toEqual([]);
  });

  it('names the line of the opening tag, past comments that span lines', () => {
    const source = '/* one\n   two */\nconst a = 1;\n<Input className="text-xs" />';
    expect(scanSource(source)[0].line).toBe(4);
  });

  it('keeps a // inside a string (a URL) and an apostrophe in JSX text from hiding the next control', () => {
    expect(tags('const u = "http://x.test"; <Input className="text-xs" />')).toEqual(['Input']);
    expect(tags("<p>don't</p>\n<Input className=\"text-xs\" />")).toEqual(['Input']);
  });

  it('a tag it does not list is not read', () => {
    expect(tags('<Select className="text-xs" /><InputGroup className="text-xs" />')).toEqual([]);
  });
});
