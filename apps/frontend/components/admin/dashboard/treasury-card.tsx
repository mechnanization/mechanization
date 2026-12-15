'use client';

import { useTranslations } from 'next-intl';
import { Wallet } from 'lucide-react';
import type { DashboardTreasuryStats } from '@mechanization/shared-schemas';
import { currencyUnit, moneyParts } from '@/lib/currency';
import { count, moneyAxis, monthLabels } from '@/lib/dashboard-figures';
import { formatDay } from '@/lib/dates';
import { cn } from '@/lib/utils';
import { ChartCard, GroupedColumnChart, type SeriesKey } from '@/components/admin/charts';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Money } from '@/components/ui/money';
import { Skeleton } from '@/components/ui/skeleton';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';

type ActiveTreasury = Extract<DashboardTreasuryStats, { active: true }>;

/**
 * «الخزينة»: what each wallet holds, six months of income and expenses per currency, and the last daily count. Two
 * currencies are never drawn on one plot. It only reads: the treasury's own pages do the work.
 */
export function TreasuryCard({ treasury, locale }: { treasury: DashboardTreasuryStats | undefined; locale: string }) {
  const t = useTranslations('dashboard.treasury');
  const tUnit = useTranslations('dashboard.moneyUnit');

  if (!treasury?.active) {
    return (
      <DashboardCard title={t('title')} description={t('description')}>
        {treasury ? <p className="text-sm text-muted-foreground">{t('inactive')}</p> : <Skeleton className="h-32 w-full" />}
      </DashboardCard>
    );
  }

  const balances = (
    <SummaryList>
      {treasury.wallets.map((wallet) => (
        <SummaryRow key={`${wallet.type}·${wallet.currency}·${wallet.name}`} label={wallet.name}>
          <Money amount={wallet.balance} currency={wallet.currency} locale={locale} exact wrap />
        </SummaryRow>
      ))}
      {treasury.heldByCollectors.map((held) => (
        <SummaryRow key={held.currency} label={t('heldByCollectors')}>
          <Money amount={held.amount} currency={held.currency} locale={locale} exact wrap />
        </SummaryRow>
      ))}
      <SummaryRow label={t('pendingRequests')}>{count(treasury.pendingExpenseRequests)}</SummaryRow>
    </SummaryList>
  );
  const lastCount = <LastCount lastCount={treasury.lastCount} locale={locale} />;

  if (treasury.byMonth.length === 0) {
    return (
      <DashboardCard title={t('title')} description={t('description')}>
        {balances}
        <p className="text-sm text-muted-foreground">{t('noMovement')}</p>
        {lastCount}
      </DashboardCard>
    );
  }

  const series: SeriesKey[] = [
    { label: t('income'), color: 'var(--viz-series-1)' },
    { label: t('expenses'), color: 'var(--viz-series-2)' },
  ];
  const several = treasury.byMonth.length > 1;
  /** The table and the tooltip take strings, so the figure is isolated here: a bare minus drifts to its far side in Arabic. */
  const money = (amount: number, currency: string) => {
    const { figure, unit } = moneyParts(amount, currency, locale);
    return `\u2066${figure}\u2069 ${unit}`;
  };
  const cell = (amount: number | null, currency: string) => (amount === null ? '—' : money(amount, currency));
  const hasNegative = treasury.byMonth.some(({ months }) => months.some((month) => (month.income ?? 0) < 0));

  return (
    <ChartCard
      className="min-w-0"
      title={t('title')}
      description={t('description')}
      icon={Wallet}
      series={series}
      table={{
        columns: [t('month'), t('income'), t('expenses')],
        rows: treasury.byMonth.flatMap(({ currency, months }) =>
          months.map(({ month, income, expenses }) => [
            several ? `${monthLabels(month, locale).long} · ${currency}` : monthLabels(month, locale).long,
            cell(income, currency),
            cell(expenses, currency),
          ]),
        ),
      }}
    >
      <div className="space-y-4">
        {balances}
        {treasury.byMonth.map(({ currency, months }) => {
          // A month that ended before the go-live has no figures, so it gets no column rather than a zero one.
          const drawn = months.flatMap(({ month, income, expenses }) => {
            if (income === null || expenses === null) return [];
            const { short, long } = monthLabels(month, locale);
            return [{ label: short, title: long, values: [income, expenses] }];
          });
          const scale = moneyAxis(Math.max(...drawn.flatMap((month) => month.values), 0));
          // The scale words are ليرة's; another currency keeps its own unit and compact ticks.
          const unit = currency === 'LBP' ? tUnit(scale.unit) : currencyUnit(currency, locale);
          const divisor = currency === 'LBP' ? scale.divisor : 1;
          return (
            <div key={currency}>
              <p className="mb-3 text-xs text-muted-foreground">{t('amountsIn', { unit })}</p>
              <GroupedColumnChart
                data={drawn}
                series={series}
                yLabel={t('amountsIn', { unit })}
                formatValue={(value) => money(value, currency)}
                formatTick={(value) =>
                  (value / divisor).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })
                }
              />
            </div>
          );
        })}
        {hasNegative ? <p className="text-xs text-muted-foreground">{t('negativeNote')}</p> : null}
        {lastCount}
      </div>
    </ChartCard>
  );
}

/** The latest counted day: «مطابق», or each wallet that differs, in words as well as colour. The words carry the direction, so the figure has no sign. */
function LastCount({ lastCount, locale }: { lastCount: ActiveTreasury['lastCount']; locale: string }) {
  const t = useTranslations('dashboard.treasury');
  if (!lastCount) return <p className="border-t pt-3 text-xs text-muted-foreground">{t('neverCounted')}</p>;
  const differing = lastCount.wallets.filter((wallet) => wallet.difference !== 0);

  return (
    <div className="space-y-1 border-t pt-3 text-xs">
      <p className="text-muted-foreground">
        {t('lastCount', { date: formatDay(lastCount.date) })}
        {differing.length === 0 ? <span className="font-semibold text-success"> · {t('matched')}</span> : null}
      </p>
      {differing.length > 0 ? (
        <ul className="space-y-1">
          {differing.map((wallet) => (
            <li
              key={`${wallet.type}·${wallet.currency}·${wallet.name}`}
              className={cn('flex flex-wrap items-center justify-between gap-x-3 font-semibold', wallet.difference < 0 ? 'text-destructive' : 'text-warning')}
            >
              <bdi>{wallet.name}</bdi>
              <span>
                {wallet.difference < 0 ? t('short') : t('over')}{' '}
                <Money amount={Math.abs(wallet.difference)} currency={wallet.currency} locale={locale} exact />
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
