import type { BillChargeLine } from '@mechanization/shared-schemas';

/**
 * The charges a «شطب» of one line is offered on (BF-79): the open ones still owing, and only while two or more
 * are. With one left, writing it off is writing off the bill's rest, which is the bill's own «شطب».
 */
export function writableCharges(charges: readonly BillChargeLine[] | null | undefined): ReadonlySet<string> {
  const owing = (charges ?? []).filter((charge) => charge.status === 'OPEN' && charge.owed > 0);
  return new Set(owing.length >= 2 ? owing.map((charge) => charge.chargeId) : []);
}
