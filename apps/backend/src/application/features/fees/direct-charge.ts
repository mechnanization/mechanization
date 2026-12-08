import type { Prisma } from '../../../generated/tenant-client';

/**
 * A bill with no notice behind it is one person-level charge (0129, BF-14): an old debt («ARR-»), a municipal request's fee, a
 * «تكليف مباشر». The charge is `DIRECT`, with no notice and no unit key, so the readers of what is owed, the allocation of a
 * payment, a «شطب», a cancel and a merge treat these bills as every other bill with charges, and «المستحق على عقار» reads
 * the property off the line (`line.units`, as for any person-level charge).
 *
 * Where the charge came from is on its `line`, not in a column: `source` says which act raised it and `reference` names it (the
 * request number, the arrears line's id), so a reader can tell a request's fee from an old debt without a new kind (a new kind
 * would be a migration). Bills raised before this have no charge and are read by their `assessment`, as before.
 */
type DirectChargeSource = 'ARREARS' | 'REQUEST' | 'DIRECT';

export interface DirectChargeInput {
  billId: string;
  citizenId: string;
  /** As on the bill: the year of an old debt, `ONCE` for a one-off. */
  periodKey: string;
  amount: number;
  currency?: string;
  /** Who raised it; null when nobody on the staff did (a citizen's own press online). */
  raisedById: string | null;
  source: DirectChargeSource;
  /** The request's number, the old debt's line id; what the source names. */
  reference: string | null;
  /** The property the debt is on, where known: its رقم العقار and the unit's code. Empty when the bill has none. */
  properties: ReadonlyArray<{ propertyNumber: string | null; unitCode: string | null }>;
}

/** The charge's `line`: the source and reference, and the property as `units` (read by `billChargeLines` and the parcel dues). */
function directChargeLine(input: Pick<DirectChargeInput, 'source' | 'reference' | 'properties'>): Prisma.InputJsonObject {
  return {
    source: input.source,
    reference: input.reference,
    units: input.properties
      .filter((property) => property.propertyNumber || property.unitCode)
      .map((property) => ({ propertyNumber: property.propertyNumber, unitCode: property.unitCode })),
  };
}

/** Writes one `DIRECT` charge per bill, inside the caller's transaction, in the same one that wrote the bills. */
export async function writeDirectCharges(tx: Prisma.TransactionClient, rows: readonly DirectChargeInput[]): Promise<void> {
  if (rows.length === 0) return;
  await tx.feeCharge.createMany({
    data: rows.map((row) => ({
      kind: 'DIRECT' as const,
      periodKey: row.periodKey,
      liableCitizenId: row.citizenId,
      amount: row.amount,
      ...(row.currency ? { currency: row.currency } : {}),
      line: directChargeLine(row),
      billId: row.billId,
      raisedById: row.raisedById,
    })),
  });
}
