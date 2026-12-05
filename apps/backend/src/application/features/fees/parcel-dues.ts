import {
  normalizeDigits,
  shareWeight,
  type FeeAssessment,
  type ParcelDuesBill,
  type ParcelDuesCharge,
} from '@mechanization/shared-schemas';

/**
 * What a refused «براءة ذمة» names (`REQUEST_CLEARANCE_DUES_OUTSTANDING`'s `details.bills`, BF-14):
 * each bill that owes on the parcel, whose it is, its part here and the charges behind it. A charge's
 * liable person is its bill's citizen (D15); a shared unit bill (0099) has none, and says so with null.
 * Staff only: the approval route is.
 */
export function clearanceBlockers(bills: readonly ParcelDuesBill[]) {
  return bills
    .filter((bill) => bill.onParcel > 0)
    .map((bill) => ({
      paymentId: bill.paymentId,
      citizenId: bill.citizenId,
      citizenName: bill.citizenName,
      title: bill.title,
      onParcel: bill.onParcel,
      charges: bill.charges,
    }));
}

/** A bill's charge as `parcelChargesOf` reads it: every status, so a penalty finds its charge. */
export interface ParcelChargeRow {
  id: string;
  kind: ParcelDuesCharge['kind'];
  status: 'OPEN' | 'PAID' | 'CANCELLED' | 'WRITTEN_OFF';
  periodKey: string;
  /** Its amount less its allocations (BF-13), in pounds. */
  owed: number;
  /** A unit charge's `FeeAssessmentLine`, or `{ units: FeeAssessmentLine[] }` on a person-level one, or null. */
  line: unknown;
  penaltyOfChargeId: string | null;
}

interface LineLike {
  propertyNumber?: unknown;
  unitCode?: unknown;
}

const asLine = (value: unknown): LineLike | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as LineLike) : null;

const parcelOfLine = (line: LineLike | null): string | null =>
  typeof line?.propertyNumber === 'string' ? normalizeDigits(line.propertyNumber.trim()) : null;

const codeOfLine = (line: LineLike | null): string | null =>
  typeof line?.unitCode === 'string' && line.unitCode ? line.unitCode : null;

/**
 * Where one charge stands: a unit charge on its own line's رقم العقار, a person-level
 * charge on each of its units' (BF-12 stores them under `line.units`), a late penalty
 * where the charge it is on stands. A direct charge or a fine with no line stands nowhere.
 */
function placeOf(
  charge: ParcelChargeRow,
  byId: ReadonlyMap<string, ParcelChargeRow>,
  depth = 0,
): { personLevel: boolean; units: Array<{ parcel: string | null; unitCode: string | null }> } {
  if (charge.penaltyOfChargeId && depth < 2) {
    const of = byId.get(charge.penaltyOfChargeId);
    return of ? placeOf(of, byId, depth + 1) : { personLevel: false, units: [] };
  }
  const line = asLine(charge.line);
  const units = (line as { units?: unknown } | null)?.units;
  if (Array.isArray(units)) {
    return {
      personLevel: true,
      units: units.map(asLine).map((unit) => ({ parcel: parcelOfLine(unit), unitCode: codeOfLine(unit) })),
    };
  }
  return { personLevel: false, units: line ? [{ parcel: parcelOfLine(line), unitCode: codeOfLine(line) }] : [] };
}

/**
 * The part of a bill with charges (0129) that is one parcel's, exactly (BF-14): what
 * its open charges standing on the parcel still owe, each named. A person-level charge
 * (a FLAT fee) whose units include the parcel counts in full: it is the person's, and
 * not the parcel's in any smaller part, so a clearance waits for all of it.
 *
 * `parcelShareOf` split a bill by its lines, and a `TIERED_AREA` line holds no amount
 * and a duplex's roof factor no weight, so a bill over two parcels was split wrongly;
 * a charge carries its own amount and what was paid on it.
 *
 * Null when no open charge of the bill stands on the parcel, paid ones included: a
 * parcel whose charges are settled owes nothing on the bill, whatever else it owes.
 */
export function parcelChargesOf(
  charges: readonly ParcelChargeRow[],
  propertyNumber: string,
): { onParcel: number; unitCodes: string[]; wholeBill: boolean; charges: ParcelDuesCharge[] } | null {
  const parcel = normalizeDigits(propertyNumber.trim());
  const byId = new Map(charges.map((charge) => [charge.id, charge]));
  const owing = charges.filter((charge) => charge.status === 'OPEN' && charge.owed > 0);
  const here: ParcelDuesCharge[] = [];
  const unitCodes = new Set<string>();
  for (const charge of owing) {
    const place = placeOf(charge, byId);
    const onParcel = place.units.filter((unit) => unit.parcel === parcel);
    if (onParcel.length === 0) continue;
    for (const unit of onParcel) if (unit.unitCode) unitCodes.add(unit.unitCode);
    here.push({
      chargeId: charge.id,
      kind: charge.kind,
      periodKey: charge.periodKey,
      unitCode: place.personLevel ? null : (onParcel[0]!.unitCode ?? null),
      personLevel: place.personLevel,
      owed: charge.owed,
    });
  }
  if (here.length === 0) return null;
  // Summed in cents: a charge's amount is to the piastre.
  const cents = here.reduce((sum, charge) => sum + Math.round(charge.owed * 100), 0);
  return {
    onParcel: cents / 100,
    unitCodes: [...unitCodes],
    wholeBill: here.length === owing.length,
    charges: here,
  };
}

/**
 * The part of a bill that is one parcel's, by the bill's own lines.
 *
 * A bill charges units, and its lines say which and how much of each: a
 * PER_AREA line weighs its area, a PER_UNIT line one unit, and a co-owned
 * flat's line its owner's part. A bill wholly on the parcel is all of it; a
 * bill over two parcels is split by those weights — never guessed from the
 * citizen's current cards, which may have changed since the bill was raised.
 * Null when the bill has no line on the parcel.
 */
export function parcelShareOf(
  assessment: FeeAssessment | null | undefined,
  propertyNumber: string,
): { share: number; unitCodes: string[]; wholeBill: boolean } | null {
  const lines = assessment?.lines ?? [];
  // A line holds the رقم العقار as it was typed: «٤٢٠» is 420.
  const parcel = normalizeDigits(propertyNumber.trim());
  const here = lines.filter((line) => normalizeDigits((line.propertyNumber ?? '').trim()) === parcel);
  if (here.length === 0) return null;

  const weight = (line: (typeof lines)[number]) =>
    (assessment!.basis === 'PER_AREA' ? (line.unitArea ?? 0) : 1) *
    shareWeight(line.ownerShare);
  const total = lines.reduce((sum, line) => sum + weight(line), 0);
  const mine = here.reduce((sum, line) => sum + weight(line), 0);
  const wholeBill = here.length === lines.length;

  return {
    share: wholeBill ? 1 : total > 0 ? mine / total : here.length / lines.length,
    unitCodes: [...new Set(here.map((line) => line.unitCode).filter((code): code is string => Boolean(code)))],
    wholeBill,
  };
}
