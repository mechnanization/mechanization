'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { ClipboardList, Filter, Plus, TrendingUp, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  ApiRequestError,
  deleteCase,
  getCaseRegisterSummary,
  getCases,
  getZones,
  logApiError,
  updateCase,
} from '@/lib/api-client';
import type { CaseSummary } from '@/lib/api-client';
import { readView } from '@/lib/read-view';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { useTableLabels } from '@/lib/use-table-labels';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { FilterInput, FilterSelect } from '@/components/ui/filter-controls';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';
import { BuildingUnitMatrixDrawer } from '@/components/admin/building-unit-matrix-drawer';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { CASE_FILTERS, CASE_TABS, TYPED_FILTER_DELAY_MS, queueCounts } from '@/components/admin/cases/case-queues';
import { nextStatus } from '@/components/admin/cases/case-status';
import { useCaseColumns } from '@/components/admin/cases/use-case-columns';
import { useCaseLinking } from '@/components/admin/cases/use-case-linking';
import { CaseLinkDialog, CaseUnlinkDialog } from '@/components/admin/cases/case-link-dialogs';
import { CaseQueueTabs } from '@/components/admin/cases/case-queue-tabs';
import { CASE_WRITE_ROLES, hasRole } from '@/lib/staff-roles';
import { navLabel } from '@/components/admin/nav';
import { useFeatureShown } from '@/lib/tenant-features';

/**
 * حالات — field visits that could not become a citizen registration.
 *
 * Nobody home, the gate was locked, access was refused: this is where whatever
 * staff could observe about the property gets kept instead of lost before the
 * next visit. Not a citizen record on its own, but `resolvedCitizenId` bridges
 * to one once someone does register the resident — see `LinkCaseCitizenDialog`
 * and the "Register Citizen" action in `useCaseColumns`, which are the two ways
 * that link gets made.
 *
 * Logging and editing happen on their own pages (`cases/new`, `cases/[id]/edit`)
 * rather than in a dialog here — see `CaseEditor` for why.
 */
