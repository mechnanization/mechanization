import { describe, expect, it } from 'vitest';
import {
  canOverrideCashRules,
  daysBetween,
  municipalDayStart,
  municipalInstant,
  municipalToday,
  roundRate,
} from './cash-policy';

/*
  The counter's clock and its two finance rules. Beirut is UTC+2 in winter and
  UTC+3 in summer, so each date rule is pinned on a day of each.
*/

describe('municipalToday', () => {
  it('is the Beirut day, which starts before UTC midnight', () => {
    // Winter, UTC+2: 22:30 UTC is 00:30 the next day in Beirut.
    expect(municipalToday(new Date('2026-11-27T22:30:00Z'))).toBe('2026-11-28');
    expect(municipalToday(new Date('2026-11-27T21:59:59Z'))).toBe('2026-11-27');
    // Summer, UTC+3.
    expect(municipalToday(new Date('2026-07-01T21:00:00Z'))).toBe('2026-07-02');
    expect(municipalToday(new Date('2026-07-01T20:59:59Z'))).toBe('2026-07-01');
  });
});

describe('municipalDayStart', () => {
  it('is Beirut midnight, with the offset of that day', () => {
    expect(municipalDayStart('2026-11-28').toISOString()).toBe('2026-11-27T22:00:00.000Z');
    expect(municipalDayStart('2026-07-02').toISOString()).toBe('2026-07-01T21:00:00.000Z');
  });

  it('starts the day municipalToday names', () => {
    for (const day of ['2026-01-15', '2026-07-02', '2026-11-28']) {
      const start = municipalDayStart(day);
      expect(municipalToday(start)).toBe(day);
      expect(municipalToday(new Date(start.getTime() - 1))).not.toBe(day);
    }
  });
});

describe('municipalInstant', () => {
  it('reads a typed Beirut wall-clock time', () => {
    expect(municipalInstant('2026-12-01', '08:00').toISOString()).toBe('2026-12-01T06:00:00.000Z');
    expect(municipalInstant('2026-07-01', '08:00').toISOString()).toBe('2026-07-01T05:00:00.000Z');
    expect(municipalInstant('2026-12-01', '00:30').toISOString()).toBe('2026-11-30T22:30:00.000Z');
  });
});

describe('daysBetween', () => {
  it('counts whole calendar days, negative backwards, across a clock change', () => {
    expect(daysBetween('2026-11-01', '2026-11-28')).toBe(27);
    expect(daysBetween('2026-11-28', '2026-11-01')).toBe(-27);
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
    expect(daysBetween('2026-11-28', '2026-11-28')).toBe(0);
  });
});

describe('canOverrideCashRules', () => {
  it('is the manager and the accountant only', () => {
    expect(canOverrideCashRules('SUPER_ADMIN')).toBe(true);
    expect(canOverrideCashRules('ACCOUNTANT')).toBe(true);
    expect(canOverrideCashRules('COLLECTOR')).toBe(false);
    expect(canOverrideCashRules('VIEWER')).toBe(false);
    expect(canOverrideCashRules(null)).toBe(false);
    expect(canOverrideCashRules(undefined)).toBe(false);
    expect(canOverrideCashRules('')).toBe(false);
  });
});

describe('roundRate', () => {
  it('keeps four decimals', () => {
    expect(roundRate(89_500)).toBe(89_500);
    expect(roundRate(89_500.123456)).toBe(89_500.1235);
    expect(roundRate(1 / 3)).toBe(0.3333);
  });
});
