'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { Building2, DoorClosed, Grid3x3 } from 'lucide-react';
import { getLabels, seesAllStaffWork, type VacancyToConfirmRow } from '@mechanization/shared-schemas';
import { getVacanciesToConfirm } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useStaffSession } from '@/lib/use-staff-session';
import { useTableLabels } from '@/lib/use-table-labels';
import { useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CellTag } from '@/components/ui/cell-tag';
import { DataTable } from '@/components/ui/data-table';
import { Alert } from '@/components/ui/alert';
import { ActionTooltip } from '@/components/ui/tooltip';
import { WORKLIST_OWNER_PARAM, WorklistOwnerFilter } from '@/components/admin/worklist-owner-filter';
import { VACANCIES_OWNER_KEY, VACANCIES_PAGE_KEY, VACANCIES_SIZE_KEY } from '@/lib/worklist-tabs';

/** Whose work, in the URL, under this tab's own name (as «بانتظار إعادة الكشف» keeps its own). */
const URL_STATE = { [VACANCIES_OWNER_KEY]: WORKLIST_OWNER_PARAM };

/**
 * «شغور بحاجة إلى تأكيد» (BF-2A, decision D8 of 2026-12-01) — the flats that
 * read «شاغرة» or «قيد الإنجاز» with nobody living in them and no «تأكيد الشغور»
 * observed this calendar year. Their occupancy fee is held until one is made: a
 * confirmation counts for its own year and lapses on 31 December, so on 1
 * January every flat confirmed last year joins the list, lapsed ones first.
 *
 * The server's `vacanciesToConfirm`, the SQL twin of the billing rule
 * (`unprovenVacancy`), so the flats held on a bill and the flats listed here are
 * the same. A row opens the building's units on the flat, where «تأكيد الشغور»
 * (or «تجديد تأكيد الشغور») is recorded; the flat leaves the list with it.
 *
 * A field inspector's report (D-5, D8c) is listed too, whatever its year: it
 * is not a confirmation, so it waits here for SUPER_ADMIN, ADMINISTRATIVE_OFFICER
 * or COLLECTOR. Its row says so, with the day it was reported and by whom, so
 * the office can see what is waiting for it; the inspector sees their own.
 *
 * The third tab of «قوائم العمل الميداني» (`?tab=vacancies`).
 */
