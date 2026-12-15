'use client';

import { useTranslations } from 'next-intl';
import { TrendingUp } from 'lucide-react';
import type { DashboardAnalytics } from '@/lib/api-client';
import { formatLbp } from '@/lib/currency';
import { count, moneyAxis, monthLabels, monthlyTrend } from '@/lib/dashboard-figures';
import { ChartCard, GroupedColumnChart, type SeriesKey } from '@/components/admin/charts';
import { TrendChip } from '@/components/admin/dashboard/trend-chip';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';

/** Collected against overdue, month by month, with each one's last complete month against the one before. */
export function MonthlyCollectionCard({ data, locale }: { data: DashboardAnalytics | undefined; locale: string }) {
  const t = useTranslations('dashboard');
  const monthly = (data?.monthly ?? []).map((entry) => {
    const { short, long } = monthLabels(entry.month, locale);
    // Collected first, so it sits on the reader's starting side.
    return { label: short, title: long, values: [entry.collected, entry.overdue] };
  });
  const scale = moneyAxis(Math.max(...monthly.flatMap((m) => m.values), 0));
  const unit = t(`moneyUnit.${scale.unit}`);
  const series: SeriesKey[] = [
    { label: t('analytics.collected'), color: 'var(--viz-series-1)' },
    { label: t('analytics.overdue'), color: 'var(--viz-series-2)' },
  ];
  const trends = [
    { key: 'collected' as const, label: t('analytics.collected'), goodWhenUp: true },
    { key: 'overdue' as const, label: t('analytics.overdue'), goodWhenUp: false },
  ].flatMap((entry) => {
    const trend = monthlyTrend(data?.monthly, entry.key, entry.goodWhenUp, locale);
    return trend ? [{ ...entry, ...trend }] : [];
  });

  return (
    <ChartCard
      className="min-w-0"
      title={t('analytics.monthlyTitle')}
      description={t('analytics.monthlyDescription', { unit })}
      icon={TrendingUp}
      series={series}
      table={{
        columns: [t('analytics.month'), t('analytics.collected'), t('analytics.overdue')],
        rows: (data?.monthly ?? []).map((entry) => [
          monthLabels(entry.month, locale).long,
          formatLbp(entry.collected, locale),
          formatLbp(entry.overdue, locale),
        ]),
      }}
    >
      <GroupedColumnChart
        data={monthly}
        series={series}
        yLabel={t('analytics.amountsIn', { unit })}
        formatValue={(value) => formatLbp(value, locale)}
        formatTick={(value) => (value / scale.divisor).toLocaleString('en-US', { maximumFractionDigits: 1 })}
      />
      {trends.length > 0 ? (
        <ul className="mt-3 space-y-1.5 text-xs">
          {trends.map((trend) => (
            <li key={trend.key} className="flex flex-wrap items-center gap-2">
              <span>{trend.label}</span>
              <TrendChip pct={trend.pct} goodWhenUp={trend.goodWhenUp} />
              <span className="text-muted-foreground">{t('trendCaption', { current: trend.current, previous: trend.previous })}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <SummaryList className="mt-3">
        <SummaryRow label={t('kpiUnpaid')}>{data ? formatLbp(data.outstandingTotal, locale) : '—'}</SummaryRow>
        <SummaryRow label={t('kpiPendingReview')}>{count(data?.pendingReviewCount)}</SummaryRow>
        <SummaryRow label={t('kpiProperties')}>{count(data?.propertyTotal)}</SummaryRow>
        <SummaryRow label={t('kpiUnits')}>{count(data?.unitTotal)}</SummaryRow>
      </SummaryList>
    </ChartCard>
  );
}
