'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import {
  HEATMAP_LAYERS,
  HEATMAP_MIN_UNITS,
  compareUnitTypes,
  isDwellingUnitType,
  unitTypeName,
  type HeatmapLayer,
  type UnitTypeView,
} from '@mechanization/shared-schemas';
import { scaleMax } from '@/components/admin/heatmap/heatmap-layers';
import { HeatmapGaps, HeatmapValue, type LayeredHeatmap } from '@/components/admin/heatmap/heatmap-figures';
import { HeatmapLegend } from '@/components/admin/heatmap/heatmap-legend';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { count } from '@/lib/dashboard-figures';
import { HEATMAP_MIN_UNITS_MAX, HEATMAP_URL } from '@/lib/heatmap-url';
import { readView } from '@/lib/read-view';
import { useUnitTypes } from '@/lib/unit-types';
import { useHeatmap } from '@/lib/use-heatmap';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';

const HeatmapMap = dynamic(() => import('@/components/admin/heatmap/heatmap-map'), {
  ssr: false,
  loading: () => <Skeleton className="size-full" />,
});

/** How long the minimum-units control rests before the map is read again. */
const MIN_DELAY_MS = 300;

/**
 * «الخريطة الحرارية» in full (DR-19): the card's map with the unit types and the minimum number of units to choose.
 * The layer, the types and the minimum are in the address, so a reload keeps them.
 */
