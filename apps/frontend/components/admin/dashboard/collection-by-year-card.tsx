'use client';

import { useTranslations } from 'next-intl';
import { Percent } from 'lucide-react';
import { getLabels, type DashboardCollectionStats } from '@mechanization/shared-schemas';
import { formatMoney } from '@/lib/currency';
import { collectionYears, methodShares } from '@/lib/dashboard-figures';
import { ChartCard } from '@/components/admin/charts';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';

/** The plot draws the latest years only, as old debts reach far back; the table lists every year. */
const YEARS_DRAWN = 5;
const PLOT_PX = 96;

/** «نسبة التحصيل حسب السنة» by the year a bill fell due, with each payment method's share of the receipts beneath. */
export function CollectionByYearCard({ collection, locale }: { collection: DashboardCollectionStats | undefined; locale: string }) {
  const t = useTranslations('dashboard.collection');
  const methods = getLabels(locale).paymentMethod;

  if (!collection || (collection.byYear.length === 0 && collection.byMethod.length === 0)) {
    return (
      <DashboardCard title={t('title')} description={t('description')}>
        {collection ? <p className="text-sm text-muted-foreground">{t('empty')}</p> : <Skeleton className="h-32 w-full" />}
      </DashboardCard>
    );
  }

  const currencies = collectionYears(collection.byYear);
  const shares = methodShares(collection.byMethod);
  const several = currencies.length > 1;

  return (
    <ChartCard
      className="min-w-0"
      title={t('title')}
      description={t('description')}
      icon={Percent}
      table={{
        columns: [t('year'), t('billed'), t('collected'), t('rate')],
        rows: currencies.flatMap(({ currency, years }) =>
          years.map((row) => [
            several ? `${row.year} · ${currency}` : String(row.year),
            formatMoney(row.billed, currency, locale),
            formatMoney(row.collected, currency, locale),
            row.rate === null ? '—' : `${row.rate}%`,
          ]),
        ),
      }}
    >
      <div className="space-y-4">
        {currencies.map(({ currency, years }) => (
          <div key={currency} className="space-y-2">
            {several ? <p className="text-xs font-medium">{currency}</p> : null}
            <ol className="flex items-end gap-3">
              {years.slice(-YEARS_DRAWN).map((row) => (
                <li key={row.year} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                  <span className="text-sm font-semibold tabular-nums">{row.rate === null ? '—' : `${row.rate}%`}</span>
                  <span
                    aria-hidden
                    className="w-full max-w-12 rounded-t"
                    style={{ height: (Math.min(row.rate ?? 0, 100) / 100) * PLOT_PX, background: 'var(--viz-series-1)' }}
                  />
                  <span className="text-xs tabular-nums text-muted-foreground">{row.year}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      {shares.map(({ currency, shares: held }) => (
        <div key={currency} className="mt-3 border-t pt-3 text-xs text-muted-foreground">
          <p>{shares.length > 1 ? `${t('byMethod')} · ${currency}` : t('byMethod')}</p>
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {held.map((share) => (
              <li key={share.method}>
                <bdi>{methods[share.method]}</bdi> <span className="tabular-nums">{share.percent}%</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </ChartCard>
  );
}
