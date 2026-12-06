'use client';

import { useMemo } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { getLabels, type SubscriptionLedgerEntryView, type SubscriptionPlanVersionView } from '@mechanization/shared-schemas';
import { SubscriptionAmount } from '@/components/platform/subscription-amount';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { formatDateTime, formatDay } from '@/lib/dates';
import { isReversible, signedAmount } from '@/lib/platform-subscription';

/**
 * The plan versions, read-only: when each takes effect, what it charges and who entered it, with the one in force
 * marked and one that has not started said so. Amounts are the server's, shown whole (`Money` with `exact`).
 */
export function usePlanColumns({ inForceId, today }: { inForceId: string | null; today: string }): ColumnDef<SubscriptionPlanVersionView>[] {
  const t = useTranslations('platform.tenants.subscription.plan');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');

  return useMemo<ColumnDef<SubscriptionPlanVersionView>[]>(
    () => [
      {
        id: 'effectiveFrom',
        header: t('columns.effectiveFrom'),
        cell: ({ row }) => (
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span dir="ltr">{formatDay(row.original.effectiveFrom)}</span>
            {row.original.id === inForceId ? <CellTag tone="success">{t('inForce')}</CellTag> : null}
            {row.original.effectiveFrom > today ? <CellTag tone="warning">{t('notStarted')}</CellTag> : null}
          </span>
        ),
      },
      { id: 'model', header: t('columns.model'), cell: ({ row }) => labels.subscriptionPaymentModel[row.original.paymentModel] },
      { id: 'cycle', header: t('columns.cycle'), cell: ({ row }) => (row.original.cycle ? labels.subscriptionCycle[row.original.cycle] : t('noCycle')) },
      { id: 'currency', header: t('columns.currency'), cell: ({ row }) => <span dir="ltr">{row.original.currency}</span> },
      {
        id: 'setupFee',
        header: t('columns.setupFee'),
        cell: ({ row }) => <SubscriptionAmount amount={row.original.setupFee} currency={row.original.currency} />,
      },
      {
        id: 'recurring',
        header: t('columns.recurring'),
        cell: ({ row }) =>
          row.original.recurringAmount === null ? t('noCycle') : <SubscriptionAmount amount={row.original.recurringAmount} currency={row.original.currency} />,
      },
      { id: 'note', header: t('columns.note'), cell: ({ row }) => <span className="whitespace-pre-wrap break-words text-xs">{row.original.note ?? '—'}</span> },
      {
        id: 'by',
        header: t('columns.by'),
        cell: ({ row }) => (
          <span className="block text-xs">
            {row.original.createdBy.displayName}
            <span dir="ltr" className="block text-muted-foreground">
              {formatDateTime(row.original.createdAt)}
            </span>
          </span>
        ),
      },
    ],
    [t, labels, inForceId, today],
  );
}

/**
 * The ledger: every entry, newest first as the server gives them. A payment shows its method and reference; a
 * reversal shows what it reverses. There is a «عكس» for a payment that has not been reversed, and nothing else: an
 * entry is never edited or deleted. A reversed payment says so, and its amount is the server's, whole.
 */
export function useLedgerColumns({ onReverse }: { onReverse: (entry: SubscriptionLedgerEntryView) => void }): ColumnDef<SubscriptionLedgerEntryView>[] {
  const t = useTranslations('platform.tenants.subscription.ledger');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');

  return useMemo<ColumnDef<SubscriptionLedgerEntryView>[]>(
    () => [
      { id: 'date', header: t('columns.date'), cell: ({ row }) => <span dir="ltr">{formatDay(row.original.receivedOn)}</span> },
      {
        id: 'kind',
        header: t('columns.kind'),
        cell: ({ row }) => <CellTag tone={row.original.kind === 'REVERSAL' ? 'warning' : 'neutral'}>{labels.subscriptionEntryKind[row.original.kind]}</CellTag>,
      },
      {
        id: 'amount',
        header: t('columns.amount'),
        cell: ({ row }) => <SubscriptionAmount amount={signedAmount(row.original)} currency={row.original.currency} signed />,
      },
      { id: 'method', header: t('columns.method'), cell: ({ row }) => (row.original.method ? labels.subscriptionPaymentMethod[row.original.method] : '—') },
      { id: 'reference', header: t('columns.reference'), cell: ({ row }) => <span dir="auto" className="break-words text-xs">{row.original.reference ?? '—'}</span> },
      { id: 'note', header: t('columns.note'), cell: ({ row }) => <span className="whitespace-pre-wrap break-words text-xs">{row.original.note ?? '—'}</span> },
      {
        id: 'by',
        header: t('columns.by'),
        cell: ({ row }) => (
          <span className="block text-xs">
            {row.original.createdBy.displayName}
            <span dir="ltr" className="block text-muted-foreground">
              {formatDateTime(row.original.createdAt)}
            </span>
          </span>
        ),
      },
      {
        id: 'status',
        header: t('columns.status'),
        cell: ({ row }) => {
          const entry = row.original;
          if (entry.kind === 'REVERSAL') return <span className="text-xs text-muted-foreground">{t('reversalOf')}</span>;
          if (!isReversible(entry)) return <CellTag tone="muted">{t('reversed')}</CellTag>;
          return (
            <Button variant="outline" size="sm" onClick={() => onReverse(entry)}>
              {t('reverse')}
            </Button>
          );
        },
      },
    ],
    [t, labels, onReverse],
  );
}
