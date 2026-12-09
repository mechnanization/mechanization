import { municipalDayStart } from '@mechanization/shared-schemas';

/**
 * The late penalty of Law 60/1988 art. 109 (BF-42; docs/billing-charges-plan.md §8), as a pure rule.
 *
 * Art. 107 gives two months from notification to pay; art. 109 adds 2% for each month of delay on what is
 * not paid by then, a part of a month counted whole, never on the penalty itself. Read here as:
 *
 * - **The deadline** is the date two months after the bill's due day (clamped to the month's last day: due
 *   31 December gives 28 February), moved on past a Saturday or a Sunday, which are not working days (the
 *   product owner's decision of 2026-12-06), and past a public holiday the manager has listed («العطل الرسمية»,
 *   0132, BF-80). Up to and including the deadline, no penalty.
 * - **The late months.** The first begins the day after the deadline; the k-th (k ≥ 2) the day after the date
 *   k + 1 months after the due day. Due 31 January: 2% from 1 April, 4% from 1 May, 6% from 1 June. Each
 *   is anchored on the due day, never chained, so a clamped month does not drift the next.
 * - **What is unpaid** is measured at the start of each late month (00:00 on the municipality's clock): the
 *   charge less what its live allocations had paid by then, by the receipt's own moment. A payment on the
 *   first day of a month is too late for that month; one the day before is not. So a charge paid on 10 May
 *   keeps the 4% of April and May and grows no further: frozen, never compounded.
 * - **How much**: the bill's rate (2% unless the billing said otherwise: `latePenaltyPercent`, 0134) of each late
 *   month's unpaid amount, summed, then rounded once: to whole pounds for LBP, to the cent otherwise.
 *
 * Not on a fine or a penalty (D11, art. 109 is on the fee), **not on an old debt or a request's fee** (a `DIRECT`
 * charge whose `line.source` is `ARREARS` or `REQUEST`: the books' own penalty is an old debt's penalty, and a request
 * waits on its fee, the product owner's decision of 2026-12-07, BF-85), not while the charge is cancelled or written
 * off, and not where the penalty is switched off: by the fee type's `lateFeeApplies` (0127), or by the billing's own
 * choice, fixed on its bill at issue (0134, BF-89, decided 2026-12-09). A typeless charge (a notice issued before
 * 0127) is penalised unless its billing said otherwise.
 *
 * Frozen once paid, never reduced by paying: a payment dated today never changes the months before it. A receipt
 * dated on an earlier day (a collector's round entered late) counts from that day, so the job
 * (`LatePenaltyService`) may lower a penalty it raised before the receipt was entered, never below what has been
 * paid toward it (plan §8).
 */

/** Art. 107: the months a notified charge may be paid in without a penalty. */
const ART_107_GRACE_MONTHS = 2;
/** The kinds art. 109 reaches: a fee, however it was raised. Never a fine (D11) or a penalty. */
export const PENALISED_CHARGE_KINDS = ['PERIODIC', 'SUPPLEMENTARY', 'DIRECT'] as const;

/**
 * What a `DIRECT` charge came from (`line.source`, `direct-charge.ts` on #366), when art. 109 does not reach it: an old
 * debt («ARR-»), which carries its penalty from the old books, and a municipal request's fee. A «تكليف مباشر»
 * (`DIRECT`), or a charge with no source, is penalised like any fee (BF-85, decided 2026-12-07).
 */
export const UNPENALISED_DIRECT_SOURCES = ['ARREARS', 'REQUEST'] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

function dayParts(day: string): [number, number, number] {
  return [Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))];
}

