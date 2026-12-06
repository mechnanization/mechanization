import type { SubscriptionCycle, SubscriptionEntryKind, SubscriptionPaymentModel } from '@mechanization/shared-schemas';

/**
 * A municipality's subscription statement, derived and never stored
 * (docs/platform-admin-plan.md §3.8, §3.9, decisions P10–P12). Pure: no I/O and no
 * clock, so every rule is tested on its own (`subscription-statement.plan.spec.ts`).
 *
 * Money is integer cents throughout and never a JS float sum; a day is a
 * `YYYY-MM-DD` calendar string and never an instant, so no time zone enters the
 * arithmetic.
 *
 * The rules, decided under P10 and written down here:
 * - **The version in force on a day** is the one with the greatest `effectiveFrom` on
 *   or before it, and among equal dates the one created last (a mistyped version is
 *   corrected by entering it again).
 * - **The billing start** is the earliest `effectiveFrom`. **The setup fee** is due
 *   once, on that day, at the amount and in the currency of the version in force then;
 *   a later version's setup fee is never charged (there is one start).
 * - **A period** is charged in advance, on its first day, at the price of the version
 *   in force that day. A version that takes effect mid-period applies from the next
 *   period: a period already begun keeps its price.
 * - **Period starts keep the start day**, clamped to the last day of a shorter month
 *   (P10): a start on 31 January is due 28 or 29 February, 31 March, 30 April. A
 *   quarterly or annual cycle steps three or twelve months from the same anchor.
 * - While the version in force is SETUP_ONLY nothing recurs; the calendar keeps
 *   stepping monthly so a later recurring version is picked up at the next anchor day.
 * - **Currencies are never added together.** A plan that changes currency starts a
 *   second balance. Payments pay the oldest charge of their own currency first.
 * - **Paid through** is the last day of the last period that is paid, with every
 *   charge before it, in any currency, paid too. Credit beyond today carries it into
 *   the periods ahead.
 * - **Overdue** is counted from the earliest charge, due before the day asked about,
 *   that is not fully paid; a charge due that very day is not overdue yet (P12: shown,
 *   never acted on).
 */

export interface PlanVersion {
  id: string;
  /** `YYYY-MM-DD`. */
  effectiveFrom: string;
  /** For the tie between equal `effectiveFrom`s: the later one wins. */
  createdAt: Date;
  paymentModel: SubscriptionPaymentModel;
  cycle: SubscriptionCycle | null;
  currency: string;
  setupFeeCents: number;
  recurringCents: number | null;
}

export interface LedgerEntry {
  kind: SubscriptionEntryKind;
  amountCents: number;
  currency: string;
  /** `YYYY-MM-DD`. */
  receivedOn: string;
}

export interface Charge {
  kind: 'SETUP' | 'PERIOD';
  dueOn: string;
  /** The period's last day; null for the setup fee. */
  periodEnd: string | null;
  currency: string;
  cents: number;
}

interface StatementBalance {
  currency: string;
  dueCents: number;
  paidCents: number;
  /** `due − paid`: positive is owed, negative is credit. */
  balanceCents: number;
}

export interface Statement {
  balances: StatementBalance[];
  paidThrough: string | null;
  overdueDays: number | null;
}

const CYCLE_MONTHS: Record<SubscriptionCycle, number> = { MONTHLY: 1, QUARTERLY: 3, ANNUAL: 12 };

/**
 * How far the calendar is walked: a hundred years of monthly steps. Bounds the walk
 * when the last version is SETUP_ONLY (nothing recurs) or credit runs far ahead.
 */
const MAX_STEPS = 1200;

// ─────────────────────────────  Days and cents  ─────────────────────────────

interface Ymd {
  y: number;
  /** 1–12. */
  m: number;
  d: number;
}

function parseDay(day: string): Ymd {
  return { y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)), d: Number(day.slice(8, 10)) };
}

