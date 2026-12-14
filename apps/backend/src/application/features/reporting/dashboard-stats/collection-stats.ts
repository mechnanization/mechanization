import type { DashboardCollectionStats, PaymentMethod } from '@mechanization/shared-schemas';
import type { Prisma } from '../../../../generated/tenant-client';
import type { StatsDb } from './stats-db';

/**
 * `billed` and `collected` follow `billedTotal` and `collectedTotal` in
 * `ReportingService`, so the years add up to them. The year is read off `dueDate` as
 * stored: it holds 00:00 UTC of the due day itself (`fees/overdue.ts`).
 */
export async function collectionStats(db: StatsDb, S: Prisma.Sql): Promise<DashboardCollectionStats> {
  const years = await db.$queryRaw<Array<{ year: number; currency: string; billed: string; collected: string }>>`
    SELECT EXTRACT(YEAR FROM p."dueDate")::int AS year, p.currency,
           COALESCE(sum(p.amount - COALESCE(p."writeOffAmount", 0))
             FILTER (WHERE p."paymentStatus" <> 'CANCELLED'), 0)::text AS billed,
           sum(p."paidAmount")::text AS collected
      FROM ${S}citizen_payments p
     GROUP BY 1, 2 ORDER BY 1, 2`;
  // `amount` is signed: a reversal is a negative row, so the sum is net.
  const methods = await db.$queryRaw<Array<{ method: PaymentMethod; currency: string; collected: string }>>`
    SELECT t.method::text AS method, t.currency, sum(t.amount)::text AS collected
      FROM ${S}payment_transactions t
     GROUP BY 1, 2 ORDER BY 1, 2`;
  return {
    byYear: years.map((row) => ({ ...row, billed: Number(row.billed), collected: Number(row.collected) })),
    byMethod: methods.map((row) => ({ ...row, collected: Number(row.collected) })),
  };
}
