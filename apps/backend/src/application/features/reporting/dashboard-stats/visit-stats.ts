import type { DashboardVisitStats } from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import { registrationVisitSql } from '../../buildings/registration-visit';
import type { StatsDb } from './stats-db';
import { gridStart, visitGrid } from './visit-grid';

interface VisitTotals {
  /** Null on the row that totals the period. */
  day: string | null;
  visits: number;
  noAnswer: number;
  registrations: number;
  averagePerInspectorWeek: number | null;
}

/**
 * The door visits of the grid's weeks, up to `today` (a municipal `YYYY-MM-DD`). A
 * household's registration is counted apart (decision of 2026-12-14). The average is
 * over the weeks in which an inspector made a visit, so a week away does not lower it;
 * who they are stays in the query.
 */
export async function visitStats(db: StatsDb, S: Prisma.Sql, today: string): Promise<DashboardVisitStats> {
  const rows = await db.$queryRaw<VisitTotals[]>`
    WITH visits AS (
      SELECT ((v."visitedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Beirut')::date AS day,
             v."officerId",
             v.outcome::text AS outcome,
             ${registrationVisitSql(Prisma.sql`v`)} AS registration
        FROM ${S}unit_visits v
    )
    SELECT day::text AS day,
           count(*) FILTER (WHERE NOT registration)::int AS visits,
           count(*) FILTER (WHERE NOT registration AND outcome = 'VISITED_NO_ANSWER')::int AS "noAnswer",
           count(*) FILTER (WHERE registration)::int AS registrations,
           round(count("officerId") FILTER (WHERE NOT registration)::numeric
             / NULLIF(count(DISTINCT ("officerId", date_trunc('week', day)))
                 FILTER (WHERE NOT registration AND "officerId" IS NOT NULL), 0), 1)::float8 AS "averagePerInspectorWeek"
      FROM visits
     WHERE day BETWEEN ${gridStart(today)}::date AND ${today}::date
     GROUP BY GROUPING SETS ((day), ())`;

  const visitsOn = new Map<string, number>();
  for (const row of rows) if (row.day !== null) visitsOn.set(row.day, row.visits);
  // The empty grouping set answers one row even over an empty table.
  const { visits, noAnswer, registrations, averagePerInspectorWeek } = rows.find((row) => row.day === null)!;
  return { weeks: visitGrid(today, visitsOn), visits, noAnswer, registrations, averagePerInspectorWeek };
}
