import {
  COMPLAINT_STATS_MAX_DAYS,
  isCalendarDay,
  municipalDayStart,
  type ComplaintFieldError,
} from '@mechanization/shared-schemas';
import { ValidationError } from '../../../domain/errors/domain-error';

/**
 * The statistics period a screen asks for, in days on the municipality's
 * calendar, as the instants Day3ati takes (D3-408): `from` the first day's
 * start, `to` the end of the last day, excluded. Either may be left out
 * (Day3ati answers the last 30 days by default). A day that does not exist, an
 * end before the start or a period over a year is refused here with Day3ati's
 * own code, `complaints.invalid_period`.
 */
export function planStatsPeriod(days: { from?: string; to?: string }): { from?: string; to?: string } {
  const from = days.from || undefined;
  const to = days.to || undefined;
  for (const day of [from, to]) if (day !== undefined && !isUsableDay(day)) throw refusal(`Not a day: ${day}`);

  const start = from ? municipalDayStart(from) : undefined;
  const end = to ? municipalDayStart(nextDay(to)) : undefined;

  if (from && to) {
    if (from > to) throw refusal('The period ends before it starts');
    if (daysBetween(from, nextDay(to)) > COMPLAINT_STATS_MAX_DAYS) throw refusal('The period is longer than a year');
  }
  return { from: start?.toISOString(), to: end?.toISOString() };
}

/** A real day a report can fall on; `Date.UTC` reads the years 0 to 99 as 1900 to 1999. */
const isUsableDay = (day: string): boolean => isCalendarDay(day) && day >= '1900-01-01' && day <= '2100-12-31';

/** The day after `YYYY-MM-DD`, on the calendar (no time zone involved). */
function nextDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function refusal(message: string): ValidationError {
  const field: ComplaintFieldError = {
    path: 'period',
    message: 'complaints.invalid_period',
    code: 'complaints.invalid_period',
  };
  return new ValidationError({ code: 'COMPLAINTS_INVALID_INPUT', message, details: [field] });
}
