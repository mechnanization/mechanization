import type { DashboardSurveyStats } from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import type { StatsDb } from './stats-db';
import { countedUnits } from './unit-stats';

/** Whether the unit `u` is surveyed: `census.unitsSurveyed`'s rule. */
export const surveyedSql = Prisma.sql`u."surveyStatus"::text IN ('COMPLETE', 'VACANT_CONFIRMED')`;

/**
 * Survey progress by zone. A building is in the zone that holds its own
 * `parcelNumber`; `sharedParcelNumbers` is not read, so a building across two zones
 * counts once. «Surveyed» is `census.unitsSurveyed`'s rule, so the rows add up to it.
 */
export async function surveyStats(db: StatsDb, S: Prisma.Sql): Promise<DashboardSurveyStats> {
  const { from, where } = countedUnits(S);
  const rows = await db.$queryRaw<Array<{ code: string | null; name: string | null; units: number; surveyed: number }>>`
    WITH zone_parcels AS (
      -- One zone per parcel: the zone service keeps it so, and nothing in the database does.
      SELECT DISTINCT ON (parcel) parcel, z.id AS "zoneId"
        FROM ${S}zones z CROSS JOIN LATERAL unnest(z."parcelNumbers") AS parcel
       ORDER BY parcel, z.code
    ), counted AS (
      SELECT zp."zoneId", ${surveyedSql} AS surveyed
        ${from}
        LEFT JOIN zone_parcels zp ON zp.parcel = b."parcelNumber"
        ${where}
    )
    SELECT z.code, z.name, count(c.surveyed)::int AS units, count(*) FILTER (WHERE c.surveyed)::int AS surveyed
      FROM ${S}zones z
      FULL JOIN counted c ON c."zoneId" = z.id
     GROUP BY z.id, z.code, z.name
     ORDER BY z.code`;

  const byZone: DashboardSurveyStats['byZone'] = [];
  let noZone = { units: 0, surveyed: 0 };
  for (const { code, name, units, surveyed } of rows) {
    if (code === null || name === null) noZone = { units, surveyed };
    else byZone.push({ code, name, units, surveyed });
  }
  return { byZone, noZone };
}
