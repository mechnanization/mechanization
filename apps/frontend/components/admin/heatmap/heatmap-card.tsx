'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { HEATMAP_LAYERS, HEATMAP_MIN_UNITS, type Heatmap, type HeatmapLayer } from '@mechanization/shared-schemas';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { scaleMax } from '@/components/admin/heatmap/heatmap-layers';
import { HeatmapLegend } from '@/components/admin/heatmap/heatmap-legend';
import { Money } from '@/components/ui/money';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { count } from '@/lib/dashboard-figures';
import { readView } from '@/lib/read-view';
import { useHeatmap } from '@/lib/use-heatmap';
import { cn } from '@/lib/utils';

const HeatmapMap = dynamic(() => import('@/components/admin/heatmap/heatmap-map'), {
  ssr: false,
  loading: () => <Skeleton className="size-full" />,
});

/**
 * «الخريطة الحرارية» on لوحة التحكم (DR-18): where the town's people, units, overdue money or survey progress
 * are, by 150 m square. The server sends squares and totals only, and drops a square with too few units.
 */
export function HeatmapCard({
  tenant,
  base,
  token,
  locale,
  feesShown,
}: {
  tenant: string;
  base: string;
  token: string;
  locale: string;
  feesShown: boolean;
}) {
  const t = useTranslations('dashboard.heatmap');
  const tCommon = useTranslations('common');
  const [chosen, setLayer] = useState<HeatmapLayer>('people');
  // The server refuses the overdue layer when Fees is off.
  const layers = HEATMAP_LAYERS.filter((layer) => feesShown || layer !== 'arrears');
  const layer = layers.includes(chosen) ? chosen : 'people';

  const query = useHeatmap(tenant, base, token, layer, t('loadFailed'));
  const view = readView(query.data, query.error);
  const data = view.state === 'ready' ? view.data : undefined;
  return (
    <DashboardCard title={t('title')} description={t('description')}>
      <SegmentedControl
        aria-label={t('layer')}
        value={layer}
        onChange={(value) => setLayer(value as HeatmapLayer)}
        options={layers.map((value) => ({ value, label: t(`layers.${value}`) }))}
      />
      {view.state === 'failed' ? (
        <ErrorState description={view.error} offline={query.offline} onRetry={query.refetch} retryLabel={tCommon('retry')} />
      ) : !data ? (
        <Skeleton className="h-80 w-full" aria-label={t('loading')} />
      ) : (
        <div className={cn('space-y-4 transition-opacity', query.fetching && 'opacity-60')}>
          <HeatmapBody tenant={tenant} token={token} locale={locale} heatmap={data} />
        </div>
      )}
    </DashboardCard>
  );
}

function HeatmapBody({
  tenant,
  token,
  locale,
  heatmap,
}: {
  tenant: string;
  token: string;
  locale: string;
  heatmap: Heatmap & { layer: HeatmapLayer };
}) {
  const t = useTranslations('dashboard.heatmap');
  const { layer, squares, hiddenUnits, unlocatedUnits, valueWithoutUnit, currency, otherCurrencies } = heatmap;
  const max = scaleMax(layer, squares);
  const units = squares.reduce((sum, square) => sum + square.units, 0);
  // A share is averaged over the units, not added up across squares.
  const total =
    layer === 'survey'
      ? squares.reduce((sum, square) => sum + square.value * square.units, 0) / (units || 1)
      : squares.reduce((sum, square) => sum + square.value, 0);

  const figure = (value: number) =>
    currency !== null ? (
      <Money amount={value} currency={currency} locale={locale} />
    ) : (
      <bdi>{layer === 'survey' ? `${Math.round(value * 100)}%` : count(value)}</bdi>
    );
  const top = squares[0];

  return (
    <>
      <p className="sr-only">
        {t('summary', {
          layer: t(`layers.${layer}`),
          squares: count(squares.length),
          units: count(units),
          hidden: count(hiddenUnits),
          unlocated: count(unlocatedUnits),
        })}{' '}
        {layer === 'arrears' ? (
          <>
            {t('total.arrears')} {figure(total)}
          </>
        ) : (
          t(`total.${layer}`, { shown: layer === 'survey' ? `${Math.round(total * 100)}%` : count(total) })
        )}
      </p>
      <div className="relative h-80 overflow-hidden rounded-lg border bg-muted sm:h-96">
        <HeatmapMap tenant={tenant} token={token} locale={locale} squares={squares} max={max} />
      </div>
      {top ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <HeatmapLegend label={t(`legend.${layer}`)} min={figure(0)} max={figure(max)} />
          <p className="text-xs">
            <span className="text-muted-foreground">{t('top')}: </span>
            {figure(top.value)}
            {layer === 'units' ? null : <span> · {t('topUnits', { shown: count(top.units) })}</span>}
          </p>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      )}
      <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
        <p>{t('privacy', { min: String(heatmap.minUnits ?? HEATMAP_MIN_UNITS) })}</p>
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          <span>{t('hidden', { shown: count(hiddenUnits) })}</span>
          <span>{t('unlocated', { shown: count(unlocatedUnits) })}</span>
          {layer === 'people' && valueWithoutUnit > 0 ? <span>{t('noHome', { shown: count(valueWithoutUnit) })}</span> : null}
          {currency !== null && valueWithoutUnit > 0 ? (
            <span>
              {t('noUnit')} {figure(valueWithoutUnit)}
            </span>
          ) : null}
          {otherCurrencies.map((other) => (
            <span key={other.currency}>
              {t('otherCurrency')} <Money amount={other.overdue} currency={other.currency} locale={locale} />
            </span>
          ))}
        </p>
      </div>
    </>
  );
}
