'use client';

import { use, useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ColumnDef } from '@tanstack/react-table';
import {
  Banknote,
  FileQuestion,
  FileSpreadsheet,
  TriangleAlert,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import {
  ApiRequestError,
  getTenantConfig,
  importCitizens,
  listCitizens,
  logApiError,
  setCitizenActive,
} from '@/lib/api-client';
import { CitizenArchiveDialog } from '@/components/admin/citizen-archive-dialog';
import { CITIZEN_EDITOR_ROLES, CITIZEN_RECORD_EDIT_ROLES, REFERENCE_SEND_ROLES, hasRole } from '@/lib/staff-roles';
import { ImportCitizensDialog } from '@/components/admin/import-citizens-dialog';
import { ShellLink } from '@/components/admin/shell-nav';
import { OfflineQueuePanel } from '@/components/admin/offline-queue';
import { PageHeader } from '@/components/ui/page-header';
import type { CitizenListItem } from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { readView } from '@/lib/read-view';
import { useTabSearch, useUrlPagination } from '@/lib/use-url-state';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { Money } from '@/components/ui/money';
import { Skeleton } from '@/components/ui/skeleton';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { useTableLabels } from '@/lib/use-table-labels';
import { getLabels } from '@mechanization/shared-schemas';
import { navLabel } from '@/components/admin/nav';
import { registerColumns } from '@/components/admin/citizens/register-columns';
import { useFeatureShown } from '@/lib/tenant-features';


/**
 * The citizen registry — the municipality's own record of who is registered,
 * what they registered, and what they owe.
 *
 * This screen exists because the public wizard no longer does. A claim is now
 * entered here by a clerk from the papers a citizen brings in, which makes
 * this the place the registry is created and corrected rather than a read-only
 * view of what arrived overnight. The dashboard remains the *review* queue —
 * one row per طلب, ordered by what needs deciding; this is one row per person,
 * ordered by who they are, and it is the only screen that shows a citizen's
 * claims and their money side by side.
 */
/** The register's columns that are the Fees feature's: what is billed, and what is overdue (D3-201). */
const FEE_COLUMNS: ReadonlySet<string> = new Set(['feesTotal', 'overdueTotal']);

export default function CitizensPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || undefined;
  /**
   * The page and the search are request parameters now.
   *
   * The registry endpoint has always taken `limit`/`offset` and returned a
   * `total`; the page ignored all three, fetched the first 200 rows and then
   * paginated *those* in the browser. A municipality with more than 200
   * registered citizens was shown a page counter that described a slice, with
   * no way to reach the rest.
   *
   * Both survive a reload, by different routes. The page is in the URL
   * (`?page=` / `?limit=`), so the back button from a citizen's file returns
   * to the same page. The search is a name, a national ID or a phone number,
   * so it is kept in this tab's storage and never in the URL (`tab-search.ts`).
   */
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 10 });
  /** The committed term — set when the clerk presses Enter, not as they type. */
  const [appliedSearch, setAppliedSearch] = useTabSearch(tenant, 'citizens');
  /** A failed *write*. The read's own failure is the table's, via `useStaffQuery`. */
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** The restore in flight: `busyId` is set asynchronously, so a double press could pass its stale read. */
  const restoring = useRef(false);
  const [importOpen, setImportOpen] = useState(false);
  /** The file being archived — «أرشفة الملف», with a reason and who asked; null when none. */
  const [pendingArchive, setPendingArchive] = useState<CitizenListItem | null>(null);
  const t = useTranslations('citizens');
  const feesShown = useFeatureShown('fees');
  const toast = useToast();
  /*
    Only what this register says that the shared `table` strings do not: what
    it searches by, what it is empty of, and what it counts. The column picker
    is asked for (`columnsMenu`): this register keeps its choice of columns.
  */
  const tableLabels = useTableLabels(
    {
      searchAriaLabel: t('register.table.searchAriaLabel'),
      searchPlaceholder: t('register.table.searchPlaceholder'),
      searchApplied: t.raw('register.table.searchApplied') as string,
      empty: t('register.table.empty'),
      emptyHint: t('register.table.emptyHint'),
      emptySearch: t('register.table.emptySearch'),
      emptySearchHint: t('register.table.emptySearchHint'),
      loadError: t('register.table.loadError'),
      totalRows: t.raw('register.table.totalRows') as string,
    },
    { columnsMenu: true },
  );

  // Archive/restore and import are REGISTER_WRITE_ROLES, the collector
  // included; opening CitizenEditor (edit, or «تسجيل مواطن جديد») is the
  // narrower CITIZEN_EDITOR_ROLES — see its own comment (DRY-12, SEC-13).
  const canWrite = hasRole(CITIZEN_RECORD_EDIT_ROLES, role);
  const canOpenEditor = hasRole(CITIZEN_EDITOR_ROLES, role);
  /** The WhatsApp welcome carries the رقم مرجعي, which «مشاهد فقط» is never given. */
  const canSendReference = hasRole(REFERENCE_SEND_ROLES, role);

  /*
    The municipality's name, prefixed with «بلدية» in the WhatsApp reference-number message. Non-blocking: the
    register renders without it, and the message falls back to the tenant's slug when the read fails.
  */
  const config = useStaffQuery({
    queryKey: ['tenant-config', tenant],
    queryFn: () => getTenantConfig(tenant),
    tenant,
    base,
    token,
    errorMessage: t('register.table.loadError'),
    reference: true,
  });
  const municipalityName = config.data ? config.data.nameAr || config.data.name : config.error ? tenant : '';

  /*
    Every parameter that changes the answer is in the key, and nothing else is.

    That is what makes the read correct as well as cached: React Query cancels
    the outgoing request the moment the key changes, so the two-requests-in-
    flight race this page used to have — a filter change fired one read at the
    old offset and the page reset fired another at zero, and the slower reply
    won — cannot happen. The `useEffect` that reset the page here is gone with
    it; `DataTable` already returns to page one when a search is committed, and
    doing it twice was what opened the race in the first place.
  */
  const query = useStaffQuery({
    queryKey: [
      'citizens',
      tenant,
      appliedSearch,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: (accessToken, signal) =>
      listCitizens(
        tenant,
        accessToken,
        {
          search: appliedSearch || undefined,
          limit: pagination.pageSize,
          offset: pagination.pageIndex * pagination.pageSize,
        },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('register.table.loadError'),
    keepPrevious: true,
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totals = query.data?.totals ?? {
    outstanding: 0,
    overdue: 0,
    inArrears: 0,
    requiringReview: 0,
  };
  /*
    The banner above the page and the state inside the table say different
    things, and used to say the same one twice.

    A failed *read* belongs to the table: it is the table that has no rows to
    show, it is the table that needs the retry button, and a table rendering
    «لا توجد نتائج» after a request failed is telling the reader the register is
    empty when it is only unreachable. A failed *write* has no such home — the
    rows are fine, an action was refused — so that is what the banner is for.
  */
  const error = actionError;

  /**
   * Re-reads the registry after a write.
   *
   * Keyed on the tenant rather than on the exact page, so a deletion made while
   * a search is applied also refreshes the unfiltered list behind it — the two
   * are the same register, and leaving one of them holding the deleted row is
   * how a clerk ends up looking at a citizen who is not there.
   */
  const queryClient = useQueryClient();
  const load = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['citizens', tenant] }),
    [queryClient, tenant],
  );

  /*
    «إعادة من الأرشيف» — one click: bringing a file back takes nothing away, so
    it asks for nothing. Archiving goes through `CitizenArchiveDialog`, which
    asks why and who asked (decision, 2026-10-05): a citizen file is archived,
    never deleted.
  */
  const restore = useCallback(
    async (citizen: CitizenListItem) => {
      if (!token || restoring.current) return;
      restoring.current = true;
      setBusyId(citizen.id);
      try {
        await setCitizenActive(tenant, token, citizen.id, true);
        await load();
        toast.success(t('restored.title'), { description: t('restored.description', { name: citizen.fullName }) });
      } catch (caught) {
        logApiError(caught);
        const message = caught instanceof ApiRequestError ? caught.message : t('restored.failed');
        setActionError(message);
        toast.error(t('restored.failed'), { description: message });
      } finally {
        restoring.current = false;
        setBusyId(null);
      }
    },
    [tenant, token, load, toast, t],
  );

  const labels = getLabels(locale);

  const columns = useMemo<ColumnDef<CitizenListItem>[]>(
    () =>
      registerColumns({
        base,
        labels,
        t,
        busyId,
        canWrite,
        canOpenEditor,
        canSendReference,
        municipalityName,
        restore,
        setPendingArchive,
      })
        // What a municipality without Fees never sees: the fee columns, as the strip's three fee figures (D3-201).
        .filter((column) => feesShown || !FEE_COLUMNS.has(String((column as { accessorKey?: string }).accessorKey ?? column.id ?? ''))),
    [base, busyId, canWrite, canOpenEditor, canSendReference, restore, labels, municipalityName, t, feesShown],
  );

  if (!token) return null;

  /*
    The strip's placeholder until the first read answers — and «—» when it failed: a failed read drew «0 ل.ل» owed and
    «0» families under the table's error, an answer nobody gave (PAGE-08). A failed re-read keeps the figures shown.
  */
  const view = readView(query.data, query.error);
  const figurePending = query.loading ? (
    <Skeleton className="h-5 w-16" />
  ) : view.state === 'failed' ? (
    <span className="text-muted-foreground">—</span>
  ) : null;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={Users}
        title={navLabel('citizens', locale)}

        actions={
          canWrite || canOpenEditor ? (
            <>
              {canOpenEditor ? (
                <ShellLink href={`${base}/citizens/new`} className={buttonVariants()}>
                  <UserPlus className="size-4" aria-hidden />
                  {t('register.registerNewCitizen')}
                </ShellLink>
              ) : null}
              {canWrite ? (
                <Button variant="outline" onClick={() => setImportOpen(true)}>
                  <FileSpreadsheet className="size-4" aria-hidden />
                  {t('register.importFromFile')}
                </Button>
              ) : null}
            </>
          ) : null
        }
      />

      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}

      <StatStrip>
        {/*
          «إجمالي الأسر» — live household files over the whole register (the
          server's `totals.families`): not a non-resident owner's record, not an
          archived or merged-away file, and not narrowed by the search. A
          server that predates it sends none, and the matching count stands in.
        */}
        <StatItem
          label={t('families')}
          value={figurePending ?? (totals.families ?? total).toLocaleString('en-US')}
          icon={Users}
        />
        {feesShown ? (
          <StatItem
            label={t('register.unpaidFees')}
            value={figurePending ?? <Money amount={totals.outstanding} wrap />}
            icon={Wallet}
          />
        ) : null}
        {feesShown ? (
          <StatItem
            label={t('register.overdueArrears')}
            value={figurePending ?? <Money amount={totals.overdue} wrap />}
            icon={Banknote}
            // A tone says something (COL-2): none on a zero, and none while the figure loads.
            className={!figurePending && totals.overdue > 0 ? 'text-destructive' : undefined}
          />
        ) : null}
        {feesShown ? (
          <StatItem
            label={t('register.citizensInArrears')}
            value={figurePending ?? totals.inArrears.toLocaleString('en-US')}
            icon={TriangleAlert}
            className={!figurePending && totals.inArrears > 0 ? 'text-warning' : undefined}
          />
        ) : null}
      </StatStrip>

      {/*
        Records this device is still holding, above the table rather than
        beside it. As far as the officer is concerned these people *are*
        registered — putting the queue anywhere else invites reading the table
        below as the complete register when it is not yet.
      */}
      <OfflineQueuePanel tenant={tenant} base={base} canSend={hasRole(CITIZEN_RECORD_EDIT_ROLES, role)} />

      {/*
        The review queue, offered only when there is one.

        A permanent link reading «ملفات ناقصة (٠)» is a standing invitation to
        check something that is never there. It appears when a record needs
        finishing, and leads to the queue's own page (`/citizens/review`, also
        a row of the «المواطنون» group), which lists just those records with a «فحص
        الملف» for each.
      */}
      {totals.requiringReview > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`${base}/citizens/review`}
            className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'h-8 gap-1.5 px-3 text-xs')}
          >
            <FileQuestion className="size-3.5" aria-hidden />
            {t('register.incompleteFiles', { count: totals.requiringReview })}
          </Link>
          <p className="text-xs text-muted-foreground">
            {t('register.incompleteHint')}
          </p>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Users className="size-5" aria-hidden />
            {t('register.registryTitle')}
          </CardTitle>

        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={items}
            labels={tableLabels}
            getRowId={(row) => row.id}
            loading={query.loading}
            error={query.error}
            onRetry={query.refetch}
            emptyIcon={<Users className="h-10 w-10 text-muted-foreground/60" />}
            /*
              The column layout is a per-desk preference, remembered here.
              A clerk chasing arrears wants المتأخرات and no identity document;
              the one entering records wants the reverse — and re-picking it on
              every page load is what stops people using the feature at all.
            */
            columnStorageKey="citizens"
            /*
              Off by default. Eleven columns at once is a table nobody can read;
              these five are the ones a clerk turns on for a specific job — the
              identity document when verifying papers, صفة الإقامة when
              reporting, تاريخ التسجيل when auditing intake, اسم الأم when two
              rows carry the same three names and one of them is the visitor.
              واتساب starts hidden because it usually repeats the landline, and
              the pair is only worth two columns when a municipality actually
              works over it.
            */
            initialHiddenColumns={[
              'whatsapp',
              'motherName',
              'identityDocNumber',
              'residentStatus',
              'registeredAt',
            ]}
            /*
              The registry can run to thousands of rows, so the page and the
              search both belong to the server. Sorting stays off rather than
              re-ordering the twenty-five rows in hand and calling it sorted;
              the server returns newest-registered first.
            */
            manualPagination
            manualFiltering
            sortable={false}
            pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
            totalRowCount={total}
            pagination={pagination}
            onPaginationChange={setPagination}
            /* The box holds its own draft; this fires once, on Enter. */
            searchValue={appliedSearch}
            onSearchChange={setAppliedSearch}
          />
        </CardContent>
      </Card>

      <ImportCitizensDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={(input) => {
          // `token` is non-null past the guard above; the dialog never renders
          // before it is set.
          if (!token) return Promise.reject(new Error(t('register.sessionEnded')));
          return importCitizens(tenant, token, input);
        }}
        onDone={() => void load()}
      />

      <CitizenArchiveDialog
        tenant={tenant}
        token={token}
        citizen={pendingArchive}
        onOpenChange={(open) => {
          if (!open) setPendingArchive(null);
        }}
        onArchived={(citizen) => {
          setPendingArchive(null);
          void load();
          toast.success(t('archivedToast.title'), { description: t('archivedToast.description', { name: citizen.fullName }) });
        }}
      />
    </div>
  );
}
