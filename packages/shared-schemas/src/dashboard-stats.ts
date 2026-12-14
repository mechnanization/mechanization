import type { RequestStatus, UnitStatus } from './enums';
import type { PaymentMethod } from './fee.schema';

/**
 * The dashboard's `manager` section, for `DASHBOARD_STATS_ROLES` only. What each
 * figure counts: docs/dashboard-statistics.md. Counts and totals, never a person.
 */

/** A census unit whose «حالة الوحدة» was never recorded. */
export const UNIT_STATUS_NOT_STATED = 'NOT_STATED';

export interface DashboardUnitStats {
  /** Sums to `census.unitsTotal`. A status no unit has is absent. */
  byStatus: Partial<Record<UnitStatus | typeof UNIT_STATUS_NOT_STATED, number>>;
  /** The `VACANT` units by their standing vacancy record. Sums to `byStatus.VACANT`. */
  vacancy: {
    /** Confirmed this calendar year. */
    confirmed: number;
    /** An inspector's report the office has not confirmed. */
    awaiting: number;
    /** Nothing on record, or a confirmation from an earlier year. */
    neither: number;
  };
}

export interface DashboardCollectionStats {
  /** By the year a bill fell due, oldest first, one row per currency. `billed` can be 0: there is no rate then. */
  byYear: Array<{ year: number; currency: string; billed: number; collected: number }>;
  /**
   * Receipts by method, reversals net, one row per currency. Not the same total as
   * `collectedTotal`: a credit raised or applied moves a bill's paid amount, not a receipt.
   */
  byMethod: Array<{ method: PaymentMethod; currency: string; collected: number }>;
}

export interface DashboardRequestStats {
  byStatus: Partial<Record<RequestStatus, number>>;
  /** The headline: days from filing to hand-over, the wait for payment included. Null when none was completed. */
  averageTurnaroundDays: number | null;
  /** Days from the moment nothing was left to pay (filing, for a free request) to hand-over. */
  averageProcessingDays: number | null;
  open: number;
  /** Municipal days since the oldest open request was filed. Null when none is open. */
  oldestOpenDays: number | null;
}

export interface DashboardManagerStats {
  units: DashboardUnitStats;
  collection: DashboardCollectionStats;
  requests: DashboardRequestStats;
}
