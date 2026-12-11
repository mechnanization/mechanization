import { layoutBuildingFloors } from '@mechanization/shared-schemas';
import { ConflictError } from '../../common/exceptions';

type Row = Parameters<typeof layoutBuildingFloors>[0][number] & { id: string; unitCode: string };

/**
 * A unit about to span the floors `next` describes — refused where another
 * unit is drawn on its columns there (0095). `units` is every unit of the
 * building, `unit` among them.
 *
 * One rule for every way a unit gets levels: a single edit, a matrix save, a
 * unit added to a matrix and a building created with its units (FX-10).
 *
 * On the unit's own entrance floor only the upper levels of other homes are
 * asked about: neighbours on the same floor were never refused by an edit
 * here (a matrix save moves several at once and may pass through an overlap),
 * and this does not start now. Above it, anything drawn in those columns is
 * in the way — a flat there is either another household, or the upper half
 * of this one recorded as a second flat, which «دمج كدوبلكس» corrects.
 */
export function assertLevelsFreeIn(
  units: readonly Row[],
  unit: { id: string; unitCode: string; floor: number },
  next: { floor: number; levels: number; startCol: number | null; endCol: number | null },
): void {
  if (next.levels === 1 && !units.some((other) => (other.levels ?? 1) > 1)) return;
    const layouts = layoutBuildingFloors(units);
    const self = units.find((other) => other.id === unit.id);
    if (!self) return;

    let span = next.startCol != null && next.endCol != null ? { startCol: next.startCol, endCol: next.endCol } : null;
    if (!span) {
      // Unpositioned and staying on its floor: where the drawing puts it now.
      // Unpositioned and moved: it is appended after whatever is there.
      if (next.floor !== unit.floor) return;
      const block = layouts.get(self.floor)?.blocks.find((candidate) => candidate.unit === self && !candidate.continuation);
      if (!block) return;
      span = { startCol: block.startCol, endCol: block.endCol };
    }

    for (let level = 0; level < next.levels; level += 1) {
      const floor = next.floor + level;
      const clash = layouts.get(floor)?.blocks.find(
        (block) =>
          block.unit !== self &&
          (level > 0 || block.continuation) &&
          block.startCol <= span!.endCol &&
          span!.startCol <= block.endCol,
      );
      if (!clash) continue;
      if (level === 0) {
        throw new ConflictError({
          code: 'UNIT_ON_UPPER_LEVEL',
          message: 'These columns are the upper level of a home on the floor below.',
          params: { unitCode: clash.unit.unitCode, floor },
          details: { unitCode: clash.unit.unitCode, floor },
        });
      }
      throw new ConflictError({
        code: 'UNIT_LEVELS_BLOCKED',
        message: 'Another unit is drawn on the floor this home would rise into.',
        params: { unitCode: unit.unitCode, blockedBy: clash.unit.unitCode, floor },
        details: { unitCode: unit.unitCode, blockedBy: clash.unit.unitCode, floor },
      });
    }}
