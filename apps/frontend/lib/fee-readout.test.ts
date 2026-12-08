import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FEE_BASIS, FEE_BEARER } from '@mechanization/shared-schemas';
import { feeReadout } from '@/lib/fee-readout';

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};

describe('what «طريقة الاحتساب» says it is counted on', () => {
  it.each([
    ['FLAT', 'flat'],
    ['PER_UNIT', 'perUnit'],
    ['PER_AREA', 'perArea'],
    ['TIERED_AREA', 'tiered'],
  ] as const)('%s reads as %s, whoever bears it', (basis, count) => {
    for (const bearer of FEE_BEARER) expect(feeReadout({ basis, bearer }).count, `${basis} × ${bearer}`).toBe(count);
  });

  it('says one thing per basis, so two bases never read alike', () => {
    const lines = FEE_BASIS.map((basis) => feeReadout({ basis, bearer: 'OCCUPANT' }).count);
    expect(new Set(lines).size).toBe(FEE_BASIS.length);
  });
});

describe('what «طبيعة الرسم» says about who pays', () => {
  it.each([
    ['PER_UNIT', 'OCCUPANT', 'occupant'],
    ['PER_UNIT', 'OWNER', 'owner'],
    ['PER_AREA', 'OCCUPANT', 'occupant'],
    ['PER_AREA', 'OWNER', 'owner'],
    ['TIERED_AREA', 'OCCUPANT', 'occupant'],
    ['TIERED_AREA', 'OWNER', 'owner'],
  ] as const)('%s × %s reads as %s', (basis, bearer, nature) => {
    expect(feeReadout({ basis, bearer }).nature).toBe(nature);
  });

  it('says nothing under FLAT, where a person is charged and no unit is asked about, whichever bearer is kept', () => {
    for (const bearer of FEE_BEARER) expect(feeReadout({ basis: 'FLAT', bearer }).nature, bearer).toBeNull();
  });

  it('never asks who bears it under a basis that does not ask', () => {
    // The draft keeps the clerk's choice while the basis moves to FLAT and back, so a stale bearer must not speak.
    expect(feeReadout({ basis: 'FLAT', bearer: 'OWNER' })).toEqual({ count: 'flat', nature: null });
  });
});

describe('the words, in both languages', () => {
  const COUNT = ['flat', 'perUnit', 'perArea', 'tiered'] as const;
  const NATURE = ['occupant', 'owner'] as const;

  it.each(['ar', 'en'] as const)('%s has a line for every readout the module can give', (locale) => {
    const readout = messages[locale].fees.issueForm.readout;
    for (const key of COUNT) expect(readout.count[key], `count.${key}`).toBeTruthy();
    for (const key of NATURE) expect(readout.nature[key], `nature.${key}`).toBeTruthy();
  });

  it('every key the module returns is one of those', () => {
    const seen = new Set<string>();
    for (const basis of FEE_BASIS) {
      for (const bearer of FEE_BEARER) {
        const { count, nature } = feeReadout({ basis, bearer });
        seen.add(`count.${count}`);
        if (nature) seen.add(`nature.${nature}`);
      }
    }
    expect([...seen].sort()).toEqual([...COUNT.map((k) => `count.${k}`), ...NATURE.map((k) => `nature.${k}`)].sort());
  });

  it('the English page has no Arabic in its readouts, and each Arabic line is Arabic', () => {
    const en = messages.en.fees.issueForm.readout;
    const ar = messages.ar.fees.issueForm.readout;
    for (const line of [...Object.values(en.count), ...Object.values(en.nature)] as string[]) expect(line).not.toMatch(/[؀-ۿ]/);
    for (const line of [...Object.values(ar.count), ...Object.values(ar.nature)] as string[]) expect(line).toMatch(/[؀-ۿ]/);
  });
});
