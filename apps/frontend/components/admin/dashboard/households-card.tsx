'use client';

import { useTranslations } from 'next-intl';
import { TriangleAlert, UsersRound } from 'lucide-react';
import type { DashboardAnalytics } from '@/lib/api-client';
import { count, familyBuckets, householdShape } from '@/lib/dashboard-figures';
import { ChartCard, ColumnChart } from '@/components/admin/charts';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';

/** How large the town's households are, and how far the population figure can be trusted. */
export function HouseholdsCard({ data }: { data: DashboardAnalytics | undefined }) {
  const t = useTranslations('dashboard');
  /** Household sizes, bucketed, ordered, and zero-filled so gaps show as gaps. */
  const buckets = familyBuckets(data?.familySizes).map((bucket) => ({
    label: bucket.label,
    title: t(bucket.capped ? 'analytics.familyBucketCapped' : 'analytics.familyBucket', { size: bucket.size }),
    value: bucket.value,
  }));
  const household = householdShape(data?.familySizes);
  const withoutSize = data?.householdsWithoutSize ?? 0;

  return (
    <ChartCard
      className="min-w-0"
      title={t('analytics.familyTitle')}
      description={t('analytics.familyDescription')}
      icon={UsersRound}
      table={{
        columns: [t('analytics.familySize'), t('analytics.familyHouseholds')],
        rows: buckets.map((bucket) => [bucket.title, count(bucket.value)]),
      }}
    >
      <ColumnChart data={buckets} color="var(--viz-series-1)" yLabel={t('analytics.familyHouseholds')} formatValue={(value) => count(value)} />
      <SummaryList className="mt-3">
        <SummaryRow label={t('kpiCommonFamily')}>{household ? t('members', { value: household.mode }) : '—'}</SummaryRow>
        <SummaryRow label={t('kpiGrossRegistered')}>{count(data?.grossRegisteredTotal)}</SummaryRow>
      </SummaryList>
      {withoutSize > 0 ? (
        <div className="mt-2 space-y-1 text-xs leading-relaxed">
          <p className="flex items-start gap-1.5 text-warning">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {t('householdsWithoutSize', { count: withoutSize, shown: count(withoutSize) })}
          </p>
          <p className="text-muted-foreground">{t('householdsZeroNote')}</p>
        </div>
      ) : null}
    </ChartCard>
  );
}
