'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { COMPLAINT_STAGE, getLabels, type ComplaintStage, type ComplaintStatusView } from '@mechanization/shared-schemas';
import { reorderComplaintStatuses } from '@/lib/api-client';
import {
  complaintKeys,
  complaintText,
  complaintToneVariant,
  statusOrderAfterMove,
  statusesOfTab,
  useComplaintStatuses,
  useComplaintWrite,
  type MoveDirection,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { RemoveStatusDialog, StatusFormDialog } from './status-dialogs';

/**
 * The statuses a report goes through (D3-402), stage by stage, each in its own
 * order; the one new reports start in is marked. A removed status that reports
 * once had is listed apart, read only.
 */
export function StatusesPanel({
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
  const t = useTranslations('complaints.settings.statuses');
  const labels = getLabels(locale);
  const client = useQueryClient();
  const statuses = useComplaintStatuses(tenant, base, token, { locale, errorMessage: t('loadError') });
  const order = useComplaintWrite(t('actionFailed'));
  const [form, setForm] = useState<{ editing: ComplaintStatusView | null; stage: ComplaintStage } | null>(null);
  const [removing, setRemoving] = useState<ComplaintStatusView | null>(null);

  const view = readView(statuses.data, statuses.error);
  if (view.state === 'loading') return <LoadingState />;
  if (view.state === 'failed') {
    return (
      <ErrorState
        title={t('loadErrorTitle')}
        description={statuses.refusal ?? view.error}
        offline={statuses.offline}
        onRetry={statuses.refetch}
      />
    );
  }
  const all = view.data;
  const retired = all.filter((status) => status.retiredAt !== null);
  const nameOf = (id: string | null): string => {
    const found = all.find((status) => status.id === id);
    return found ? complaintText(found.name, locale) : '-';
  };

  const move = (id: string, direction: MoveDirection): void => {
    const ids = statusOrderAfterMove(all, id, direction);
    if (!ids) return;
    void order.run(async () => {
      await reorderComplaintStatuses(tenant, token, locale, { ids });
      // The answer lists the active ones only: the retired are read again with them.
      await client.invalidateQueries({ queryKey: complaintKeys.statuses(tenant) });
    });
  };

  return (
    <div className="space-y-4">
      <p className="max-w-2xl text-sm text-muted-foreground">{t('intro')}</p>
      {order.failure ? (
        <Alert variant="destructive" live="alert">
          {order.failure}
        </Alert>
      ) : null}
      {view.refreshFailed ? (
        <RefreshFailedAlert message={statuses.refusal ?? view.refreshFailed} onRetry={statuses.refetch} />
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {COMPLAINT_STAGE.map((stage) => {
          const inStage = statusesOfTab(all, stage);
          return (
            <Card key={stage}>
              <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-3">
                <CardTitle className="text-base font-semibold">{labels.complaintStage[stage]}</CardTitle>
                <Button variant="outline" size="sm" onClick={() => setForm({ editing: null, stage })}>
                  <Plus className="size-4" aria-hidden />
                  {t('add')}
                </Button>
              </CardHeader>
              <CardContent>
                {inStage.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('emptyStage')}</p>
                ) : (
                  <ul className="divide-y">
                    {inStage.map((status, index) => {
                      const name = complaintText(status.name, locale);
                      return (
                        <li key={status.id} className="flex flex-wrap items-center gap-2 py-2.5 first:pt-0 last:pb-0">
                          <div className="min-w-0 flex-1 space-y-1">
                            <Badge variant={complaintToneVariant(status.tone)}>{name}</Badge>
                            <p className="text-xs text-muted-foreground">
                              <bdi dir="ltr" className="font-mono">
                                {status.key}
                              </bdi>
                              {status.isInitial ? <span> · {t('initial')}</span> : null}
                            </p>
                          </div>
                          <div className="flex gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('moveUp', { name })}
                              title={t('moveUp', { name })}
                              disabled={order.busy || index === 0}
                              onClick={() => move(status.id, 'up')}
                            >
                              <ArrowUp className="size-4" aria-hidden />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('moveDown', { name })}
                              title={t('moveDown', { name })}
                              disabled={order.busy || index === inStage.length - 1}
                              onClick={() => move(status.id, 'down')}
                            >
                              <ArrowDown className="size-4" aria-hidden />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('editNamed', { name })}
                              title={t('editNamed', { name })}
                              onClick={() => setForm({ editing: status, stage })}
                            >
                              <Pencil className="size-4" aria-hidden />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={t('removeNamed', { name })}
                              title={t('removeNamed', { name })}
                              onClick={() => setRemoving(status)}
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {retired.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">{t('retiredTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {retired.map((status) => (
                <li key={status.id} className="flex flex-wrap items-center gap-2 py-2 text-sm first:pt-0 last:pb-0">
                  <Badge variant="soft-muted">{complaintText(status.name, locale)}</Badge>
                  <span className="text-muted-foreground">{labels.complaintStage[status.stage]}</span>
                  {status.replacedById ? (
                    <span className="text-muted-foreground">· {t('replacedBy', { name: nameOf(status.replacedById) })}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {form ? (
        <StatusFormDialog
          tenant={tenant}
          token={token}
          locale={locale}
          editing={form.editing}
          stage={form.stage}
          onClose={() => setForm(null)}
        />
      ) : null}
      {removing ? (
        <RemoveStatusDialog
          tenant={tenant}
          token={token}
          locale={locale}
          status={removing}
          statuses={all}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}
