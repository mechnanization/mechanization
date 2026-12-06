'use client';

import { use, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { navLabel } from '@/components/admin/nav';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { Gavel, Pencil, Plus, Power } from 'lucide-react';
import { violationTypeName, type ViolationTypeView } from '@mechanization/shared-schemas';
import { ApiRequestError, logApiError, updateViolationType } from '@/lib/api-client';
import { VIOLATION_TYPE_ADMIN_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffSession } from '@/lib/use-staff-session';
import { useTableLabels } from '@/lib/use-table-labels';
import { useViolationTypes } from '@/lib/violation-types';
import { readView } from '@/lib/read-view';
import { ViolationTypeDialog } from '@/components/admin/violation-types/violation-type-dialog';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { Money } from '@/components/ui/money';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';

/**
 * «أنواع المخالفات» — what a violation fine may be for (migration 0130; BF-41; docs/billing-charges-plan.md §7), beside
 * «أنواع الرسوم»: a name, the text the fine rests on, the amount the form starts at and how many fines were recorded
 * under it. Every staff role reads it (the fine form offers the active ones); the manager adds, edits, switches off and
 * on (`VIOLATION_TYPE_ADMIN_ROLES`); a type is never deleted, and a fine keeps its type.
 */
export default function ViolationTypesPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('violationTypes');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { token, user } = useStaffSession(tenant, base);
  const canEdit = user ? hasRole(VIOLATION_TYPE_ADMIN_ROLES, user.role) : false;

  const query = useViolationTypes(tenant, base, token, { includeInactive: true, errorMessage: t('loadError') });
  const types = useMemo(() => query.data ?? [], [query.data]);
  /** A failed first read is the table's; a failed re-read keeps the rows with a notice. */
  const list = readView(query.data, query.error);

  /** The dialog: undefined closed, null adding, a type editing it. */
  const [editing, setEditing] = useState<ViolationTypeView | null | undefined>(undefined);
  const [toggling, setToggling] = useState<ViolationTypeView | null>(null);
  const inFlight = useRef(false);

  /** «إيقاف» / «إعادة تفعيل»: offered on a new fine or not; kept on the fines recorded under it. */
  const toggle = async (): Promise<void> => {
    if (!token || !toggling || inFlight.current) return;
    inFlight.current = true;
    try {
      await updateViolationType(tenant, token, toggling.id, { isActive: !toggling.isActive });
      toast.success(t(toggling.isActive ? 'deactivated' : 'activated', { name: violationTypeName(toggling, locale) }));
      setToggling(null);
      await queryClient.invalidateQueries({ queryKey: ['violation-types', tenant] });
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof ApiRequestError ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current = false;
    }
  };

  const tableLabels = useTableLabels({ empty: t('empty') });

  const columns = useMemo<ColumnDef<ViolationTypeView>[]>(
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
        id: 'amount',
        header: t('columns.defaultAmount'),
        meta: { align: 'end' as const },
        cell: ({ row }) =>
          row.original.defaultAmount ? <Money amount={row.original.defaultAmount} locale={locale} exact /> : <span className="text-muted-foreground">—</span>,
      },
      {
        id: 'state',
        header: t('columns.state'),
        meta: { mobile: 'hide' },
        cell: ({ row }) => (
          // The word carries the state; the colour only repeats it (COL-3).
          <Badge variant={row.original.isActive ? 'soft-default' : 'soft-muted'}>{row.original.isActive ? t('active') : t('inactive')}</Badge>
        ),
      },
      {
        id: 'count',
        header: t('columns.fines'),
        meta: { align: 'end' as const },
        cell: ({ row }) => <span className="tabular-nums">{row.original.fineCount.toLocaleString('en-US')}</span>,
      },
      ...(canEdit
        ? [
            {
              id: 'actions',
              header: t('columns.actions'),
              enableSorting: false,
              meta: { align: 'end' as const, mobile: 'actions' as const },
              cell: ({ row }: { row: { original: ViolationTypeView } }) => (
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
            } satisfies ColumnDef<ViolationTypeView>,
          ]
        : []),
    ],
    [t, locale, canEdit],
  );

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/fees/fines`} label={t('back')} />

      <PageHeader
        icon={Gavel}
        title={navLabel('violationTypes', locale)}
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
        <ViolationTypeDialog tenant={tenant} token={token} editing={editing} onClose={() => setEditing(undefined)} />
      ) : null}

      <ConfirmDialog
        open={toggling !== null}
        onOpenChange={(next) => {
          if (!next) setToggling(null);
        }}
        destructive={false}
        title={t(toggling?.isActive ? 'deactivateTitle' : 'activateTitle', { name: toggling ? violationTypeName(toggling, locale) : '' })}
        description={t(toggling?.isActive ? 'deactivateBody' : 'activateBody')}
        confirmLabel={toggling?.isActive ? t('deactivate') : t('activate')}
        cancelLabel={t('cancel')}
        onConfirm={toggle}
      />
    </div>
  );
}
