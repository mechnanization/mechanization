import { describe, expect, it } from 'vitest';
import { hasAtMostTwoDecimals, positiveMoneyAmount } from './money-amount';

describe('hasAtMostTwoDecimals', () => {
  it('reads the number as written, not through float arithmetic', () => {
    expect(hasAtMostTwoDecimals(100)).toBe(true);
    expect(hasAtMostTwoDecimals(12.34)).toBe(true);
    expect(hasAtMostTwoDecimals(-5.5)).toBe(true);
    // Past 2^27, `value * 100` against its rounding refused valid figures.
    expect(hasAtMostTwoDecimals(2 ** 27 + 0.25)).toBe(true);
  });

  it('refuses a third decimal, float noise and exponent forms', () => {
    expect(hasAtMostTwoDecimals(12.345)).toBe(false);
    expect(hasAtMostTwoDecimals(0.1 + 0.2)).toBe(false);
    // Let through by the float check, then rounded to 0.00 by the column and refused by its CHECK.
    expect(hasAtMostTwoDecimals(1e-9)).toBe(false);
    expect(hasAtMostTwoDecimals(1e21)).toBe(false);
  });
});

describe('positiveMoneyAmount', () => {
  const amount = positiveMoneyAmount(1_000);

  it('takes a positive two-decimal figure up to the column bound', () => {
    for (const value of [0.01, 12.5, 1_000]) expect(amount.safeParse(value).success).toBe(true);
  });

  it('refuses zero, negatives, past the bound, a third decimal, and what is not a finite number', () => {
    for (const value of [0, -1, 1_000.01, 12.345, Number.NaN, Number.POSITIVE_INFINITY, '5', null, undefined]) {
      expect(amount.safeParse(value).success).toBe(false);
    }
  });
});
