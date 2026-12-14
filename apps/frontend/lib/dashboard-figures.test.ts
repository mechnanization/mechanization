import { describe, expect, it } from 'vitest';
import {
  collectionYears,
  count,
  days,
  methodShares,
  unitStatusRows,
  familyBuckets,
  FAMILY_BUCKET_CAP,
  householdShape,
  moneyAxis,
  monthlyTrend,
  dayAndMonth,
  surveyProgress,
  visitShade,
  weekdayName,
} from './dashboard-figures';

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

describe('unitStatusRows', () => {
  it('splits the vacant units, keeps the card’s order and leaves out an empty status', () => {
    const rows = unitStatusRows({
      byStatus: { RENTED: 4, VACANT: 6, OWNER_OCCUPIED: 9, NOT_STATED: 2 },
      vacancy: { confirmed: 1, awaiting: 2, neither: 3 },
      feeExempt: 0,
      withoutArea: 0,
    });
    expect(rows.map((row) => [row.key, row.value])).toEqual([
      ['OWNER_OCCUPIED', 9],
      ['RENTED', 4],
      ['VACANT_CONFIRMED', 1],
      ['VACANT_UNCONFIRMED', 5],
      ['NOT_STATED', 2],
    ]);
  });
});

describe('collectionYears', () => {
  it('keeps each currency apart, oldest year first, with no rate where nothing was billed', () => {
    const result = collectionYears([
      { year: 2026, currency: 'LBP', billed: 300, collected: 100 },
      { year: 2025, currency: 'LBP', billed: 0, collected: 0 },
      { year: 2026, currency: 'USD', billed: 10, collected: 10 },
    ]);
    expect(result.map((entry) => entry.currency)).toEqual(['LBP', 'USD']);
    expect(result[0]!.years.map((row) => [row.year, row.rate])).toEqual([[2025, null], [2026, 33]]);
    expect(result[1]!.years[0]!.rate).toBe(100);
  });
});

describe('methodShares', () => {
  it('shares each currency on its own, largest first, and leaves out a method that nets to nothing', () => {
    expect(
      methodShares([
        { method: 'CASH', currency: 'LBP', collected: 100 },
        { method: 'COLLECTOR', currency: 'LBP', collected: 300 },
        { method: 'WHISH_MONEY', currency: 'LBP', collected: 0 },
        { method: 'CASH', currency: 'USD', collected: 5 },
      ]),
    ).toEqual([
      { currency: 'LBP', shares: [{ method: 'COLLECTOR', percent: 75 }, { method: 'CASH', percent: 25 }] },
      { currency: 'USD', shares: [{ method: 'CASH', percent: 100 }] },
    ]);
  });
});

describe('days', () => {
  it('keeps one decimal at most, and a dash when there is none', () => {
    expect([days(4.25), days(3), days(null)]).toEqual(['4.3', '3', '—']);
  });
});

describe('surveyProgress', () => {
  const zone = (code: string, units: number, surveyed: number) => ({ code, name: code, units, surveyed });

  it('rounds down, leaves a zone with no units without a percentage, and counts the units in no zone', () => {
    const progress = surveyProgress({ byZone: [zone('A', 200, 199), zone('B', 0, 0)], noZone: { units: 8, surveyed: 1 } });
    expect(progress.rows.map((row) => row.percent)).toEqual([99, null, 12]);
    expect(progress.rows.at(-1)?.name).toBeNull();
    expect({ units: progress.units, surveyed: progress.surveyed }).toEqual({ units: 208, surveyed: 200 });
  });

  it('draws no «no zone» row when every unit has one', () => {
    expect(surveyProgress({ byZone: [zone('A', 1, 1)], noZone: { units: 0, surveyed: 0 } }).rows).toHaveLength(1);
  });
});

describe('visits', () => {
  it('shades a day by the busiest one, and leaves a day with no visit plain', () => {
    expect(visitShade(0, 30)).toBeUndefined();
    expect([10, 20, 30].map((value) => visitShade(value, 30)?.match(/\d+%/)?.[0])).toEqual(['18%', '32%', '48%']);
  });

  it('names the weekdays from Monday, and writes a day as day/month', () => {
    expect([weekdayName(0, 'en'), weekdayName(6, 'en')]).toEqual(['Monday', 'Sunday']);
    expect(dayAndMonth('2026-11-03')).toBe('3/11');
  });
});
