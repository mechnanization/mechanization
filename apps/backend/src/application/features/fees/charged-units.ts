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
