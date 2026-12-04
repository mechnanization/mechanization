'use client';

import { use, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Pencil, Plus, Power, Tags } from 'lucide-react';
import { feeTypeName, getLabels, type FeeTypeView } from '@mechanization/shared-schemas';
import { ApiRequestError, logApiError, updateFeeType } from '@/lib/api-client';
import { useFeeTypes } from '@/lib/fee-types';
import { FEE_TYPE_ADMIN_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffSession } from '@/lib/use-staff-session';
import { useTableLabels } from '@/lib/use-table-labels';
import { readView } from '@/lib/read-view';
import { FeeTypeDialog } from '@/components/admin/fee-types/fee-type-dialog';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';

/**
 * «أنواع الرسوم» — the fees the municipality bills (migration 0127; BF-28;
 * docs/billing-charges-plan.md §6): the two system types the migration seeds
 * (القيمة التأجيرية, رسم صيانة الأرصفة والمجارير), then the ones the manager
 * adds, each with its frequency, who bears it by default, its legal basis, and
 * how many notices were issued for it.
 *
 * Read by every staff role (`GET fee-types`); the notice wizard offers the
 * active ones (BF-29). The manager adds, edits, switches off and on
 * (`FEE_TYPE_ADMIN_ROLES`); a type is never deleted, and one a notice was issued
 * for keeps its frequency.
 */
export default function FeeTypesPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('feeTypes');
  const labels = getLabels(locale);
  const toast = useToast();
  const queryClient = useQueryClient();
  const { token, user } = useStaffSession(tenant, base);
  const canEdit = user ? hasRole(FEE_TYPE_ADMIN_ROLES, user.role) : false;

  const query = useFeeTypes(tenant, base, token, { includeInactive: true, errorMessage: t('loadError') });
  const types = useMemo(() => query.data ?? [], [query.data]);
  /** A failed first read is the table's; a failed re-read keeps the rows with a notice (PAGE-09). */
  const list = readView(query.data, query.error);

  /** The dialog: undefined closed, null adding, a type editing it. */
  const [editing, setEditing] = useState<FeeTypeView | null | undefined>(undefined);
  const [toggling, setToggling] = useState<FeeTypeView | null>(null);
  const inFlight = useRef(false);

  /** «إيقاف» / «إعادة تفعيل»: offered on new notices or not; kept on the notices issued for it. */
  const toggle = async (): Promise<void> => {
    if (!token || !toggling || inFlight.current) return;
    inFlight.current = true;
    try {
      await updateFeeType(tenant, token, toggling.id, { isActive: !toggling.isActive });
      toast.success(t(toggling.isActive ? 'deactivated' : 'activated', { name: feeTypeName(toggling, locale) }));
      setToggling(null);
      await queryClient.invalidateQueries({ queryKey: ['fee-types', tenant] });
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof ApiRequestError ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current = false;
    }
  };

  const tableLabels = useTableLabels({ empty: t('empty') });

  const columns = useMemo<ColumnDef<FeeTypeView>[]>(
    () => [
      {
        id: 'name',
        header: t('columns.name'),
        meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p className="font-medium">{row.original.nameAr}</p>
            {row.original.nameEn ? (
              <p className="text-xs text-muted-foreground" dir="ltr">
                {row.original.nameEn}
              </p>
            ) : null}
            {row.original.legalBasis ? <p className="text-xs text-muted-foreground">{row.original.legalBasis}</p> : null}
          </div>
        ),
      },
      {
        id: 'frequency',
        header: t('columns.frequency'),
        cell: ({ row }) => <CellTag>{labels.feeFrequency[row.original.frequency]}</CellTag>,
      },
      {
        id: 'bearer',
        header: t('columns.bearer'),
        meta: { mobile: 'hide' },
        cell: ({ row }) => <CellTag tone="muted">{labels.feeBearer[row.original.defaultBearer]}</CellTag>,
      },
      {
        id: 'kind',
        header: t('columns.kind'),
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {/* The word carries the state; the colour only repeats it (COL-3). */}
            <Badge variant={row.original.isSystem ? 'soft-info' : 'soft-default'}>
              {row.original.isSystem ? t('system') : t('custom')}
            </Badge>
            {row.original.lateFeeApplies ? null : <Badge variant="soft-muted">{t('noLateFee')}</Badge>}
            {row.original.isActive ? null : <Badge variant="soft-muted">{t('inactive')}</Badge>}
          </div>
        ),
      },
      {
        id: 'count',
        header: t('columns.notices'),
        meta: { align: 'end' as const },
        cell: ({ row }) => <span className="tabular-nums">{row.original.noticeCount.toLocaleString('en-US')}</span>,
      },
      ...(canEdit
        ? [
            {
              id: 'actions',
              header: t('columns.actions'),
              enableSorting: false,
              meta: { align: 'end' as const, mobile: 'actions' as const },
              cell: ({ row }: { row: { original: FeeTypeView } }) => (
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <Button variant="ghost" size="sm" className="!w-auto" onClick={() => setEditing(row.original)}>
                    <Pencil className="size-4" aria-hidden />
                    {t('edit')}
                  </Button>
                  <Button variant="ghost" size="sm" className="!w-auto" onClick={() => setToggling(row.original)}>
                    <Power className="size-4" aria-hidden />
                    {row.original.isActive ? t('deactivate') : t('activate')}
                  </Button>
                </div>
              ),
            } satisfies ColumnDef<FeeTypeView>,
          ]
        : []),
    ],
    [t, labels, canEdit],
  );

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/fees`} label={t('back')} />

      <PageHeader
        icon={Tags}
        title={t('title')}
        actions={
          canEdit ? (
            <Button onClick={() => setEditing(null)}>
              <Plus className="size-4" aria-hidden />
              {t('add')}
            </Button>
          ) : null
        }
      />

      <p className="max-w-3xl text-sm text-muted-foreground">{t('intro')}</p>

      {list.state === 'ready' && list.refreshFailed ? (
        <RefreshFailedAlert message={list.refreshFailed} onRetry={query.refetch} />
      ) : null}

      {/* `DataTable` draws its own frame; a card around it would be the double frame BAN-4 refuses. */}
      <DataTable
        columns={columns}
        data={types}
        labels={tableLabels}
        getRowId={(type) => type.id}
        searchable={false}
        sortable={false}
        paginated={false}
        loading={query.loading}
        error={list.state === 'failed' ? list.error : null}
        onRetry={query.refetch}
      />

      {editing !== undefined && token ? (
        <FeeTypeDialog tenant={tenant} token={token} locale={locale} editing={editing} onClose={() => setEditing(undefined)} />
      ) : null}

      <ConfirmDialog
        open={toggling !== null}
        onOpenChange={(next) => {
          if (!next) setToggling(null);
        }}
        destructive={false}
        title={t(toggling?.isActive ? 'deactivateTitle' : 'activateTitle', { name: toggling ? feeTypeName(toggling, locale) : '' })}
        description={t(toggling?.isActive ? 'deactivateBody' : 'activateBody')}
        confirmLabel={toggling?.isActive ? t('deactivate') : t('activate')}
        cancelLabel={t('cancel')}
        onConfirm={toggle}
      />
    </div>
  );
}
