import {
  OCCUPIABLE_LIFECYCLE,
  STRUCTURAL_UNIT_TYPE,
  UNIT_STATUS_NOT_STATED,
  type DashboardUnitStats,
} from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import { feeExemptSql } from '../../buildings/fee-exemption';
import type { StatsDb } from './stats-db';

/** The units `census.unitsTotal` counts, as `u` in their building `b`: every figure here sums to it. */
export function countedUnits(S: Prisma.Sql): { from: Prisma.Sql; where: Prisma.Sql } {
  return {
    from: Prisma.sql`FROM ${S}units u JOIN ${S}buildings b ON b.id = u."buildingId"`,
    where: Prisma.sql`WHERE u."unitType"::text <> ALL(${[...STRUCTURAL_UNIT_TYPE]}::text[])
      AND b."lifecycleStatus"::text = ANY(${[...OCCUPIABLE_LIFECYCLE]}::text[])`,
  };
}

/** A unit's type as `t`: its own, or its base's system type when it has none. */
export function unitTypeJoin(S: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`LEFT JOIN ${S}unit_types t
    ON t.id = u."unitTypeId" OR (u."unitTypeId" IS NULL AND t."isSystem" AND t."baseType" = u."unitType")`;
}

/**
 * Units by the municipality's own types, keyed by the type's id. A unit with no type
 * counts under its base's system type, the one `indexUnitTypes` gives it on its next
 * save (decision of 2026-12-14). `NONE` only if a base had no system type.
 */
export async function unitsByTypeId(db: StatsDb, S: Prisma.Sql): Promise<Record<string, number>> {
  const { from, where } = countedUnits(S);
  const rows = await db.$queryRaw<Array<{ typeId: string; units: number }>>`
    SELECT COALESCE(t.id::text, 'NONE') AS "typeId", count(*)::int AS units
      ${from}
      ${unitTypeJoin(S)}
      ${where}
     GROUP BY 1`;
  return Object.fromEntries(rows.map((row) => [row.typeId, row.units]));
}

/**
 * `today` is the municipal day (`YYYY-MM-DD`): an exemption holds to its last day, and a
 * confirmation proves a vacancy in its own year only (`vacancyProvenFor`).
 */
export async function unitStats(db: StatsDb, S: Prisma.Sql, today: string): Promise<DashboardUnitStats> {
  const year = Number(today.slice(0, 4));
  const { from, where } = countedUnits(S);
  const statuses = await db.$queryRaw<Array<{ status: string; units: number }>>`
    SELECT COALESCE(u."unitStatus"::text, ${UNIT_STATUS_NOT_STATED}) AS status, count(*)::int AS units
      ${from} ${where}
     GROUP BY 1`;
  const [vacancy] = await db.$queryRaw<Array<DashboardUnitStats['vacancy']>>`
    SELECT count(*) FILTER (WHERE v.state = 'confirmed')::int AS confirmed,
           count(*) FILTER (WHERE v.state = 'awaiting')::int AS awaiting,
           count(*) FILTER (WHERE v.state IS NULL)::int AS neither
      ${from}
      LEFT JOIN LATERAL (
        SELECT CASE
                 WHEN c."awaitingConfirmation" THEN 'awaiting'
                 WHEN EXTRACT(YEAR FROM ((c."observedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Beirut'))::int = ${year}
                   THEN 'confirmed'
               END AS state
          FROM ${S}unit_vacancy_confirmations c
         WHERE c."unitId" = u.id AND c."endedAt" IS NULL
         ORDER BY c."observedAt" DESC LIMIT 1
      ) v ON true
      ${where} AND u."unitStatus" = 'VACANT'`;
  const [marks] = await db.$queryRaw<[Pick<DashboardUnitStats, 'feeExempt' | 'withoutArea'>]>`
    SELECT count(*) FILTER (WHERE ${feeExemptSql(Prisma.sql`u`, today)})::int AS "feeExempt",
           count(*) FILTER (WHERE u."unitArea" IS NULL)::int AS "withoutArea"
      ${from} ${where}`;
  return { byStatus: Object.fromEntries(statuses.map((row) => [row.status, row.units])), vacancy, ...marks };
}
