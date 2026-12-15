import { useTranslations } from 'next-intl';
import type { Heatmap, HeatmapLayer } from '@mechanization/shared-schemas';
import { Money } from '@/components/ui/money';
import { count } from '@/lib/dashboard-figures';

/** An answer and the layer it was asked for. */
export type LayeredHeatmap = Heatmap & { layer: HeatmapLayer };

/** A layer's figure as it is written: money, a share, or a count. */
export function HeatmapValue({ heatmap, value, locale }: { heatmap: LayeredHeatmap; value: number; locale: string }) {
  return heatmap.currency !== null ? (
    <Money amount={value} currency={heatmap.currency} locale={locale} />
  ) : (
    <bdi>{heatmap.layer === 'survey' ? `${Math.round(value * 100)}%` : count(value)}</bdi>
  );
}

/** What the layer counts and no square shows: people with no home, money on no counted unit, other currencies. */
export function HeatmapGaps({ heatmap, locale }: { heatmap: LayeredHeatmap; locale: string }) {
  const t = useTranslations('dashboard.heatmap');
  const { layer, valueWithoutUnit, currency, otherCurrencies } = heatmap;
  return (
    <>
      {layer === 'people' && valueWithoutUnit > 0 ? <span>{t('noHome', { shown: count(valueWithoutUnit) })}</span> : null}
      {currency !== null && valueWithoutUnit > 0 ? (
        <span>
          {t('noUnit')} <HeatmapValue heatmap={heatmap} value={valueWithoutUnit} locale={locale} />
        </span>
      ) : null}
      {otherCurrencies.map((other) => (
        <span key={other.currency}>
          {t('otherCurrency')} <Money amount={other.overdue} currency={other.currency} locale={locale} />
        </span>
      ))}
    </>
  );
}