/** `YYYY-MM-DD` moved by whole months, the day clamped to the target month's last: 31 Jan + 1 → 28 (or 29) Feb. */
export function addMonthsToDay(day: string, months: number): string {
  const [year, month, date] = dayParts(day);
  const lastOfTarget = new Date(Date.UTC(year, month + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month + months, Math.min(date, lastOfTarget))).toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` moved by whole days. */
export function addDaysToDay(day: string, days: number): string {
  const [year, month, date] = dayParts(day);
  return new Date(Date.UTC(year, month, date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The municipality's listed public holidays, `YYYY-MM-DD` (0132). Empty: weekends only. */
export type PublicHolidays = ReadonlySet<string>;

const NO_HOLIDAYS: PublicHolidays = new Set<string>();

/**
 * The days a period of art. 107 cannot end on: Saturday and Sunday (decision of 2026-12-06), and every public
 * holiday the municipality lists (BF-80).
 */
export function isNonWorkingDay(day: string, holidays: PublicHolidays = NO_HOLIDAYS): boolean {
  const [year, month, date] = dayParts(day);
  const weekday = new Date(Date.UTC(year, month, date)).getUTCDay();
  return weekday === 0 || weekday === 6 || holidays.has(day);
}

/**
 * The last day a charge due on `dueDay` may be paid without a penalty (art. 107): two months on, moved past every
 * day the office is closed, so a holiday followed by a weekend runs to the Monday after.
 */
export function paymentDeadline(dueDay: string, holidays: PublicHolidays = NO_HOLIDAYS): string {
  let deadline = addMonthsToDay(dueDay, ART_107_GRACE_MONTHS);
  while (isNonWorkingDay(deadline, holidays)) deadline = addDaysToDay(deadline, 1);
  return deadline;
}

/**
 * The first day of each late month that has begun by `today`, oldest first; empty while the deadline stands. Only
 * the first month waits on the deadline; the later ones stay anchored on the due day.
 */
export function lateMonthStarts(dueDay: string, today: string, holidays: PublicHolidays = NO_HOLIDAYS): string[] {
  const starts: string[] = [];
  for (let month = 1; ; month++) {
    const start =
      month === 1
        ? addDaysToDay(paymentDeadline(dueDay, holidays), 1)
        : addDaysToDay(addMonthsToDay(dueDay, ART_107_GRACE_MONTHS + month - 1), 1);
    if (start > today) return starts;
    starts.push(start);
  }
}

export interface PenalisableCharge {
  kind: string;
  status: string;
  /** Art. 109's switch: the fee type's (true for a charge with no type) and the bill's own (0134), both on. */
  lateFeeApplies: boolean;
  /** The bill's rate, % a month (0134): what its billing fixed at issue, never the setting as it stands today. */
  ratePercent: number;
  amount: number;
  currency: string;
  /** The bill's due date: a calendar day at 00:00 UTC (BF-43). */
  dueDate: Date;
  /** A `DIRECT` charge's `line.source` (`UNPENALISED_DIRECT_SOURCES`); absent or null on every other charge. */
  source?: string | null;
}

/**
 * One live allocation to the charge: money in (> 0) or a reversal (< 0), at its receipt's moment, or, for a credit
 * applied (0131), the moment it was applied: a credit counts from then (decided 2026-12-09).
 */
export interface ChargePayment {
  at: Date;
  amount: number;
}

interface LateMonth {
  /** The month's first day, `YYYY-MM-DD`. */
  start: string;
  /** What was unpaid of the charge as that day began. */
  unpaid: number;
}

export type LatePenaltyVerdict =
  | { applies: false; reason: 'KIND' | 'STATUS' | 'FEE_TYPE_OFF' }
  | { applies: true; deadline: string; months: LateMonth[]; amount: number };

const cents = (value: number) => Math.round(value * 100);

/**
 * What art. 109 adds to `charge` by the municipal day `today`. Pure. `holidays` is the municipality's list: every
 * reader that states a penalty passes the one the nightly job reads, or it and the job disagree on a deadline
 * that falls on a holiday.
 */
export function latePenaltyOf(
  charge: PenalisableCharge,
  payments: readonly ChargePayment[],
  today: string,
  holidays: PublicHolidays = NO_HOLIDAYS,
): LatePenaltyVerdict {
  if (!(PENALISED_CHARGE_KINDS as readonly string[]).includes(charge.kind)) return { applies: false, reason: 'KIND' };
  if (charge.status !== 'OPEN' && charge.status !== 'PAID') return { applies: false, reason: 'STATUS' };
  if (!charge.lateFeeApplies) return { applies: false, reason: 'FEE_TYPE_OFF' };
  if (charge.kind === 'DIRECT' && (UNPENALISED_DIRECT_SOURCES as readonly (string | null | undefined)[]).includes(charge.source)) {
    return { applies: false, reason: 'KIND' };
  }

  const dueDay = charge.dueDate.toISOString().slice(0, 10);
  const principal = cents(charge.amount);
  const months = lateMonthStarts(dueDay, today, holidays).map((start): LateMonth & { unpaidCents: number } => {
    const before = municipalDayStart(start).getTime();
    const paid = payments.reduce((sum, payment) => (payment.at.getTime() < before ? sum + cents(payment.amount) : sum), 0);
    const unpaidCents = Math.min(principal, Math.max(0, principal - paid));
    return { start, unpaid: unpaidCents / 100, unpaidCents };
  });

  // The rate in hundredths of a percent (two decimals at most), so the sum is an exact integer, in ten-thousandths
  // of a cent; rounded once.
  const rateHundredths = Math.round(charge.ratePercent * 100);
  const exact = months.reduce((sum, month) => sum + month.unpaidCents * rateHundredths, 0);
  const amountCents = charge.currency === 'LBP' ? Math.round(exact / 1_000_000) * 100 : Math.round(exact / 10_000);
  return {
    applies: true,
    deadline: paymentDeadline(dueDay, holidays),
    months: months.map(({ start, unpaid }) => ({ start, unpaid })),
    amount: amountCents / 100,
  };
}
