'use client';

import { useCallback, useMemo } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { Banknote, CheckCircle2, Loader2, Receipt } from 'lucide-react';
import { billOwesNothing, getLabels } from '@mechanization/shared-schemas';
import type { AdminPaymentItem } from '@/lib/api-client';
import { fromAdminPayment, isBulkSettleable, pageSelection, rowBlock } from '@/lib/bulk-settle';
import type { useBulkSelection } from '@/lib/use-bulk-selection';
import { describeAssessment } from '@/lib/fee-assessment';
import { formatDate } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { Money } from '@/components/ui/money';
import { BillCheckbox } from '@/components/admin/bulk-settle/bill-checkbox';
import { ArrearsBillMark } from '@/components/arrears-bill-mark';
import { BillChargesToggle } from '@/components/admin/fees/bill-charges-row';
import { FineBillMark } from '@/components/fine-bill-mark';

/** Two letters for a citizen's avatar: the first and last names' initials. */
function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '—';
  return `${words[0][0] ?? ''}${words.length > 1 ? (words[words.length - 1][0] ?? '') : ''}`;
}

/**
 * The fees register's columns, and the select-all box above them (PAGE-11: moved out of `fees/page.tsx` unchanged,
 * their words in `fees.register.columns` and `.actions`). The page owns every state an action opens.
 */
