'use client';

import { useTranslations } from 'next-intl';
import type { DashboardVisitStats } from '@mechanization/shared-schemas';
import { count, dayAndMonth, visitShade, weekdayName } from '@/lib/dashboard-figures';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * «الزيارات الميدانية»: door visits by weekday and week, a busier day drawn darker. It is a table, so the numbers are
 * read as they are and the shade is only a picture of them. The shade stays light enough for the text colour.
 */
export function VisitsCard({ visits, locale }: { visits: DashboardVisitStats | undefined; locale: string }) {
  const t = useTranslations('dashboard.visits');
  const max = Math.max(...(visits?.weeks.flatMap((week) => week.days.map((day) => day ?? 0)) ?? []), 0);

  return (
    <DashboardCard title={t('title')} description={t('description')}>
      {!visits ? (
        <Skeleton className="h-32 w-full" />
      ) : visits.visits === 0 && visits.registrations === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <table className="w-full table-fixed border-separate border-spacing-1 text-xs tabular-nums">
            <caption className="sr-only">{t('caption')}</caption>
            <thead>
              <tr className="text-muted-foreground">
                <th scope="col" className="w-1/4 text-start font-medium">
                  {t('week')}
                </th>
                {visits.weeks.map((week) => (
                  <th key={week.startsOn} scope="col" className="font-medium">
                    <bdi>{dayAndMonth(week.startsOn)}</bdi>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: 7 }, (_, day) => (
                <tr key={day}>
                  <th scope="row" className="text-start font-normal">
                    {weekdayName(day, locale)}
                  </th>
                  {visits.weeks.map((week) => {
                    const value = week.days[day];
                    return value === null || value === undefined ? (
                      <td key={week.startsOn} className="h-6 text-center text-muted-foreground">
                        <span aria-hidden>—</span>
                        <span className="sr-only">{t('toCome')}</span>
                      </td>
                    ) : (
                      <td
                        key={week.startsOn}
                        className="h-6 rounded-sm bg-muted text-center font-medium"
                        style={{ background: visitShade(value, max) }}
                      >
                        {count(value)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
            {visits.averagePerInspectorWeek === null ? null : (
              <p>{t('average', { value: visits.averagePerInspectorWeek.toLocaleString('en-US', { maximumFractionDigits: 1 }) })}</p>
            )}
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              {visits.visits === 0 ? null : (
                <span>
                  {t('noAnswer', {
                    percent: Math.round((visits.noAnswer / visits.visits) * 100),
                    missed: count(visits.noAnswer),
                    visits: count(visits.visits),
                  })}
                </span>
              )}
              <span>{t('registrations', { count: count(visits.registrations) })}</span>
            </p>
          </div>
        </>
      )}
    </DashboardCard>
  );
}
