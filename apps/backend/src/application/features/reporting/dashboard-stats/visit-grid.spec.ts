import { gridStart, visitGrid } from './visit-grid';

describe('the visits grid', () => {
  it.each([
    ['a Monday', '2026-12-14', '2026-11-16'],
    ['a Wednesday', '2026-12-16', '2026-11-16'],
    ['a Sunday, the last day of its week', '2026-12-20', '2026-11-16'],
    ['across a new year', '2027-01-01', '2026-11-30'],
    // Beirut's clocks change on 2026-03-29 and 2026-10-25: a civil date does not move with them.
    ['across the change to summer time', '2026-04-01', '2026-03-02'],
    ['across the change to winter time', '2026-10-28', '2026-09-28'],
  ])('starts on a Monday four weeks before %s’s own', (_, today, monday) => {
    expect(gridStart(today)).toBe(monday);
  });

  it('puts each day under its week and weekday, 0 for a quiet day and null for one still to come', () => {
    const visits = new Map([
      ['2026-11-16', 3],
      ['2026-11-22', 1],
      ['2026-12-16', 5],
    ]);
    expect(visitGrid('2026-12-16', visits)).toEqual([
      { startsOn: '2026-11-16', days: [3, 0, 0, 0, 0, 0, 1] },
      { startsOn: '2026-11-23', days: [0, 0, 0, 0, 0, 0, 0] },
      { startsOn: '2026-11-30', days: [0, 0, 0, 0, 0, 0, 0] },
      { startsOn: '2026-12-07', days: [0, 0, 0, 0, 0, 0, 0] },
      { startsOn: '2026-12-14', days: [0, 0, 5, null, null, null, null] },
    ]);
  });
});
