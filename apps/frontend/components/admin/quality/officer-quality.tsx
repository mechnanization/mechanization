'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { UsersRound } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import { getOfficerQuality, type OfficerQuality as OfficerQualityRow } from '@/lib/quality-api';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';
import { DataTable } from '@/components/ui/data-table';
import { ErrorState } from '@/components/ui/states';
import { cn } from '@/lib/utils';

/** A re-check rate at or above this is drawn as a warning: one record in three found different on the ground. */
const CHECK_RATE_WARNING = 30;

/**
 * «حسب الموظف» — the work beside its quality, and nothing about pay.
 *
 * Deliberately not a score. Each figure names something a person can open:
 * records filed, records sent back, findings about them, how often a re-check
 * on the ground found something different. The last one is the only number here
 * that is evidence rather than a proxy, so it is the column that comes first
 * after the count.
 *
 * A table (the product owner's request, 2026-11-30): one row per officer, the
 * same figures in the same column for everyone, so a reader compares down a
 * column instead of hunting through a card per person. Sortable by any figure:
 * the list is whole (every officer who filed anything), so sorting it in the
 * browser sorts all of it. On a phone each row is the kit's card.
 */
export function OfficerQuality({
  tenant,
  base,
  locale,
  token,
  officerId,
}: {
  tenant: string;
  base: string;
  locale: string;
  token: string | null;
  /** Set for one officer's own panel; absent lists everyone who filed anything. */
  officerId?: string;
}) {
  const t = useTranslations('qualityOfficers');
  const labels = getLabels(locale);
  const single = officerId !== undefined;
  const tableLabels = useTableLabels({
    empty: t('empty'),
    searchPlaceholder: t('search'),
    searchAriaLabel: t('search'),
  });

  const query = useStaffQuery({
    queryKey: ['quality-officers', tenant, officerId ?? 'all'],
    queryFn: (tok, signal) => getOfficerQuality(tenant, tok, { officerId }, signal),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });

  const columns = useMemo<ColumnDef<OfficerQualityRow>[]>(
    () => [
      {
        id: 'officer',
        accessorFn: (officer) => officer.name,
        header: t('columns.officer'),
        meta: { mobile: 'primary', label: t('columns.officer') },
        cell: ({ row: { original: officer } }) => (
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-foreground">{officer.name}</p>
            <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              {/* A role is a fact about the person, not a state of the row. */}
              {officer.role ? (
                <span>{(labels.staffRole as Record<string, string>)[officer.role] ?? officer.role}</span>
              ) : null}
              {officer.isActive ? null : <span className="text-destructive">{t('disabled')}</span>}
            </p>
          </div>
        ),
      },
      {
        id: 'filed',
        accessorFn: (officer) => officer.filed,
        header: t('columns.filed'),
        meta: { align: 'end', label: t('columns.filed') },
        cell: ({ row: { original: officer } }) => <Figure value={String(officer.filed)} />,
      },
      {
        id: 'checks',
        // Sorted by the rate, with «no check yet» below every rate rather than read as 0%.
        accessorFn: (officer) => (officer.checks.done === 0 ? -1 : (officer.checks.differsRate ?? 0)),
        header: t('columns.checks'),
        meta: { align: 'end', label: t('columns.checks') },
        cell: ({ row: { original: officer } }) =>
          officer.checks.done === 0 ? (
            <Figure value="—" hint={t('checksNone')} />
          ) : (
            <Figure
              value={`${officer.checks.differsRate}%`}
              hint={t('checksOf', { differs: officer.checks.differs, done: officer.checks.done })}
              warn={officer.checks.differsRate != null && officer.checks.differsRate >= CHECK_RATE_WARNING}
            />
          ),
      },
      {
        id: 'returned',
        accessorFn: (officer) => officer.reviews.returned,
        header: t('columns.returned'),
        meta: { align: 'end', label: t('columns.returned') },
        cell: ({ row: { original: officer } }) => (
          <Figure
            value={String(officer.reviews.returned)}
            hint={
              officer.reviews.waitingOnOfficer > 0
                ? t('returnedWaiting', { count: officer.reviews.waitingOnOfficer })
                : t('returnedApproved', { count: officer.reviews.approved })
            }
            warn={officer.reviews.waitingOnOfficer > 0}
          />
        ),
      },
      {
        id: 'findings',
        accessorFn: (officer) => officer.findings.open,
        header: t('columns.findings'),
        meta: { align: 'end', label: t('columns.findings') },
        cell: ({ row: { original: officer } }) => (
          <Figure
            value={String(officer.findings.open)}
            hint={[
              officer.findings.duplicateCitizens
                ? t('findingsDuplicates', { count: officer.findings.duplicateCitizens })
                : null,
              officer.findings.landlordPhoneCopies
                ? t('findingsPhones', { count: officer.findings.landlordPhoneCopies })
                : null,
              officer.findings.nearDuplicateBuildings
                ? t('findingsBuildings', { count: officer.findings.nearDuplicateBuildings })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            warn={officer.findings.open > 0}
          />
        ),
      },
      {
        id: 'flagged',
        accessorFn: (officer) => officer.flaggedRecords,
        header: t('columns.flagged'),
        meta: { align: 'end', label: t('columns.flagged') },
        cell: ({ row: { original: officer } }) => (
          <Figure
            value={String(officer.flaggedRecords)}
            hint={officer.filed > 0 ? `${Math.round((officer.flaggedRecords / officer.filed) * 100)}%` : undefined}
          />
        ),
      },
      {
        id: 'buildings',
        accessorFn: (officer) => officer.buildingsCreated,
        header: t('columns.buildings'),
        meta: { align: 'end', label: t('columns.buildings') },
        cell: ({ row: { original: officer } }) => (
          <Figure
            value={String(officer.buildingsCreated)}
            hint={[
              officer.buildingsWithoutPin > 0 ? t('buildingsWithoutPin', { count: officer.buildingsWithoutPin }) : null,
              officer.acknowledgedDuplicateBuildings.count > 0
                ? officer.acknowledgedDuplicateBuildings.nearestMetres != null
                  ? t('buildingsBesideNearest', {
                      count: officer.acknowledgedDuplicateBuildings.count,
                      metres: officer.acknowledgedDuplicateBuildings.nearestMetres,
                    })
                  : t('buildingsBeside', { count: officer.acknowledgedDuplicateBuildings.count })
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          />
        ),
      },
    ],
    [t, labels],
  );

  // Nothing to keep on screen yet: the error alone. With rows, a failed re-read keeps them (the query cache does).
  if (query.error && !query.data) {
    return <ErrorState description={query.error} offline={query.offline} onRetry={query.refetch} />;
  }

  return (
    <DataTable
      columns={columns}
      data={query.data?.officers ?? []}
      labels={tableLabels}
      getRowId={(officer) => officer.id}
      loading={query.loading}
      // One officer's own row has nothing to search, sort or page through.
      searchable={!single}
      sortable={!single}
      paginated={!single}
      emptyIcon={<UsersRound className="size-8 text-muted-foreground" aria-hidden />}
    />
  );
}

/** A figure and, under it, the short line that qualifies it. */
function Figure({ value, hint, warn = false }: { value: string; hint?: string; warn?: boolean }) {
  return (
    <div className="space-y-0.5">
      <p className={cn('font-semibold tabular-nums', warn ? 'text-warning' : 'text-foreground')}>{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
