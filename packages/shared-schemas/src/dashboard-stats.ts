import type { DamageLevel, RequestStatus, UnitStatus } from './enums';
import type { PaymentMethod } from './fee.schema';
import type { TreasuryAccountType } from './treasury.schema';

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
  /** «معفاة من الرسوم» today, the rule billing applies. */
  feeExempt: number;
  /** No area on record, unsurveyed units included. */
  withoutArea: number;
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

export interface DashboardDamageStats {
  /** Buildings by the level each is at now. With `neverAssessed`, sums to `census.buildings`. A level no building is at is absent. */
  byLevel: Partial<Record<DamageLevel, number>>;
  neverAssessed: number;
  /** Counted units, not buildings: those whose current reading says nobody can live in them. */
  uninhabitableUnits: number;
}

export interface DashboardSurveyStats {
  /** Every zone by its code, one with no units included. With `noZone`, sums to `census.unitsTotal`. */
  byZone: Array<{ code: string; name: string; units: number; surveyed: number }>;
  noZone: { units: number; surveyed: number };
}

/** The last five municipal weeks, the current one included. `visits` are door visits; registrations are apart. */
export interface DashboardVisitStats {
  /** Oldest first. `startsOn` is a Monday (`YYYY-MM-DD`); `days` are its seven days, null for one still to come. */
  weeks: Array<{ startsOn: string; days: Array<number | null> }>;
  visits: number;
  /** Of `visits`. The rate is `noAnswer / visits`; there is none when `visits` is 0. */
  noAnswer: number;
  /** Households registered in the same weeks. A door that opened is often only here, so show it beside the rate. */
  registrations: number;
  /** Door visits per inspector per week, over the weeks each made one. Null when there were none. */
  averagePerInspectorWeek: number | null;
}

/** Non-resident files, not people. */
export interface DashboardNonResidentStats {
  abroad: number;
  elsewhereInLebanon: number;
  notAsked: number;
}

/** «متأخرات سنوات سابقة», from the old-debts report. In LBP, the only currency an old debt may have. */
export interface DashboardArrearsStats {
  /** By the debt's own year, oldest first. Also in `collection.byYear`, under the same years: never add the two. */
  byYear: Array<{
    year: number;
    billed: number;
    collected: number;
    cancelled: number;
    writtenOff: number;
    owed: number;
    /** Approved lines with no bill yet. Not in `billed`. */
    waiting: number;
  }>;
}

/** A wallet other than a collector's custody. Its owner is never sent. */
interface DashboardWallet {
  name: string;
  type: TreasuryAccountType;
  currency: string;
}

/** Nothing but `active: false` before the treasury goes live: a zero would read as an empty safe. */
export type DashboardTreasuryStats =
  | { active: false }
  | {
      active: true;
      wallets: Array<DashboardWallet & { balance: number }>;
      /** One total per currency: a custody wallet's name can be its collector's. */
      heldByCollectors: Array<{ currency: string; amount: number }>;
      pendingExpenseRequests: number;
      /**
       * Six municipal months (`YYYY-MM`), oldest first, per currency that moved in them.
       * Null for a month that ended before the go-live. `income` can be negative: a bill
       * in ليرة paid with dollars puts dollars in and takes the ليرة change out.
       */
      byMonth: Array<{ currency: string; months: Array<{ month: string; income: number | null; expenses: number | null }> }>;
      /** The wallets counted on the latest counted day, as recorded. `difference` is counted less expected. Null when none ever was. */
      lastCount: { date: string; wallets: Array<DashboardWallet & { expected: number; counted: number; difference: number }> } | null;
    };

export interface DashboardManagerStats {
  units: DashboardUnitStats;
  collection: DashboardCollectionStats;
  requests: DashboardRequestStats;
  damage: DashboardDamageStats;
  survey: DashboardSurveyStats;
  visits: DashboardVisitStats;
  nonResidents: DashboardNonResidentStats;
  arrears: DashboardArrearsStats;
  treasury: DashboardTreasuryStats;
}
