import type { Day3atiVillage } from './day3ati-integration.interface';
import type { Day3atiVillageCalls } from './day3ati-village-calls.interface';

/**
 * Where a municipality's News and Complaints live on Day3ati: its village.
 *
 * The id is never typed into our code or config. It is read from Day3ati's own
 * list of villages and matched by the municipality's tenant slug.
 */
export const DAY3ATI_VILLAGES = Symbol('DAY3ATI_VILLAGES');

export interface Day3atiVillages {
  /**
   * The village of a municipality, or `null` when Day3ati has none for it.
   *
   * Read once and kept for a day; a municipality that is not in the list asks
   * Day3ati again (at most once a minute), so a village created today is found
   * today. Rejects with `Day3atiApiError` when the list cannot be read.
   */
  villageOf(tenantSlug: string): Promise<Day3atiVillage | null>;

  /** Forget what was read, so the next call asks Day3ati again. */
  refresh(): void;
}

/** Every call a News screen makes goes through this port (`NEWS_*` refusals). */
export const DAY3ATI_NEWS = Symbol('DAY3ATI_NEWS');

export type Day3atiNews = Day3atiVillageCalls;
