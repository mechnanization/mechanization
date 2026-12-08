import type { ParcelDuesCharge } from '@mechanization/shared-schemas';
import { ApiRequestError } from './api/core';

/**
 * One bill a refused «براءة ذمة» names (`REQUEST_CLEARANCE_DUES_OUTSTANDING`'s `details.bills`, BF-14):
 * whose it is, its part owed on the parcel and its open charges there. A shared unit bill (0099) has no
 * one citizen, and says so with nulls. Staff only: the approval route is.
 */
export interface ClearanceBlocker {
  paymentId: string;
  citizenId: string | null;
  citizenName: string | null;
  title: string;
  onParcel: number;
  charges: ParcelDuesCharge[];
}

/**
 * The bills a clearance refusal names, or null for any other error — and for a server from before
 * BF-14, which sent the total alone. A row that does not read as a bill is left out rather than drawn
 * half: the refusal's own words still say what is owed.
 */
export function clearanceBlockersOf(caught: unknown): ClearanceBlocker[] | null {
  if (!(caught instanceof ApiRequestError) || caught.code !== 'REQUEST_CLEARANCE_DUES_OUTSTANDING') return null;
  const details = caught.payload.details;
  if (!details || Array.isArray(details)) return null;
  const bills = (details as { bills?: unknown }).bills;
  if (!Array.isArray(bills)) return null;
  return bills.filter(isBlocker).map((bill) => ({ ...bill, charges: Array.isArray(bill.charges) ? bill.charges : [] }));
}

function isBlocker(value: unknown): value is ClearanceBlocker {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<ClearanceBlocker>;
  return typeof row.paymentId === 'string' && typeof row.title === 'string' && typeof row.onParcel === 'number';
}
