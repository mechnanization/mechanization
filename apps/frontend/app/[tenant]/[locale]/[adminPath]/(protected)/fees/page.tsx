'use client';

import { use, useCallback, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  ARREARS_PREPARE_ROLES,
  ARREARS_REPORT_ROLES,
  BULK_SETTLE_ROLES,
  FEE_EXEMPTION_READ_ROLES,
  PAYMENT_SETTLE_ROLES,
  REFERENCE_SEND_ROLES,
  hasRole,
} from '@/lib/staff-roles';
import { fromAdminPayment, isBulkSettleable } from '@/lib/bulk-settle';
import { useBulkSelection } from '@/lib/use-bulk-selection';
import { useTranslations } from 'next-intl';
import { Receipt } from 'lucide-react';
import {
  FEE_ADMIN_ROLES,
  FEE_ISSUE_ROLES,
  getLabels,
  PAYMENT_REVIEW_READ_ROLES,
  PAYMENT_STATUS,
} from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  getAllPayments,
  getCitizenProfile,
  getFeeSummary,
  getFeeFilterOptions,
  getMunicipalitySettings,
  getTenantConfig,
  logApiError,
  reviewPayment,
} from '@/lib/api-client';
import type {
  AdminPaymentItem,
  CitizenProfile,
  CitizenProfilePayment,
} from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';
import { param, useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { readView } from '@/lib/read-view';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { canOpenCharges, renderBillCharges } from '@/components/admin/fees/bill-charges-row';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { ChargeCitizenDialog } from '@/components/admin/charge-citizen-dialog';
import { BillTypeFilter } from '@/components/admin/bill-type-select';
import { PaymentReceipt } from '@/components/admin/payment-receipt';
import { BulkSettleBar } from '@/components/admin/bulk-settle/bulk-settle-bar';
import { FeesHeaderActions } from '@/components/admin/fees/fees-header-actions';
import { FeesSummaryStrip } from '@/components/admin/fees/fees-summary-strip';
import { FeeTypeRevenueSection } from '@/components/admin/fees/fee-type-revenue';
import { PaymentReviewDialog } from '@/components/admin/fees/payment-review-dialog';
import { useDirectCharge } from '@/components/admin/fees/use-direct-charge';
import { useFeeRegisterColumns } from '@/components/admin/fees/use-fee-register-columns';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { navLabel } from '@/components/admin/nav';

/**
 * The order the status tabs read in, which is not alphabetical and not the
 * enum's.
 *
 * It is the collection story: what is owed, what is late, what somebody says
 * they have paid, what is settled. Kept here as an *ordering* only — which of
 * these four actually appear is answered by the register (see
 * `filterOptionsQuery`), because a municipality that has never marked an
 * invoice «قيد المراجعة» should not be offered a tab that empties the table.
 */
const STATUS_TAB_ORDER = ['UNPAID', 'OVERDUE', 'PENDING_REVIEW', 'PAID'] as const;

/** «الكل» (`''`, no filter) plus every status the column can hold. */
const STATUS_FILTER_VALUES = ['', ...PAYMENT_STATUS] as const;
type StatusFilter = (typeof STATUS_FILTER_VALUES)[number];

/**
 * The status tab, in the query string so a reload or a shared link reopens
 * the ledger on it. Validated against the enum rather than the tabs on screen:
 * which tabs appear is only known once `filterOptionsQuery` answers.
 */
const FEES_URL_STATE = { status: param.oneOf(STATUS_FILTER_VALUES, '') };

/**
 * The tab row: «الكل» plus one tab per status the ledger actually holds.
 *
 * «الكل» is always there — it is not a status, it is the absence of the
 * filter, and it is what clears one.
 */
function buildStatusFilters(
  allLabel: string,
  present: readonly string[],
  labels: ReturnType<typeof getLabels>,
): Array<{ id: string; label: string }> {
  const seen = new Set(present);
  return [
    { id: '', label: allLabel },
    ...STATUS_TAB_ORDER.filter((status) => seen.has(status)).map((status) => ({
      id: status,
      label: labels.paymentStatus[status as never] ?? status,
    })),
  ];
}

/**
 * «الرسوم والجباية»: the register of every bill, its figures, and the acts on a bill.
 *
 * PAGE-11 (cleanup sprint, 2026-12-01): its words in `fees.register`, the columns in
 * `components/admin/fees/use-fee-register-columns.tsx`, the direct charge in `use-direct-charge.ts`; a failed re-read
 * of the register keeps its rows with a notice (`readView`), where it used to swap them for an error.
 */
export default function FeesPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;

  const { token, user } = useStaffSession(tenant, base);
  const role = user?.role;

  // Table Data State — survives a reload: status and page in the URL, the two
  // free-text values in this tab's storage.
  const [{ status: statusFilter }, setUrlState] = useUrlState(FEES_URL_STATE);
  /*
    «نوع الرسم» is not a catalogue key: it is whatever title staff typed when
    issuing a fee or charging one citizen directly (`listDistinctTitles` reads
    both), so it can hold a name — and the server matches it against
    `searchText` as well. Kept out of the URL with the search box for that.
  */
  const [feeTitleFilter, setFeeTitleFilter] = useTabSearch(tenant, 'fees-title');
  const [appliedSearch, setAppliedSearch] = useTabSearch(tenant, 'fees');
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 10 });

  // Dialogs State
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [review, setReview] = useState<{ payment: AdminPaymentItem; confirmed: boolean } | null>(null);

  // Receipt State
  const [receipt, setReceipt] = useState<{
    citizen: CitizenProfile;
    payment: CitizenProfilePayment;
    received: number;
  } | null>(null);

  const toast = useToast();
  const t = useTranslations('fees.register');
  const tSelect = useTranslations('bulkSettle.select');
  const tBillReceipts = useTranslations('billReceipts');
  /*
    Only what this ledger says that the shared `table` strings do not: what it
    searches by, what it is empty of, and what it counts. The column picker
    is asked for (`columnsMenu`): this ledger keeps its choice of columns.
    `searchApplied` and `totalRows` are templates the table fills in itself, read raw.
  */
  const tableLabels = useTableLabels(
    {
      searchAriaLabel: t('table.searchAriaLabel'),
      searchPlaceholder: t('table.searchPlaceholder'),
      searchApplied: t.raw('table.searchApplied') as string,
      empty: t('table.empty'),
      emptyHint: t('table.emptyHint'),
      emptySearchHint: t('table.emptySearchHint'),
      loadError: t('table.loadError'),
      totalRows: t.raw('table.totalRows') as string,
    },
    { columnsMenu: true },
  );
  const tReview = useTranslations('fees.register.review');
  const tCommon = useTranslations('common');
  /** «تأكيد» / «رفض» on a declared transfer — `FEE_ADMIN_ROLES`, as `PATCH fees/payments/:id/review`. */
  const canDecide = hasRole(FEE_ADMIN_ROLES, role);
  /** «تكليف مباشر» and «إصدار رسم جديد» — `FEE_ISSUE_ROLES`, as `POST fees/payments`, `POST fees/notices` and the `fees/new` page. */
  const canIssue = hasRole(FEE_ISSUE_ROLES, role);
  /** «فواتير تأثّرت بتصحيحات» — `PAYMENT_REVIEW_READ_ROLES`, as the nav row of `/fees/corrections`. */
  const canReadCorrections = hasRole(PAYMENT_REVIEW_READ_ROLES, role);
  const canReadExemptions = hasRole(FEE_EXEMPTION_READ_ROLES, role);
  /** «المتأخرات» (old debts, task 7): the accountant and the manager prepare them. */
  const canPrepareArrears = hasRole(ARREARS_PREPARE_ROLES, role);
  const canReadArrearsReport = hasRole(ARREARS_REPORT_ROLES, role);
  /** «تسجيل دفعة» — `PAYMENT_SETTLE_ROLES` (`SUPER_ADMIN`, `ACCOUNTANT`, `COLLECTOR`). */
  const canSettle = hasRole(PAYMENT_SETTLE_ROLES, role);
  /** «تسديد الفواتير المحددة» — `BULK_SETTLE_ROLES`, as the route's `@Roles`; the server is the enforcement. */
  const canBulkSettle = hasRole(BULK_SETTLE_ROLES, role);
  /*
    The ticked bills, kept whole so the bar's totals survive a page turn; one
    citizen's at a time (`lib/bulk-settle.ts`). Cleared when a filter changes,
    because the rows it was ticked from are no longer the ones on screen.
  */
  const selection = useBulkSelection(tenant);
  const { clear: clearSelection, reconcile: reconcileSelection } = selection;
  useEffect(() => {
    clearSelection();
  }, [statusFilter, feeTitleFilter, appliedSearch, clearSelection]);

  /**
   * What the filters above the ledger may offer — the bill titles that exist
   * and the statuses the register has actually reached.
   *
   * Deliberately **not** `reference` here, unlike سجل العمليات, which asks for
   * the same key and may hold it for the session.
   *
   * `titles` and `methods` really are the municipality's vocabulary: only a
   * write changes them, which is why one read per session was right and why
   * `load()` invalidating the key was enough. `statuses` stopped being that
   * the moment «متأخرة» became a predicate rather than a column — whether the
   * register holds an overdue invoice now depends on the clock, and no write
   * happens when midnight passes. Held for the session it would go stale with
   * nothing to invalidate it, and the failure would be the exact one the tab
   * was fixed to remove: rows reading «متأخرة» with no tab to filter them by.
   *
   * So this screen takes the ordinary policy and re-reads on focus. It is
   * three counts and a DISTINCT, and the screen that shows the tabs is the one
   * that has to be right about them.
   */
  const filterOptionsQuery = useStaffQuery({
    queryKey: ['fee-filter-options', tenant],
    queryFn: (accessToken, signal) => getFeeFilterOptions(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: t('filtersLoadFailed'),
  });
  const feeTitles = filterOptionsQuery.data?.titles ?? [];

  const paymentsQuery = useStaffQuery({
    queryKey: [
      'fees-payments',
      tenant,
      statusFilter,
      feeTitleFilter,
      appliedSearch,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: (accessToken, signal) =>
      getAllPayments(
        tenant,
        accessToken,
        {
          status: statusFilter || undefined,
          feeTitle: feeTitleFilter || undefined,
          search: appliedSearch || undefined,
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
  /*
    A failed first read is the table's: it has nothing to show and needs the retry. A failed *re*-read — a refocus,
    the invalidation after a write — keeps the rows on screen with a notice above them: swapping them for an error
    state took the ticked bills' boxes and the row a clerk was about to act on with it.
  */
  const ledger = readView(paymentsQuery.data, paymentsQuery.error);

  /*
    Everything on this screen that is not the ledger: the headline figures and
    the office details a reprinted وصل carries. `allSettled` rather than `all`,
    kept from the original, because a receipt's phone number failing to load
    must not blank the table beside it. The charge dialog searches the register
    itself, on the server (`useCitizenSearch`).
  */
  const contextQuery = useStaffQuery({
    queryKey: ['fees-context', tenant],
    queryFn: async (accessToken) => {
      const [summaryRes, settingsRes, configRes] = await Promise.allSettled([
        getFeeSummary(tenant, accessToken),
        getMunicipalitySettings(tenant, accessToken),
        getTenantConfig(tenant),
      ]);
      for (const result of [summaryRes, settingsRes, configRes]) {
        if (result.status === 'rejected') logApiError(result.reason);
      }
      return {
        summary: summaryRes.status === 'fulfilled' ? summaryRes.value : null,
        settings: settingsRes.status === 'fulfilled' ? settingsRes.value : null,
        municipalityName:
          configRes.status === 'fulfilled'
            ? configRes.value.nameAr || configRes.value.name
            : '',
      };
    },
    tenant,
    base,
    token,
    errorMessage: t('contextLoadFailed'),
  });

  const items = paymentsQuery.data?.items ?? [];
  const total = paymentsQuery.data?.total ?? 0;

  /*
    Every read of the register checks the ticked bills against it: one paid or
    sent for review since it was ticked has lost its box, so it leaves the set
    rather than staying in the bar with nothing on screen to untick it.
  */
  const paymentRows = paymentsQuery.data?.items;
  useEffect(() => {
    if (!paymentRows) return;
    reconcileSelection(paymentRows.map((row) => ({ bill: fromAdminPayment(row), settleable: isBulkSettleable(row) })));
  }, [paymentRows, reconcileSelection]);
  const summary = contextQuery.data?.summary ?? null;
  const settings = contextQuery.data?.settings ?? null;
  const municipalityName = contextQuery.data?.municipalityName ?? '';
  const loading = paymentsQuery.loading;

  /** Re-reads both halves of the screen after a write. */
  const queryClient = useQueryClient();
  const load = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['fees-payments', tenant] }),
        queryClient.invalidateQueries({ queryKey: ['fees-context', tenant] }),
        /*
          The filter vocabulary too, because a write can extend it: the first
          invoice under a new «نوع رسم», or the first one anyone settles, adds
          a value that was not there when the session started. Held forever
          otherwise — that is what `reference` means — so this is the line that
          keeps "fetched once" from turning into "never updated".
        */
        queryClient.invalidateQueries({ queryKey: ['fee-filter-options', tenant] }),
      ]),
    [queryClient, tenant],
  );

  const openReceipt = useCallback(
    async (citizenId: string, paymentId: string, receivedAmount: number) => {
      if (!token) return;
      setBusyPaymentId(paymentId);
      try {
        const profile = await getCitizenProfile(tenant, token, citizenId);
        const row = profile.payments.find((entry) => entry.id === paymentId);
        if (!row) {
          toast.error(tBillReceipts('recordNotFound'));
          return;
        }
        setReceipt({ citizen: profile, payment: row, received: receivedAmount });
      } catch (caught) {
        logApiError(caught);
        toast.error(tBillReceipts('openFailed'));
      } finally {
        setBusyPaymentId(null);
      }
    },
    [tenant, token, toast, tBillReceipts],
  );

  /**
   * The decision `PaymentReviewDialog` asked for. A refusal is rethrown for
   * the dialog to show under its question; a conflict — another clerk decided
   * first, or the counter settled the bill — re-reads the register as well.
   */
  const decideReview = useCallback(
    async (paymentId: string, confirmed: boolean) => {
      if (!token) return;
      try {
        await reviewPayment(tenant, token, paymentId, { confirmed });
      } catch (caught) {
        logApiError(caught);
        if (caught instanceof ApiRequestError && caught.kind === 'CONFLICT') void load();
        throw caught;
      }
      // Confirming puts the money in a wallet, so the treasury's balances are stale; a refusal moves none.
      if (confirmed) void queryClient.invalidateQueries({ queryKey: ['treasury', tenant] });
      toast.success(confirmed ? tReview('confirmed') : tReview('rejected'));
      void load();
    },
    [tenant, token, toast, load, queryClient, tReview],
  );

  const charge = useDirectCharge({ tenant, token, onCharged: () => void load() });

  const labels = getLabels(locale);

  const askReview = useCallback((payment: AdminPaymentItem, confirmed: boolean) => setReview({ payment, confirmed }), []);
  const showReceipt = useCallback(
    (citizenId: string, paymentId: string, received: number) => void openReceipt(citizenId, paymentId, received),
    [openReceipt],
  );
  const { columns, pageBox, pageState } = useFeeRegisterColumns({
    base,
    locale,
    rows: paymentRows,
    selection,
    canBulkSettle,
    canDecide,
    canSettle,
    busyPaymentId,
    onReview: askReview,
    onReceipt: showReceipt,
  });

  if (!token) return <LoadingState fullHeight label={tCommon('loading')} />;

  const statusFilters = buildStatusFilters(t('allStatuses'), filterOptionsQuery.data?.statuses ?? [], labels);

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={Receipt}
        title={navLabel('fees', locale)}
        actions={
          <FeesHeaderActions
            base={base}
            locale={locale}
            canIssue={canIssue}
            onDirectCharge={() => charge.setOpen(true)}
            canReadCorrections={canReadCorrections}
            canReadExemptions={canReadExemptions}
            canPrepareArrears={canPrepareArrears}
            canReadArrearsReport={canReadArrearsReport}
          />
        }
      />

      <FeesSummaryStrip
        summary={summary}
        loading={contextQuery.loading}
        onRetry={() => void contextQuery.refetch()}
        pendingHref={statusFilter === 'PENDING_REVIEW' ? undefined : `${base}/fees?status=PENDING_REVIEW`}
        locale={locale}
      />

      <FeeTypeRevenueSection tenant={tenant} base={base} token={token} locale={locale} />

      {ledger.state === 'ready' && ledger.refreshFailed ? (
        <RefreshFailedAlert message={ledger.refreshFailed} onRetry={paymentsQuery.refetch} />
      ) : null}

      {/* Main Table Card */}
      <Card className="overflow-hidden">
        <CardHeader className="border-b pb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <Receipt className="size-5 text-primary" />
              {t('heading')}
            </CardTitle>

            <div className="flex flex-wrap items-center gap-2">
              {/* Searchable Bill Type Filter */}
              <BillTypeFilter
                value={feeTitleFilter}
                onChange={(nextTitle) => {
                  setFeeTitleFilter(nextTitle);
                  setPagination((previous) =>
                    previous.pageIndex === 0 ? previous : { ...previous, pageIndex: 0 },
                  );
                }}
                locale={locale}
                existingTitles={feeTitles}
              />

              {/* Status Tabs Filter */}
              {/* Same control as سجل العمليات' method filter — see the note
                  there. Two screens that filter the same ledger should not
                  have two different-looking ways of doing it. */}
              <SegmentedControl
                aria-label={t('statusLabel')}
                value={statusFilter}
                size="sm"
                fullWidth={false}
                options={statusFilters.map((tab) => ({ value: tab.id, label: tab.label }))}
                onChange={(next) =>
                  setUrlState({ status: next as StatusFilter }, { clear: ['page'] })
                }
              />
            </div>
          </div>
        </CardHeader>

        {/* One frame: the card's, around a borderless table (BAN-4). */}
        <CardContent className="p-0">
          {/* The phone cards have no heading row, so «تحديد الكل» stands above them. */}
          {canBulkSettle && pageState.eligible > 0 ? (
            <div className="flex items-center gap-2 px-6 pb-3 pt-6 sm:hidden">
              {pageBox('fees-select-page')}
              <label htmlFor="fees-select-page" className="text-sm">
                {pageState.allSelected ? tSelect('pageClear') : tSelect('page')}
              </label>
            </div>
          ) : null}
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={items}
            labels={tableLabels}
            columnStorageKey="fees"
            getRowId={(row) => row.id}
            getRowCanExpand={canOpenCharges}
            renderSubRow={renderBillCharges}
            loading={loading}
            error={ledger.state === 'failed' ? ledger.error : null}
            onRetry={paymentsQuery.refetch}
            emptyIcon={<Receipt className="size-10 text-muted-foreground/60" />}
            manualPagination
            manualFiltering
            sortable={false}
            pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
            totalRowCount={total}
            pagination={pagination}
            onPaginationChange={setPagination}
            searchValue={appliedSearch}
            onSearchChange={setAppliedSearch}
          />
        </CardContent>
      </Card>

      {/* Charge Citizen Dialog */}
      <ChargeCitizenDialog
        open={charge.open}
        onOpenChange={charge.setOpen}
        tenant={tenant}
        token={token}
        submitting={charge.charging}
        error={null}
        onSubmit={charge.submit}
        locale={locale}
        existingTitles={feeTitles}
      />

      {/* Receipt Modal Dialog */}
      <PaymentReceipt
        open={receipt !== null}
        onOpenChange={(next) => {
          if (!next) {
            setReceipt(null);
            void load();
          }
        }}
        tenant={tenant}
        canSend={hasRole(REFERENCE_SEND_ROLES, role)}
        citizen={receipt?.citizen ?? ({} as CitizenProfile)}
        payment={receipt?.payment ?? null}
        municipalityName={municipalityName}
        governorate={settings?.governorate}
        councilDecisionRef={settings?.councilDecisionRef}
        district={settings?.district}
        contactPhone={settings?.contactPhone}
        officeWhatsapp={settings?.whatsappNumber}
        receivedAmount={receipt?.received}
        locale={locale}
      />

      <PaymentReviewDialog
        review={review}
        onOpenChange={(next) => {
          if (!next) setReview(null);
        }}
        onConfirm={decideReview}
        locale={locale}
      />

      {/* «تسديد الفواتير المحددة» — sticky at the foot while a bill is ticked; a direct child of the root. */}
      {canBulkSettle ? (
        <BulkSettleBar
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          selection={selection}
          onSettled={() => void load()}
          onStale={() => void load()}
        />
      ) : null}
    </div>
  );
}
