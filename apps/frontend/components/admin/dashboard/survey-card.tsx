'use client';

import { useTranslations } from 'next-intl';
import type { DashboardSurveyStats } from '@mechanization/shared-schemas';
import { count, surveyProgress } from '@/lib/dashboard-figures';
import { BarList } from '@/components/admin/dashboard/bar-list';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';

/** «تقدّم المسح حسب القطاع»: the share of each zone's units already surveyed, the units in no zone last. */
export function SurveyCard({ survey }: { survey: DashboardSurveyStats | undefined }) {
  const t = useTranslations('dashboard.survey');
  const progress = survey ? surveyProgress(survey) : undefined;
  const rows = (progress?.rows ?? []).map((row) => ({
    key: row.key,
    label: row.name ?? t('noZone'),
    value: row.percent,
    shown: row.percent === null ? '—' : `${row.percent}%`,
  }));

  return (
    <DashboardCard
      title={t('title')}
      description={progress ? t('total', { surveyed: count(progress.surveyed), units: count(progress.units) }) : t('note')}
    >
      {!progress ? (
        <Skeleton className="h-32 w-full" />
      ) : progress.units === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <BarList rows={rows} max={100} />
          <p className="border-t pt-3 text-xs text-muted-foreground">{t('note')}</p>
        </>
      )}
    </DashboardCard>
  );
}
