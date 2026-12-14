import { DWELLING_UNIT_TYPE, type HeatmapLayer } from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import { overdueSql } from '../../fees/overdue';
import type { StatsDb } from '../dashboard-stats/stats-db';
import { surveyedSql } from '../dashboard-stats/survey-stats';
import { countedUnits, unitTypeJoin } from '../dashboard-stats/unit-stats';
import type { HeatmapUnit } from './heatmap-grid';

/** `populationTotal`'s households: a file merged into another, or of somebody living elsewhere, is none. */
const households = (S: Prisma.Sql) => Prisma.sql`${S}users c
  WHERE c.kind = 'CITIZEN' AND c.residence = 'RESIDENT'
    AND c.id NOT IN (SELECT "absorbedId" FROM ${S}citizen_merges WHERE "undoneAt" IS NULL)`;

/**
 * People by the unit their household lives in, each household once. A home is a dwelling it
 * is recorded in now: as tenant or free occupant, or as its owner when the unit is «مشغولة
 * من المالك» or its status was never recorded (read as `feeUnitState` reads it). Not one it
 * lets, keeps empty or opens for a season. With two homes, the one said to be lived in by
 * its owner comes first, then a tenancy, then the unrecorded one; among equals the latest.
 */
function peopleByUnit(S: Prisma.Sql): Prisma.Sql {
  const { from, where } = countedUnits(S);
  return Prisma.sql`
    SELECT home."unitId", sum(home.members)::float8 AS value
      FROM (
        SELECT DISTINCT ON (c.id) o."unitId", COALESCE(c."actualHouseholdMembers", 0) AS members
          FROM (SELECT u.id, u."unitStatus" ${from} ${where} AND u."unitType"::text = ANY(${[...DWELLING_UNIT_TYPE]}::text[])) u
          JOIN ${S}unit_occupancies o ON o."unitId" = u.id AND o."toDate" IS NULL
          JOIN (SELECT c.id, c."actualHouseholdMembers" FROM ${households(S)}) c ON c.id = o."citizenId"
         WHERE o.role <> 'OWNER' OR u."unitStatus" IS NULL OR u."unitStatus" = 'OWNER_OCCUPIED'
         ORDER BY c.id,
                  CASE WHEN o.role = 'OWNER' AND u."unitStatus" IS NOT NULL THEN 0 WHEN o.role <> 'OWNER' THEN 1 ELSE 2 END,
                  o."fromDate" DESC, o.id
      ) home
     GROUP BY 1`;
}

/** `overdueTotal`'s bills: unpaid, and due before the municipal day. */
const overdueBill = (today: string) =>
  Prisma.sql`p."paymentStatus" = 'UNPAID' AND ${overdueSql(Prisma.sql`p."dueDate"`, today)}`;

/**
 * What is still owed by unit on overdue bills. A late penalty stands on its charge's unit,
 * an old debt on the unit its line names.
 */
function overdueByUnit(S: Prisma.Sql, today: string, currency: string): Prisma.Sql {
  return Prisma.sql`
    SELECT COALESCE(c."unitId", penalised."unitId", line."unitId") AS "unitId",
           sum(c.amount - COALESCE((SELECT sum(a.amount) FROM ${S}payment_allocations a WHERE a."chargeId" = c.id), 0))::float8 AS value
      FROM ${S}fee_charges c
      JOIN ${S}citizen_payments p ON p.id = c."billId"
      LEFT JOIN ${S}fee_charges penalised ON penalised.id = c."penaltyOfChargeId"
      LEFT JOIN ${S}arrears_lines line ON line.id = p."arrearsLineId"
     WHERE c.status = 'OPEN' AND p.currency = ${currency} AND ${overdueBill(today)}
     GROUP BY 1`;
}

/** Every counted unit with its place, the building's own point or else its parcel's, and its value on the layer. */
export async function heatmapUnits(
  db: StatsDb,
  S: Prisma.Sql,
  layer: HeatmapLayer,
  today: string,
  currency: string,
): Promise<HeatmapUnit[]> {
  const { from, where } = countedUnits(S);
  const byUnit = { people: () => peopleByUnit(S), arrears: () => overdueByUnit(S, today, currency) };
  const value = {
    units: Prisma.sql`1`,
    survey: Prisma.sql`(${surveyedSql})::int`,
    people: Prisma.sql`COALESCE(v.value, 0)`,
    arrears: Prisma.sql`COALESCE(v.value, 0)`,
  }[layer];
  const join = layer === 'people' || layer === 'arrears' ? Prisma.sql`LEFT JOIN (${byUnit[layer]()}) v ON v."unitId" = u.id` : Prisma.empty;
  return db.$queryRaw<HeatmapUnit[]>`
    SELECT t.id AS "typeId", ${value}::float8 AS value,
           CASE WHEN pinned.yes THEN b.latitude ELSE parcel.latitude END AS latitude,
           CASE WHEN pinned.yes THEN b.longitude ELSE parcel.longitude END AS longitude
      ${from}
      CROSS JOIN LATERAL (SELECT b.latitude IS NOT NULL AND b.longitude IS NOT NULL AS yes) pinned
      LEFT JOIN ${S}parcels parcel ON parcel."parcelNumber" = b."parcelNumber"
      ${unitTypeJoin(S)}
      ${join}
      ${where}`;
}

/** The whole town's people, placed or not. */
export async function peopleTotal(db: StatsDb, S: Prisma.Sql): Promise<number> {
  const [row] = await db.$queryRaw<[{ people: number }]>`
    SELECT COALESCE(sum(c."actualHouseholdMembers"), 0)::int AS people FROM ${households(S)}`;
  return row.people;
}

/** The whole town's overdue money by currency, placed or not. */
export function overdueTotals(db: StatsDb, S: Prisma.Sql, today: string): Promise<Array<{ currency: string; overdue: number }>> {
  return db.$queryRaw`
    SELECT p.currency, sum(p.amount - p."paidAmount")::float8 AS overdue
      FROM ${S}citizen_payments p WHERE ${overdueBill(today)}
     GROUP BY 1 ORDER BY 1`;
}