export function VacanciesWorklist({
  tenant,
  locale,
  adminPath,
}: {
  tenant: string;
  locale: string;
  adminPath: string;
}) {
  const t = useTranslations('vacanciesToConfirm');
  const base = `/${tenant}/${locale}/${adminPath}`;
  const labels = getLabels(locale);
  const { token, user } = useStaffSession(tenant, base);
  const seesAll = user ? seesAllStaffWork(user.role) : true;

  const [pagination, setPagination] = useUrlPagination({
    defaultSize: 25,
    pageKey: VACANCIES_PAGE_KEY,
    sizeKey: VACANCIES_SIZE_KEY,
  });
  const [search, setSearch] = useTabSearch(tenant, 'buildings-vacancies');
  const [{ [VACANCIES_OWNER_KEY]: owner }, setUrl] = useUrlState(URL_STATE);
  const narrow = (next: string) => {
    setUrl({ [VACANCIES_OWNER_KEY]: next });
    setPagination((current) => ({ ...current, pageIndex: 0 }));
  };

  const query = useStaffQuery({
    queryKey: ['buildings', tenant, 'vacancies-to-confirm', search, owner, pagination.pageIndex, pagination.pageSize],
    queryFn: (accessToken, signal) =>
      getVacanciesToConfirm(
        tenant,
        accessToken,
        {
          search: search || undefined,
          owner: seesAll && owner ? owner : undefined,
          limit: pagination.pageSize,
          offset: pagination.pageIndex * pagination.pageSize,
        },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('loadError'),
    keepPrevious: true,
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const lapsed = query.data?.lapsed ?? 0;
  const awaiting = query.data?.awaiting ?? 0;
  const ownerName = owner ? (items.find((row) => row.officerId === owner)?.officerName ?? null) : null;

  const tableLabels = useTableLabels({
    searchPlaceholder: t('searchPlaceholder'),
    empty: t('empty'),
    emptyHint: seesAll ? t('emptyHintAll') : t('emptyHintMine'),
  });

  const columns = useMemo<ColumnDef<VacancyToConfirmRow>[]>(
    () => [
      {
        id: 'unit',
        header: t('columns.unit'),
        meta: { mobile: 'primary' },
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
              <Building2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <bdi dir="ltr" className="font-mono">{`${row.original.buildingCode} · ${row.original.unitCode}`}</bdi>
            </p>
            <p className="truncate ps-5 text-xs text-muted-foreground" title={row.original.buildingName ?? undefined}>
              {[row.original.buildingName, row.original.parcelNumber ? t('parcel', { number: row.original.parcelNumber }) : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        ),
      },
      {
        id: 'state',
        header: t('columns.state'),
        cell: ({ row }) => <CellTag tone="muted">{labels.unitStatus[row.original.unitStatus]}</CellTag>,
      },
      {
        id: 'lapsed',
        header: t('columns.lapsed'),
        cell: ({ row }) =>
          row.original.awaitingConfirmation && row.original.reportedOn ? (
            <div className="min-w-0 space-y-0.5">
              <CellTag tone="primary" className="whitespace-normal">{t('reportedOn', { date: formatDate(row.original.reportedOn) })}</CellTag>
              {/* The reporter, here even where the «Staff member» column is not: it is who to ask. */}
              {row.original.officerName ? (
                <p className="truncate text-xs text-muted-foreground">{t('reportedBy', { name: row.original.officerName })}</p>
              ) : null}
            </div>
          ) : row.original.lapsedOn ? (
            <CellTag tone="warning">{t('lapsedOn', { date: formatDate(row.original.lapsedOn) })}</CellTag>
          ) : (
            <CellTag tone="muted">{t('never')}</CellTag>
          ),
      },
      ...(seesAll
        ? ([
            {
              id: 'officer',
              header: t('columns.officer'),
              cell: ({ row }) =>
                row.original.officerName && row.original.officerId ? (
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-sm"
                    onClick={() => narrow(row.original.officerId!)}
                    aria-label={t('narrowTo', { name: row.original.officerName })}
                  >
                    {row.original.officerName}
                  </Button>
                ) : (
                  <CellTag tone="muted">—</CellTag>
                ),
            },
          ] satisfies ColumnDef<VacancyToConfirmRow>[])
        : []),
      {
        id: 'actions',
        header: t('columns.actions'),
        meta: { align: 'end', mobile: 'actions' },
        cell: ({ row }) => (
          <div className="flex items-center justify-end">
            <ActionTooltip label={t('openMatrix')}>
              {/* Where «تأكيد الشغور» is recorded: the matrix, on the flat itself. */}
              <Link
                href={`${base}/buildings/${encodeURIComponent(row.original.buildingId)}/matrix?unit=${encodeURIComponent(row.original.unitId)}`}
                aria-label={t('openMatrixFor', { name: row.original.unitCode })}
                className={buttonVariants({ variant: 'outline', size: 'icon-sm' })}
              >
                <Grid3x3 className="size-4" aria-hidden />
              </Link>
            </ActionTooltip>
          </div>
        ),
      },
    ],
    // `narrow` closes over setters that never change identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, base, labels, seesAll],
  );

  return (
    <div className="space-y-6">
      <Alert variant="info">{t('feeNotice')}</Alert>

      {seesAll ? <WorklistOwnerFilter value={owner} onChange={narrow} ownerName={ownerName} /> : null}

      <Card className="overflow-hidden">
        <CardHeader className="border-b px-4 py-3.5 sm:px-6">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base font-semibold">
            <DoorClosed className="size-5 text-warning" aria-hidden />
            {t('waiting')}
            {query.data ? <span className="text-sm font-normal tabular-nums text-muted-foreground">({total})</span> : null}
            {awaiting > 0 ? <CellTag tone="primary">{t('awaitingCount', { count: awaiting })}</CellTag> : null}
            {lapsed > 0 ? <CellTag tone="warning">{t('lapsedCount', { count: lapsed })}</CellTag> : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={items}
            labels={tableLabels}
            getRowId={(row) => row.unitId}
            loading={query.loading}
            error={query.error}
            onRetry={query.refetch}
            emptyIcon={<DoorClosed className="size-10 text-muted-foreground/60" />}
            manualPagination
            manualFiltering
            sortable={false}
            pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
            totalRowCount={total}
            pagination={pagination}
            onPaginationChange={setPagination}
            searchValue={search}
            onSearchChange={setSearch}
          />
        </CardContent>
      </Card>
    </div>
  );
}
