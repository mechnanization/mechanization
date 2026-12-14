import {
  municipalDayStart,
  municipalToday,
  type DashboardTreasuryStats,
  type TreasuryAccountType,
} from '@mechanization/shared-schemas';
import type { Prisma } from '../../../../generated/tenant-client';
import { addMonthsToDay } from '../../fees/late-penalty';
import { compareWallets } from '../../treasury/day-closure.service';
import type { TreasuryService } from '../../treasury/treasury.service';
import type { StatsDb } from './stats-db';

type ActiveTreasuryStats = Extract<DashboardTreasuryStats, { active: true }>;

/** The months on the chart, the current one last. */
const MONTHS = 6;

/** The treasury page's own balances, with what it does not add up: six months, and the last count. */
export async function treasuryStats(
  db: StatsDb,
  S: Prisma.Sql,
  today: string,
  treasury: Pick<TreasuryService, 'overview'>,
): Promise<DashboardTreasuryStats> {
  const { goLiveAt, accounts, heldByCollectors, pendingExpenseRequests } = await treasury.overview();
  if (!goLiveAt) return { active: false };
  return {
    active: true,
    // Field by field: `ownerName` is on the account and must not follow it.
    wallets: accounts.map(({ name, type, currency, balance }) => ({ name, type, currency, balance })),
    heldByCollectors,
    pendingExpenseRequests,
    byMonth: await incomeAndExpenses(db, S, today, municipalToday(new Date(goLiveAt)).slice(0, 7)),
    lastCount: await lastCount(db, S),
  };
}

/**
 * By when the money moved. Transfers only change a wallet and an opening balance is not
 * income, so neither is read. A reversal carries its original's source and the opposite
 * sign, so it lowers the month it was made in.
 */
async function incomeAndExpenses(db: StatsDb, S: Prisma.Sql, today: string, goLiveMonth: string): Promise<ActiveTreasuryStats['byMonth']> {
  const firstDay = addMonthsToDay(`${today.slice(0, 7)}-01`, 1 - MONTHS);
  const months = Array.from({ length: MONTHS }, (_, index) => addMonthsToDay(firstDay, index).slice(0, 7));
  const rows = await db.$queryRaw<Array<{ month: string; currency: string; income: string; expenses: string }>>`
    SELECT to_char(e."occurredAt" AT TIME ZONE 'Asia/Beirut', 'YYYY-MM') AS month, e.currency,
           COALESCE(sum(e.amount) FILTER (WHERE e.source <> 'EXPENSE_VOUCHER'), 0)::text AS income,
           COALESCE(-sum(e.amount) FILTER (WHERE e.source = 'EXPENSE_VOUCHER'), 0)::text AS expenses
      FROM ${S}treasury_entries e
     WHERE e.source IN ('CITIZEN_PAYMENT', 'INCOME_VOUCHER', 'EXPENSE_VOUCHER')
       AND e."occurredAt" >= ${municipalDayStart(firstDay)}
     GROUP BY 1, 2`;

  const currencies = [...new Set(rows.map((row) => row.currency))].sort();
  return currencies.map((currency) => ({
    currency,
    months: months.map((month) => {
      if (month < goLiveMonth) return { month, income: null, expenses: null };
      const row = rows.find((candidate) => candidate.month === month && candidate.currency === currency);
      return { month, income: Number(row?.income ?? 0), expenses: Number(row?.expenses ?? 0) };
    }),
  }));
}

/** Custody is never counted (docs/finance.md §3.5), so every name here is a wallet's that `overview()` lists too. */
async function lastCount(db: StatsDb, S: Prisma.Sql): Promise<ActiveTreasuryStats['lastCount']> {
  const rows = await db.$queryRaw<
    Array<{ date: string; name: string; type: TreasuryAccountType; currency: string; expected: string; counted: string; difference: string }>
  >`
    SELECT c."businessDate"::text AS date, a.name, a.type::text AS type, c.currency,
           c."expectedAmount"::text AS expected, c."countedAmount"::text AS counted, c.difference::text AS difference
      FROM ${S}treasury_counts c
      JOIN ${S}treasury_accounts a ON a.id = c."accountId"
     WHERE c."businessDate" = (SELECT max("businessDate") FROM ${S}treasury_counts)`;
  const first = rows[0];
  if (!first) return null;
  return {
    date: first.date,
    wallets: rows.sort(compareWallets).map((row) => ({
      name: row.name,
      type: row.type,
      currency: row.currency,
      expected: Number(row.expected),
      counted: Number(row.counted),
      difference: Number(row.difference),
    })),
  };
}
