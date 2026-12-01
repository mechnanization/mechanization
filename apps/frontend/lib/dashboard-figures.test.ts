import { describe, expect, it } from 'vitest';
import { count, familyBuckets, FAMILY_BUCKET_CAP, householdShape, moneyAxis, monthlyTrend } from './dashboard-figures';

/* PAGE-07 (2026-12-01): the dashboard's figure rules, moved out of its page so they can be read and tested alone. */

describe('familyBuckets', () => {
  it('buckets sizes at the cap, zero-fills the gaps and keeps every size in order', () => {
    const buckets = familyBuckets([
      { size: 2, households: 10 },
      { size: 9, households: 2 },
      { size: 12, households: 1 },
      { size: 0, households: 3 },
    ]);
    expect(buckets).toHaveLength(FAMILY_BUCKET_CAP);
    expect(buckets.map((bucket) => bucket.value)).toEqual([3, 10, 0, 0, 0, 0, 0, 3]);
    expect(buckets.at(-1)).toMatchObject({ size: 8, capped: true, label: '8+' });
    expect(buckets[0]).toMatchObject({ size: 1, capped: false, label: '1' });
  });

  it('is empty before the figures load', () => {
    expect(familyBuckets(undefined)).toEqual([]);
  });
});

describe('householdShape', () => {
  it('averages over the households that declared a size, and names the commonest', () => {
    expect(householdShape([{ size: 2, households: 10 }, { size: 4, households: 30 }, { size: 9, households: 2 }])).toEqual({
      average: '3.8',
      mode: 4,
    });
  });

  it('says nothing when no household declared a size', () => {
    expect(householdShape([])).toBeNull();
    expect(householdShape([{ size: 3, households: 0 }])).toBeNull();
  });
});

describe('moneyAxis', () => {
  it.each([
    [500, 1, 'one'],
    [1_500, 1_000, 'thousand'],
    [2_000_000, 1_000_000, 'million'],
    [3_000_000_000, 1_000_000_000, 'billion'],
  ] as const)('draws %s in %s (%s)', (max, divisor, unit) => {
    expect(moneyAxis(max)).toEqual({ divisor, unit });
  });
});

describe('monthlyTrend', () => {
  const monthly = [
    { month: '2026-09', billed: 0, collected: 200, overdue: 50 },
    { month: '2026-10', billed: 0, collected: 300, overdue: 40 },
    { month: '2026-11', billed: 0, collected: 1, overdue: 1 },
  ];

  it('compares the two last complete months, never the one still accruing', () => {
    expect(monthlyTrend(monthly, 'collected', true, 'en')).toEqual({ pct: 50, goodWhenUp: true, current: 'Oct', previous: 'Sep' });
    expect(monthlyTrend(monthly, 'overdue', false, 'en')?.pct).toBe(-20);
  });

  it('says nothing with fewer than three months, or from a zero', () => {
    expect(monthlyTrend(monthly.slice(1), 'collected', true, 'en')).toBeNull();
    expect(monthlyTrend([{ month: '2026-09', billed: 0, collected: 0, overdue: 0 }, ...monthly.slice(1)], 'collected', true, 'en')).toBeNull();
  });
});

describe('count', () => {
  it('writes Latin digits with separators, and a dash before the figure loads', () => {
    expect(count(12480)).toBe('12,480');
    expect(count(undefined)).toBe('—');
  });
});
