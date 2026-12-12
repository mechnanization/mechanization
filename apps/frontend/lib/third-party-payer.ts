import type { PriorHolderDebt } from '@mechanization/shared-schemas';

/**
 * Paying a previous holder's debt from the owner's file (BF-14, D15): the debt stays the previous holder's, its bill stays on
 * his file, and the owner who pays it today is named on the payment (`paidByCitizenId`, a payer other than the bill's citizen).
 * The pay page is opened on the debtor's bill with `?payer=<owner id>`; these are the two ends of that address.
 */

/** The address of a previous holder's bill, on the debtor's cash page or, for a collector, the counter settle page. */
export function priorDebtPayHref({
  base,
  debt,
  ownerId,
  canTakeCash,
}: {
  /** `/<tenant>/<locale>/<adminPath>`. */
  base: string;
  debt: PriorHolderDebt;
  /** The file the debt is listed on: the owner who would pay it. */
  ownerId: string;
  canTakeCash: boolean;
}): string | null {
  if (!debt.liable) return null;
  const bill = encodeURIComponent(debt.billId);
  const payer = `payer=${encodeURIComponent(ownerId)}`;
  return canTakeCash
    ? `${base}/citizens/${encodeURIComponent(debt.liable.id)}/payments/${bill}?${payer}`
    : `${base}/fees/payments/${bill}/settle?${payer}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Who `?payer=` names, when it names someone other than the bill's own citizen: a canonical id, or null. A value that is not an
 * id is ignored rather than sent to the server, which would only refuse it.
 */
export function thirdPartyPayerId(param: string | null | undefined, billCitizenId: string | null): string | null {
  const value = param?.trim().toLowerCase();
  if (!value || !UUID.test(value)) return null;
  return billCitizenId && value === billCitizenId.toLowerCase() ? null : value;
}

/**
 * What a receipt prints for who paid: when someone other than the bill's citizen did, the money is received from that payer
 * «عن ذمة» the debtor, and the phone is the payer's.
 */
export function receiptPayerLines(
  debtor: { fullName: string; phone: string | null; whatsapp: string | null },
  paidBy: { name: string; phone: string | null } | null | undefined,
): { receivedFrom: string; phone: string; onBehalfOf: string | null } {
  const phoneOf = (person: { phone: string | null; whatsapp?: string | null }) => person.phone || person.whatsapp || '—';
  return paidBy
    ? { receivedFrom: paidBy.name, phone: phoneOf(paidBy), onBehalfOf: debtor.fullName }
    : { receivedFrom: debtor.fullName, phone: phoneOf(debtor), onBehalfOf: null };
}