export default function CasesPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const toast = useToast();
  const t = useTranslations('cases.page');
  const tLinking = useTranslations('cases.linking');
  const tCommon = useTranslations('common');

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || null;

  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** One status change or delete at a time, whatever `busyId` has caught up with (STA-4). */
  const writing = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<CaseSummary | null>(null);

  // ── Tabs and census filters (P3-T7) ────────────────────────────────
  const [filters, setFilters] = useUrlState(CASE_FILTERS);
  const { tab, zone: zoneId } = filters;
  /*
    Every filter narrows the rows, and a narrower list starts again from its
    first page — `{ clear: ['page'] }` on each write. The table used to get that
    for free from TanStack resetting on new data; with the page owned by the URL
    that reset is off, so a reload of `?page=3` stays on page three.
  */
  const narrow = useCallback(
    (patch: Parameters<typeof setFilters>[0]) => setFilters(patch, { clear: ['page'] }),
    [setFilters],
  );
  const setTab = (id: string) => narrow({ tab: id as (typeof CASE_TABS)[number]['id'] });
  const setZoneId = (id: string) => narrow({ zone: id });
  /*
    The two typed boxes filter on every keystroke from local state, as they
    always have; the URL catches up once typing pauses. An input bound to
    `useSearchParams` directly can lag a write behind and drop a character
    typed quickly.
  */
  const [parcelNumber, setParcelDraft] = useState(filters.parcel);
  const [buildingCode, setBuildingDraft] = useState(filters.building);
  useEffect(() => {
    const timer = window.setTimeout(
      () => setFilters({ parcel: parcelNumber, building: buildingCode }),
      TYPED_FILTER_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [parcelNumber, buildingCode, setFilters]);
  const setParcelNumber = (value: string) => {
    setParcelDraft(value);
    narrow({});
  };
  const setBuildingCode = (value: string) => {
    setBuildingDraft(value);
    narrow({});
  };
  /**
   * When the case was opened — «ماذا ورد هذا الأسبوع».
   *
   * `createdAt`, not `scheduledRevisitAt`: a revisit date is set on only some
   * types, so it would silently drop every other row from a range that asked
   * an innocent question. `YYYY-MM-DD`, both ends inclusive.
   */
  const { from: openedFrom, to: openedTo } = filters;
  const setOpenedFrom = (value: string) => narrow({ from: value });
  const setOpenedTo = (value: string) => narrow({ to: value });
  /** Which building's matrix is open from a case row, if any (`?matrix=&matrixUnit=`). */
  const matrix = filters.matrix
    ? { buildingId: filters.matrix, unitId: filters.matrixUnit || null }
    : null;
  const setMatrix = useCallback(
    (next: { buildingId: string; unitId: string | null } | null) =>
      setFilters({ matrix: next?.buildingId ?? '', matrixUnit: next?.unitId ?? '' }),
    [setFilters],
  );

  /** The table's page in the URL; its search in tab storage, never the URL. */
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 10 });
  const [search, setSearch] = useTabSearch(tenant, 'cases');

  // An allow-list (`CASE_WRITE_ROLES`, as `CasesController` writes): an undefined role on first paint writes nothing.
  const canWrite = hasRole(CASE_WRITE_ROLES, role);
  const canDelete = role === 'SUPER_ADMIN';

  /*
    One page, narrowed on the server (PAG-03). The queue is its group of types;
    the typed parcel and building boxes are read from the URL, which catches up
    once typing pauses, so a keystroke is not a request; the search is the one
    `SearchField` committed. The day range is local midnight to local end of
    day, so «من ١٥ إلى ١٥» holds everything logged on the 15th as the officer who
    logged it would count it.
  */
  const queueTypes = CASE_TABS.find((entry) => entry.id === tab)?.types ?? null;
  const committedSearch = search.trim();
  const query = useStaffQuery({
    queryKey: [
      'cases',
      tenant,
      'page',
      queueTypes?.join(',') ?? '',
      zoneId,
      filters.parcel.trim(),
      filters.building.trim(),
      openedFrom,
      openedTo,
      committedSearch,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: (accessToken, signal) =>
      getCases(
        tenant,
        accessToken,
        {
          caseTypes: queueTypes ?? undefined,
          zoneId: zoneId || undefined,
          propertyNumber: filters.parcel.trim() || undefined,
          buildingCode: filters.building.trim() || undefined,
          search: committedSearch || undefined,
          from: openedFrom ? new Date(`${openedFrom}T00:00:00`).toISOString() : undefined,
          to: openedTo ? new Date(`${openedTo}T23:59:59.999`).toISOString() : undefined,
          limit: pagination.pageSize,
          offset: pagination.pageIndex * pagination.pageSize,
        },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
    keepPrevious: true,
  });

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  /** A failed re-read keeps the rows on screen and says so; the error takes the table only while nothing has loaded (STA-1). */
  const view = readView(query.data, query.error);
  /** How many cases the queue and the filters match, every page of them. */
  const matching = query.data?.total ?? 0;
  const pageCount = Math.max(Math.ceil(matching / pagination.pageSize), 1);
  const error = actionError;

  /*
    A page the list no longer reaches — `?page=9` reloaded after a filter or a
    delete shrank it — moves to the last page that exists, rather than an empty
    table under «9 / 3». Only on a settled answer: `keepPrevious` holds the last
    one while the next loads.
  */
  useEffect(() => {
    if (!query.data || query.fetching) return;
    if (pagination.pageIndex > 0 && pagination.pageIndex >= pageCount) {
      setPagination((previous) => ({ ...previous, pageIndex: pageCount - 1 }));
    }
  }, [query.data, query.fetching, pagination.pageIndex, pageCount, setPagination]);

  /*
    The register's own figures (PAG-03): the queue counts and the conversion
    line are statements about every case, so they come from the server whatever
    page or filter the table is on. Recomputed per tab they would silently
    change what they claim while the sentence around them stayed the same.
  */
  const summaryQuery = useStaffQuery({
    queryKey: ['cases', tenant, 'summary'],
    queryFn: (accessToken, signal) => getCaseRegisterSummary(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });
  const summary = summaryQuery.data;

  /** The sectors the filter offers, shared with the buildings page's read. */
  // D3-201: the sectors are Cadastre's; without it the sector filter is not drawn and the list is not asked for.
  const cadastreShown = useFeatureShown('cadastre');
  const zonesQuery = useStaffQuery({
    queryKey: ['zones', tenant],
    queryFn: (accessToken) => getZones(tenant, accessToken),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
    reference: true,
    enabled: cadastreShown,
  });
  const zones = useMemo(() => zonesQuery.data?.zones ?? [], [zonesQuery.data]);

  /** How many cases each queue holds, so an empty queue is visible before it is opened. */
  const tabCounts = useMemo(() => queueCounts(summary), [summary]);

  const activeFilters = [zoneId, parcelNumber, buildingCode, openedFrom, openedTo].filter(Boolean).length;
  /** The table shows less than the register: a queue, a filter or a search narrows it. */
  const narrowed = queueTypes !== null || activeFilters > 0 || committedSearch !== '';

  /**
   * The number this whole bridge exists to answer. Of every case ever
   * resolved — not just the ones logged today — how many actually turned
   * into a registered citizen versus closing some other way (confirmed
   * vacant, refused, duplicate).
   */
  const conversion = { resolvedCount: summary?.resolved ?? 0, linkedCount: summary?.resolvedLinked ?? 0 };

  const queryClient = useQueryClient();
  const load = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['cases', tenant] }),
    [queryClient, tenant],
  );

  const linkage = useCaseLinking({ tenant, token, locale, load });
  const { openLink } = linkage;

  /**
   * One tap moves a case one step: `OPEN → SCHEDULED → RESOLVED`, and back to
   * `OPEN` from the end.
   *
   * The middle state is the one worth having. «زيارة مجدولة» says somebody has
   * agreed to a time, which is different from both "still to do" and "done",
   * and it is the difference between a dispatch list that can be planned and
   * one that can only be counted.
   */
  const advanceStatus = useCallback(
    async (item: CaseSummary) => {
      if (!token || writing.current) return;
      writing.current = true;
      const next = nextStatus(item.status);
      setBusyId(item.id);
      try {
        await updateCase(tenant, token, item.id, { status: next });
        await load();
        toast.success(
          next === 'RESOLVED' ? t('markedResolved') : next === 'SCHEDULED' ? t('markedScheduled') : t('reopened'),
        );
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : t('updateFailed');
        setActionError(message);
        toast.error(t('updateFailedTitle'), {
          description: message,
        });
      } finally {
        writing.current = false;
        setBusyId(null);
      }
    },
    [tenant, token, load, toast, t],
  );

  const removeCase = useCallback(
    async (item: CaseSummary) => {
      if (!token) throw new Error(t('sessionEnded'));
      if (writing.current) throw new Error(tLinking('stillSaving'));
      writing.current = true;
      setBusyId(item.id);
      try {
        await deleteCase(tenant, token, item.id);
        await load();
        toast.success(t('deleted'));
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : t('deleteFailed');
        setActionError(message);
        throw new Error(message);
      } finally {
        writing.current = false;
        setBusyId(null);
      }
    },
    [tenant, token, load, toast, t, tLinking],
  );

  const clearFilters = () => {
    setZoneId('');
    setParcelNumber('');
    setBuildingCode('');
    setOpenedFrom('');
    setOpenedTo('');
  };

  const columns = useCaseColumns({
    locale,
    base,
    busyId,
    canWrite,
    canDelete,
    advanceStatus,
    openLink,
    setMatrix,
    setPendingDelete,
  });

  /*
    The cases table's own copy — what it searches and what it is empty of — over
    the shared table strings. The column picker is asked
    for (`columnsMenu`): this table keeps its choice of columns.
  */
  // Templates, read raw: `DataTable` fills `{term}` and `{count}` itself.
  const tableLabels = useTableLabels(
    {
      searchAriaLabel: t('table.searchAriaLabel'),
      searchPlaceholder: t('table.searchPlaceholder'),
      searchApplied: t.raw('table.searchApplied') as string,
      empty: t('table.empty'),
      emptySearch: t('table.emptySearch'),
      loadError: t('table.loadError'),
      totalRows: t.raw('table.totalRows') as string,
    },
    { columnsMenu: true },
  );

  if (!token) return null;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={ClipboardList}
        title={navLabel('cases', locale)}
        actions={
          canWrite ? (
            <Button onClick={() => router.push(`${base}/cases/new`)}>
              <Plus className="size-4" aria-hidden />
              {t('open')}
            </Button>
          ) : null
        }
      />

      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}

      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}

      {/*
        One frame for the work: what the list is, how much of it turned into a
        registration, the queues, the filters and the rows — the order a
        dispatcher reads it in. The queues and the filters used to float above
        the card as a strip of chips and a row of bare inputs, each drawn its own
        way; now they sit in the frame they act on.
      */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col gap-2 space-y-0 border-b px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <ClipboardList className="size-5 text-primary" aria-hidden />
            {t('logged')}
            {/* Matching / all, so a narrowed list never reads as the whole register. */}
            {query.data ? (
              <span className="text-sm font-normal tabular-nums text-muted-foreground">
                {narrowed && summary
                  ? t('shownOf', { shown: matching, total: summary.total })
                  : `(${summary?.total ?? matching})`}
              </span>
            ) : null}
          </CardTitle>
          {/*
            How many resolved cases ended in a registration — context for the
            work, stated as one figure and its sentence, not a banner.
          */}
          {conversion.resolvedCount > 0 ? (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <TrendingUp className="size-4 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {t('conversionFigure', {
                    percent: Math.round((conversion.linkedCount / conversion.resolvedCount) * 100),
                  })}
                </span>{' '}
                {t('conversionText', { linked: conversion.linkedCount, resolved: conversion.resolvedCount })}
              </span>
            </p>
          ) : null}
        </CardHeader>

        <CaseQueueTabs locale={locale} tab={tab} counts={tabCounts} onSelect={setTab}>

        <CardContent className="p-0">
          {/* One frame: the card's (BAN-4). */}
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={items}
            labels={tableLabels}
            columnStorageKey="cases"
            getRowId={(row) => row.id}
            loading={query.loading}
            error={view.state === 'failed' ? view.error : null}
            onRetry={query.refetch}
            // One page from the server, narrowed there (PAG-03).
            manualPagination
            manualFiltering
            sortable={false}
            pageCount={pageCount}
            totalRowCount={matching}
            searchValue={search}
            onSearchChange={setSearch}
            pagination={pagination}
            onPaginationChange={setPagination}
            activeFiltersCount={activeFilters}
            onClearFilters={clearFilters}
            filterBar={
              // Sector, parcel and building — the three ways a dispatch list is cut — and the day it was opened.
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:flex md:flex-wrap md:items-center">
                <span className="hidden items-center gap-1.5 pe-1 text-xs font-medium text-muted-foreground xl:flex">
                  <Filter className="size-3.5" aria-hidden />
                  {t('filter')}
                </span>
                {cadastreShown ? (
                  <FilterSelect
                    label={t('sector')}
                    value={zoneId}
                    onChange={setZoneId}
                    options={zones.map((zone) => ({ value: zone.id, label: zone.name }))}
                    allLabel={t('allSectors')}
                  />
                ) : null}
                <FilterInput
                  label={t('parcelFilter')}
                  value={parcelNumber}
                  onChange={setParcelNumber}
                  placeholder={t('parcelPlaceholder')}
                  clearLabel={t('parcelClear')}
                  inputMode="numeric"
                  dir="ltr"
                />
                <FilterInput
                  label={t('buildingFilter')}
                  value={buildingCode}
                  onChange={setBuildingCode}
                  placeholder={t('buildingPlaceholder')}
                  clearLabel={t('buildingClear')}
                  dir="ltr"
                  className="sm:w-36"
                />
                {/* «من» / «إلى» on the day the case was opened. */}
                <div className="flex items-center gap-1.5 sm:col-span-2 md:col-span-1">
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {t('opened')}
                  </span>
                  <DatePicker
                    id="cases-from"
                    value={openedFrom}
                    onChange={setOpenedFrom}
                    max={openedTo || undefined}
                    placeholder={t('from')}
                    locale={locale === 'en' ? 'en' : 'ar'}
                  />
                  <DatePicker
                    id="cases-to"
                    value={openedTo}
                    onChange={setOpenedTo}
                    placeholder={t('to')}
                    locale={locale === 'en' ? 'en' : 'ar'}
                  />
                </div>
                {activeFilters > 0 ? (
                  <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 gap-1.5 text-xs md:ms-auto">
                    <X className="size-3.5" aria-hidden />
                    {t('clearFilters', { count: activeFilters })}
                  </Button>
                ) : null}
              </div>
            }
          />
        </CardContent>
        </CaseQueueTabs>
      </Card>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={t('deleteTitle')}
        description={t('deleteBody')}
        confirmLabel={tCommon('delete')}
        cancelLabel={tCommon('cancel')}
        busyLabel={t('working')}
        onConfirm={async () => {
          if (pendingDelete) await removeCase(pendingDelete);
        }}
      />

      <CaseUnlinkDialog linkage={linkage} locale={locale} onOpenUnit={setMatrix} />

      {token ? (
        <BuildingUnitMatrixDrawer
          open={matrix !== null}
          onClose={() => setMatrix(null)}
          tenant={tenant}
          token={token}
          buildingId={matrix?.buildingId ?? null}
          // Opened from a case on a flat: the drawer opens on that flat.
          focusUnitId={matrix?.unitId ?? null}
          canWrite={canWrite}
          // A visit or an occupancy logged from here can auto-resolve the very
          // case the drawer was opened from, so the list is re-read on close.
          onChanged={() => void load()}
          registerHref={(buildingId, unitId, residence) =>
            `${base}/citizens/new?buildingId=${encodeURIComponent(buildingId)}&unitId=${encodeURIComponent(unitId)}&residence=${residence}`
          }
          citizenHref={(citizenId) => `${base}/citizens/${citizenId}`}
          locale={locale}
        />
      ) : null}

      {token ? <CaseLinkDialog linkage={linkage} tenant={tenant} token={token} locale={locale} /> : null}
    </div>
  );
}
