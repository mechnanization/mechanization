'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { Building, Building2, Home, MapPin, Receipt, Store, Tent } from 'lucide-react';
import type { InspectorPayoutItem, InspectorProfileResponse } from '@mechanization/shared-schemas';
import { formatDateTime } from '@/lib/dates';
import { useTableLabels } from '@/lib/use-table-labels';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { EmptyState } from '@/components/ui/states';

/*
  «أرباحي والمسح الميداني» as tables (the product owner's request, 2026-11-30):
  what an inspector surveyed, the log of what earned the commission, and what was
  paid against it. Each was a card per line; a table puts the same fact in the same
  column for every line, so an inspector checks a month's work down a column. On a
  phone each row is the kit's card.
*/

type Registration = InspectorProfileResponse['recentRegistrations'][number];
type Breakdown = InspectorProfileResponse['breakdown'];

/** Dollars, two decimals, Latin digits on both pages, as the rest of the screen writes them. */
function earningsMoney(value: number, locale: string): string {
  return value.toLocaleString(locale === 'en' ? 'en-US' : 'en-GB', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const BREAKDOWN_ROWS = [
  { key: 'houses', icon: Home, tone: 'text-info bg-info/10', count: (b: Breakdown) => b.houses },
  { key: 'apartments', icon: Building2, tone: 'text-success bg-success/10', count: (b: Breakdown) => b.apartments },
  { key: 'commercial', icon: Store, tone: 'text-identity-2 bg-identity-2/10', count: (b: Breakdown) => b.commercial },
  { key: 'buildings', icon: Building, tone: 'text-identity-10 bg-identity-10/10', count: (b: Breakdown) => b.buildings },
  { key: 'lands', icon: MapPin, tone: 'text-warning bg-warning/10', count: (b: Breakdown) => b.lands },
  { key: 'tentsOther', icon: Tent, tone: 'text-destructive bg-destructive/10', count: (b: Breakdown) => b.tents + b.other },
] as const;

type BreakdownRow = { key: (typeof BREAKDOWN_ROWS)[number]['key']; icon: (typeof BREAKDOWN_ROWS)[number]['icon']; tone: string; count: number };

/** «توزيع العقارات والوحدات المسجلة» — one row per kind of property, its count beside it. */
export function SurveyBreakdownTable({ breakdown, locale }: { breakdown: Breakdown; locale: string }) {
  const t = useTranslations('inspectorEarnings.breakdown');
  const labels = useTableLabels();
  const rows = useMemo<BreakdownRow[]>(
    () => BREAKDOWN_ROWS.map((row) => ({ key: row.key, icon: row.icon, tone: row.tone, count: row.count(breakdown) })),
    [breakdown],
  );
  const columns = useMemo<ColumnDef<BreakdownRow>[]>(
    () => [
      {
        id: 'type',
        header: t('type'),
        meta: { mobile: 'primary' },
        cell: ({ row: { original: row } }) => {
          const Icon = row.icon;
          return (
            <span className="flex items-center gap-2.5">
              <span aria-hidden className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${row.tone}`}>
                <Icon className="size-4" />
              </span>
              <span className="font-medium">{t(row.key)}</span>
            </span>
          );
        },
      },
      {
        id: 'count',
        header: t('count'),
        meta: { align: 'end' },
        cell: ({ row: { original: row } }) => (
          <span className="font-semibold tabular-nums">{row.count.toLocaleString(locale)}</span>
        ),
      },
    ],
    [t, locale],
  );

  return (
    <DataTable
      columns={columns}
      data={rows}
      labels={labels}
      getRowId={(row) => row.key}
      searchable={false}
      sortable={false}
      paginated={false}
      fixedLayout
    />
  );
}

/** «سجل المسح الميداني» — every filing that earned a credit, newest first, with what it earned. */
export function SurveyLogTable({
  registrations,
  base,
  locale,
}: {
  registrations: Registration[];
  base: string;
  locale: string;
}) {
  const t = useTranslations('inspectorEarnings.log');
  const tLog = useTranslations('staff.commission.log');
  const tCommon = useTranslations('common');
  const labels = useTableLabels({ empty: t('empty') });

  const columns = useMemo<ColumnDef<Registration>[]>(
    () => [
      {
        id: 'citizen',
        header: t('citizen'),
        meta: { mobile: 'primary' },
        cell: ({ row: { original: item } }) => (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{item.citizenName}</span>
            {item.addedToOthersFile ? <Badge variant="soft-default">{tLog('addedToFile')}</Badge> : null}
          </div>
        ),
      },
      {
        id: 'reference',
        header: t('reference'),
        cell: ({ row: { original: item } }) => (
          <span dir="ltr" className="font-mono text-xs">
            {item.referenceNumber}
          </span>
        ),
      },
      {
        id: 'status',
        header: t('status'),
        cell: ({ row: { original: item } }) =>
          item.status === 'REQUIRES_REVIEW' ? (
            <span className="text-warning">{t('requiresReview')}</span>
          ) : (
            <span className="text-success">{t('completed')}</span>
          ),
      },
      {
        id: 'date',
        header: t('date'),
        cell: ({ row: { original: item } }) => (
          <span className="whitespace-nowrap">
            {formatDateTime(item.addedToOthersFile ? (item.creditedAt ?? item.submittedAt) : item.submittedAt)}
          </span>
        ),
      },
      {
        id: 'neighborhoods',
        header: t('neighborhoods'),
        cell: ({ row: { original: item } }) =>
          item.neighborhoods.length > 0 ? item.neighborhoods.join(tCommon('listSeparator')) : '—',
      },
      {
        id: 'parcels',
        header: t('parcels'),
        cell: ({ row: { original: item } }) =>
          item.propertyNumbers.length > 0 ? item.propertyNumbers.join(tCommon('listSeparator')) : '—',
      },
      {
        id: 'units',
        header: t('units'),
        meta: { align: 'end' },
        cell: ({ row: { original: item } }) => <span className="tabular-nums">{item.propertyCount}</span>,
      },
      {
        id: 'earned',
        header: t('earned'),
        meta: { align: 'end' },
        cell: ({ row: { original: item } }) => (
          <span className="font-bold tabular-nums text-success">
            <bdi>+${earningsMoney(item.commissionEarned, locale)}</bdi>
          </span>
        ),
      },
      {
        id: 'actions',
        header: '',
        meta: { align: 'end', mobile: 'actions' },
        cell: ({ row: { original: item } }) => (
          <Button asChild variant="ghost" size="sm" className="text-xs">
            <Link href={`${base}/citizens/${item.citizenId}`}>{t('view')}</Link>
          </Button>
        ),
      },
    ],
    [t, tLog, tCommon, base, locale],
  );

  if (registrations.length === 0) {
    return <EmptyState icon={Home} compact title={t('empty')} description={t('emptyBody')} />;
  }

  return (
    <DataTable
      columns={columns}
      data={registrations}
      labels={labels}
      getRowId={(item) => item.registrationId}
      searchable={false}
      sortable={false}
    />
  );
}

/** «الدفعات المستلمة» — what was handed to the inspector, newest first. The full ledger is the history page. */
export function PayoutsTable({ payouts, locale }: { payouts: InspectorPayoutItem[]; locale: string }) {
  const t = useTranslations('inspectorEarnings.payouts');
  const labels = useTableLabels({ empty: t('empty') });

  const columns = useMemo<ColumnDef<InspectorPayoutItem>[]>(
    () => [
      {
        id: 'amount',
        header: t('amount'),
        meta: { mobile: 'primary' },
        cell: ({ row: { original: payout } }) => (
          <span className="font-bold tabular-nums text-success">
            <bdi>
              ${earningsMoney(payout.amount, locale)} {payout.currency}
            </bdi>
          </span>
        ),
      },
      {
        id: 'receipt',
        header: t('receipt'),
        cell: ({ row: { original: payout } }) =>
          payout.reference ? (
            <span dir="ltr" className="font-mono text-xs">
              {payout.reference}
            </span>
          ) : (
            '—'
          ),
      },
      {
        id: 'paidOn',
        header: t('paidOn'),
        cell: ({ row: { original: payout } }) => <span className="whitespace-nowrap">{formatDateTime(payout.paidAt)}</span>,
      },
      {
        id: 'recordedBy',
        header: t('recordedBy'),
        cell: ({ row: { original: payout } }) => payout.recordedByName ?? '—',
      },
      {
        id: 'notes',
        header: t('notes'),
        // Capped: a note is prose, and uncapped it would take the row's width from the figures.
        cell: ({ row: { original: payout } }) =>
          payout.note ? <p className="max-w-sm text-xs text-muted-foreground">{payout.note}</p> : '—',
      },
    ],
    [t, locale],
  );

  if (payouts.length === 0) {
    return <EmptyState icon={Receipt} compact title={t('empty')} description={t('emptyBody')} />;
  }

  return (
    <DataTable
      columns={columns}
      data={payouts}
      labels={labels}
      getRowId={(payout) => payout.id}
      searchable={false}
      sortable={false}
    />
  );
}
