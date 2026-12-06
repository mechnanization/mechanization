import { describe, expect, it } from 'vitest';
import type { PriorHolderDebt } from '@mechanization/shared-schemas';
import { priorDebtPayHref, receiptPayerLines, thirdPartyPayerId } from '@/lib/third-party-payer';

const DEBTOR = '11111111-1111-4111-8111-111111111111';
const OWNER = '22222222-2222-4222-8222-222222222222';
const BILL = '33333333-3333-4333-8333-333333333333';
const debt = (over: Partial<PriorHolderDebt> = {}): PriorHolderDebt =>
  ({ chargeId: 'c1', billId: BILL, liable: { id: DEBTOR, name: 'سابق' }, ...over }) as PriorHolderDebt;
const base = '/t/ar/admin';

describe('paying a previous holder’s debt from the owner’s file (BF-14)', () => {
  it('opens the debtor’s bill with the owner named as payer, on the cash page or the settle page', () => {
    expect(priorDebtPayHref({ base, debt: debt(), ownerId: OWNER, canTakeCash: true })).toBe(
      `${base}/citizens/${DEBTOR}/payments/${BILL}?payer=${OWNER}`,
    );
    expect(priorDebtPayHref({ base, debt: debt(), ownerId: OWNER, canTakeCash: false })).toBe(
      `${base}/fees/payments/${BILL}/settle?payer=${OWNER}`,
    );
  });

  it('offers no link for a debt whose debtor staff may not be told', () => {
    expect(priorDebtPayHref({ base, debt: debt({ liable: null }), ownerId: OWNER, canTakeCash: true })).toBeNull();
  });

  it('reads ?payer= as a third party only when it is another person’s id', () => {
    expect(thirdPartyPayerId(OWNER.toUpperCase(), DEBTOR)).toBe(OWNER);
    // The bill's own citizen pays as always: no payer is named.
    expect(thirdPartyPayerId(DEBTOR, DEBTOR)).toBeNull();
    expect(thirdPartyPayerId(DEBTOR.toUpperCase(), DEBTOR)).toBeNull();
    for (const bad of [null, undefined, '', 'not-an-id', ' ']) expect(thirdPartyPayerId(bad, DEBTOR)).toBeNull();
  });

  it('prints the money as received from the payer, on behalf of the debtor, with the payer’s phone', () => {
    const debtor = { fullName: 'المدين', phone: '03111111', whatsapp: null };
    expect(receiptPayerLines(debtor, { name: 'المالك', phone: '03222222' })).toEqual({
      receivedFrom: 'المالك',
      phone: '03222222',
      onBehalfOf: 'المدين',
    });
    // No third party: the receipt is the debtor's, as before.
    expect(receiptPayerLines(debtor, null)).toEqual({ receivedFrom: 'المدين', phone: '03111111', onBehalfOf: null });
    // A payer with no phone is not given the debtor's.
    expect(receiptPayerLines(debtor, { name: 'المالك', phone: null }).phone).toBe('—');
  });
});
