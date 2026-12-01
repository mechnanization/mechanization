'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Pencil, Plus, Power, PowerOff, Tags } from 'lucide-react';
import type { ComplaintCategoryView, ComplaintTeamView } from '@mechanization/shared-schemas';
import { logApiError, reorderComplaintCategories, updateComplaintCategory } from '@/lib/api-client';
import {
  categoryOrderAfterMove,
  categoryUpdateOf,
  complaintKeys,
  complaintText,
  useComplaintCategories,
  useComplaintTeams,
  useComplaintWrite,
  type MoveDirection,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { useTableLabels } from '@/lib/use-table-labels';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { ErrorState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { CategoryDialog } from './category-dialog';
import { ComplaintPriorityBadge } from './report-badges';

/**
 * The problem types residents choose from (D3-401): their order, priority,
 * target time, what a report must carry and which team it goes to. Switched off,
 * never deleted. Moving one sends every type in the new order.
 */
export function CategoriesPanel({
  tenant,
  base,
  token,
  locale,
}: {
  tenant: string;
  base: string;
  token: string;
  locale: string;
}) {
  const t = useTranslations('complaints.settings.categories');
  const toast = useToast();
  const client = useQueryClient();
  const options = { locale, errorMessage: t('loadError') };
  const categories = useComplaintCategories(tenant, base, token, options);
  const teams = useComplaintTeams(tenant, base, token, options);
  const order = useComplaintWrite(t('actionFailed'));
  const [dialog, setDialog] = useState<{ editing: ComplaintCategoryView | null } | null>(null);
  const [switching, setSwitching] = useState<ComplaintCategoryView | null>(null);

  const move = (id: string, direction: MoveDirection): void => {
    const ids = categoryOrderAfterMove(categories.data ?? [], id, direction);
    if (!ids) return;
    void order.run(async () => {
      const answer = await reorderComplaintCategories(tenant, token, locale, { ids });
      await client.cancelQueries({ queryKey: complaintKeys.categories(tenant) });
      client.setQueryData(complaintKeys.categories(tenant), answer);
    });
  };

  const flip = async (): Promise<void> => {
    if (!switching) return;
    try {
      await updateComplaintCategory(
        tenant,
        token,
        locale,
        switching.id,
        categoryUpdateOf(switching, { isActive: !switching.isActive }),
      );
    } catch (caught) {
      logApiError(caught);
      throw new Error(caught instanceof Error ? caught.message : t('actionFailed'));
    }
    toast.success(t(switching.isActive ? 'switchedOff' : 'switchedOn'));
    await client.invalidateQueries({ queryKey: complaintKeys.categories(tenant) });
  };

  const teamName = useMemo(() => {
    const byId = new Map((teams.data ?? []).map((team: ComplaintTeamView) => [team.id, complaintText(team.name, locale)]));
    return (id: string | null): string => (id ? (byId.get(id) ?? '-') : t('noTeam'));
  }, [teams.data, locale, t]);

  const rows = useMemo(
    () => [...(categories.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)),
    [categories.data],
  );

  const columns: ColumnDef<ComplaintCategoryView>[] = [
    {
      id: 'order',
      header: t('columns.order'),
      cell: ({ row }) => {
        const name = complaintText(row.original.name, locale);
        const index = rows.findIndex((item) => item.id === row.original.id);
        return (
          <div className="flex gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('moveUp', { name })}
              title={t('moveUp', { name })}
              disabled={order.busy || index <= 0}
              onClick={() => move(row.original.id, 'up')}
            >
              <ArrowUp className="size-4" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('moveDown', { name })}
              title={t('moveDown', { name })}
              disabled={order.busy || index >= rows.length - 1}
              onClick={() => move(row.original.id, 'down')}
            >
              <ArrowDown className="size-4" aria-hidden />
            </Button>
          </div>
        );
      },
    },
    {
      id: 'name',
      header: t('columns.name'),
      meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
      cell: ({ row }) => {
        const hint = row.original.hint ? complaintText(row.original.hint, locale) : '';
        return (
          <div className="min-w-0 space-y-0.5">
            <p className="break-words font-medium">{complaintText(row.original.name, locale)}</p>
            <p className="text-xs text-muted-foreground">
              <bdi dir="ltr" className="font-mono">
                {row.original.key}
              </bdi>
            </p>
            {hint ? <p className="break-words text-xs text-muted-foreground">{hint}</p> : null}
          </div>
        );
      },
    },
    {
      id: 'priority',
      header: t('columns.priority'),
      cell: ({ row }) => <ComplaintPriorityBadge priority={row.original.defaultPriority} locale={locale} />,
    },
    {
      id: 'target',
      header: t('columns.target'),
      cell: ({ row }) =>
        row.original.targetResolutionHours === null ? (
          <span className="text-muted-foreground">{t('noTarget')}</span>
        ) : (
          <span className="tabular-nums">{t('hours', { count: row.original.targetResolutionHours })}</span>
        ),
    },
    {
      id: 'requires',
      header: t('columns.requires'),
      cell: ({ row }) => {
        const { requiresPhoto, requiresLocation } = row.original;
        if (!requiresPhoto && !requiresLocation) return <span className="text-muted-foreground">{t('requiresNothing')}</span>;
        return (
          <div className="flex flex-wrap gap-1">
            {requiresPhoto ? <Badge variant="soft-muted">{t('photo')}</Badge> : null}
            {requiresLocation ? <Badge variant="soft-muted">{t('location')}</Badge> : null}
          </div>
        );
      },
    },
    {
      id: 'team',
      header: t('columns.team'),
      cell: ({ row }) => teamName(row.original.defaultTeamId),
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: ({ row }) => (
        <Badge variant={row.original.isActive ? 'soft-success' : 'soft-muted'}>
          {t(row.original.isActive ? 'active' : 'inactive')}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: t('columns.actions'),
      meta: { mobile: 'actions' },
      cell: ({ row }) => {
        const category = row.original;
        const name = complaintText(category.name, locale);
        const toggle = category.isActive ? 'switchOff' : 'switchOn';
        return (
          <div className="flex justify-end gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('editNamed', { name })}
              title={t('editNamed', { name })}
              onClick={() => setDialog({ editing: category })}
            >
              <Pencil className="size-4" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t(`${toggle}Named`, { name })}
              title={t(`${toggle}Named`, { name })}
              onClick={() => setSwitching(category)}
            >
              {category.isActive ? <PowerOff className="size-4" aria-hidden /> : <Power className="size-4" aria-hidden />}
            </Button>
          </div>
        );
      },
    },
  ];

  const tableLabels = useTableLabels({ empty: t('empty') });
  const view = readView(categories.data, categories.error);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t('intro')}</p>
        <Button onClick={() => setDialog({ editing: null })} disabled={!teams.data}>
          <Plus className="size-4" aria-hidden />
          {t('add')}
        </Button>
      </div>
      {order.failure ? (
        <Alert variant="destructive" live="alert">
          {order.failure}
        </Alert>
      ) : null}
      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={categories.refusal ?? view.refreshFailed} onRetry={categories.refetch} />
      ) : null}
      <Card>
        <CardContent className="p-0">
          {view.state === 'failed' ? (
            <ErrorState
              title={t('loadErrorTitle')}
              description={categories.refusal ?? view.error}
              offline={categories.offline}
              onRetry={categories.refetch}
            />
          ) : (
            <DataTable
              className="rounded-none border-0 shadow-none"
              columns={columns}
              data={rows}
              labels={tableLabels}
              getRowId={(category) => category.id}
              searchable={false}
              sortable={false}
              paginated={false}
              loading={view.state === 'loading'}
              emptyIcon={<Tags className="size-6" aria-hidden />}
            />
          )}
        </CardContent>
      </Card>

      {dialog && teams.data ? (
        <CategoryDialog
          tenant={tenant}
          token={token}
          locale={locale}
          editing={dialog.editing}
          teams={teams.data}
          onClose={() => setDialog(null)}
        />
      ) : null}
      <ConfirmDialog
        open={switching !== null}
        onOpenChange={(open) => (open ? undefined : setSwitching(null))}
        title={t(switching?.isActive ? 'switchOffTitle' : 'switchOnTitle', {
          name: switching ? complaintText(switching.name, locale) : '',
        })}
        description={t(switching?.isActive ? 'switchOffDescription' : 'switchOnDescription')}
        destructive={Boolean(switching?.isActive)}
        confirmLabel={t(switching?.isActive ? 'switchOff' : 'switchOn')}
        cancelLabel={t('cancel')}
        busyLabel={t('working')}
        onConfirm={flip}
      />
    </div>
  );
}
