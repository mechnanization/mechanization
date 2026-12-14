'use client';

import { useTranslations } from 'next-intl';
import { getLabels, REQUEST_STATUS, type DashboardRequestStats } from '@mechanization/shared-schemas';
import { count, days } from '@/lib/dashboard-figures';
import { BarList } from '@/components/admin/dashboard/bar-list';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * «طلبات المعاملات»: the total turnaround first, processing time under it (decision of 2026-12-14), then the requests
 * by status and how old the oldest open one is.
 */
export function RequestsCard({ requests, locale }: { requests: DashboardRequestStats | undefined; locale: string }) {
  const t = useTranslations('dashboard.requests');
  const labels = getLabels(locale).requestStatus;
  const rows = REQUEST_STATUS.map((status) => ({ key: status, label: labels[status], value: requests?.byStatus[status] ?? 0 }));
  const inDays = (value: number) => t('days', { count: value, shown: days(value) });

  return (
    <DashboardCard title={t('title')} description={t('description')}>
      {!requests ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.every((row) => row.value === 0) ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <div>
            <p className="text-xs text-muted-foreground">{t('turnaround')}</p>
            <p className="text-2xl font-semibold tabular-nums">
              {requests.averageTurnaroundDays === null ? '—' : inDays(requests.averageTurnaroundDays)}
            </p>
            {requests.averageTurnaroundDays !== null && requests.averageProcessingDays !== null ? (
              <p className="text-xs text-muted-foreground">
                {t('processing', { duration: inDays(requests.averageProcessingDays) })}
              </p>
            ) : null}
          </div>
          <BarList rows={rows} />
          <p className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            <span>{t('open', { count: requests.open, shown: count(requests.open) })}</span>
            {requests.oldestOpenDays === null ? null : <span>{t('oldest', { duration: inDays(requests.oldestOpenDays) })}</span>}
          </p>
        </>
      )}
    </DashboardCard>
  );
}
