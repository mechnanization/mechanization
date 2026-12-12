/**
 * Which credit pays which charge when a person's credits are used on a bill
 * (BF-74). Pure; every figure in cents.
 *
 * The credits come oldest first and the charges in the order a receipt pays
 * them (`planAllocation`). Each charge takes from the oldest credit with
 * something left, then the next, so one charge may be paid by two credits and
 * one credit may pay two charges; each pair is one APPLIED use.
 */
export interface CreditPair {
  creditId: string;
  chargeId: string;
  amount: number;
}

export function pairCredits(
  credits: ReadonlyArray<{ creditId: string; balance: number }>,
  charges: ReadonlyArray<{ chargeId: string; amount: number }>,
): CreditPair[] {
  const left = credits.map((credit) => ({ ...credit }));
  const pairs: CreditPair[] = [];
  let at = 0;
  for (const charge of charges) {
    let owed = charge.amount;
    while (owed > 0) {
      while (at < left.length && left[at].balance <= 0) at += 1;
      if (at >= left.length) {
        throw new Error(`pairCredits: the credits ran out with ${owed} cents of charge ${charge.chargeId} unpaid`);
      }
      const take = Math.min(owed, left[at].balance);
      pairs.push({ creditId: left[at].creditId, chargeId: charge.chargeId, amount: take });
      left[at].balance -= take;
      owed -= take;
    }
  }
  return pairs;
}
