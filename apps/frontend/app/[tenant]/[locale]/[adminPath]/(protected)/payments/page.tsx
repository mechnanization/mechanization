'use client';

import { use, useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeftRight, Banknote, CreditCard, UserCheck } from 'lucide-react';
import { PAYMENT_METHOD } from '@mechanization/shared-schemas';
import {
  getAllPayments,
  getCitizenProfile,
  getFeeFilterOptions,
  getMunicipalitySettings,
  getTenantConfig,
  logApiError,
} from '@/lib/api-client';
import type {
  AdminPaymentItem,
  CitizenProfile,
  CitizenProfilePayment,
} from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { REFERENCE_SEND_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';
import { param, useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { readView } from '@/lib/read-view';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { canOpenCharges, renderBillCharges } from '@/components/admin/fees/bill-charges-row';
import { Money } from '@/components/ui/money';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { PaymentReceipt } from '@/components/admin/payment-receipt';
import { useTransactionColumns } from '@/components/admin/payments/use-transaction-columns';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { navLabel } from '@/components/admin/nav';

/**
 * What the strip shows before the first response, and after a failed one.
 *
 * A stable object rather than a literal built during render: it is the
 * fallback for a query result, so a new one every render would make the strip
 * re-render on every keystroke elsewhere on the page.
 *
 * These figures are the server's, over every matching row rather than the
 * page. Summing the rows in hand would make «إجمالي المحصّل» mean "the
 * twenty-five rows currently on screen" — a total that changes when you press
 * «التالي».
 */
const EMPTY_TOTALS = {
  collected: 0,
  cash: 0,
  whish: 0,
  collector: 0,
  awaiting: 0,
} as const;

/**
 * The order the method tabs read in, and the glyph each one carries.
 *
 * Which of them appear is not decided here — see `filterOptionsQuery`. A
 * municipality that has never taken a Whish transfer had a «Whish» tab anyway,
 * and pressing it emptied the ledger: a question with only one possible
 * answer, and that answer "nothing". The tabs are now the methods money has
 * actually arrived by.
 */
const METHOD_TAB_ORDER = ['CASH', 'WHISH_MONEY', 'COLLECTOR'] as const;

/**
 * The glyph and the catalogue key per method — no label text.
 *
 * The labels used to live here as Arabic literals. They cannot: a module-level
 * constant is evaluated once per process, before any request has a locale, so
 * whatever language was written here was the language every visitor got. What
 * stays is the part that genuinely does not vary — the order, and the icon.
 */
const METHOD_TAB = {
  CASH: { key: 'methodCash', icon: Banknote },
  WHISH_MONEY: { key: 'methodWhish', icon: CreditCard },
  COLLECTOR: { key: 'methodCollector', icon: UserCheck },
} as const;

/** «الكل» is not a method — it is the absence of the filter — so it is always here. */
const ALL_METHODS_TAB = { id: '', key: 'methodAll', icon: ArrowLeftRight } as const;

/** «الكل» plus every method the column can hold. */
const METHOD_FILTER_VALUES = [ALL_METHODS_TAB.id, ...PAYMENT_METHOD] as const;
type MethodFilter = (typeof METHOD_FILTER_VALUES)[number];

/**
 * The method tab, in the query string so a reload or a shared link reopens the
 * log on it. Validated against the enum rather than the tabs on screen: which
 * tabs appear is only known once `filterOptionsQuery` answers.
 */
const PAYMENTS_URL_STATE = { method: param.oneOf(METHOD_FILTER_VALUES, ALL_METHODS_TAB.id) };

/**
 * سجل العمليات — every payment transaction in the municipality.
 *
 * Deliberately not the fees ledger with different columns. That screen answers
 * "who owes what", is grouped by citizen and ordered by who to chase; this one
 * answers "what has been paid", is one row per transaction and ordered by when
 * the money moved. An invoice nobody has paid appears on the first and not
 * here — it is an obligation, not a transaction.
 *
 * Read-only by design. Taking money, confirming a transfer and refusing one all
 * live in إدارة الرسوم next to the balance they change; duplicating them here
 * would put two screens in a position to disagree about the same row. The one
 * action that is not a mutation — reprinting a وصل — is here, because looking
 * up a past transaction is exactly when a citizen asks for one.
 *
 * PAGE-11 (cleanup sprint, 2026-12-01): the columns are `components/admin/payments/use-transaction-columns.tsx`;
 * a failed re-read keeps the rows and the figures with a notice (`readView`); a reprinted وصل is in the page's
 * language and carries the council's decision, as the fees register's does.
 */
export default function PaymentsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;

  const t = useTranslations('payments');
  const tBillReceipts = useTranslations('billReceipts');
  /*
    Only what is about payments rather than about tables: the placeholder names
    this screen's searchable fields, and the row count is «١٢ عملية» rather than
    a bare total. The column picker is asked for
    (`columnsMenu`): this ledger keeps its choice of columns.

    `.raw`, not a call, for the two with placeholders: `DataTable` fills {term}
    and {count} itself (`fillTemplate`), so it needs the template. Calling `t()`
    asked next-intl to fill them now, with nothing to fill them from — a
    FORMATTING_ERROR on every render.
  */
  const tableLabels = useTableLabels({
    searchAriaLabel: t('searchAria'),
    searchPlaceholder: t('searchPlaceholder'),
    searchApplied: t.raw('searchApplied') as string,
    empty: t('empty'),
    loadError: t('loadError'),
    totalRows: t.raw('totalRows') as string,
  }, { columnsMenu: true });

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || undefined;
  const [{ method }, setUrlState] = useUrlState(PAYMENTS_URL_STATE);
  /**
   * The committed term — set when the clerk presses Enter, not as they type.
   *
   * In this tab's storage, not the URL: it is a payer's name, a رقم مرجعي or a
   * transfer reference (see `tab-search.ts`).
   */
  const [appliedSearch, setAppliedSearch] = useTabSearch(tenant, 'payments');
  /**
   * The page the server was asked for, in the URL as `?page=` / `?limit=`.
   *
   * Held here rather than inside the table because it is a *request parameter*
   * now: the table shows one page of a larger set, so the page index has to
   * survive alongside the filters that produced it.
   */
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 10 });
  /** A failed action — opening a وصل. The reads report their own failures. */
  const [actionError, setActionError] = useState<string | null>(null);
  const [receiptBusyId, setReceiptBusyId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    citizen: CitizenProfile;
    payment: CitizenProfilePayment;
    received: number;
  } | null>(null);

  /*
    The ledger slice being looked at, and nothing else.

    The office settings and the tenant config were fetched alongside it on every
    read, though neither is rendered here — they exist so a reprinted وصل carries
    the same numbers the original did. Paying for them on every page turn was
    waste; they are their own query now, keyed on the tenant, and a page turn no
    longer touches them.

    Cancellation comes with the key. This page had two effects that could each
    change what was being asked for, so switching a method tab while on page 7
    fired one read at the stale offset and another at zero, with nothing
    deciding which reply won.
  */
  const paymentsQuery = useStaffQuery({
    queryKey: [
      'transactions',
      tenant,
      method,
      appliedSearch,
      pagination.pageIndex,
      pagination.pageSize,
    ],
    queryFn: (accessToken, signal) =>
      getAllPayments(
        tenant,
        accessToken,
        {
          transactionsOnly: true,
          method: method || undefined,
          search: appliedSearch || undefined,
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

  /**
   * The methods money has actually arrived by, for the tab row.
   *
   * `reference`: read once and held for the session, and shared with إدارة
   * الرسوم, which asks for the same key. This screen is read-only by design —
   * it takes no payments — so nothing it does can extend the vocabulary, and
   * it never needs to invalidate the key. The screen that *can* extend it does
   * (see the fees ledger's `load`).
   */
  const filterOptionsQuery = useStaffQuery({
    queryKey: ['fee-filter-options', tenant],
    queryFn: (accessToken, signal) => getFeeFilterOptions(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: t('filterOptionsError'),
    reference: true,
  });

  const methodTabs = useMemo(() => {
    const present = new Set(filterOptionsQuery.data?.methods ?? []);
    return [
      { id: ALL_METHODS_TAB.id, label: t(ALL_METHODS_TAB.key), icon: ALL_METHODS_TAB.icon },
      ...METHOD_TAB_ORDER.filter((method) => present.has(method)).map((method) => ({
        id: method,
        label: t(METHOD_TAB[method].key),
        icon: METHOD_TAB[method].icon,
      })),
    ];
  }, [filterOptionsQuery.data, t]);

  /** The office details a reprinted وصل carries. Neither is rendered on this page. */
  const receiptContextQuery = useStaffQuery({
    queryKey: ['receipt-context', tenant],
    queryFn: async (accessToken) => {
      const [settings, config] = await Promise.all([
        getMunicipalitySettings(tenant, accessToken),
        getTenantConfig(tenant),
      ]);
      return { settings, municipalityName: config.nameAr || config.name };
    },
    tenant,
    base,
    token,
    errorMessage: t('municipalityError'),
  });

  const items = paymentsQuery.data?.items ?? [];
  const total = paymentsQuery.data?.total ?? 0;
  const totals = paymentsQuery.data?.totals ?? EMPTY_TOTALS;
  const settings = receiptContextQuery.data?.settings ?? null;
  const municipalityName = receiptContextQuery.data?.municipalityName ?? '';
  /*
    The banner above the page and the state inside the table say different
    things, and used to say the same one twice.

    A failed *read* belongs to the table: it is the table that has no rows to
    show, it is the table that needs the retry button, and a table rendering
    «لا توجد نتائج» after a request failed is telling the reader the register is
    empty when it is only unreachable. A failed *write* has no such home — the
    rows are fine, an action was refused — so that is what the banner is for.

    A failed *re*-read is neither: the rows and the figures from before are still
    true of the money they show, so they stay, with a notice above them (PAGE-11).
  */
  const error = actionError ?? receiptContextQuery.error;
  const ledger = readView(paymentsQuery.data, paymentsQuery.error);

  /** Reprints the وصل for one transaction, exactly as إدارة الرسوم does. */
  const openReceipt = useCallback(
    async (payment: AdminPaymentItem) => {
      /*
        A shared unit bill (0099) is reprinted one payment at a time, each naming
        the debtor who paid it (D9): on the bill's receipts page, through the file
        of whoever paid last. Never its total under one name.
      */
      if (!payment.citizenId) {
        if (payment.lastPaidByCitizenId) {
          router.push(
            `${base}/citizens/${encodeURIComponent(payment.lastPaidByCitizenId)}/payments/${encodeURIComponent(payment.id)}`,
          );
        }
        return;
      }
      // A citizen's own bill: the receipt is rebuilt from their file.
      const citizenId = payment.citizenId;
      if (!token) return;
      setReceiptBusyId(payment.id);
      try {
        const profile = await getCitizenProfile(tenant, token, citizenId);
        const row = profile.payments.find((entry) => entry.id === payment.id);
        // Said, as the fees register says it: the press used to end with nothing on screen.
        if (!row) {
          setActionError(tBillReceipts('recordNotFound'));
          return;
        }
        setActionError(null);
        setReceipt({ citizen: profile, payment: row, received: payment.paidAmount });
      } catch (caught) {
        logApiError(caught);
        setActionError(t('receiptError'));
      } finally {
        setReceiptBusyId(null);
      }
    },
    [tenant, token, t, tBillReceipts, router, base],
  );

  const onReceipt = useCallback((payment: AdminPaymentItem) => void openReceipt(payment), [openReceipt]);
  const columns = useTransactionColumns({ locale, receiptBusyId, onReceipt });

  if (!token) return null;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader icon={ArrowLeftRight} title={navLabel('payments', locale)} />

      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}
      {ledger.state === 'ready' && ledger.refreshFailed ? (
        <RefreshFailedAlert message={ledger.refreshFailed} onRetry={paymentsQuery.refetch} />
      ) : null}

      <StatStrip>
        <StatItem label={t('tileCount')} value={total.toLocaleString('en-US')} />
        <StatItem
          label={t('tileCollected')}
          value={<Money amount={totals.collected} locale={locale} exact wrap />}
        />
        <StatItem
          label={t('tileByMethod')}
          value={`${totals.cash} / ${totals.whish} / ${totals.collector}`}
          hint={t('tileByMethodHint')}
        />
        <StatItem
          label={t('tileAwaiting')}
          value={totals.awaiting.toLocaleString('en-US')}
          className={totals.awaiting > 0 ? 'text-warning' : undefined}
        />
      </StatStrip>

      <Card className="overflow-hidden">
        <CardHeader className="border-b pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base font-bold">
              <ArrowLeftRight className="size-5 text-primary" aria-hidden />
              {t('cardTitle')}
            </CardTitle>

            {/*
              The method filter, as the shared segmented control rather than a
              hand-rolled tab row.

              The row it replaces was 26px tall — `px-3 py-1` on 12px text —
              which is half the 48px a finger needs, on a screen a collector
              uses standing up. `SegmentedControl` carries `coarse:min-h-touch`
              and the app's one selected-segment treatment, so this stops being
              a fourth thing that looks almost like the other three.
            */}
            <SegmentedControl
              aria-label={t('filterAria')}
              value={method}
              size="sm"
              fullWidth={false}
              options={methodTabs.map((tab) => ({
                value: tab.id,
                label: tab.label,
                icon: tab.icon,
              }))}
              /*
                Narrowing to one method returns to the first page, in the same
                URL write rather than in an effect watching `method`: one write
                makes one query key and one request, where the effect made
                two — the first at an offset that no longer existed.
              */
              onChange={(next) =>
                setUrlState({ method: next as MethodFilter }, { clear: ['page'] })
              }
            />
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={items}
            labels={tableLabels}
            columnStorageKey="payments"
            getRowId={(row) => row.id}
            getRowCanExpand={canOpenCharges}
            renderSubRow={renderBillCharges}
            loading={paymentsQuery.loading}
            error={ledger.state === 'failed' ? ledger.error : null}
            onRetry={paymentsQuery.refetch}
            emptyIcon={<ArrowLeftRight className="size-10 text-muted-foreground/60" />}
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

      {receipt ? (
        <PaymentReceipt
          open
          onOpenChange={(next) => {
            if (!next) setReceipt(null);
          }}
          tenant={tenant}
          canSend={hasRole(REFERENCE_SEND_ROLES, role)}
          citizen={receipt.citizen}
          payment={receipt.payment}
          receivedAmount={receipt.received}
          municipalityName={municipalityName}
          governorate={settings?.governorate}
          councilDecisionRef={settings?.councilDecisionRef}
          district={settings?.district}
          contactPhone={settings?.contactPhone}
          officeWhatsapp={settings?.whatsappNumber}
          locale={locale}
        />
      ) : null}
    </div>
  );
}
