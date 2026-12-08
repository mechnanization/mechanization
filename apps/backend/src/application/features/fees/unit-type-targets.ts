/**
 * «نوع الوحدة» as a target of a notice (BF-24, D1; docs/building-census-plan.md §17.1).
 *
 * Before this a notice aimed at a unit named a **base** (`FEE_TARGET_CATEGORY`: «مكتب», «محل»), so ticking «مكاتب» billed
 * every mosque, school, bank and police station, whose types sit on the base OFFICE, and a type the manager added later
 * was invisible to billing. A notice now also names types by id, and ticking one means units of **exactly that type**.
 *
 * A unit's type is, in order: the census unit's, else its card line's or its card's (BF-23), else the system type of its
 * base. The last is what keeps targeting a superset: a unit nobody gave a type (a card-only shop) is a «محل», so a notice on
 * the system type «محل» reaches it as the notice on the base always did. A switched-off type is still a type: it
 * stays targetable while units hold it.
 *
 * Pure. The caller reads the municipality's few type rows once (`loadUnitTypeTargets`).
 */

/** The municipality's unit types, as targeting needs them: the system type of each base, and each type's base. */
export interface UnitTypeTargets {
  /** The system type's id by its base (`OFFICE` → the id of «مكتب»). */
  systemIdByBase: ReadonlyMap<string, string>;
  /** Each type's base, by id, switched-off types included. */
  baseById: ReadonlyMap<string, string>;
}

export const NO_UNIT_TYPES: UnitTypeTargets = { systemIdByBase: new Map(), baseById: new Map() };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A target that is a unit type's id rather than a category (`FEE_TARGET_CATEGORY` values are never uuids). */
export function isUnitTypeId(target: string): boolean {
  return UUID.test(target);
}

export function indexTypeTargets(
  rows: ReadonlyArray<{ id: string; baseType: string; isSystem: boolean }>,
): UnitTypeTargets {
  return {
    systemIdByBase: new Map(rows.filter((row) => row.isSystem).map((row) => [row.baseType, row.id])),
    baseById: new Map(rows.map((row) => [row.id, row.baseType])),
  };
}

/**
 * Whether a unit is of this type: its own type id when it has one, else the system type of its base. A type a unit has is
 * compared by id alone, so a mosque (a custom type on the base OFFICE) is not an office.
 */
export function unitHasType(
  unit: { unitTypeId?: string | null; unitType: string | null },
  typeId: string,
  types: UnitTypeTargets,
): boolean {
  const own = unit.unitTypeId?.toLowerCase();
  if (own) return own === typeId.toLowerCase();
  if (!unit.unitType) return false;
  return types.systemIdByBase.get(unit.unitType)?.toLowerCase() === typeId.toLowerCase();
}

/**
 * Whether a unit nobody gave a type could be one of the types a notice names (BF-33): it carries no type of its own and a
 * named type sits on its base. It is read as its base's system type, so a notice on that custom type does not charge it,
 * and the preview says its type is unconfirmed rather than that a type was not ticked.
 */
export function couldBeTypeOf(
  unit: { unitTypeId?: string | null; unitType: string | null },
  targets: readonly string[] | undefined,
  types: UnitTypeTargets,
): boolean {
  if (unit.unitTypeId || !unit.unitType) return false;
  return (targets ?? []).some((target) => isUnitTypeId(target) && types.baseById.get(target.toLowerCase()) === unit.unitType);
}

/** The base categories a set of targets reaches by type: each named type's base, for the duplicate guard's overlap. */
export function basesOfTypeTargets(targets: readonly string[] | undefined, types: UnitTypeTargets): Set<string> {
  const bases = new Set<string>();
  for (const target of targets ?? []) {
    const base = isUnitTypeId(target) ? types.baseById.get(target.toLowerCase()) ?? types.baseById.get(target) : undefined;
    if (base) bases.add(base);
  }
  return bases;
}