export function HeatmapView({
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
  const tUnitTypes = useTranslations('unitTypes');
  const [filters, setFilters] = useUrlState(HEATMAP_URL);
  const [switched, setSwitched] = useState(false);

  // Switched-off types too: units filed under one are still counted, and an address may name it.
  const types = useUnitTypes(tenant, base, token, { includeInactive: true, errorMessage: tUnitTypes('loadError') });
  const known: readonly UnitTypeView[] = types.data ?? [];
  // An id the list does not carry is dropped: the server refuses one it does not know.
  const chosenIds = types.data ? filters.types.filter((id) => known.some((type) => type.id === id)) : filters.types;
  const chosen = known.filter((type) => chosenIds.includes(type.id));
  const isBusiness = (type: UnitTypeView) => !isDwellingUnitType(type.baseType);
  const chips = [...known].filter((type) => type.isActive || chosenIds.includes(type.id)).sort(compareUnitTypes);

  // The server refuses the overdue layer when Fees is off.
  const layers = HEATMAP_LAYERS.filter((value) => feesShown || value !== 'arrears');
  const asked = layers.includes(filters.layer) ? filters.layer : 'people';
  // Nobody lives in a business: the people layer has nothing to show for one.
  const forced = asked === 'people' && chosen.some(isBusiness);
  const layer: HeatmapLayer = forced ? 'units' : asked;
  const businessOnly = layer === 'units' && chosen.length > 0 && chosen.every(isBusiness);

  const [min, setMin] = useState(filters.min);
  useEffect(() => {
    const timer = setTimeout(() => setMin(filters.min), MIN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [filters.min]);

  const query = useHeatmap(tenant, base, token, layer, t('loadFailed'), {
    filters: { unitTypeIds: chosenIds, min: businessOnly ? HEATMAP_MIN_UNITS : min },
    // An address that names types waits for the list, which says which of them exist and which are businesses.
    enabled: filters.types.length === 0 || Boolean(types.data) || types.error !== null,
  });
  const view = readView(query.data, query.error);
  const data = view.state === 'ready' ? view.data : undefined;

  const chooseLayer = (value: HeatmapLayer) => {
    setSwitched(false);
    setFilters({
      layer: value,
      types: value === 'people' ? chosen.filter((type) => !isBusiness(type)).map((type) => type.id) : chosenIds,
    });
  };

  const toggle = (type: UnitTypeView | null) => {
    const next = type === null ? [] : chosenIds.includes(type.id) ? chosenIds.filter((id) => id !== type.id) : [...chosenIds, type.id];
    const leaves = layer === 'people' && known.some((candidate) => next.includes(candidate.id) && isBusiness(candidate));
    setSwitched(leaves);
    setFilters(leaves ? { types: next, layer: 'units' } : { types: next, layer });
  };

  const chip = (key: string, label: string, pressed: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        'min-h-9 rounded-md border px-3 py-1 text-xs transition-colors coarse:min-h-touch focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        pressed ? 'border-primary bg-primary/10 font-semibold text-primary' : 'bg-card hover:bg-muted/60',
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">{t(`lead.${layer}`)}</p>
        <SegmentedControl
          className="sm:w-96"
          aria-label={t('layer')}
          value={layer}
          onChange={(value) => chooseLayer(value as HeatmapLayer)}
          options={layers.map((value) => ({ value, label: t(`layers.${value}`) }))}
        />
      </div>

      {switched || forced ? <Alert variant="info">{t('switched')}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start">
        <Card className="min-w-0 space-y-5 p-4">
          <div role="group" aria-labelledby="heatmap-types" className="space-y-2">
            <h2 id="heatmap-types" className="text-sm font-semibold">
              {t('types')}
            </h2>
            {types.data ? (
              <div className="flex flex-wrap gap-2">
                {chip('all', t('allTypes'), chosenIds.length === 0, () => toggle(null))}
                {chips.map((type) => chip(type.id, unitTypeName(type, locale), chosenIds.includes(type.id), () => toggle(type)))}
              </div>
            ) : types.error ? (
              <ErrorState description={types.error} offline={types.offline} onRetry={types.refetch} retryLabel={tCommon('retry')} />
            ) : (
              <Skeleton className="h-20 w-full" />
            )}
            <p className="text-xs text-muted-foreground">{t('typesHint')}</p>
          </div>

          {businessOnly ? (
            <div className="space-y-1">
              <h2 className="text-sm font-semibold">{t('businessTitle')}</h2>
              <p className="text-xs text-muted-foreground">{t('businessHint', { min: String(HEATMAP_MIN_UNITS) })}</p>
            </div>
          ) : (
            <div className="space-y-1">
              <label htmlFor="heatmap-min" className="flex justify-between gap-2 text-sm font-semibold">
                <span>{t('minUnits')}</span>
                <span className="tabular-nums">{filters.min}</span>
              </label>
              <input
                id="heatmap-min"
                type="range"
                min={HEATMAP_MIN_UNITS}
                max={HEATMAP_MIN_UNITS_MAX}
                step={1}
                value={filters.min}
                onChange={(event) => setFilters({ min: Number(event.target.value) })}
                className="h-6 w-full accent-primary coarse:h-12"
              />
              <p className="text-xs text-muted-foreground">{t('minHint')}</p>
            </div>
          )}

          {data ? <Counts heatmap={data} locale={locale} /> : null}
        </Card>

        <div className="min-w-0 space-y-3">
          {view.state === 'failed' ? (
            <ErrorState description={view.error} offline={query.offline} onRetry={query.refetch} retryLabel={tCommon('retry')} />
          ) : !data ? (
            <Skeleton className="h-[26rem] w-full lg:h-[38rem]" aria-label={t('loading')} />
          ) : (
            <Result tenant={tenant} token={token} locale={locale} heatmap={data} fetching={query.fetching} />
          )}
        </div>
      </div>
    </div>
  );
}

/** The units behind the picture, what was left out of it always among them. */
function Counts({ heatmap, locale }: { heatmap: LayeredHeatmap; locale: string }) {
  const t = useTranslations('dashboard.heatmap');
  const shown = heatmap.squares.reduce((sum, square) => sum + square.units, 0);
  const rows = [
    ['chosen', shown + heatmap.hiddenUnits + heatmap.unlocatedUnits],
    ['onMap', shown],
    ['hidden', heatmap.hiddenUnits],
    ['unlocated', heatmap.unlocatedUnits],
    ['squares', heatmap.squares.length],
  ] as const;
  return (
    <div className="space-y-2 border-t pt-3">
      <dl className="space-y-1 text-sm">
        {rows.map(([key, value]) => (
          <div key={key} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t(`counts.${key}`)}</dt>
            <dd className="font-semibold tabular-nums">{count(value)}</dd>
          </div>
        ))}
      </dl>
      <p className="flex flex-col gap-1 text-xs text-muted-foreground">
        <HeatmapGaps heatmap={heatmap} locale={locale} />
      </p>
    </div>
  );
}

function Result({
  tenant,
  token,
  locale,
  heatmap,
  fetching,
}: {
  tenant: string;
  token: string;
  locale: string;
  heatmap: LayeredHeatmap;
  fetching: boolean;
}) {
  const t = useTranslations('dashboard.heatmap');
  const { layer, squares } = heatmap;
  const max = scaleMax(layer, squares);
  const top = squares[0];
  const figure = (value: number) => <HeatmapValue heatmap={heatmap} value={value} locale={locale} />;
  return (
    <div className={cn('space-y-3 transition-opacity', fetching && 'opacity-60')}>
      <div className="relative h-[26rem] overflow-hidden rounded-lg border bg-muted lg:h-[38rem]">
        <HeatmapMap tenant={tenant} token={token} locale={locale} squares={squares} max={max} />
      </div>
      {top ? (
        <>
          <HeatmapLegend label={t(`legend.${layer}`)} min={figure(0)} max={figure(max)} />
          <Card className="space-y-1 p-4">
            <h2 className="text-sm font-semibold">{t('top')}</h2>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-lg font-bold">
                {figure(top.value)} <span className="text-xs font-normal text-muted-foreground">{t(`topValue.${layer}`)}</span>
              </span>
              {layer === 'units' ? null : <span className="text-sm">{t('topUnits', { shown: count(top.units) })}</span>}
            </p>
          </Card>
        </>
      ) : (
        <p className="text-sm text-muted-foreground" role="status">
          {t('emptyFiltered')}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        {heatmap.minUnits === null ? t('noMinimum') : t('privacy', { min: String(heatmap.minUnits) })}
      </p>
    </div>
  );
}
