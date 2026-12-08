import type { UnitType } from '@mechanization/shared-schemas';
import type { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { loadUnitTypes } from '../buildings/unit-types';

type Db = Pick<TenantPrismaClient, 'unitTypeEntry' | 'unit' | 'propertyEntry' | 'buildingUnit'>;

interface Typed {
  unitTypeId: string | null;
  unitType: UnitType;
}

type Card = Record<string, unknown> & { id?: unknown; propertyType?: unknown; unitTypeId?: unknown; units?: unknown };
type Line = Record<string, unknown> & { id?: unknown; unitId?: unknown; unitType?: unknown; unitTypeId?: unknown };

const idOf = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/**
 * «نوع الوحدة» on a citizen's cards, written the way the census writes it on a unit (BF-23; decision D2 of
 * 2026-12-01; 0128). The type decides the base, never the value sent beside it, so a card line cannot say
 * «مسجد» and carry the behaviour of a shop. Run on the submitted cards before `PropertyEntry.create`, which then
 * judges the resolved base by its own rules.
 *
 * - **A unit line linked to a census unit** takes that unit's type and base: the census is the authority over a
 *   linked line field by field (P2-T8), and the form shows it read-only. A census unit with no type (a
 *   structural floor) leaves the line to the rule below.
 * - **Any other unit line** resolves through `UnitTypeIndex.resolve`: a type sent must exist and be active
 *   unless the stored line already has it (`UNIT_TYPE_NOT_FOUND`, `UNIT_TYPE_INACTIVE`); a base sent alone, as
 *   an older client or a queued offline save sends it, files the line under its base's system type, or keeps
 *   the type the stored line has on that base.
 * - **A منزل card** is resolved the same way, its base `INDEPENDENT_HOUSE` unless a type says otherwise, so a
 *   type on another base reaches the entity's `PROPERTY_HOUSE_TYPE_ONLY`.
 * - **أرض and خيمة** carry no type.
 *
 * "Stored" is read from the rows the cards and lines name by `id` (an edit), so a type switched off since stays
 * on the cards that have it and is refused on a new one.
 */
export async function resolveCardUnitTypes<T extends Card>(db: Db, cards: readonly T[]): Promise<T[]> {
  const lines = cards.flatMap((card) => (Array.isArray(card.units) ? (card.units as Line[]) : []));
  const cardIds = cards.map((card) => idOf(card.id)).filter((id): id is string => id !== null);
  const lineIds = lines.map((line) => idOf(line.id)).filter((id): id is string => id !== null);
  const unitIds = lines.map((line) => idOf(line.unitId)).filter((id): id is string => id !== null);

  const [index, storedCards, storedLines, censusUnits] = await Promise.all([
    loadUnitTypes(db),
    cardIds.length > 0
      ? db.propertyEntry.findMany({ where: { id: { in: cardIds } }, select: { id: true, unitTypeId: true, unitType: true } })
      : Promise.resolve([]),
    lineIds.length > 0
      ? db.buildingUnit.findMany({ where: { id: { in: lineIds } }, select: { id: true, unitTypeId: true, unitType: true } })
      : Promise.resolve([]),
    unitIds.length > 0
      ? db.unit.findMany({ where: { id: { in: unitIds } }, select: { id: true, unitTypeId: true, unitType: true } })
      : Promise.resolve([]),
  ]);
  const typed = (rows: ReadonlyArray<{ id: string; unitTypeId: string | null; unitType: unknown }>) =>
    new Map(
      rows
        .filter((row) => row.unitType != null)
        .map((row) => [row.id, { unitTypeId: row.unitTypeId, unitType: row.unitType as UnitType }] as const),
    );
  const cardType = typed(storedCards);
  const lineType = typed(storedLines);
  const censusType = typed(censusUnits);

  /** The type a row is written with: resolved, or the stored one kept, or nothing to say. */
  const resolveRow = (asked: { unitTypeId?: unknown; unitType?: unknown }, stored: Typed | null): Typed | null => {
    const unitTypeId = idOf(asked.unitTypeId);
    const unitType = typeof asked.unitType === 'string' ? (asked.unitType as UnitType) : undefined;
    if (!unitTypeId && unitType === undefined) return null;
    return index.resolve({ unitTypeId, ...(unitType ? { unitType } : {}) }, stored) ?? stored;
  };

  return cards.map((card) => {
    if (card.propertyType === 'BUILDING' && Array.isArray(card.units)) {
      const units = (card.units as Line[]).map((line) => {
        const census = censusType.get(idOf(line.unitId) ?? '');
        const row =
          census && census.unitTypeId !== null
            ? census
            : resolveRow(line, lineType.get(idOf(line.id) ?? '') ?? null);
        return row ? { ...line, unitType: row.unitType, unitTypeId: row.unitTypeId } : line;
      });
      return { ...card, units };
    }
    if (card.propertyType === 'HOUSE') {
      const row = resolveRow({ unitTypeId: card.unitTypeId, unitType: 'INDEPENDENT_HOUSE' }, cardType.get(idOf(card.id) ?? '') ?? null);
      return row ? { ...card, unitType: row.unitType, unitTypeId: row.unitTypeId } : card;
    }
    const { unitTypeId: _dropped, ...rest } = card;
    return rest as T;
  });
}
