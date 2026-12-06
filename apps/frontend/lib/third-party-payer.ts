import type { BillChargeLine } from '@mechanization/shared-schemas';

/**
 * «دفعها شخص آخر» (D15, BF-13, BF-79): someone other than the bill's citizen hands the money over — an owner
 * settling his tenant's charge on the flat to get a «براءة ذمة», a buyer paying what the seller left on the flat
 * he bought. The charge stays its holder's; the receipt records who paid (`paidByCitizenId`). The server refuses
 * the bill's own citizen as the payer (`PAYMENT_PAYER_IS_BILL_CITIZEN`), so the picker leaves that file out.
 *
 * A shared unit bill (0099) is the other case and has its own field: one of its debtors, required. The two never
 * show together.
 */
export interface ThirdPartyChoice {
  /** The box «دفعها شخص آخر» is ticked. */
  on: boolean;
  /** The file chosen with `CitizenPicker` (its `PickedCitizen`, the same shape), or null while none is. */
  picked: { id: string; fullName: string; motherName: string | null; referenceNumber: string | null } | null;
}

export const NO_THIRD_PARTY: ThirdPartyChoice = { on: false, picked: null };

/**
 * The `paidByCitizenId` a counter payment sends: a shared bill's chosen debtor; else the other person, once ticked
 * and chosen and not the bill's own citizen; else nothing, and the bill's citizen is the payer.
 */
export function paidByCitizenIdOf(input: {
  shared: boolean;
  sharedPayer: string;
  thirdParty: ThirdPartyChoice;
  billCitizenId: string | null;
}): string | undefined {
  if (input.shared) return input.sharedPayer || undefined;
  const picked = input.thirdParty.on ? input.thirdParty.picked : null;
  if (!picked || picked.id === input.billCitizenId) return undefined;
  return picked.id;
}

/** Ticked with nobody chosen: the press waits, since leaving the payer out would record the citizen as the payer. */
export function thirdPartyMissing(shared: boolean, thirdParty: ThirdPartyChoice): boolean {
  return !shared && thirdParty.on && thirdParty.picked === null;
}

/** The name the receipt prints under «دفعها»: the other person's, or null when the bill's citizen paid. */
export function thirdPartyName(shared: boolean, thirdParty: ThirdPartyChoice): string | null {
  return !shared && thirdParty.on && thirdParty.picked ? thirdParty.picked.fullName : null;
}

/**
 * The charges a «شطب» of one line is offered on (BF-79): the open ones still owing, and only while two or more
 * are. With one left, writing it off is writing off the bill's rest, which is the bill's own «شطب».
 */
export function writableCharges(charges: readonly BillChargeLine[] | null | undefined): ReadonlySet<string> {
  const owing = (charges ?? []).filter((charge) => charge.status === 'OPEN' && charge.owed > 0);
  return new Set(owing.length >= 2 ? owing.map((charge) => charge.chargeId) : []);
}
