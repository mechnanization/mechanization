import { planStatsPeriod } from './complaints-stats.plan';

describe('the statistics period', () => {
  it('sends the first day’s start and the end of the last, on the municipality’s calendar', () => {
    // Beirut is UTC+2 in November: a day starts at 22:00 UTC the day before.
    expect(planStatsPeriod({ from: '2026-11-01', to: '2026-11-30' })).toEqual({
      from: '2026-10-31T22:00:00.000Z',
      to: '2026-11-30T22:00:00.000Z',
    });
  });

  it('leaves out a side that was not asked for', () => {
    expect(planStatsPeriod({})).toEqual({ from: undefined, to: undefined });
    expect(planStatsPeriod({ from: '2026-11-01', to: '' })).toEqual({ from: '2026-10-31T22:00:00.000Z', to: undefined });
  });

  it('takes one day, and a whole year', () => {
    expect(() => planStatsPeriod({ from: '2026-11-30', to: '2026-11-30' })).not.toThrow();
    expect(() => planStatsPeriod({ from: '2027-01-01', to: '2027-12-31' })).not.toThrow();
  });

  it.each([
    { from: '2026-11-30', to: '2026-11-29' },
    { from: '2026-01-01', to: '2027-01-02' },
    { from: '2026-02-30' },
    { to: 'yesterday' },
    { from: '0050-01-01' },
  ])('refuses %o as Day3ati would', (days) => {
    expect(() => planStatsPeriod(days)).toThrow(
      expect.objectContaining({
        code: 'COMPLAINTS_INVALID_INPUT',
        details: [expect.objectContaining({ path: 'period', code: 'complaints.invalid_period' })],
      }),
    );
  });
});
