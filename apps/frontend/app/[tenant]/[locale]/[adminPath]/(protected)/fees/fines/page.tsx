'use client';

import { use, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { navLabel } from '@/components/admin/nav';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Ban, CheckCheck, Gavel, Plus, Tags } from 'lucide-react';
import {
  ADJUSTMENT_REASON_MIN,
  FEE_ISSUE_ROLES,
  VIOLATION_FINE_REASON_MAX,
  VIOLATION_FINE_STATUS,
  violationTypeName,
  type ViolationFineStatus,
  type ViolationFineView,
} from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  approveViolationFine,
  cancelViolationFine,
  getViolationFineSummary,
  getViolationFines,
  logApiError,
} from '@/lib/api-client';
import { formatDay } from '@/lib/dates';
import { VIOLATION_FINE_MANAGE_ROLES, VIOLATION_FINE_READ_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useStaffSession } from '@/lib/use-staff-session';
import { useTableLabels } from '@/lib/use-table-labels';
import { param } from '@/lib/url-state';
import { useTabSearch, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { readView } from '@/lib/read-view';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Field } from '@/components/ui/field';
import { Money } from '@/components/ui/money';
import { PageHeader } from '@/components/ui/page-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';

/** The tab is in the address; «بانتظار الاعتماد» is the page's first question and the bare address. */
const FILTERS = { status: param.oneOf(['PENDING_APPROVAL', 'APPROVED', 'CANCELLED', 'ALL'] as const, 'PENDING_APPROVAL') };

/** A word inside a sentence that is not its language, isolated (FSI … PDI), so a name does not pull the figure after it. */
function isolate(text: string): string {
  return `⁨${text}⁩`;
}

const STATUS_BADGE: Record<ViolationFineStatus, 'soft-warning' | 'soft-success' | 'soft-muted'> = {
  PENDING_APPROVAL: 'soft-warning',
  APPROVED: 'soft-success',
  CANCELLED: 'soft-muted',
};

/**
 * «غرامات المخالفات» — the fines recorded, waiting for the manager, approved and cancelled (migration 0130; BF-41;
 * docs/billing-charges-plan.md §7). It opens on what waits for approval. The manager approves (the fine takes its «FIN-»
 * number and raises its bill) and cancels with a reason (`VIOLATION_FINE_MANAGE_ROLES`); the other readers see the same list
 * and no button. A clerk records one at `fees/new?kind=fine`.
 */
