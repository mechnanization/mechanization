'use client';

import { useTranslations } from 'next-intl';
import { getLabels, UNIT_STATUS_NOT_STATED, type DashboardUnitStats } from '@mechanization/shared-schemas';
import { count, unitStatusRows, type UnitStatusRowKey } from '@/lib/dashboard-figures';
import { BarList } from '@/components/admin/dashboard/bar-list';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';

/** «حالة الوحدات»: the census units by status, the vacant ones split by their standing vacancy record. */
export function UnitStatusCard({
  units,
  locale,
  feesShown,
}: {
  units: DashboardUnitStats | undefined;
  locale: string;
  feesShown: boolean;
}) {
  const t = useTranslations('dashboard.unitStatus');
  const labels = getLabels(locale).unitStatus;
  const name = (key: UnitStatusRowKey) =>
    key === 'VACANT_CONFIRMED'
      ? t('vacantConfirmed')
      : key === 'VACANT_UNCONFIRMED'
        ? t('vacantUnconfirmed')
        : key === UNIT_STATUS_NOT_STATED
          ? t('notStated')
          : labels[key as keyof typeof labels];
  const rows = units ? unitStatusRows(units).map((row) => ({ ...row, label: name(row.key) })) : [];
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <DashboardCard title={t('title')} description={units ? t('total', { count: total, shown: count(total) }) : t('description')}>
      {!units ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <BarList rows={rows} />
          <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
            {units.vacancy.awaiting > 0 ? <p>{t('awaiting', { count: count(units.vacancy.awaiting) })}</p> : null}
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              {feesShown ? <span>{t('feeExempt', { count: count(units.feeExempt) })}</span> : null}
              <span>{t('withoutArea', { count: count(units.withoutArea) })}</span>
            </p>
          </div>
        </>
      )}
    </DashboardCard>
  );
}
