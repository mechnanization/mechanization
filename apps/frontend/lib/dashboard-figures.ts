import type { DashboardAnalytics } from './api-client';
import { formatMonth } from './dates';

/*
  The figures «لوحة التحكم» draws, as plain functions (PAGE-07). They return numbers and keys, never sentences:
  the page words them from `dashboard.*` in the page's language.
*/

/**
 * Household sizes are bucketed at 8: past that the bars are single households
 * and the distribution's shape is lost in a long tail of ones.
 */
export const FAMILY_BUCKET_CAP = 8;

/** `12480` → `12,480`, or a dash while it loads. Latin digits on both pages. */
export function count(value: number | undefined): string {
  return value?.toLocaleString('en-US') ?? '—';
}

/** Household sizes, bucketed, ordered, and zero-filled so gaps show as gaps. */
export function familyBuckets(
  familySizes: DashboardAnalytics['familySizes'] | undefined,
): Array<{ size: number; capped: boolean; label: string; value: number }> {
  if (!familySizes) return [];
  const counts = new Map<number, number>();
  for (const entry of familySizes) {
    const bucket = Math.min(Math.max(entry.size, 1), FAMILY_BUCKET_CAP);
    counts.set(bucket, (counts.get(bucket) ?? 0) + entry.households);
  }
  return Array.from({ length: FAMILY_BUCKET_CAP }, (_, index) => {
    const size = index + 1;
    const capped = size === FAMILY_BUCKET_CAP;
    return { size, capped, label: capped ? `${size}+` : String(size), value: counts.get(size) ?? 0 };
  });
}

/**
 * The shape of a household here: its average size and its commonest size.
 *
 * Both divide by the households that *declared* a size, not by every record on
 * file. `householdsWithoutSize` households contribute zero people to the
 * distribution, so counting them in the denominator would drag the average
 * toward a household size the municipality does not have.
 */
export function householdShape(
  familySizes: DashboardAnalytics['familySizes'] | undefined,
): { average: string; mode: number } | null {
  if (!familySizes || familySizes.length === 0) return null;
  let households = 0;
  let people = 0;
  let mode = familySizes[0]!;
  for (const entry of familySizes) {
    households += entry.households;
    people += entry.size * entry.households;
    if (entry.households > mode.households) mode = entry;
  }
  if (households === 0) return null;
  return { average: (people / households).toLocaleString('en-US', { maximumFractionDigits: 1 }), mode: mode.size };
}

/** The unit a money axis is drawn in, by its largest figure; the page words `unit` (`dashboard.moneyUnit.*`). */
export type MoneyUnit = 'billion' | 'million' | 'thousand' | 'one';

export function moneyAxis(max: number): { divisor: number; unit: MoneyUnit } {
  if (max >= 1_000_000_000) return { divisor: 1_000_000_000, unit: 'billion' };
  if (max >= 1_000_000) return { divisor: 1_000_000, unit: 'million' };
  if (max >= 1_000) return { divisor: 1_000, unit: 'thousand' };
  return { divisor: 1, unit: 'one' };
}

/** `2026-08` → `أغسطس` or `Aug` (+ the year, for the tooltip and the table). */
export function monthLabels(month: string, locale: string): { short: string; long: string } {
  const [year, index] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (index ?? 1) - 1, 1));
  return {
    short: formatMonth(date, { month: 'short', timeZone: 'UTC' }, locale),
    long: formatMonth(date, { month: 'long', year: 'numeric', timeZone: 'UTC' }, locale),
  };
}

/**
 * Change between the two most recently *completed* months of `monthly`.
 *
 * The current calendar month (the series' last entry) is still accruing — on
 * the 1st it holds almost nothing — so comparing it against last month would
 * make every dashboard load near the start of a month read as a collapse.
 * Comparing the two months before it means the figure never depends on what
 * day of the month it is. The page words `current` / `previous` as its caption.
 */
export function monthlyTrend(
  monthly: DashboardAnalytics['monthly'] | undefined,
  key: 'collected' | 'overdue',
  goodWhenUp: boolean,
  locale: string,
): { pct: number; goodWhenUp: boolean; current: string; previous: string } | null {
  if (!monthly || monthly.length < 3) return null;
  const current = monthly[monthly.length - 2]!;
  const previous = monthly[monthly.length - 3]!;
  if (previous[key] === 0) return null;
  return {
    pct: ((current[key] - previous[key]) / previous[key]) * 100,
    goodWhenUp,
    current: monthLabels(current.month, locale).short,
    previous: monthLabels(previous.month, locale).short,
  };
}
