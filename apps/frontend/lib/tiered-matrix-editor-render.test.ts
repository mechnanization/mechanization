import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { BracketDraft } from '@/lib/fee-notice-draft';
import { TieredMatrixEditor } from '@/components/admin/fees/tiered-matrix-editor';
import { TooltipProvider } from '@/components/ui/tooltip';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-11 (cleanup sprint, 2026-12-01), part 4: the net under آ«ط¬ط¯ظˆظ„ ط§ظ„ظپط¦ط§طھآ» before its coverage bars and its unit-type
  menu moved out of `tiered-matrix-editor.tsx`. It renders the editor on the server, in both languages, for a table
  that draws every branch the move touches â€” a priced row, a row with a problem shown, a duplex extension under its
  base, an open top bracket, a gap and an overlap in the coverage bars â€” and compares each page's length and SHA-256
  with `lib/__fixtures__/tiered-matrix-editor-render.json`, taken from the file before the move. A move that changes
  nothing leaves the markup identical. Run with `UPDATE_TIERED_MATRIX_RENDER=1` to rewrite the fixture on purpose.
*/
const FIXTURE = join(__dirname, '__fixtures__', 'tiered-matrix-editor-render.json');

const DRAFTS: BracketDraft[] = [
  {
    key: 'k-a', code: 'A', labelAr: 'ط§ظ„ظپط¦ط© ط£', unitTypes: ['APARTMENT', 'INDEPENDENT_HOUSE'], levels: '1',
    minArea: '0', maxArea: '50', amount: '100,000', touched: false,
  },
  {
    key: 'k-a2', code: 'A-2', labelAr: 'ط§ظ„ظپط¦ط© ط£', unitTypes: ['APARTMENT', 'INDEPENDENT_HOUSE'], levels: '2',
    minArea: '0', maxArea: '50', amount: '150,000', touched: false, extendsKey: 'k-a',
  },
  // Starts past A's ceiling: a gap from 51 to 59 on the one-level scale.
  {
    key: 'k-b', code: 'B', labelAr: 'ط§ظ„ظپط¦ط© ط¨', unitTypes: ['APARTMENT', 'INDEPENDENT_HOUSE'], levels: '1',
    minArea: '60', maxArea: '120', amount: '', touched: true,
  },
  // Starts inside B: an overlap, and the open top bracket.
  {
    key: 'k-c', code: 'C', labelAr: 'ط§ظ„ظپط¦ط© ط¬', unitTypes: ['APARTMENT', 'INDEPENDENT_HOUSE'], levels: '1',
    minArea: '100', maxArea: '', amount: '300,000', touched: true,
  },
  { key: 'k-d', code: '', labelAr: '', unitTypes: [], levels: '1', minArea: '', maxArea: '', amount: '', touched: false },
];

function render(locale: 'ar' | 'en'): string {
  return renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale,
      timeZone: 'Asia/Beirut',
      messages: (locale === 'en' ? en : ar) as never,
      children: createElement(
        TooltipProvider,
        null,
        createElement(TieredMatrixEditor, { value: DRAFTS, onChange: () => {}, locale, showErrors: true }),
      ),
    }),
  );
}

const fingerprint = (markup: string) => ({ length: markup.length, sha256: createHash('sha256').update(markup).digest('hex') });

describe('آ«ط¬ط¯ظˆظ„ ط§ظ„ظپط¦ط§طھآ» renders as it did before its parts moved (the net)', () => {
  const pages = { ar: render('ar'), en: render('en') };

  it('draws every branch the move touches', () => {
    for (const locale of ['ar', 'en'] as const) {
      const coverage = (locale === 'en' ? en : ar).fees.matrix.coverage;
      // The bars (the gap and the overlap each said), and the duplex row drawn read-only under its base.
      expect(pages[locale], locale).toContain(coverage.title);
      expect(pages[locale], locale).toContain(coverage.gap.split('{')[0].trim());
      expect(pages[locale], locale).toContain(coverage.bracketOverlap.split('{')[0].trim() || coverage.openOverlap.split('{')[0].trim());
      expect(pages[locale], locale).toContain('A-2');
    }
  });

  it('matches the fingerprints taken before the move', () => {
    const now = { ar: fingerprint(pages.ar), en: fingerprint(pages.en) };
    if (process.env.UPDATE_TIERED_MATRIX_RENDER === '1' || !existsSync(FIXTURE)) {
      writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`);
    }
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, 'utf8')));
  });
});
