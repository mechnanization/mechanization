'use client';

import { useMemo, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { municipalToday, type ComplaintCategoryStats, type ComplaintStatsView } from '@mechanization/shared-schemas';
import {
  COMPLAINT_STATS_PRESETS,
  complaintText,
  durationOfHours,
  statsPeriodOf,
  statsPeriodProblem,
  useComplaintStats,
  type ComplaintStatsPreset,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { param } from '@/lib/url-state';
import { useTableLabels } from '@/lib/use-table-labels';
import { useUrlState } from '@/lib/use-url-state';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DataTable } from '@/components/ui/data-table';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { ErrorState, LoadingState } from '@/components/ui/states';

const PERIOD = {
  period: param.oneOf(COMPLAINT_STATS_PRESETS, '30d'),
  from: param.date(),
  to: param.date(),
};

/**
 * The numbers of a period (D3-439): what arrived, was resolved and rejected in
 * it; what is open now; the average first reply, resolution and rating; and each
 * problem type's share, as a table. The period is on the municipality's calendar.
 */
export function ComplaintStats({
  tenant,
  base,
  locale,
  token,
}: {
  tenant: string;
  base: string;
  locale: string;
  token: string;
}) {
  const t = useTranslations('complaints.stats');
  const [values, setValues] = useUrlState(PERIOD);
  const period = statsPeriodOf(values.period, { from: values.from, to: values.to });
  const problem = statsPeriodProblem(period);
  const stats = useComplaintStats(tenant, base, token, period, { locale, errorMessage: t('loadError') });
  const view = readView(stats.data, stats.error);
  const today = municipalToday();

  const choose = (preset: ComplaintStatsPreset): void => {
    // A custom period starts on the days on screen, so its pickers are never empty.
    if (preset === 'custom') setValues({ period: preset, from: period.from, to: period.to });
    else setValues({ period: preset, from: '', to: '' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <SegmentedControl
          aria-label={t('periodLabel')}
          value={values.period}
          options={COMPLAINT_STATS_PRESETS.map((preset) => ({ value: preset, label: t(`presets.${preset}`) }))}
          onChange={(value) => choose(value as ComplaintStatsPreset)}
          fullWidth={false}
        />
        {values.period === 'custom' ? (
          <div className="grid w-full grid-cols-2 gap-3 sm:w-auto sm:grid-cols-[12rem_12rem]">
            <Field htmlFor="complaint-stats-from" label={t('from')} required>
              <DatePicker
                id="complaint-stats-from"
                locale={locale === 'en' ? 'en' : 'ar'}
                value={values.from}
                max={values.to || today}
                onChange={(from) => setValues({ from })}
              />
            </Field>
            <Field htmlFor="complaint-stats-to" label={t('to')} required>
              <DatePicker
                id="complaint-stats-to"
                locale={locale === 'en' ? 'en' : 'ar'}
                value={values.to}
                min={values.from || undefined}
                max={today}
                onChange={(to) => setValues({ to })}
              />
            </Field>
          </div>
        ) : null}
      </div>

      {problem ? (
        <Alert variant="warning" live="status">
          {t(`problems.${problem}`)}
        </Alert>
      ) : view.state === 'loading' ? (
        <LoadingState />
      ) : view.state === 'failed' ? (
        <ErrorState
          title={t('loadErrorTitle')}
          description={stats.refusal ?? view.error}
          offline={stats.offline}
          onRetry={stats.refetch}
        />
      ) : (
        <>
          {view.refreshFailed ? (
            <RefreshFailedAlert message={stats.refusal ?? view.refreshFailed} onRetry={stats.refetch} />
          ) : null}
          <Figures stats={view.data} />
          <ByCategory rows={view.data.byCategory} locale={locale} loading={stats.fetching && !stats.data} />
        </>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Figures({ stats }: { stats: ComplaintStatsView }) {
  const t = useTranslations('complaints.stats');
  const count = (value: number) => value.toLocaleString('en-US');
  const duration = (hours: number | null) => {
    const read = durationOfHours(hours);
    return read ? t(`durations.${read.unit}`, { value: read.value }) : t('none');
  };
  return (
    <div className="space-y-4">
      <Group title={t('period')}>
        <StatStrip>
          <StatItem value={count(stats.submitted)} label={t('submitted')} />
          <StatItem value={count(stats.resolved)} label={t('resolved')} />
          <StatItem value={count(stats.rejected)} label={t('rejected')} />
        </StatStrip>
      </Group>
      <Group title={t('now')}>
        <StatStrip>
          <StatItem value={count(stats.openNew)} label={t('openNew')} />
          <StatItem value={count(stats.openInProgress)} label={t('openInProgress')} />
          <StatItem
            value={count(stats.overdue)}
            label={t('overdue')}
            className={stats.overdue > 0 ? 'text-destructive' : undefined}
          />
        </StatStrip>
      </Group>
      <Group title={t('averages')}>
        <StatStrip>
          <StatItem value={duration(stats.averageFirstResponseHours)} label={t('firstResponse')} />
          <StatItem value={duration(stats.averageResolutionHours)} label={t('resolution')} />
          <StatItem
            value={
              stats.averageRating === null
                ? t('none')
                : t('ratingValue', { value: Math.round(stats.averageRating * 10) / 10 })
            }
            label={t('rating')}
            hint={t('ratings', { count: stats.ratings })}
          />
        </StatStrip>
      </Group>
    </div>
  );
}

function ByCategory({ rows, locale, loading }: { rows: ComplaintCategoryStats[]; locale: string; loading: boolean }) {
  const t = useTranslations('complaints.stats');
  const tableLabels = useTableLabels({ empty: t('noReports') });
  const columns = useMemo<ColumnDef<ComplaintCategoryStats>[]>(
    () => [
      {
        id: 'category',
        header: t('columns.category'),
        meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
        cell: ({ row }) => complaintText(row.original.name, locale),
      },
      {
        id: 'submitted',
        header: t('columns.submitted'),
        cell: ({ row }) => <span className="tabular-nums">{row.original.submitted.toLocaleString('en-US')}</span>,
      },
      {
        id: 'resolved',
        header: t('columns.resolved'),
        cell: ({ row }) => <span className="tabular-nums">{row.original.resolved.toLocaleString('en-US')}</span>,
      },
      {
        id: 'open',
        header: t('columns.openNow'),
        cell: ({ row }) => <span className="tabular-nums">{row.original.openNow.toLocaleString('en-US')}</span>,
      },
    ],
    [t, locale],
  );
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">{t('byCategory')}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          className="rounded-none border-0 border-t shadow-none"
          columns={columns}
          data={rows}
          labels={tableLabels}
          getRowId={(row) => row.categoryId}
          searchable={false}
          sortable={false}
          paginated={false}
          loading={loading}
        />
      </CardContent>
    </Card>
  );
}
