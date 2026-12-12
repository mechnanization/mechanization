'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown, Eye, EyeOff, Info, Layers, Type, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ZoneSummary } from '@/lib/api-client';
import { cn } from '@/lib/utils';

/**
 * The sectors panel on the map: what is drawn (the sectors, their names) and which sector the map is cut to.
 *
 * From `sm` up it is always in its corner and folds to its heading; on a phone it is opened from the map's
 * tools and closed with ✕, so it never stands over the map unasked. Folding or closing it changes nothing on
 * the map.
 */
export function ZoneLegend({
  zones,
  visible,
  onVisibleChange,
  labelsVisible,
  onLabelsVisibleChange,
  activeZoneId,
  onSelectZone,
  onOpenZoneInfo,
  onClose,
}: {
  zones: ZoneSummary[];
  visible: boolean;
  onVisibleChange: (visible: boolean) => void;
  /** Whether the sector names are written on the map. */
  labelsVisible: boolean;
  onLabelsVisibleChange: (visible: boolean) => void;
  /** The sector the map is cut to, `null` for all of them. */
  activeZoneId: string | null;
  onSelectZone: (zoneId: string | null) => void;
  onOpenZoneInfo: (zone: ZoneSummary) => void;
  /** The phone's ✕. */
  onClose: () => void;
}) {
  const t = useTranslations('mapScreen.sectors');
  /** Folded to start with on a screen too short for it: a phone on its side, where it would reach the bottom bar. */
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(min-width: 640px) and (max-height: 599px)').matches);

  const row = 'flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-start text-xs coarse:min-h-touch';
  const toggle = 'h-8 flex-1 gap-1.5 px-2 text-xs';
  const on = 'bg-primary/10 text-primary hover:bg-primary/20 hover:text-primary';
  const off = 'text-muted-foreground';

  const heading = (
    <>
      <Layers className="size-4 shrink-0 text-primary" aria-hidden />
      <span className="truncate">{t('title')}</span>
      <span className="font-normal tabular-nums text-muted-foreground">{zones.length}</span>
    </>
  );

  return (
    <section
      aria-label={t('title')}
      className="w-full select-none overflow-hidden rounded-xl border border-border/80 bg-card/95 shadow-lg backdrop-blur-md sm:shadow-md"
    >
      <div className="flex items-center justify-between gap-1 ps-3 text-sm font-semibold sm:hidden">
        <span className="flex min-w-0 items-center gap-2">{heading}</span>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label={t('close')} className="text-muted-foreground">
          <X className="size-4" aria-hidden />
        </Button>
      </div>
      <button
        type="button"
        onClick={() => setCollapsed((folded) => !folded)}
        aria-expanded={!collapsed}
        title={collapsed ? t('expand') : t('collapse')}
        className="hidden w-full cursor-pointer items-center gap-2 px-3 py-2 text-sm font-semibold transition-colors hover:bg-accent/60 coarse:min-h-touch sm:flex"
      >
        {heading}
        <ChevronDown className={cn('ms-auto size-4 text-muted-foreground', collapsed ? '' : 'rotate-180')} aria-hidden />
      </button>

      <div className={cn('border-t border-border/60', collapsed && 'sm:hidden')}>
        {zones.length === 0 ? (
          <p className="px-3 py-3 text-center text-xs text-muted-foreground">{t('empty')}</p>
        ) : (
          <>
            <div className="flex gap-1 border-b border-border/60 p-1">
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={visible}
                onClick={() => onVisibleChange(!visible)}
                className={cn(toggle, visible ? on : off)}
              >
                {visible ? <Eye className="size-3.5" aria-hidden /> : <EyeOff className="size-3.5" aria-hidden />}
                {t('onMap')}
              </Button>
              {/* Names are drawn only with their sectors. */}
              <Button
                variant="ghost"
                size="sm"
                aria-pressed={visible && labelsVisible}
                disabled={!visible}
                onClick={() => onLabelsVisibleChange(!labelsVisible)}
                className={cn(toggle, visible && labelsVisible ? on : off)}
              >
                <Type className="size-3.5" aria-hidden />
                {t('names')}
              </Button>
            </div>

            <ul className="max-h-[min(15rem,35dvh)] space-y-0.5 overflow-y-auto p-1">
              <li>
                <button
                  type="button"
                  aria-pressed={activeZoneId === null}
                  onClick={() => onSelectZone(null)}
                  className={cn(row, 'w-full', activeZoneId === null ? 'bg-accent font-semibold' : 'hover:bg-accent/60')}
                >
                  {t('all')}
                </button>
              </li>
              {zones.map((zone) => {
                const active = activeZoneId === zone.id;
                return (
                  <li
                    key={zone.id}
                    className={cn('flex items-center rounded-lg', active ? 'bg-accent font-semibold' : 'hover:bg-accent/60')}
                  >
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectZone(active ? null : zone.id)}
                      title={zone.name}
                      className={row}
                    >
                      <span
                        className="size-3 shrink-0 rounded-sm border border-foreground/20"
                        style={{ backgroundColor: zone.color }}
                        aria-hidden
                      />
                      <span className="min-w-0 flex-1 truncate">{zone.name}</span>
                      <span className="shrink-0 font-normal tabular-nums text-muted-foreground">
                        {t('parcels', { n: zone.parcelCount, count: zone.parcelCount.toLocaleString('en-US') })}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => onOpenZoneInfo(zone)}
                      title={t('info', { name: zone.name })}
                      aria-label={t('info', { name: zone.name })}
                      className="shrink-0 text-muted-foreground hover:text-primary"
                    >
                      <Info className="size-3.5" aria-hidden />
                    </Button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
