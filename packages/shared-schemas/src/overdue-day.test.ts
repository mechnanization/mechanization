import { describe, expect, it } from 'vitest';
import { calendarDayOf } from './damage-rule';
import { municipalToday } from './cash-policy';
import { dueDayStart, isOverdueOn } from './fee.schema';

/**
 * «متأخرة» by the municipal day (BF-43, audit finding 16). A due date is stored as
 * 00:00 UTC of its day; compared with the clock, a bill read overdue from 02:00 or
 * 03:00 Beirut time on its own due day. Beirut is UTC+2 in winter and UTC+3 in
 * summer, so its midnight is 22:00 or 21:00 UTC the evening before.
 */
const due = (day: string) => new Date(`${day}T00:00:00.000Z`);
const overdueAt = (dueDay: string, instant: string) => isOverdueOn(due(dueDay), municipalToday(new Date(instant)));

describe('isOverdueOn', () => {
  it('is never overdue on its own due day, from the first minute to the last, in winter', () => {
    // 2026-01-15 in Beirut runs from 2026-01-14T22:00Z to 2026-01-15T21:59:59Z.
    expect(overdueAt('2026-01-15', '2026-01-14T22:00:00.000Z')).toBe(false);
    expect(overdueAt('2026-01-15', '2026-01-15T00:30:00.000Z')).toBe(false); // the old bug: 02:30 Beirut
    expect(overdueAt('2026-01-15', '2026-01-15T12:00:00.000Z')).toBe(false);
    expect(overdueAt('2026-01-15', '2026-01-15T21:59:59.999Z')).toBe(false);
    expect(overdueAt('2026-01-15', '2026-01-15T22:00:00.000Z')).toBe(true); // 00:00 on the 16th in Beirut
  });

  it('is never overdue on its own due day in summer time either', () => {
    // 2026-07-15 in Beirut runs from 2026-07-14T21:00Z to 2026-07-15T20:59:59Z.
    expect(overdueAt('2026-07-15', '2026-07-14T21:00:00.000Z')).toBe(false);
    expect(overdueAt('2026-07-15', '2026-07-15T00:30:00.000Z')).toBe(false); // the old bug: 03:30 Beirut
    expect(overdueAt('2026-07-15', '2026-07-15T20:59:59.999Z')).toBe(false);
    expect(overdueAt('2026-07-15', '2026-07-15T21:00:00.000Z')).toBe(true);
  });

  it('is overdue the day after, and not the day before', () => {
    expect(overdueAt('2026-03-10', '2026-03-11T08:00:00.000Z')).toBe(true);
    expect(overdueAt('2026-03-10', '2026-03-09T08:00:00.000Z')).toBe(false);
  });

  it('does not make a bill raised by the 02:00 UTC run on the 1st and due that day overdue at birth', () => {
    expect(overdueAt('2026-02-01', '2026-02-01T02:00:00.000Z')).toBe(false);
    expect(overdueAt('2026-08-01', '2026-08-01T02:00:00.000Z')).toBe(false);
  });

  it('reads the due day the way every writer stores it, so the Prisma bound agrees with it', () => {
    expect(calendarDayOf(due('2026-12-31'))).toBe('2026-12-31');
    expect(dueDayStart('2026-12-31').toISOString()).toBe('2026-12-31T00:00:00.000Z');
    // Due exactly at the bound is not overdue on that day; one millisecond earlier is.
    expect(isOverdueOn(dueDayStart('2026-12-31'), '2026-12-31')).toBe(false);
    expect(isOverdueOn(new Date(dueDayStart('2026-12-31').getTime() - 1), '2026-12-31')).toBe(true);
  });
});
