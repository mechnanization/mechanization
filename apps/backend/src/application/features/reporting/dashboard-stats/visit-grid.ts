import { daysBetween, type DashboardVisitStats } from '@mechanization/shared-schemas';

/** The weeks on the grid, the current one last. */
const WEEKS = 5;

/** `day` moved by whole days. Civil dates only: both ends are a `YYYY-MM-DD`, so no clock change can shift one. */
function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The Monday the grid starts on, for a municipal `today`. */
export function gridStart(today: string): string {
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7;
  return shiftDay(today, -sinceMonday - 7 * (WEEKS - 1));
}

/** Visits per day laid out as weeks of seven days. A day with none is 0; one still to come is null. */
export function visitGrid(today: string, visitsOn: ReadonlyMap<string, number>): DashboardVisitStats['weeks'] {
  const start = gridStart(today);
  return Array.from({ length: WEEKS }, (_, week) => {
    const monday = shiftDay(start, week * 7);
    const days = Array.from({ length: 7 }, (_, weekday) => {
      const day = shiftDay(monday, weekday);
      return daysBetween(day, today) < 0 ? null : (visitsOn.get(day) ?? 0);
    });
    return { startsOn: monday, days };
  });
}
