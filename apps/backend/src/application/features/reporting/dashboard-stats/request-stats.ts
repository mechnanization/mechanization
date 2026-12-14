import { OPEN_REQUEST_STATUSES, type DashboardRequestStats } from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import type { StatsDb } from './stats-db';

interface RequestTotals extends Omit<DashboardRequestStats, 'byStatus'> {
  /** Null on the row that totals every status. */
  status: string | null;
  requests: number;
}

/**
 * `today` is the municipal day (`YYYY-MM-DD`). Processing starts at `paidAt`, or at
 * filing for a free request, which has none (decision of 2026-12-14).
 */
export async function requestStats(db: StatsDb, S: Prisma.Sql, today: string): Promise<DashboardRequestStats> {
  const averageDays = (since: Prisma.Sql) =>
    Prisma.sql`round(avg(EXTRACT(EPOCH FROM r."completedAt" - ${since}) / 86400), 1)::float8`;
  const open = Prisma.sql`r.status::text = ANY(${[...OPEN_REQUEST_STATUSES]}::text[])`;
  const rows = await db.$queryRaw<RequestTotals[]>`
    SELECT r.status::text AS status,
           count(*)::int AS requests,
           ${averageDays(Prisma.sql`r."createdAt"`)} AS "averageTurnaroundDays",
           ${averageDays(Prisma.sql`COALESCE(r."paidAt", r."createdAt")`)} AS "averageProcessingDays",
           count(*) FILTER (WHERE ${open})::int AS open,
           max(${today}::date - (r."createdAt" AT TIME ZONE 'Asia/Beirut')::date) FILTER (WHERE ${open})::int AS "oldestOpenDays"
      FROM ${S}citizen_requests r
     GROUP BY GROUPING SETS ((r.status), ())`;
  const byStatus: Record<string, number> = {};
  for (const row of rows) if (row.status !== null) byStatus[row.status] = row.requests;
  // The empty grouping set answers one row even over an empty table.
  const { averageTurnaroundDays, averageProcessingDays, open: openCount, oldestOpenDays } = rows.find((row) => row.status === null)!;
  return { byStatus, averageTurnaroundDays, averageProcessingDays, open: openCount, oldestOpenDays };
}
