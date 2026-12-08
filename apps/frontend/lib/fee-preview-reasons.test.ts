import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FEE_NOT_BILLED_REASON, FEE_UNIT_LEFT_OUT_REASON } from '@mechanization/shared-schemas';
import { describe, expect, it } from 'vitest';

/**
 * The preview names why a unit or a person is left out by a code the server sends (BF-33): every code in the shared lists
 * needs its words in both languages, or the review would print a bare key for a reason it learned later.
 */
const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};

describe.each(['ar', 'en'] as const)('the preview’s reasons, in %s', (locale) => {
  const preview = messages[locale].fees.preview;

  it('words every reason a unit is left out', () => {
    for (const reason of FEE_UNIT_LEFT_OUT_REASON) {
      expect(preview.leftOut.reason[reason], `leftOut.reason.${reason}`).toEqual(expect.any(String));
    }
  });

  it('words every reason a reached person is billed nothing', () => {
    for (const reason of FEE_NOT_BILLED_REASON) {
      expect(preview.notBilled.reason[reason], `notBilled.reason.${reason}`).toEqual(expect.any(String));
    }
  });
});
