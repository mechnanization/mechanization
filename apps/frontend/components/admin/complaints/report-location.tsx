'use client';

import { useEffect, useRef, useState } from 'react';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useTranslations } from 'next-intl';
import { Check, Copy, Loader2, MapPinOff } from 'lucide-react';
import type { ComplaintLocation } from '@mechanization/shared-schemas';
import { HUE } from '@/components/admin/map/map-palette';
import { Button } from '@/components/ui/button';
import { MAPBOX_ACCESS_TOKEN } from '@/lib/public-config';

/** Aerial imagery with street names: a crew finds a pothole or a lamp post on it. */
const STYLE = 'mapbox://styles/mapbox/satellite-streets-v12';
const LOAD_TIMEOUT_MS = 12_000;

/**
 * Where the resident put the pin (D3-427), read only: the place's label, its
 * coordinates to copy for a crew, and the pin on the map. Without a map (no
 * token, or Mapbox unreachable) the label and coordinates still say it.
 */
export function ReportLocation({ location, locale }: { location: ComplaintLocation; locale: string }) {
  const t = useTranslations('complaints.report.location');
  const containerRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(MAPBOX_ACCESS_TOKEN ? 'loading' : 'failed');
  const [copied, setCopied] = useState(false);
  const { latitude, longitude } = location;
  const coordinates = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;

  useEffect(() => {
    if (!MAPBOX_ACCESS_TOKEN || !containerRef.current) return;
    let cancelled = false;
    let cleanup: (() => void) | undefined;
    setState('loading');

    void (async () => {
      try {
        const mapbox = (await import('mapbox-gl')).default;
        if (cancelled || !containerRef.current) return;
        mapbox.accessToken = MAPBOX_ACCESS_TOKEN;
        const map = new mapbox.Map({
          container: containerRef.current,
          style: STYLE,
          center: [longitude, latitude],
          zoom: 17,
          // One finger scrolls the page past the map; two move it.
          cooperativeGestures: true,
          locale:
            locale === 'en'
              ? undefined
              : {
                  'NavigationControl.ZoomIn': 'تكبير',
                  'NavigationControl.ZoomOut': 'تصغير',
                  'ScrollZoomBlocker.CtrlMessage': 'استخدم Ctrl + التمرير لتكبير الخريطة',
                  'ScrollZoomBlocker.CmdMessage': 'استخدم ⌘ + التمرير لتكبير الخريطة',
                  'TouchPanBlocker.Message': 'استخدم إصبعين لتحريك الخريطة',
                },
        });
        map.addControl(new mapbox.NavigationControl({ showCompass: false }), 'top-left');
        const marker = new mapbox.Marker({ color: HUE.red500 }).setLngLat([longitude, latitude]).addTo(map);
        const timer = setTimeout(() => {
          if (!cancelled && !map.isStyleLoaded()) setState('failed');
        }, LOAD_TIMEOUT_MS);
        map.on('load', () => {
          clearTimeout(timer);
          if (!cancelled) setState('ready');
        });
        map.on('error', (event) => {
          const status = (event as unknown as { error?: { status?: number } }).error?.status;
          if (!cancelled && (status === 401 || status === 403)) setState('failed');
        });
        const observer = new ResizeObserver(() => map.resize());
        observer.observe(containerRef.current);
        cleanup = () => {
          clearTimeout(timer);
          observer.disconnect();
          marker.remove();
          map.remove();
        };
      } catch {
        if (!cancelled) setState('failed');
      }
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [latitude, longitude, locale]);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(coordinates);
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      // The coordinates are on screen to read.
    }
  };

  return (
    <div className="space-y-2">
      {location.label ? <p className="break-words text-sm font-medium">{location.label}</p> : null}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <bdi dir="ltr" className="font-mono tabular-nums">
          {coordinates}
        </bdi>
        <Button type="button" variant="ghost" size="sm" onClick={() => void copy()}>
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          <span aria-live="polite">{copied ? t('copied') : t('copy')}</span>
        </Button>
      </div>
      {state === 'failed' ? (
        <p className="flex items-center gap-2 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
          <MapPinOff className="size-4 shrink-0" aria-hidden />
          {t('noMap')}
        </p>
      ) : (
        <div className="relative aspect-video w-full overflow-hidden rounded-lg border bg-muted">
          <div ref={containerRef} className="absolute inset-0" role="region" aria-label={t('mapLabel')} />
          {state === 'loading' ? (
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
            </span>
          ) : null}
        </div>
      )}
    </div>
  );
}
