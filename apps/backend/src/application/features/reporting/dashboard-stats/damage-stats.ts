import type { DamageLevel, DashboardDamageStats } from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import type { BuildingsService } from '../../buildings/buildings.service';
import { currentReadingForUnit, uninhabitableSql } from '../../buildings/habitability';
import type { StatsDb } from './stats-db';
import { countedUnits } from './unit-stats';

/**
 * Every building, whatever its lifecycle, by the level it is at now. «Now» is
 * `currentDamageLevels`'s answer, the one the map and the ledger draw.
 */
export async function damageStats(
  db: StatsDb,
  S: Prisma.Sql,
  buildings: Pick<BuildingsService, 'currentDamageLevels'>,
): Promise<DashboardDamageStats> {
  const all = await db.$queryRaw<Array<{ id: string }>>`SELECT id FROM ${S}buildings`;
  const current = await buildings.currentDamageLevels(all.map((building) => building.id));
  const byLevel: DashboardDamageStats['byLevel'] = {};
  for (const level of current.values() as Iterable<DamageLevel>) byLevel[level] = (byLevel[level] ?? 0) + 1;

  // The units billing charges nothing on (`uninhabitableUnitIds`), counted without listing them.
  const { from, where } = countedUnits(S);
  const [{ units }] = await db.$queryRaw<[{ units: number }]>`
    SELECT count(*)::int AS units
      ${from}
      JOIN LATERAL (${currentReadingForUnit(S, Prisma.sql`u.id`, Prisma.sql`b.id`, { answering: true })}) cur ON true
      ${where} AND ${uninhabitableSql(Prisma.sql`cur.level`, Prisma.sql`cur.habitable`)}`;

  return { byLevel, neverAssessed: all.length - current.size, uninhabitableUnits: units };
}
