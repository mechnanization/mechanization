import {
  UNIT_STATUS_NOT_STATED,
  type DashboardCollectionStats,
  type DashboardSurveyStats,
  type DashboardUnitStats,
  type PaymentMethod,
} from '@mechanization/shared-schemas';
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

/** A day count, to one decimal at most. */
export function days(value: number | null): string {
  return value?.toLocaleString('en-US', { maximumFractionDigits: 1 }) ?? '—';
}

export type UnitStatusRowKey = keyof DashboardUnitStats['byStatus'] | 'VACANT_CONFIRMED' | 'VACANT_UNCONFIRMED';

/**
 * «حالة الوحدات» in the card's order, the vacant ones split by whether the vacancy is confirmed. «Unconfirmed» is the
 * reports awaiting the office and the units with nothing on record. A status no unit has is left out.
 */
export function unitStatusRows({ byStatus, vacancy }: DashboardUnitStats): Array<{ key: UnitStatusRowKey; value: number }> {
  const counts: Partial<Record<UnitStatusRowKey, number>> = {
    ...byStatus,
    VACANT_CONFIRMED: vacancy.confirmed,
    VACANT_UNCONFIRMED: vacancy.awaiting + vacancy.neither,
  };
  const order: UnitStatusRowKey[] = [
    'OWNER_OCCUPIED',
    'RENTED',
    'FREE_OCCUPIED',
    'VACANT_CONFIRMED',
    'VACANT_UNCONFIRMED',
    'SEASONAL',
    'UNDER_CONSTRUCTION',
    UNIT_STATUS_NOT_STATED,
  ];
  return order.flatMap((key) => (counts[key] ? [{ key, value: counts[key] }] : []));
}

export interface CollectionYear {
  year: number;
  billed: number;
  collected: number;
  /** Whole percent; null when nothing was billed that year. */
  rate: number | null;
}

/** The years of each currency, oldest first. Currencies are never added together. */
export function collectionYears(rows: DashboardCollectionStats['byYear']): Array<{ currency: string; years: CollectionYear[] }> {
  const byCurrency = new Map<string, CollectionYear[]>();
  for (const { currency, year, billed, collected } of rows) {
    const years = byCurrency.get(currency) ?? [];
    years.push({ year, billed, collected, rate: billed > 0 ? Math.round((collected / billed) * 100) : null });
    byCurrency.set(currency, years);
  }
  return [...byCurrency].map(([currency, years]) => ({ currency, years: years.sort((a, b) => a.year - b.year) }));
}

/** Each method's share of one currency's receipts, largest first. A method that nets to nothing is left out. */
export function methodShares(
  rows: DashboardCollectionStats['byMethod'],
): Array<{ currency: string; shares: Array<{ method: PaymentMethod; percent: number }> }> {
  const byCurrency = new Map<string, DashboardCollectionStats['byMethod']>();
  for (const row of rows) {
    if (row.collected <= 0) continue;
    byCurrency.set(row.currency, [...(byCurrency.get(row.currency) ?? []), row]);
  }
  return [...byCurrency].map(([currency, held]) => {
    const total = held.reduce((sum, row) => sum + row.collected, 0);
    return {
      currency,
      shares: held
        .sort((a, b) => b.collected - a.collected)
        .map((row) => ({ method: row.method, percent: Math.round((row.collected / total) * 100) })),
    };
  });
}

/**
 * Survey progress, zone by zone, the units in no zone last (`name: null`, left out when there are none). Percentages
 * round down, so «100%» means every unit. A zone with no units has no percentage.
 */
export function surveyProgress({ byZone, noZone }: DashboardSurveyStats): {
  rows: Array<{ key: string; name: string | null; percent: number | null }>;
  units: number;
  surveyed: number;
} {
  const percent = (surveyed: number, units: number) => (units > 0 ? Math.floor((surveyed / units) * 100) : null);
  const rows: Array<{ key: string; name: string | null; percent: number | null }> = byZone.map((zone) => ({
    key: zone.code,
    name: zone.name,
    percent: percent(zone.surveyed, zone.units),
  }));
  if (noZone.units > 0) rows.push({ key: 'NO_ZONE', name: null, percent: percent(noZone.surveyed, noZone.units) });
  return {
    rows,
    units: byZone.reduce((sum, zone) => sum + zone.units, noZone.units),
    surveyed: byZone.reduce((sum, zone) => sum + zone.surveyed, noZone.surveyed),
  };
}

/** A visits cell's fill: none for no visit, else one of three strengths of the series blue, by the busiest day. */
export function visitShade(value: number, max: number): string | undefined {
  if (value <= 0 || max <= 0) return undefined;
  const strength = value <= max / 3 ? 18 : value <= (max * 2) / 3 ? 32 : 48;
  return `color-mix(in srgb, var(--viz-series-1) ${strength}%, transparent)`;
}

/** Monday is 0, as in the visits' weeks. */
export function weekdayName(index: number, locale: string): string {
  // 2024-01-01 was a Monday; midday UTC, so no zone moves it.
  return new Date(Date.UTC(2024, 0, 1 + index, 12)).toLocaleDateString(locale === 'en' ? 'en-GB' : 'ar-LB', {
    weekday: 'long',
    timeZone: 'UTC',
  });
}

/** `2026-11-03` → `3/11`. */
export function dayAndMonth(day: string): string {
  const [, month, date] = day.split('-').map(Number);
  return `${date}/${month}`;
}
