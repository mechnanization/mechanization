'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  ClipboardCheck,
  DoorOpen,
  Download,
  Loader2,
  MapPinOff,
  Plus,
  Shapes,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  BUILDING_LIFECYCLE,
  DAMAGE_LEVEL,
  STRUCTURE_TYPE,
  SURVEY_STATUS,
} from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  deleteBuilding,
  getBuildingFilterOptions,
  getBuildings,
  getZones,
  logApiError,
  type BuildingLedgerRow,
  type ZoneSummary,
} from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { param, useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';
import { readView } from '@/lib/read-view';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { useToast } from '@/components/ui/toast';
import { BuildingQueueNotice } from '@/components/admin/building-queue-notice';
import { BuildingFilterBar } from '@/components/admin/buildings/building-filter-bar';
import { useBuildingColumns } from '@/components/admin/buildings/use-building-columns';
import { useCensusExport, type CensusFilter } from '@/components/admin/buildings/use-census-export';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { CENSUS_WRITE_ROLES, hasRole } from '@/lib/staff-roles';
import { useBuildingTypes } from '@/lib/building-types';
import { navLabel } from '@/components/admin/nav';
import { useFeatureShown } from '@/lib/tenant-features';

/**
 * سجل المباني — the census ledger.
 *
 * The register of citizens answers "who is on file". This answers the question
 * the register cannot: **what is standing, and how much of it has anyone
 * actually been inside.** Every row exists because a structure exists (D1), not
 * because somebody filed a card about it, so an unsurveyed block is a row here
 * with a number on it rather than an absence nobody can count.
 *
 * The figures above the ledger are the dispatch decision in five numbers, and
 * they are computed by the server over the whole filtered set rather than over
 * the page on screen — a figure that quietly described the first hundred rows
 * would read as a statement about the municipality and be one about the
 * pagination.
 *
 * The filters compose because the questions compose: "unsurveyed flats in the
 * eastern sector" and "unsafe buildings on parcel 1042" are the same query with
 * different clauses, and every one of them is optional.
 *
 * PAGE-09 (cleanup sprint, 2026-12-01): its words in `buildingsLedger` (57 inline pairs, three of them read
 * failures in Arabic only), the columns, the filter bar and the export in `components/admin/buildings/`; a failed
 * re-read keeps the rows and the figures with a notice (`readView`), where it used to swap them for an error.
 */

const PAGE_SIZE = 25;

/**
 * The ledger's filters, in the query string so a reload, the back button from
 * a building's matrix and a link passed to a colleague all land on the same
 * slice. Every value is a sector id, an enum or a parcel number — nothing that
 * names a person. The free-text search is not here: it can hold a name, so it
 * lives in tab storage (`useTabSearch`).
 *
 * The four enum lists are the type system's, used only to reject a stale or
 * hand-edited value; what the selects *offer* is still read off the census
 * (`getBuildingFilterOptions`).
 */
const FILTERS = {
  zone: param.id(),
  parcel: param.string(),
  structure: param.oneOf(STRUCTURE_TYPE, ''),
  /** «نوع المبنى» (0106). */
  type: param.id(),
  lifecycle: param.oneOf(BUILDING_LIFECYCLE, ''),
  survey: param.oneOf(SURVEY_STATUS, ''),
  damage: param.oneOf(DAMAGE_LEVEL, ''),
  noEntrance: param.flag(),
};

export default function BuildingsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const toast = useToast();
  const queryClient = useQueryClient();
  const t = useTranslations('buildingsLedger');
  const tTypes = useTranslations('buildingTypes');

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || null;

  // «أنواع المباني» (0106): every type, so a building whose type was switched off is still named.
  const typesQuery = useBuildingTypes(tenant, base, token, { includeInactive: true, errorMessage: tTypes('loadError') });
  const types = useMemo(() => typesQuery.data ?? [], [typesQuery.data]);

  // An allow-list (`CENSUS_WRITE_ROLES`): every other role sees the census and does not edit it.
  const canWrite = hasRole(CENSUS_WRITE_ROLES, role);
  const canDelete = role === 'SUPER_ADMIN';

  // ── Filters ───────────────────────────────────────────────────────
  const [search, setSearch] = useTabSearch(tenant, 'buildings');
  const [filters, setFilters] = useUrlState(FILTERS);
  const {
    zone: zoneId,
    parcel: parcelNumber,
    structure: structureType,
    type: buildingTypeId,
    lifecycle: lifecycleStatus,
    survey: surveyStatus,
    damage: damageLevel,
    /*
      «بلا مدخل مُثبت», as a filter rather than a select.

      Only one direction of it is worth offering. "Structures that *do* have a
      pin" is not a question anybody asks; "the ones that do not" is a
      morning's dispatch list, so this is one toggle, «بلا مدخل», in the filter bar.
    */
    noEntrance: withoutEntrance,
  } = filters;
  /** What is typed in the parcel box; `parcelNumber` (the URL) is what was committed. */
  const [parcelInput, setParcelInput] = useState(parcelNumber);
  const [pagination, setPagination] = useUrlPagination({ defaultSize: PAGE_SIZE });

  const activeFilters = [
    zoneId,
    parcelInput,
    structureType,
    buildingTypeId,
    lifecycleStatus,
    surveyStatus,
    damageLevel,
    search,
    withoutEntrance,
  ].filter(Boolean).length;

  /**
   * Any filter change is a different question, so it starts at page one —
   * `?page=` is dropped in the same write as the new filter.
   *
   * Without this, narrowing a 300-row census to four unsafe buildings while on
   * page five shows an empty table and a pager that says there is nothing —
   * which reads as "no results" rather than "you are past the end". The search
   * box needs no call here: `DataTable` resets the page itself on a search.
   */
  const setFilter = useCallback(
    (patch: Parameters<typeof setFilters>[0]) => setFilters(patch, { clear: ['page'] }),
    [setFilters],
  );

  /**
   * The parcel box is debounced; every other filter is not.
   *
   * A select fires once per decision, so it queries once. A text field fires
   * per keystroke, and «1042» typed at speed is four queries of which three are
   * about parcels 1, 10 and 104 — each a real answer to a question nobody
   * asked, and on a field connection each one delays the one that matters.
   * So only the settled value reaches the URL — one write, not one per digit.
   */
  useEffect(() => {
    const next = parcelInput.trim();
    if (next === parcelNumber) return;
    const timer = setTimeout(() => setFilter({ parcel: next }), 350);
    return () => clearTimeout(timer);
  }, [parcelInput, parcelNumber, setFilter]);

  const clearFilters = () => {
    setSearch('');
    setParcelInput('');
    setFilter({
      zone: '',
      parcel: '',
      structure: '',
      survey: '',
      damage: '',
      noEntrance: false,
      // `lifecycle` is deliberately absent here, as it was before — clearing
      // it is not part of what «مسح الفلاتر» has ever meant on this page. Left
      // alone rather than quietly changed alongside a new filter.
    });
  };

  // ── Data ──────────────────────────────────────────────────────────
  /*
    The sectors, read once.

    A municipality's قطاعات are set up when it is onboarded and changed a
    handful of times after that; the default read policy re-asked for them on
    every visit to this page and again on every window focus, to be told the
    same four names. `reference` holds the answer for the session — and holds
    it across screens, so خريطة البلدية and سجل الحالات, which ask for the same
    key, get it for free.
  */
  // D3-201: the sectors are Cadastre's; without it the sector filter is not drawn and the list is not asked for.
  const cadastreShown = useFeatureShown('cadastre');
  const zonesQuery = useStaffQuery({
    queryKey: ['zones', tenant],
    queryFn: (accessToken) => getZones(tenant, accessToken),
    tenant,
    base,
    token,
    errorMessage: t('zonesLoadFailed'),
    reference: true,
    enabled: cadastreShown,
  });
  const zones: ZoneSummary[] = useMemo(() => zonesQuery.data?.zones ?? [], [zonesQuery.data]);

  /**
   * What the four selects below may offer — read off the census, not off the
   * enum.
   *
   * The lists used to be `STRUCTURE_TYPE`, `BUILDING_LIFECYCLE`,
   * `SURVEY_STATUS` and `DAMAGE_LEVEL` — the *type* system's answer to "what
   * is possible", which is not the register's answer to "what is here". A
   * municipality with no collapsed buildings was offered «انهيار كامل» all the
   * same, and choosing it emptied the ledger. Every option here is now one the
   * census can answer.
   *
   * Keyed under `['buildings', tenant, …]` on purpose: `reload` below already
   * invalidates that prefix after a write, so filing the first مبنى تجاري or
   * deleting the last one brings the list back into step without this screen
   * having to remember a second key.
   */
  const filterOptionsQuery = useStaffQuery({
    queryKey: ['buildings', tenant, 'filter-options'],
    queryFn: (accessToken, signal) => getBuildingFilterOptions(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: t('filtersLoadFailed'),
    reference: true,
  });

  /** What the ledger, the figures and the export are all asked for: the filters, never the page. */
  const censusFilter = useMemo<CensusFilter>(
    () => ({
      search: search || undefined,
      zoneId: zoneId || undefined,
      parcelNumber: parcelNumber || undefined,
      structureType: structureType || undefined,
      buildingTypeId: buildingTypeId || undefined,
      lifecycleStatus: lifecycleStatus || undefined,
      surveyStatus: surveyStatus || undefined,
      damageLevel: damageLevel || undefined,
      // `false` is the whole point of the filter, so it cannot be `||`-ed
      // away like the string selects above.
      hasEntrance: withoutEntrance ? false : undefined,
    }),
    [search, zoneId, parcelNumber, structureType, buildingTypeId, lifecycleStatus, surveyStatus, damageLevel, withoutEntrance],
  );

  const query = useStaffQuery({
    queryKey: [
      'buildings',
      tenant,
      search,
      zoneId,
      parcelNumber,
      structureType,
      buildingTypeId,
      lifecycleStatus,
      surveyStatus,
      damageLevel,
      withoutEntrance,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: (accessToken, signal) =>
      getBuildings(
        tenant,
        accessToken,
        { ...censusFilter, limit: pagination.pageSize, offset: pagination.pageIndex * pagination.pageSize },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
    keepPrevious: true,
  });
  /*
    A failed first read is the table's: it has nothing to show and needs the retry. A failed *re*-read keeps the
    rows and the figures, with a notice above them.
  */
  const ledger = readView(query.data, query.error);

  const rows = useMemo(() => query.data?.buildings ?? [], [query.data]);
  const summary = query.data?.summary;
  /** One strip figure: drawn from the summary once it is in, a bar until then. */
  const figure = (draw: (s: NonNullable<typeof summary>) => string) =>
    summary ? draw(summary) : <Skeleton className="h-5 w-16" />;
  const total = query.data?.total ?? 0;

  const reload = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['buildings', tenant] }),
    [queryClient, tenant],
  );

  const [pendingDelete, setPendingDelete] = useState<BuildingLedgerRow | null>(null);
  const { exporting, exportCsv } = useCensusExport({ tenant, token, locale, types, filter: censusFilter });

  const removeBuilding = useCallback(
    async (row: BuildingLedgerRow) => {
      if (!token) throw new Error(t('sessionEnded'));
      try {
        await deleteBuilding(tenant, token, row.id);
        await reload();
        toast.success(t('deleted'));
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : t('deleteFailed');
        toast.error(t('deleteFailedTitle'), { description: message });
        throw new Error(message);
      }
    },
    [tenant, token, reload, toast, t],
  );

  // ── Columns ───────────────────────────────────────────────────────
  const openMatrix = useCallback((row: BuildingLedgerRow) => router.push(`${base}/buildings/${row.id}/matrix`), [router, base]);
  const editBuilding = useCallback((row: BuildingLedgerRow) => router.push(`${base}/buildings/${row.id}/edit`), [router, base]);
  const columns = useBuildingColumns({
    locale,
    types,
    canWrite,
    canDelete,
    onOpenMatrix: openMatrix,
    onEdit: editBuilding,
    onDelete: setPendingDelete,
  });

  /*
    The shared table strings, with what this ledger says that no other table
    does. The column picker is asked for
    (`columnsMenu`): this ledger keeps its choice of columns.
    `searchApplied` and `totalRows` are templates the table fills in itself, read raw.
  */
  const tableLabels = useTableLabels(
    {
      searchAriaLabel: t('table.searchAriaLabel'),
      searchPlaceholder: t('table.searchPlaceholder'),
      searchApplied: t.raw('table.searchApplied') as string,
      empty: t('table.empty'),
      emptySearch: t('table.emptySearch'),
      loadError: t('table.loadError'),
      totalRows: t.raw('table.totalRows') as string,
      filters: t('table.filters'),
      clearFilters: t('table.clearFilters'),
    },
    { columnsMenu: true },
  );

  if (!token) return null;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={Building2}
        title={navLabel('buildings', locale)}
        actions={
          <>
            <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting || total === 0}>
              {exporting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
              {t('exportCsv')}
            </Button>
            <Button variant="outline" onClick={() => router.push(`${base}/buildings/types`)}>
              <Shapes className="size-4" aria-hidden />
              {tTypes('title')}
            </Button>
            {canWrite ? (
              <Button onClick={() => router.push(`${base}/buildings/new`)}>
                <Plus className="size-4" aria-hidden />
                {t('newBuilding')}
              </Button>
            ) : null}
          </>
        }
      />

      {/*
        Buildings still on this device, and any code that changed on the way in.

        Above the figures because it is about records that are *not* in them
        yet: a provisional code an officer is still quoting is the one thing on
        this screen that can be wrong in a way nothing else would reveal.
      */}
      <BuildingQueueNotice tenant={tenant} canSend={canWrite} />

      {ledger.state === 'ready' && ledger.refreshFailed ? (
        <RefreshFailedAlert message={ledger.refreshFailed} onRetry={query.refetch} />
      ) : null}

      {/*
        ── The dispatch decision, in five numbers ───────────────────
        A strip of zeros while it loads would read as an empty municipality, so
        a figure not in yet is a bar, as on the citizens page, and a read that
        failed draws no strip at all. The tone of each figure is the colour of
        its number (PRIM-20).
      */}
      {summary || query.loading ? (
        <StatStrip>
          <StatItem
            label={t('stats.buildings')}
            value={figure((s) => s.buildings.toLocaleString('en-US'))}
            icon={Building2}
          />
          {/* The count behind the share, which a percentage hides: «12 من 40». */}
          <StatItem
            label={t('stats.unitsSurveyed')}
            value={figure((s) =>
              t('stats.surveyedOf', {
                surveyed: s.unitsSurveyed.toLocaleString('en-US'),
                total: s.unitsTotal.toLocaleString('en-US'),
              }),
            )}
            icon={ClipboardCheck}
            // A tone says something (COL-2): none on a zero, which is neither progress nor a problem.
            className={summary && summary.unitsSurveyed > 0 ? 'text-success' : undefined}
          />
          <StatItem
            label={t('stats.damaged')}
            value={figure((s) => s.damaged.toLocaleString('en-US'))}
            icon={ShieldAlert}
            className={summary && summary.damaged > 0 ? 'text-destructive' : undefined}
          />
          <StatItem
            label={t('stats.unsurveyed')}
            value={figure((s) => s.unitsUnsurveyed.toLocaleString('en-US'))}
            icon={DoorOpen}
            className={summary && summary.unitsUnsurveyed > 0 ? 'text-warning' : undefined}
          />
          <StatItem
            label={t('stats.withoutEntrance')}
            value={figure((s) => s.withoutEntrance.toLocaleString('en-US'))}
            icon={MapPinOff}
          />
        </StatStrip>
      ) : null}

      {/*
        Says why the figures above are smaller than the matrix totals suggest.

        Units in structures nobody can be inside — permitted, going up,
        demolished, never built — are out of these figures, and a coverage
        percentage that improved because somebody marked a block demolished has
        to be explainable on the screen showing it rather than only in the
        audit log.

        Under the strip rather than in a cell: it qualifies «الوحدات الممسوحة»
        and «وحدات غير ممسوحة» equally, and a `StatItem` is a figure and its
        label — a caveat that belongs to two figures is not a subtext of
        either. Shown only when something is actually excluded, so a register
        with nothing out of scope carries no line at all.

        «منشآت غير قائمة» described only DEMOLISHED, and that is not the rule.
        The exclusion is `NOT IN OCCUPIABLE_LIFECYCLE`, which also drops
        PERMITTED, UNDER_CONSTRUCTION, WAR_DAMAGED_UNINHABITED and NOT_REALISED.
        Phrased as the rule rather than the list, so a seventh lifecycle value
        does not make it wrong again.
      */}
      {!query.loading && summary && summary.unitsOutOfScope > 0 ? (
        <p className="-mt-2 text-xs text-muted-foreground">
          {t('outOfScope', { count: summary.unitsOutOfScope.toLocaleString('en-US') })}
        </p>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader className="border-b px-4 py-3.5 sm:px-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <Building2 className="size-5 text-primary" aria-hidden />
              {t('cardTitle')}
            </CardTitle>
            {activeFilters > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground transition-colors hover:text-destructive"
              >
                <X className="size-3.5" aria-hidden />
                {t('clearCount', { count: activeFilters })}
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={rows}
            labels={tableLabels}
            getRowId={(row) => row.id}
            loading={query.loading}
            error={ledger.state === 'failed' ? ledger.error : null}
            onRetry={query.refetch}
            emptyIcon={<Building2 className="h-10 w-10 text-muted-foreground/60" />}
            columnStorageKey="buildings"
            /*
              The whole census can run to thousands of rows, so the page, the
              search and every filter belong to the server. Sorting stays off
              rather than re-ordering the twenty-five rows in hand and calling it
              sorted; the server returns them newest first, so the building an
              officer has just filed is the first one they see.
            */
            manualPagination
            manualFiltering
            sortable={false}
            searchValue={search}
            onSearchChange={setSearch}
            pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
            totalRowCount={total}
            pagination={pagination}
            onPaginationChange={setPagination}
            activeFiltersCount={activeFilters}
            onClearFilters={clearFilters}
            filterBar={
              <BuildingFilterBar
                locale={locale}
                values={{ zoneId, structureType, buildingTypeId, lifecycleStatus, surveyStatus, damageLevel, withoutEntrance, parcelInput }}
                zones={zones}
                sectorShown={cadastreShown}
                filterOptions={filterOptionsQuery.data}
                types={types}
                activeFilters={activeFilters}
                onFilter={setFilter}
                // Toggled off the live URL, not the render's value, which can trail a quick second click by one write.
                onToggleEntrance={() => setFilter((current) => ({ noEntrance: !current.noEntrance }))}
                onParcelInput={setParcelInput}
                onClear={clearFilters}
              />
            }
          />
        </CardContent>
      </Card>

      {/*
        A survey filter narrows to buildings with *at least one* unit in that
        state, not to buildings entirely in it — one unanswered flat is what
        sends an officer back, and it must not hide behind eleven surveyed ones
        (D11). Said here because the alternative reading is the natural one.
      */}
      {surveyStatus ? <p className="text-xs text-muted-foreground">{t('surveyCaption')}</p> : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title={t('deleteDialog.title')}
        description={
          pendingDelete
            ? t.rich('deleteDialog.body', {
                code: pendingDelete.code,
                count: pendingDelete.unitsTotal,
                strong: (chunks) => <span className="font-semibold text-foreground">{chunks}</span>,
              })
            : null
        }
        confirmLabel={t('deleteDialog.confirm')}
        cancelLabel={t('deleteDialog.cancel')}
        busyLabel={t('deleteDialog.busy')}
        onConfirm={async () => {
          if (pendingDelete) await removeBuilding(pendingDelete);
        }}
      />
    </div>
  );
}
