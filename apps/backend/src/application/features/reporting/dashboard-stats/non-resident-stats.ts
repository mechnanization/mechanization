import type { DashboardNonResidentStats } from '@mechanization/shared-schemas';
import type { Prisma } from '../../../../generated/tenant-client';
import type { StatsDb } from './stats-db';

/** Non-resident files by «مغترب» as it was answered. A file merged into another is left out, as from every people-count. */
export async function nonResidentStats(db: StatsDb, S: Prisma.Sql): Promise<DashboardNonResidentStats> {
  const [counts] = await db.$queryRaw<[DashboardNonResidentStats]>`
    SELECT count(*) FILTER (WHERE u."livesAbroad")::int AS abroad,
           count(*) FILTER (WHERE NOT u."livesAbroad")::int AS "elsewhereInLebanon",
           count(*) FILTER (WHERE u."livesAbroad" IS NULL)::int AS "notAsked"
      FROM ${S}users u
     WHERE u.kind = 'CITIZEN' AND u.residence = 'NON_RESIDENT_OWNER'
       AND u.id NOT IN (SELECT m."absorbedId" FROM ${S}citizen_merges m WHERE m."undoneAt" IS NULL)`;
  return counts;
}
