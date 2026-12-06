'use client';

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { BillChargesToggle } from '@/components/admin/fees/bill-charges-row';
import { Banknote, CheckCircle2, Clock, Copy, CreditCard, Loader2, Receipt, UserCheck } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import type { AdminPaymentItem } from '@/lib/api-client';
import { formatLbp } from '@/lib/currency';
import { formatDateTime, formatRelative } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { ActionTooltip } from '@/components/ui/tooltip';

/** Text tone and glyph per method — one place, so the filter and the row agree. */
const METHOD_STYLE = {
  CASH: { icon: Banknote, tone: 'success' },
  WHISH_MONEY: { icon: CreditCard, tone: 'primary' },
  COLLECTOR: { icon: UserCheck, tone: 'warning' },
} as const;

/** Opening letters of the first and last name — what goes on a folder tab. */
function initials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '—';
  return `${words[0][0] ?? ''}${words.length > 1 ? (words[words.length - 1][0] ?? '') : ''}`;
}

/**
 * «سجل العمليات»'s columns (PAGE-11: moved out of `payments/page.tsx` unchanged, with the copy-number state only they
 * use). The page owns the receipt: `onReceipt` opens it, and `receiptBusyId` is the row whose receipt is being rebuilt.
 */
export function useTransactionColumns({
  locale,
  receiptBusyId,
  onReceipt,
}: {
  locale: string;
  receiptBusyId: string | null;
  onReceipt: (payment: AdminPaymentItem) => void;
}): ColumnDef<AdminPaymentItem>[] {
  const t = useTranslations('payments');
  const tCommon = useTranslations('common');
  const labels = getLabels(locale);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyId = useCallback((id: string) => {
    void navigator.clipboard?.writeText(id);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500);
  }, []);

  return useMemo<ColumnDef<AdminPaymentItem>[]>(
    () => [
      {
        id: 'reference',
        accessorFn: (row) => row.id,
        header: t('colReference'),
        enableSorting: false,
        meta: { align: 'start', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const payment = row.original;
          // A UUID is unreadable and unquotable in full. The last segment is
          // what a clerk reads back over the phone; the copy button is what
          // gets the whole thing into a message or a ticket.
          const short = payment.id.split('-').at(-1) ?? payment.id;
          return (
            // Held down in size and colour rather than in a grey chip: this
            // is a lookup key someone reaches for once a week, and at the
            // payer's name's weight it competed with every column that gets
            // read on every row. The box did that job and cost more than it
            // was worth — it inset the value from the cell's edge, so «رقم
            // العملية» no longer sat over its own column.
            <div className="flex items-center gap-1">
              <span className="font-mono text-xs uppercase tracking-tight text-muted-foreground" dir="ltr">
                {short}
              </span>
              <ActionTooltip label={copiedId === payment.id ? t('copied') : t('copyFull')}>
                <Button variant="ghost" size="icon-sm" onClick={() => copyId(payment.id)} aria-label={t('copyAria')}>
                  {copiedId === payment.id ? (
                    <CheckCircle2 className="size-3.5 text-success" aria-hidden />
                  ) : (
                    <Copy className="size-3.5" aria-hidden />
                  )}
                </Button>
              </ActionTooltip>
            </div>
          );
        },
      },
      {
        accessorKey: 'citizenName',
        header: t('colPayer'),
        meta: { align: 'start' },
        cell: ({ row }) => {
          const payment = row.original;
          return (
            <div className="flex min-w-0 items-center gap-3">
              {/* Initials rather than a generic silhouette: every row would
                  carry the same icon, so it distinguishes nothing — the two
                  letters are what let a clerk find a name down a column. */}
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary"
              >
                {initials(payment.citizenName ?? '')}
              </span>
              <div className="min-w-0 space-y-0.5">
                <p className="truncate font-medium">
                  {/* A shared unit bill (0099) has no one citizen: the unit is named, its people counted. */}
                  {payment.citizenName ??
                    (payment.sharedUnit
                      ? tCommon('sharedUnitBill', {
                          building: payment.sharedUnit.buildingCode,
                          unit: payment.sharedUnit.unitCode,
                          count: payment.sharedUnit.debtorCount,
                        })
                      : '—')}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {payment.citizenReference ? (
                    <span className="font-mono" dir="ltr">
                      {payment.citizenReference}
                    </span>
                  ) : null}
                  {payment.citizenReference ? ' · ' : ''}
                  {payment.title}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        accessorKey: 'paidAmount',
        header: t('colAmount'),
        // The one column genuinely read *as a column*: aligning the figures to
        // the same edge as their heading is what lets a run of amounts be
        // compared down the page rather than each one found individually.
        meta: { align: 'end', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const payment = row.original;
          // A claimed transfer has moved nothing yet, so the figure shown is
          // the invoice's — labelled, so it is not mistaken for money in hand.
          const claimed = payment.paidAmount === 0;
          const partial = payment.paidAmount > 0 && payment.remaining > 0;
          // No alignment class on the wrapper — the column's `meta.align`
          // governs the cell, so a value can never sit against a different
          // edge from the heading above it.
          return (
            <div className="space-y-0.5">
              {/* The amount is the number this page is read for, so it carries
                  the most weight of anything in a row — but only when it is
                  money that actually arrived. A claimed transfer shows the
                  invoice's figure in muted weight, so a column of totals cannot
                  be skimmed as if every line were collected. */}
              <p className={cn('text-base tabular-nums', claimed ? 'font-medium text-muted-foreground' : 'font-bold')}>
                {formatLbp(claimed ? payment.amount : payment.paidAmount, locale)}
              </p>
              {claimed ? (
                <p className="text-xs text-muted-foreground">{t('claimedAmount')}</p>
              ) : partial ? (
                <p className="text-xs text-warning">{t('partial', { remaining: formatLbp(payment.remaining, locale) })}</p>
              ) : null}
            </div>
          );
        },
      },
      {
        accessorKey: 'paymentMethod',
        header: t('colMethod'),
        meta: { align: 'start' },
        cell: ({ row }) => {
          const payment = row.original;
          if (!payment.paymentMethod) return <span className="text-muted-foreground">—</span>;
          const style = METHOD_STYLE[payment.paymentMethod as keyof typeof METHOD_STYLE] ?? METHOD_STYLE.CASH;
          const Icon = style.icon;
          return (
            <div className="space-y-1">
              <CellTag tone={style.tone}>
                <Icon className="size-3" aria-hidden />
                {labels.paymentMethod[payment.paymentMethod as never] ?? payment.paymentMethod}
              </CellTag>
              {/* Each method's one auditable fact, under the method: the
                  transfer's number, or the name of whoever is holding the
                  cash until he hands it in. */}
              {payment.whishTransactionRef ? (
                <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                  {payment.whishTransactionRef}
                </p>
              ) : payment.collectedByName ? (
                <p className="text-xs text-muted-foreground">{t('heldBy', { name: payment.collectedByName })}</p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'receipt',
        accessorFn: (row) => (row.paidAmount > 0 ? 1 : 0),
        header: t('colReceipt'),
        meta: { align: 'start', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const payment = row.original;
          // There is no stored "receipt was printed" flag anywhere in this
          // system — a وصل is rendered on demand from the committed figures.
          // So the honest status is whether one *can* be issued, which is true
          // exactly when money has been received against the row.
          if (payment.paidAmount <= 0) {
            return (
              <CellTag tone="muted">
                <Clock className="size-3" aria-hidden />
                {t('awaitingConfirmation')}
              </CellTag>
            );
          }
          return (
            // `ghost`, not `outline`: on the dark palette an outline button is
            // a filled near-black block, which made this the heaviest element
            // in the row — louder than the amount it belongs to. A tinted text
            // action reads as a link into the row rather than as the row's
            // headline.
            <Button
              variant="ghost"
              size="sm"
              className="gap-1.5 text-primary hover:bg-primary/10 hover:text-primary"
              disabled={receiptBusyId === payment.id}
              onClick={() => onReceipt(payment)}
            >
              {receiptBusyId === payment.id ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Receipt className="size-3.5" aria-hidden />
              )}
              {t('issueReceipt')}
            </Button>
          );
        },
      },
      {
        id: 'charges',
        header: '',
        enableSorting: false,
        meta: { align: 'end', mobile: 'actions' },
        cell: ({ row }) => <BillChargesToggle row={row} />,
      },
      {
        id: 'stamp',
        accessorFn: (row) => row.paidAt ?? row.updatedAt,
        header: t('colStamp'),
        meta: { align: 'start', cellClassName: 'whitespace-nowrap' },
        cell: ({ row }) => {
          const payment = row.original;
          const exact = payment.paidAt !== null;
          const stampedAt = payment.paidAt ?? payment.updatedAt;
          const stamp = (
            <div className="space-y-0.5">
              {/* «قبل ساعتين» leads, because the question asked of a
                  chronological log is whether this is today's money; the exact
                  stamp underneath is what identifies the transaction. */}
              <p className="text-sm">
                {exact ? '' : '≈ '}
                {formatRelative(stampedAt, locale)}
              </p>
              <p className="text-xs tabular-nums text-muted-foreground">
                <bdi dir="ltr">{formatDateTime(stampedAt)}</bdi>
              </p>
            </div>
          );

          // A part-payment never gets a `paidAt` — the server only stamps one
          // on full settlement — so this falls back to the row's last write.
          // It is marked rather than presented as the payment time, because a
          // figure a clerk might reconcile against a cash drawer has to say
          // when it is an approximation.
          return exact ? (
            stamp
          ) : (
            <ActionTooltip label={t('approximateStamp')}>
              <span className="cursor-help border-b border-dashed border-muted-foreground/40">{stamp}</span>
            </ActionTooltip>
          );
        },
      },
    ],
    [copiedId, copyId, onReceipt, receiptBusyId, t, tCommon, labels, locale],
  );
}
