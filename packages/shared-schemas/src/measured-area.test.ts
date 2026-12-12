import { describe, expect, it } from 'vitest';
import { hasMeasuredArea, matchBracket } from './fee.schema';

/** An area of 0 is no measurement (BF-61, audit finding 15): refused as NO_AREA, never priced. */
describe('hasMeasuredArea', () => {
  it('takes a finite area above 0 only', () => {
    expect(hasMeasuredArea(0.5)).toBe(true);
    expect(hasMeasuredArea(120)).toBe(true);
    for (const area of [0, -1, null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(hasMeasuredArea(area)).toBe(false);
    }
  });
});

describe('matchBracket on an unmeasured area', () => {
  const scale = [
    { unitTypes: ['APARTMENT'], levels: 1, minArea: 0, maxArea: 100 },
    { unitTypes: ['APARTMENT'], levels: 1, minArea: 100, maxArea: null },
  ];

  it('refuses 0 as NO_AREA where it used to fall in the first bracket', () => {
    expect(matchBracket({ unitType: 'APARTMENT', unitArea: 0 }, scale)).toEqual({ kind: 'miss', reason: 'NO_AREA' });
    expect(matchBracket({ unitType: 'APARTMENT', unitArea: -3 }, scale)).toEqual({ kind: 'miss', reason: 'NO_AREA' });
  });

  it('still prices the smallest real area in the first bracket', () => {
    expect(matchBracket({ unitType: 'APARTMENT', unitArea: 1 }, scale)).toEqual({ kind: 'matched', bracket: scale[0] });
  });

  it('still says a type the table does not name before it asks for an area', () => {
    expect(matchBracket({ unitType: 'SHOP', unitArea: 0 }, scale)).toEqual({ kind: 'miss', reason: 'NOT_IN_TABLE' });
  });
});
