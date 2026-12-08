/**
 * A «غرامة مخالفة» bill's fine, as a bill's views carry it (BF-41, docs/billing-charges-plan.md §7), beside
 * `bill-arrears.ts`: the bill holds the only link (`violation_fines.billId`), so each read that lists bills joins the fine
 * through `VIOLATION_FINE_SELECT` and maps it with `fineView`. The words «غرامة مخالفة», its type, the reference and the
 * property it is tied to reach the citizen file, the portal, the counter and the receipt.
 */

import type { BillFineView } from '@mechanization/shared-schemas';

/** What a bill read selects of its fine, under `violationFine`. */
export const VIOLATION_FINE_SELECT = {
  select: {
    number: true,
    referenceNumber: true,
    referenceDate: true,
    violationDate: true,
    propertyNumber: true,
    unit: { select: { unitCode: true } },
    violationType: { select: { nameAr: true, nameEn: true } },
  },
} as const;

type FineRow = {
  number: string | null;
  referenceNumber: string;
  referenceDate: Date | null;
  violationDate: Date;
  propertyNumber: string | null;
  unit: { unitCode: string } | null;
  violationType: { nameAr: string; nameEn: string | null };
};

/** The fine of a bill row, or null on a bill that is not a fine. */
export function fineView(row: { violationFine?: FineRow | null }): BillFineView | null {
  const fine = row.violationFine;
  if (!fine || !fine.number) return null;
  return {
    number: fine.number,
    typeNameAr: fine.violationType.nameAr,
    typeNameEn: fine.violationType.nameEn,
    referenceNumber: fine.referenceNumber,
    referenceDate: fine.referenceDate ? fine.referenceDate.toISOString().slice(0, 10) : null,
    violationDate: fine.violationDate.toISOString().slice(0, 10),
    propertyNumber: fine.propertyNumber,
    unitCode: fine.unit?.unitCode ?? null,
  };
}
