'use client';

import { use, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { CalendarOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { publicHolidayName, type PublicHolidayView } from '@mechanization/shared-schemas';
import { ApiRequestError, deletePublicHoliday, logApiError } from '@/lib/api-client';
import { formatDayLong } from '@/lib/dates';
import { usePublicHolidays } from '@/lib/public-holidays';
import { FEE_TYPE_ADMIN_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffSession } from '@/lib/use-staff-session';
import { useTableLabels } from '@/lib/use-table-labels';
import { readView } from '@/lib/read-view';
import { PublicHolidayDialog } from '@/components/admin/public-holidays/public-holiday-dialog';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { useToast } from '@/components/ui/toast';

/**
 * «العطل الرسمية» — the days the municipality's office is closed (migration 0132; BF-80;
 * docs/billing-charges-plan.md §8). Art. 107 gives two months to pay a fee; when the last day falls on a weekend
 * or on a day listed here, the citizen has until the next working day, and art. 109's 2% a month starts after it.
 * The nightly late-penalty job reads this list, so a day added late still corrects a penalty raised before it.
 *
 * Read by every staff role; kept by the manager (`FEE_TYPE_ADMIN_ROLES`), who adds, corrects and deletes a day.
 */
export default function PublicHolidaysPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('publicHolidays');
  const toast = useToast();
  const queryClient = useQueryClient();
  const { token, user } = useStaffSession(tenant, base);
  const canEdit = user ? hasRole(FEE_TYPE_ADMIN_ROLES, user.role) : false;

  const query = usePublicHolidays(tenant, base, token, { errorMessage: t('loadError') });
  const holidays = useMemo(() => query.data ?? [], [query.data]);
  /** A failed first read is the table's; a failed re-read keeps the rows with a notice (PAGE-09). */
  const list = readView(query.data, query.error);

  /** The dialog: undefined closed, null adding, a holiday correcting it. */
  const [editing, setEditing] = useState<PublicHolidayView | null | undefined>(undefined);
  const [removing, setRemoving] = useState<PublicHolidayView | null>(null);
  const inFlight = useRef(false);

  const remove = async (): Promise<void> => {
    if (!token || !removing || inFlight.current) return;
    inFlight.current = true;
    try {
      await deletePublicHoliday(tenant, token, removing.id);
      toast.success(t('deleted', { name: publicHolidayName(removing, locale) }));
      setRemoving(null);
      await queryClient.invalidateQueries({ queryKey: ['public-holidays', tenant] });
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof ApiRequestError ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current = false;
    }
  };

  const tableLabels = useTableLabels({ empty: t('empty') });

  const columns = useMemo<ColumnDef<PublicHolidayView>[]>(
    () => [
      {
        id: 'day',
        header: t('columns.day'),
        meta: { mobile: 'primary' },
        cell: ({ row }) => <span className="font-medium">{formatDayLong(row.original.day, locale)}</span>,
      },
      {
        id: 'name',
        header: t('columns.name'),
        meta: { cellClassName: 'whitespace-normal' },
        cell: ({ row }) => (
          <div className="min-w-0 space-y-0.5">
            <p>{row.original.nameAr}</p>
            {row.original.nameEn ? (
              <p className="text-xs text-muted-foreground" dir="ltr">
                {row.original.nameEn}
              </p>
            ) : null}
          </div>
        ),
      },
      ...(canEdit
        ? [
            {
              id: 'actions',
              header: t('columns.actions'),
              enableSorting: false,
              meta: { align: 'end' as const, mobile: 'actions' as const },
              cell: ({ row }: { row: { original: PublicHolidayView } }) => (
                <div className="flex flex-wrap items-center justify-end gap-1">
                  <Button variant="ghost" size="sm" className="!w-auto" onClick={() => setEditing(row.original)}>
                    <Pencil className="size-4" aria-hidden />
                    {t('edit')}
                  </Button>
                  <Button variant="ghost" size="sm" className="!w-auto" onClick={() => setRemoving(row.original)}>
                    <Trash2 className="size-4" aria-hidden />
                    {t('delete')}
                  </Button>
                </div>
              ),
            } satisfies ColumnDef<PublicHolidayView>,
          ]
        : []),
    ],
    [t, locale, canEdit],
  );

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/fees`} label={t('back')} />

      <PageHeader
        icon={CalendarOff}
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
        data={holidays}
        labels={tableLabels}
        getRowId={(holiday) => holiday.id}
        searchable={false}
        sortable={false}
        paginated={false}
        loading={query.loading}
        error={list.state === 'failed' ? list.error : null}
        onRetry={query.refetch}
      />

      {editing !== undefined && token ? (
        <PublicHolidayDialog tenant={tenant} token={token} locale={locale} editing={editing} onClose={() => setEditing(undefined)} />
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        destructive
        title={t('deleteTitle', { name: removing ? publicHolidayName(removing, locale) : '' })}
        description={t('deleteBody')}
        confirmLabel={t('delete')}
        cancelLabel={t('cancel')}
        onConfirm={remove}
      />
    </div>
  );
}
