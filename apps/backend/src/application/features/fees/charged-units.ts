import type { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { ConflictError } from '../../common/exceptions';

/**
 * Refuses a delete that would strand a unit's charges (BF-75): `fee_charges.unitId` keys onto `units` with
 * RESTRICT (0129), and the database's own refusal would reach the caller as a 500 (docs/gotchas.md, "A new
 * RESTRICT key turns an existing delete into a 500").
 *
 * A charge in any status counts, a cancelled or written-off one too: it is the record of what a bill held,
 * and the key holds it all the same. Every path that deletes a unit or a building asks it, beside
 * `assertNoFeeExemptionHistory`: the unit and building deletes, «حذف تصحيحي» and «دمج كدوبلكس». The merge
 * refuses too, rather than moving the upper flat's charges onto the lower one (decision of 2026-12-06): a
 * charge names the unit it was raised on, and a period charged on both flats would land twice on one. A
 * charged unit is corrected, not deleted.
 *
 * `params.unitCode` names the first unit charged, in the order its charges were raised.
 */
export async function assertNoCharges(
  db: Pick<TenantPrismaClient, 'feeCharge'>,
  where: { unitIds: readonly string[] } | { buildingId: string },
): Promise<void> {
  const found = await db.feeCharge.findFirst({
    where: 'buildingId' in where ? { unit: { buildingId: where.buildingId } } : { unitId: { in: [...where.unitIds] } },
    orderBy: [{ raisedAt: 'asc' }, { id: 'asc' }],
    select: { unit: { select: { unitCode: true } } },
  });
  if (found?.unit) {
    throw new ConflictError({
      code: 'UNIT_HAS_CHARGES',
      message: 'This unit has charges on its bills, which a delete would strand.',
      params: { unitCode: found.unit.unitCode },
    });
  }
}

/**
 * Refuses a delete that would strand a unit's violation fines (BF-81): `violation_fines.unitId` keys onto `units`
 * with RESTRICT (0130), and a fine names its unit from the moment it is recorded, before the manager approves it
 * and it becomes a charge, and after it is cancelled. `assertNoCharges` sees only the charge, so a fine waiting
 * for approval, or cancelled before it, would reach the database's key and come back as a 500.
 *
 * A fine in any status counts, for the same reason a charge does: the record keeps the property it was tied to.
 * Asked beside `assertNoCharges` on the same four paths. «دمج كدوبلكس» refuses rather than moving a fine on the
 * upper flat to the lower one, as it does for charges (decision of 2026-12-06).
 *
 * `params.unitCode` names the first unit fined, in the order its fines were recorded.
 */
export async function assertNoViolationFines(
  db: Pick<TenantPrismaClient, 'violationFine'>,
  where: { unitIds: readonly string[] } | { buildingId: string },
): Promise<void> {
  const found = await db.violationFine.findFirst({
    where: 'buildingId' in where ? { unit: { buildingId: where.buildingId } } : { unitId: { in: [...where.unitIds] } },
    orderBy: [{ recordedAt: 'asc' }, { id: 'asc' }],
    select: { unit: { select: { unitCode: true } } },
  });
  if (found?.unit) {
    throw new ConflictError({
      code: 'UNIT_HAS_VIOLATION_FINES',
      message: 'This unit is named by a violation fine, which a delete would strand.',
      params: { unitCode: found.unit.unitCode },
    });
  }
}