export function useFeeRegisterColumns({
  base,
  locale,
  rows,
  selection,
  canBulkSettle,
  canDecide,
  canSettle,
  busyPaymentId,
  onReview,
  onReceipt,
}: {
  base: string;
  locale: string;
  /** The page of bills on screen, as the register answered it. */
  rows: AdminPaymentItem[] | undefined;
  selection: ReturnType<typeof useBulkSelection>;
  canBulkSettle: boolean;
  canDecide: boolean;
  canSettle: boolean;
  /** The bill whose receipt is being rebuilt, whose actions are off meanwhile. */
  busyPaymentId: string | null;
  onReview: (payment: AdminPaymentItem, confirmed: boolean) => void;
  onReceipt: (citizenId: string, paymentId: string, received: number) => void;
}) {
  const t = useTranslations('fees.register');
  const tSelect = useTranslations('bulkSettle.select');
  const tCommon = useTranslations('common');
  const labels = getLabels(locale);

  /** This page's bills that may be ticked, and where «تحديد الكل» stands over them. */
  const eligibleOnPage = useMemo(() => (rows ?? []).filter(isBulkSettleable).map(fromAdminPayment), [rows]);
  const pageState = pageSelection(selection.bills, eligibleOnPage);
  const pageBox = useCallback(
    (id?: string) =>
      pageState.eligible > 0 ? (
        <BillCheckbox
          id={id}
          subject={{ kind: 'page', allSelected: pageState.allSelected }}
          checked={pageState.allSelected}
          blocked={pageState.blocked}
          onToggle={() => selection.toggleRows(eligibleOnPage)}
        />
      ) : null,
    [pageState.eligible, pageState.allSelected, pageState.blocked, selection, eligibleOnPage],
  );
  /** A row's box: only on a bill with something owed that is neither paid nor under review. */
  const rowBox = useCallback(
    (payment: AdminPaymentItem) => {
      if (!isBulkSettleable(payment)) return null;
      const bill = fromAdminPayment(payment);
      return (
        <BillCheckbox
          subject={{ kind: 'row', title: payment.title, name: payment.citizenName ?? '' }}
          checked={selection.bills.some((entry) => entry.id === payment.id)}
          blocked={rowBlock(selection.bills, bill)}
          onToggle={() => selection.toggle(bill)}
        />
      );
    },
    [selection],
  );

  const columns = useMemo<ColumnDef<AdminPaymentItem>[]>(
    () => [
      /*
        «تسديد الفواتير المحددة»: a box per settleable bill, «تحديد الكل» in the
        heading. Hidden from the phone cards, where the box sits in the card's
        heading beside the name instead (below) — a function header would
        otherwise make it an action column pinned to the card's footer.
      */
      ...(canBulkSettle
        ? [
            {
              id: 'select',
              header: () => pageBox(),
              cell: ({ row }) => rowBox(row.original),
              enableHiding: false,
              meta: { mobile: 'hide', headerClassName: 'w-12', label: tSelect('page') },
            } satisfies ColumnDef<AdminPaymentItem>,
          ]
        : []),
      {
        accessorKey: 'citizenName',
        header: t('columns.citizen'),
        cell: ({ row }) => {
          const payment = row.original;
          // A shared unit bill (0099) has no one citizen: the unit is named, its people counted.
          if (!payment.citizenId) {
            return (
              <span className="text-sm text-muted-foreground">
                {payment.sharedUnit
                  ? tCommon('sharedUnitBill', {
                      building: payment.sharedUnit.buildingCode,
                      unit: payment.sharedUnit.unitCode,
                      count: payment.sharedUnit.debtorCount,
                    })
                  : '—'}
              </span>
            );
          }
          return (
            <div className="flex items-center gap-3">
              {canBulkSettle ? <span className="inline-flex sm:hidden">{rowBox(payment)}</span> : null}
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary"
              >
                {initials(payment.citizenName ?? '')}
              </span>
              <div className="min-w-0 space-y-0.5">
                <Link
                  href={`${base}/citizens/${payment.citizenId}`}
                  className="block truncate font-semibold text-foreground transition-colors hover:text-primary"
                >
                  {payment.citizenName}
                </Link>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {payment.citizenReference ? (
                    <span className="font-mono text-xs" dir="ltr">
                      {payment.citizenReference}
                    </span>
                  ) : null}
                  {payment.citizenPhone ? (
                    <>
                      <span>•</span>
                      <span className="font-mono text-xs" dir="ltr">
                        {payment.citizenPhone}
                      </span>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'title',
        header: t('columns.title'),
        cell: ({ row }) => {
          const payment = row.original;
          /*
            How the amount was arrived at, for the invoices where that is not
            obvious. This is the sentence a collector reads back when a resident
            asks why they owe what they owe.
          */
          const breakdown = describeAssessment(payment.assessment, locale);
          return (
            <div className="space-y-1">
              <p className="font-medium text-foreground">{payment.title}</p>
              <ArrearsBillMark arrears={payment.arrears} invoiceNumber={payment.invoiceNumber} showOldReference />
              <FineBillMark fine={payment.fine} invoiceNumber={payment.invoiceNumber} />
              {breakdown ? (
                <p className="font-mono text-xs text-muted-foreground">
                  <bdi dir="ltr">{breakdown}</bdi>
                </p>
              ) : null}
              {payment.frequency ? (
                <CellTag tone="muted" className="text-xs">
                  {labels.feeFrequency[payment.frequency as never] ?? payment.frequency}
                </CellTag>
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: 'dueDate',
        header: t('columns.dueDate'),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">
            {formatDate(row.original.dueDate)}
          </span>
        ),
      },
      {
        accessorKey: 'amount',
        header: t('columns.amount'),
        meta: { align: 'end' },
        // In the bill's own currency, exact: the figure a clerk reads back to the payer (PRIM-10, PRIM-11).
        cell: ({ row }) => (
          <Money
            amount={row.original.amount}
            currency={row.original.currency}
            exact
            locale={locale}
            className="text-sm text-foreground"
          />
        ),
      },
      {
        accessorKey: 'paidAmount',
        header: t('columns.paid'),
        meta: { align: 'end' },
        cell: ({ row }) => {
          const paid = row.original.paidAmount;
          return paid > 0 ? (
            <Money
              amount={paid}
              currency={row.original.currency}
              exact
              locale={locale}
              className="text-sm font-semibold text-success"
            />
          ) : (
            <span className="text-sm text-muted-foreground">—</span>
          );
        },
      },
      {
        accessorKey: 'remaining',
        header: t('columns.remaining'),
        meta: { align: 'end' },
        cell: ({ row }) => {
          const remaining = row.original.remaining;
          // Settled, cancelled or written off: nothing is owed on it either way.
          const isClosed = row.original.paymentStatus === 'PAID' || billOwesNothing(row.original.paymentStatus);
          return (
            <Money
              amount={remaining}
              currency={row.original.currency}
              exact
              locale={locale}
              className={cn(
                'text-sm font-semibold',
                isClosed ? 'text-muted-foreground line-through opacity-70' : remaining > 0 ? 'text-foreground' : 'text-success',
              )}
            />
          );
        },
      },
      {
        accessorKey: 'paymentStatus',
        header: t('columns.status'),
        cell: ({ row }) => {
          const status = row.original.paymentStatus;
          return (
            <CellTag
              tone={
                status === 'PAID'
                  ? 'success'
                  : status === 'OVERDUE'
                    ? 'destructive'
                    : status === 'PENDING_REVIEW'
                      ? 'warning'
                      : 'muted'
              }
            >
              {labels.paymentStatus[status as never] ?? status}
            </CellTag>
          );
        },
      },
      {
        id: 'actions',
        header: t('columns.actions'),
        meta: { align: 'end' },
        cell: ({ row }) => {
          const payment = row.original;
          const isPaid = payment.paymentStatus === 'PAID';
          const isPendingReview = payment.paymentStatus === 'PENDING_REVIEW';
          // A cancelled or written-off bill takes no payment (0090, 0107); the server refuses one anyway.
          const isCancelled = billOwesNothing(payment.paymentStatus);
          const isBusy = busyPaymentId === payment.id;

          return (
            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
              <BillChargesToggle row={row} />
              {isPendingReview && canDecide ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 border-success/40 text-xs text-success hover:bg-success/10"
                    disabled={isBusy}
                    onClick={() => onReview(payment, true)}
                  >
                    <CheckCircle2 className="size-3.5" aria-hidden />
                    {t('actions.confirm')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs text-destructive hover:bg-destructive/10"
                    disabled={isBusy}
                    onClick={() => onReview(payment, false)}
                  >
                    {t('actions.reject')}
                  </Button>
                </>
              ) : null}

              {canSettle && !isPaid && !isPendingReview && !isCancelled ? (
                <Link
                  href={`${base}/fees/payments/${payment.id}/settle`}
                  className={buttonVariants({ variant: 'default', size: 'sm' })}
                >
                  <Banknote className="size-3.5" aria-hidden />
                  {t('actions.settle')}
                </Link>
              ) : null}

              {/*
                A shared unit bill (0099) is reprinted one payment at a time, each naming
                the debtor who paid it (D9) — on the bill's receipts page, reached through
                the file of whoever paid last. Never its total under one name.
              */}
              {payment.paidAmount > 0 && !payment.citizenId && payment.lastPaidByCitizenId && canSettle ? (
                <Link
                  href={`${base}/citizens/${encodeURIComponent(payment.lastPaidByCitizenId)}/payments/${encodeURIComponent(payment.id)}`}
                  className={buttonVariants({ variant: 'outline', size: 'sm', className: 'h-8 text-xs' })}
                >
                  <Receipt className="size-3.5" aria-hidden />
                  {tCommon('sharedBillReceipts')}
                </Link>
              ) : null}

              {/* A citizen's own bill: the receipt is rebuilt from their file. */}
              {payment.paidAmount > 0 && payment.citizenId ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  disabled={isBusy}
                  onClick={() => {
                    if (payment.citizenId) onReceipt(payment.citizenId, payment.id, payment.paidAmount);
                  }}
                >
                  {isBusy ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Receipt className="size-3.5" aria-hidden />
                  )}
                  {t('actions.receipt')}
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [base, canDecide, canSettle, busyPaymentId, onReceipt, onReview, locale, labels, canBulkSettle, pageBox, rowBox, t, tSelect, tCommon],
  );

  return { columns, pageBox, pageState };
}
