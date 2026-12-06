import type { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';

/**
 * A unit with a charge on it (0129), for the suites of the paths that delete a unit (BF-75): one
 * «تكليف مباشر» of 50,000 keyed to the unit, on the liable person's own bill. Written straight to the
 * tables, so a delete suite needs no fee type, notice or clock. `cancelledById` writes it as a bill cancelled by
 * that staff member leaves it: still keyed onto the unit, which is why a delete refuses it too.
 */
export async function chargeUnit(
  db: TenantPrismaClient,
  unitId: string,
  liableCitizenId: string,
  cancelledById?: string,
): Promise<{ chargeId: string; billId: string }> {
  const bill = await db.citizenPayment.create({
    data: {
      citizenId: liableCitizenId,
      title: 'تكليف مباشر للتجربة',
      amount: 50_000,
      dueDate: new Date('2027-01-31T00:00:00.000Z'),
      ...(cancelledById
        ? { paymentStatus: 'CANCELLED' as never, cancelledAt: new Date(), cancelledById, cancellationReason: 'أُصدرت خطأً' }
        : {}),
    },
  });
  const charge = await db.feeCharge.create({
    data: {
      kind: 'DIRECT' as never,
      periodKey: 'ONCE',
      unitKey: `unit:${unitId}`,
      unitId,
      liableCitizenId,
      amount: 50_000,
      billId: bill.id,
      status: (cancelledById ? 'CANCELLED' : 'OPEN') as never,
    },
  });
  return { chargeId: charge.id, billId: bill.id };
}