export default function ViolationFinesPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('violationFines');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { token, user } = useStaffSession(tenant, base);
  const canRead = user ? hasRole(VIOLATION_FINE_READ_ROLES, user.role) : false;
  const canManage = user ? hasRole(VIOLATION_FINE_MANAGE_ROLES, user.role) : false;
  const canRecord = user ? hasRole(FEE_ISSUE_ROLES, user.role) : false;

  const [values, setValues] = useUrlState(FILTERS);
  const [search, setSearch] = useTabSearch(tenant, 'violation-fines');
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 25 });
  const status = values.status === 'ALL' ? undefined : values.status;

  const query = useStaffQuery({
    queryKey: ['violation-fines', tenant, status ?? 'all', search, pagination.pageIndex, pagination.pageSize],
    queryFn: (accessToken, signal) =>
      getViolationFines(
        tenant,
        accessToken,
        { status, search: search || undefined, limit: pagination.pageSize, offset: pagination.pageIndex * pagination.pageSize },
        signal,
      ),
    tenant,
    base,
    token: canRead ? token : null,
    keepPrevious: true,
    errorMessage: t('loadError'),
  });
  const summary = useStaffQuery({
    queryKey: ['violation-fine-summary', tenant],
    queryFn: (accessToken, signal) => getViolationFineSummary(tenant, accessToken, signal),
    tenant,
    base,
    token: canRead ? token : null,
    errorMessage: t('summaryFailed'),
  });
  const rows = useMemo(() => query.data?.items ?? [], [query.data]);
  const total = query.data?.total ?? 0;
  const list = readView(query.data, query.error);

  const [approving, setApproving] = useState<ViolationFineView | null>(null);
  const [cancelling, setCancelling] = useState<ViolationFineView | null>(null);
  const [reason, setReason] = useState('');
  const inFlight = useRef(false);

  /** A write moves the queue, the register's figures and, for an approval, the bills. */
  const reread = async (): Promise<void> => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['violation-fines', tenant] }),
      queryClient.invalidateQueries({ queryKey: ['violation-fine-summary', tenant] }),
      queryClient.invalidateQueries({ queryKey: ['fees-payments', tenant] }),
      queryClient.invalidateQueries({ queryKey: ['fee-filter-options', tenant] }),
    ]);
  };

  const approve = async (): Promise<void> => {
    if (!token || !approving || inFlight.current) return;
    inFlight.current = true;
    try {
      const approved = await approveViolationFine(tenant, token, approving.id);
      toast.success(t('approved', { number: approved.number ?? '—' }));
      setApproving(null);
      await reread();
    } catch (caught) {
      logApiError(caught);
      // A fine someone else already handled shows as it is now.
      if (caught instanceof ApiRequestError && caught.code === 'VIOLATION_FINE_NOT_PENDING') await reread();
      throw new Error(caught instanceof ApiRequestError ? caught.message : t('approveFailed'));
    } finally {
      inFlight.current = false;
    }
  };

  const cancel = async (): Promise<void> => {
    if (!token || !cancelling || inFlight.current) return;
    inFlight.current = true;
    try {
      await cancelViolationFine(tenant, token, cancelling.id, reason.trim());
      toast.success(t('cancelled'));
      setCancelling(null);
      setReason('');
      await reread();
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError && caught.code === 'VIOLATION_FINE_ALREADY_CANCELLED') await reread();
      throw new Error(caught instanceof ApiRequestError ? caught.message : t('cancelFailed'));
    } finally {
      inFlight.current = false;
    }
  };

  const tableLabels = useTableLabels({ empty: t(status === 'PENDING_APPROVAL' || !status ? 'emptyPending' : 'empty') });

  const columns = useMemo<ColumnDef<ViolationFineView>[]>(
    () => [
      {
        id: 'reference',
        header: t('columns.reference'),
        meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium" dir="auto">
              {row.original.referenceNumber}
            </p>
            {row.original.number ? (
              <p className="text-xs text-muted-foreground" dir="ltr">
                {row.original.number}
              </p>
            ) : null}
            <p className="text-xs text-muted-foreground">{t('violationOn', { date: formatDay(row.original.violationDate) })}</p>
          </div>
        ),
      },
      {
        id: 'citizen',
        header: t('columns.citizen'),
        meta: { cellClassName: 'whitespace-normal' },
        cell: ({ row }) => (
          <Link href={`${base}/citizens/${row.original.citizen.id}`} className="font-medium underline-offset-4 hover:underline">
            {row.original.citizen.name}
          </Link>
        ),
      },
      {
        id: 'type',
        header: t('columns.type'),
        meta: { cellClassName: 'whitespace-normal' },
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p>{violationTypeName(row.original.type, locale)}</p>
            {row.original.reason ? <p className="line-clamp-2 text-xs text-muted-foreground">{row.original.reason}</p> : null}
          </div>
        ),
      },
      {
        id: 'property',
        header: t('columns.property'),
        meta: { mobile: 'hide' },
        cell: ({ row }) => {
          const property = row.original.property;
          const text = property
            ? [property.unitCode, property.propertyNumber ? t('parcel', { number: property.propertyNumber }) : null].filter(Boolean).join(' · ')
            : '';
          return text ? <span dir="auto">{text}</span> : <span className="text-muted-foreground">—</span>;
        },
      },
      {
        id: 'amount',
        header: t('columns.amount'),
        meta: { align: 'end' as const },
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <Money amount={row.original.amount} locale={locale} exact />
            {row.original.status === 'APPROVED' && row.original.paidAmount ? (
              <p className="text-xs text-muted-foreground">{t('paid', { amount: row.original.paidAmount.toLocaleString('en-US') })}</p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'status',
        header: t('columns.status'),
        cell: ({ row }) => (
          <div className="space-y-1">
            {/* The word carries the state; the colour only repeats it (COL-3). */}
            <Badge variant={STATUS_BADGE[row.original.status]}>{t(`status.${row.original.status}`)}</Badge>
            {row.original.status === 'CANCELLED' && row.original.cancellationReason ? (
              <p className="text-xs text-muted-foreground">{row.original.cancellationReason}</p>
            ) : null}
            {row.original.recordedByName ? (
              <p className="text-xs text-muted-foreground">{t('recordedBy', { name: row.original.recordedByName })}</p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'actions',
        header: t('columns.actions'),
        enableSorting: false,
        meta: { align: 'end' as const, mobile: 'actions' as const },
        cell: ({ row }) => {
          const fine = row.original;
          return (
            <div className="flex flex-wrap items-center justify-end gap-1">
              {fine.billId ? (
                <Button asChild variant="ghost" size="sm" className="!w-auto">
                  <Link href={`${base}/citizens/${fine.citizen.id}/payments/${fine.billId}`}>{t('openBill')}</Link>
                </Button>
              ) : null}
              {canManage && fine.status === 'PENDING_APPROVAL' ? (
                <Button variant="ghost" size="sm" className="!w-auto" onClick={() => setApproving(fine)}>
                  <CheckCheck className="size-4" aria-hidden />
                  {t('approve')}
                </Button>
              ) : null}
              {canManage && fine.status !== 'CANCELLED' ? (
                <Button variant="ghost" size="sm" className="!w-auto text-destructive" onClick={() => setCancelling(fine)}>
                  <Ban className="size-4" aria-hidden />
                  {t('cancel')}
                </Button>
              ) : null}
            </div>
          );
        },
      },
    ],
    [t, locale, base, canManage],
  );

  const counts = summary.data;
  const tabs = [
    { value: 'PENDING_APPROVAL', label: counts ? t('tabCount', { label: t('status.PENDING_APPROVAL'), count: counts.pending.count }) : t('status.PENDING_APPROVAL') },
    { value: 'APPROVED', label: counts ? t('tabCount', { label: t('status.APPROVED'), count: counts.approved.count }) : t('status.APPROVED') },
    { value: 'CANCELLED', label: counts ? t('tabCount', { label: t('status.CANCELLED'), count: counts.cancelled.count }) : t('status.CANCELLED') },
    { value: 'ALL', label: t('all') },
  ];

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/fees`} label={t('back')} />

      <PageHeader
        icon={Gavel}
        title={navLabel('violationFines', locale)}
        actions={
          <>
            {canRecord ? (
              <Button asChild size="sm">
                <Link href={`${base}/fees/new?kind=fine`}>
                  <Plus className="size-4" aria-hidden />
                  {t('record')}
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <Link href={`${base}/fees/violation-types`}>
                <Tags className="size-4" aria-hidden />
                {t('types')}
              </Link>
            </Button>
          </>
        }
      />

      <p className="max-w-3xl text-sm text-muted-foreground">{t('intro')}</p>

      {!user ? null : !canRead ? (
        <Alert variant="warning" title={t('notAllowedTitle')}>
          {t('notAllowedBody')}
        </Alert>
      ) : (
        <>
          {counts ? (
            <StatStrip>
              <StatItem label={t('summary.pending')} value={<Money amount={counts.pending.amount} locale={locale} exact wrap />} hint={t('summary.count', { count: counts.pending.count })} />
              <StatItem label={t('summary.approved')} value={<Money amount={counts.approved.amount} locale={locale} exact wrap />} hint={t('summary.count', { count: counts.approved.count })} />
              <StatItem label={t('summary.collected')} value={<Money amount={counts.approved.collected} locale={locale} exact wrap />} />
              <StatItem label={t('summary.owed')} value={<Money amount={counts.approved.owed} locale={locale} exact wrap />} />
            </StatStrip>
          ) : summary.error ? (
            <p className="text-sm text-muted-foreground">{summary.error}</p>
          ) : null}

          <SegmentedControl
            aria-label={t('statusLabel')}
            value={values.status}
            fullWidth={false}
            options={tabs}
            onChange={(next) => {
              if ((VIOLATION_FINE_STATUS as readonly string[]).includes(next) || next === 'ALL') {
                setValues({ status: next as typeof values.status });
                setPagination((previous) => (previous.pageIndex === 0 ? previous : { ...previous, pageIndex: 0 }));
              }
            }}
          />

          {list.state === 'ready' && list.refreshFailed ? (
            <RefreshFailedAlert message={list.refreshFailed} onRetry={query.refetch} />
          ) : null}

          {/* `DataTable` draws its own frame; a card around it would be the double frame BAN-4 refuses. */}
          <DataTable
            columns={columns}
            data={rows}
            labels={tableLabels}
            getRowId={(fine) => fine.id}
            sortable={false}
            manualPagination
            manualFiltering
            searchValue={search}
            onSearchChange={setSearch}
            pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
            totalRowCount={total}
            pagination={pagination}
            onPaginationChange={setPagination}
            loading={query.loading}
            error={list.state === 'failed' ? list.error : null}
            onRetry={query.refetch}
          />
        </>
      )}

      <ConfirmDialog
        open={approving !== null}
        onOpenChange={(next) => {
          if (!next) setApproving(null);
        }}
        destructive={false}
        title={t('approveTitle')}
        description={
          approving
            ? t('approveBody', {
                citizen: isolate(approving.citizen.name),
                amount: approving.amount.toLocaleString('en-US'),
                type: isolate(violationTypeName(approving.type, locale)),
              })
            : undefined
        }
        confirmLabel={t('approve')}
        cancelLabel={t('keep')}
        busyLabel={t('approving')}
        onConfirm={approve}
      />

      <ConfirmDialog
        open={cancelling !== null}
        onOpenChange={(next) => {
          if (!next) {
            setCancelling(null);
            setReason('');
          }
        }}
        destructive
        title={t('cancelTitle')}
        description={
          cancelling
            ? t(cancelling.status === 'APPROVED' ? 'cancelBodyApproved' : 'cancelBody', {
                citizen: isolate(cancelling.citizen.name),
                number: cancelling.number ?? '',
              })
            : undefined
        }
        confirmLabel={t('cancelAction')}
        cancelLabel={t('keep')}
        busyLabel={t('cancelling')}
        confirmDisabled={reason.trim().length < ADJUSTMENT_REASON_MIN}
        onConfirm={cancel}
      >
        <Field label={t('reason')} htmlFor="violation-fine-cancel-reason" required>
          <Textarea
            id="violation-fine-cancel-reason"
            rows={3}
            maxLength={VIOLATION_FINE_REASON_MAX}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