function formatDay({ y, m, d }: Ymd): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** `months` after `from`'s month, on the anchor day, clamped to that month's last day. */
function stepFrom(from: Ymd, months: number, anchorDay: number): Ymd {
  const index = from.y * 12 + (from.m - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return { y, m, d: Math.min(anchorDay, daysInMonth(y, m)) };
}

function dayBefore(day: Ymd): string {
  return new Date(Date.UTC(day.y, day.m - 1, day.d - 1)).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (`to` later is positive). */
function daysBetween(from: string, to: string): number {
  const a = parseDay(from);
  const b = parseDay(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

/**
 * A `NUMERIC(14,2)` as integer cents, read from its decimal string (Prisma's
 * `Decimal.toFixed(2)`), never through a float.
 */
export function centsOf(decimal: string): number {
  const match = /^(-)?(\d+)(?:\.(\d{1,2}))?$/.exec(decimal.trim());
  if (!match) throw new Error(`Not an amount with at most two decimals: ${decimal}`);
  const cents = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -cents : cents;
}

/** Cents back to the number a view carries. Exact for every `NUMERIC(14,2)`. */
export function amountOf(cents: number): number {
  return cents / 100;
}

// ─────────────────────────────  The rules  ─────────────────────────────

/** The version in force on `day`, or null before the billing start. */
export function versionOn(plans: readonly PlanVersion[], day: string): PlanVersion | null {
  let found: PlanVersion | null = null;
  for (const plan of plans) {
    if (plan.effectiveFrom > day) continue;
    if (
      !found ||
      plan.effectiveFrom > found.effectiveFrom ||
      (plan.effectiveFrom === found.effectiveFrom && plan.createdAt.getTime() > found.createdAt.getTime())
    ) {
      found = plan;
    }
  }
  return found;
}

/** Every charge the plans make, in due order, from the billing start on (bounded by `MAX_STEPS`). */
export function* charges(plans: readonly PlanVersion[]): Generator<Charge> {
  if (plans.length === 0) return;
  const start = plans.reduce((earliest, plan) => (plan.effectiveFrom < earliest ? plan.effectiveFrom : earliest), plans[0]!.effectiveFrom);
  const atStart = versionOn(plans, start)!;
  if (atStart.setupFeeCents > 0) {
    yield { kind: 'SETUP', dueOn: start, periodEnd: null, currency: atStart.currency, cents: atStart.setupFeeCents };
  }

  const anchorDay = parseDay(start).d;
  let current = parseDay(start);
  for (let step = 0; step < MAX_STEPS; step++) {
    const day = formatDay(current);
    const version = versionOn(plans, day)!;
    if (version.cycle && version.recurringCents) {
      const next = stepFrom(current, CYCLE_MONTHS[version.cycle], anchorDay);
      yield { kind: 'PERIOD', dueOn: day, periodEnd: dayBefore(next), currency: version.currency, cents: version.recurringCents };
      current = next;
    } else {
      current = stepFrom(current, 1, anchorDay);
    }
  }
}

/** The statement on `asOf`: what was due and paid by then, per currency, paid-through and overdue. */
export function statementOf(plans: readonly PlanVersion[], entries: readonly LedgerEntry[], asOf: string): Statement {
  const balances = new Map<string, StatementBalance>();
  const balanceOf = (currency: string) => {
    let balance = balances.get(currency);
    if (!balance) {
      balance = { currency, dueCents: 0, paidCents: 0, balanceCents: 0 };
      balances.set(currency, balance);
    }
    return balance;
  };

  // What was paid by `asOf`, net of reversals made by then.
  for (const entry of entries) {
    if (entry.receivedOn > asOf) continue;
    balanceOf(entry.currency).paidCents += entry.kind === 'PAYMENT' ? entry.amountCents : -entry.amountCents;
  }
  // What each currency has left to pay charges with, oldest first.
  const pool = new Map([...balances.values()].map((balance) => [balance.currency, Math.max(0, balance.paidCents)]));

  let paidThrough: string | null = null;
  let overdueDays: number | null = null;
  let walkingPaid = true;

  for (const charge of charges(plans)) {
    const due = charge.dueOn <= asOf;
    if (!due && !walkingPaid) break;
    if (due) balanceOf(charge.currency).dueCents += charge.cents;

    const left = pool.get(charge.currency) ?? 0;
    const covered = left >= charge.cents;
    pool.set(charge.currency, covered ? left - charge.cents : 0);

    if (walkingPaid) {
      if (covered) {
        if (charge.periodEnd) paidThrough = charge.periodEnd;
      } else {
        walkingPaid = false;
        if (charge.dueOn < asOf) overdueDays = daysBetween(charge.dueOn, asOf);
      }
    }
    if (!due && !covered) break;
  }

  for (const balance of balances.values()) balance.balanceCents = balance.dueCents - balance.paidCents;
  return {
    balances: [...balances.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    paidThrough,
    overdueDays,
  };
}

/**
 * Why a payment cannot be recorded, or null (plan §8.5): received in the future, on a
 * day no plan is in force, or in another currency than the plan in force that day
 * (P10: a balance is never converted).
 */
export function paymentRefusal(
  plans: readonly PlanVersion[],
  payment: { currency: string; receivedOn: string },
  today: string,
):
  | { code: 'SUBSCRIPTION_RECEIVED_IN_FUTURE'; params?: undefined }
  | { code: 'SUBSCRIPTION_NO_PLAN_ON_DATE'; params: { date: string } }
  | { code: 'SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH'; params: { expected: string; sent: string } }
  | null {
  if (payment.receivedOn > today) return { code: 'SUBSCRIPTION_RECEIVED_IN_FUTURE' };
  const version = versionOn(plans, payment.receivedOn);
  if (!version) return { code: 'SUBSCRIPTION_NO_PLAN_ON_DATE', params: { date: payment.receivedOn } };
  if (version.currency !== payment.currency) {
    return { code: 'SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH', params: { expected: version.currency, sent: payment.currency } };
  }
  return null;
}
