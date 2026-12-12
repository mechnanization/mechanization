'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Row } from '@tanstack/react-table';
import type { AdminPaymentItem } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { BillChargeLines } from '@/components/bill-charge-lines';

/**
 * A register row opening onto its bill's lines (BF-14, item 4 of the ticket): the page's bills come with their charges, so no
 * second read is made when a row opens. The register's `DataTable` takes `getRowCanExpand` and `renderSubRow` from here; a
 * bill with no charges (raised before 0129, an «ARR-» bill, a request's fee) has nothing to open and shows no button.
 */
export const canOpenCharges = (row: Row<AdminPaymentItem>): boolean => (row.original.charges?.length ?? 0) > 0;

export function BillChargesToggle({ row }: { row: Row<AdminPaymentItem> }): React.JSX.Element | null {
  const t = useTranslations('fees.register.charges');
  if (!canOpenCharges(row)) return null;
  const open = row.getIsExpanded();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="h-8 gap-1 text-xs"
      aria-expanded={open}
      onClick={() => row.toggleExpanded()}
    >
      {t('toggle', { count: row.original.charges!.length })}
      <ChevronDown className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
    </Button>
  );
}

/** What an open row draws: the bill's lines, as the citizen file and the counter draw them. */
export function renderBillCharges(row: Row<AdminPaymentItem>): React.JSX.Element {
  return (
    <div className="px-2 py-1">
      <BillChargeLines charges={row.original.charges} />
    </div>
  );
}
