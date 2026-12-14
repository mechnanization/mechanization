'use client';

import { useTranslations } from 'next-intl';
import type { DashboardNonResidentStats } from '@mechanization/shared-schemas';
import type { DashboardAnalytics } from '@/lib/api-client';
import { count, householdShape } from '@/lib/dashboard-figures';
import { Money } from '@/components/ui/money';
import { Skeleton } from '@/components/ui/skeleton';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';

/**
 * The four figures the page opens on: who the municipality serves, what it billed, what it collected, what is overdue.
 * Each cell opens the page that owns its records. With Fees off only the population remains.
 */
export function HeadlineFigures({
  data,
  base,
  locale,
  feesShown,
  buildingsShown,
  nonResidents,
}: {
  data: DashboardAnalytics | undefined;
  base: string;
  locale: string;
  feesShown: boolean;
  buildingsShown: boolean;
  /** For the manager's roles only: the page passes nothing to anyone else. */
  nonResidents: DashboardNonResidentStats | undefined;
}) {
  const t = useTranslations('dashboard');
  const household = householdShape(data?.familySizes);
  const loading = <Skeleton className="h-4 w-24" />;
  /** Exact, not compacted: the cell is a link, so a compacted figure's full value could not be hovered. */
  const money = (amount: number) => <Money amount={amount} locale={locale} exact wrap />;
  const billed = data?.billedTotal ?? 0;
  const collectedPercent = billed > 0 ? Math.round(((data?.collectedTotal ?? 0) / billed) * 100) : 0;
  const overduePercent = billed > 0 ? Math.round(((data?.overdueTotal ?? 0) / billed) * 100) : 0;
  const census = buildingsShown ? data?.census : undefined;

  return (
    <section aria-label={t('keyMetrics')}>
      <StatStrip>
        <StatItem
          label={t('kpiPopulation')}
          href={`${base}/citizens`}
          value={data ? count(data.populationTotal) : loading}
          hint={
            data ? (
              <>
                <span className="block">
                  {[t('strip.families', { families: count(data.citizenRecords) }), household ? t('strip.average', { value: household.average }) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {nonResidents ? (
                  <span className="block">
                    {t('strip.expatriates', { abroad: count(nonResidents.abroad), notAsked: count(nonResidents.notAsked) })}
                  </span>
                ) : null}
              </>
            ) : undefined
          }
        />
        {feesShown ? (
          <StatItem
            label={t('kpiFees')}
            href={`${base}/fees`}
            value={data ? money(billed) : loading}
            hint={census ? t('strip.unitsInBuildings', { units: count(census.unitsTotal), buildings: count(census.buildings) }) : undefined}
          />
        ) : null}
        {feesShown ? (
          <StatItem
            label={t('kpiCollected')}
            href={`${base}/fees`}
            value={data ? money(data.collectedTotal) : loading}
            hint={
              data ? (
                <span className="block space-y-1">
                  <span
                    role="meter"
                    aria-valuenow={collectedPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={t('kpiCollectionRate')}
                    className="mx-auto block h-2 w-24 max-w-full overflow-hidden rounded-full bg-muted"
                  >
                    <span className="block h-full rounded-full" style={{ width: `${Math.min(collectedPercent, 100)}%`, background: 'var(--viz-step-4)' }} />
                  </span>
                  <span className="block">
                    {t('kpiCollectionRate')} {collectedPercent}%
                  </span>
                </span>
              ) : undefined
            }
          />
        ) : null}
        {feesShown ? (
          <StatItem
            label={t('kpiOverdue')}
            href={`${base}/fees`}
            className={data && data.overdueTotal > 0 ? 'text-destructive' : undefined}
            value={data ? money(data.overdueTotal) : loading}
            hint={data ? t('strip.overdue', { bills: count(data.overdueCount), percent: overduePercent }) : undefined}
          />
        ) : null}
      </StatStrip>
    </section>
  );
}
