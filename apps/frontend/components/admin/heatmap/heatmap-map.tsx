'use client';

import { useEffect, useRef, useState } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { Loader2, MapPinOff } from 'lucide-react';
import type { HeatmapSquare } from '@mechanization/shared-schemas';
import { bandTokens, outsideTown, squareFeatures } from '@/components/admin/heatmap/heatmap-layers';
import { ensureRtlTextPlugin, styleFor } from '@/components/admin/map-styles';
import { fetchCadastreAsset } from '@/lib/cadastre-assets';
import { FALLBACK_CENTRE, municipalityFrame } from '@/lib/municipality-frame';
import { MAPBOX_ACCESS_TOKEN } from '@/lib/public-config';

const LOAD_TIMEOUT_MS = 12_000;
const EMPTY = { type: 'FeatureCollection' as const, features: [] };

/** A token's value as Mapbox reads it: a hex colour as it stands, «h s% l%» channels as `hsl()`. */
function tokenColour(element: Element, token: string): string {
  const value = getComputedStyle(element).getPropertyValue(token).trim();
  return value.startsWith('#') ? value : `hsl(${value.split(/\s+/).join(', ')})`;
}

/**
 * The town inside its border, the rest faded, and the heat map's squares. Loaded on demand by the card, so
 * that `mapbox-gl` reaches only the readers who are shown a map.
 */
export default function HeatmapMap({
  tenant,
  token,
  locale,
  squares,
  max,
}: {
  tenant: string;
  token: string;
  locale: string;
  squares: readonly HeatmapSquare[];
  /** The top of the colour scale. */
  max: number;
}) {
  const t = useTranslations('dashboard.heatmap');
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<mapboxgl.Map | null>(null);
  const [failed, setFailed] = useState(!MAPBOX_ACCESS_TOKEN);
  const dark = useTheme().resolvedTheme === 'dark';

  useEffect(() => {
    const container = containerRef.current;
    if (!MAPBOX_ACCESS_TOKEN || !container) return;
    let cancelled = false;
    let instance: mapboxgl.Map;
    try {
      mapboxgl.accessToken = MAPBOX_ACCESS_TOKEN;
      ensureRtlTextPlugin();
      instance = new mapboxgl.Map({
        container,
        style: styleFor(dark ? 'dark' : 'light'),
        center: FALLBACK_CENTRE,
        zoom: 13,
        // One finger scrolls the page past the map; two move it.
        cooperativeGestures: true,
        locale: {
          'ScrollZoomBlocker.CtrlMessage': t('gesture.ctrl'),
          'ScrollZoomBlocker.CmdMessage': t('gesture.cmd'),
          'TouchPanBlocker.Message': t('gesture.touch'),
        },
      });
    } catch {
      // No WebGL.
      setFailed(true);
      return;
    }
    const timer = setTimeout(() => {
      if (!cancelled && !instance.isStyleLoaded()) setFailed(true);
    }, LOAD_TIMEOUT_MS);
    instance.on('error', (event) => {
      const status = (event as unknown as { error?: { status?: number } }).error?.status;
      if (!cancelled && (status === 401 || status === 403)) setFailed(true);
    });
    instance.on('load', () => {
      clearTimeout(timer);
      if (cancelled) return;
      const colours = bandTokens(dark).map((name) => tokenColour(container, name));
      instance.addSource('heat', { type: 'geojson', data: EMPTY });
      instance.addSource('outside', { type: 'geojson', data: EMPTY });
      instance.addSource('border', { type: 'geojson', data: EMPTY });
      instance.addSource('top', { type: 'geojson', data: EMPTY });
      instance.addLayer({
        id: 'heat',
        type: 'fill',
        source: 'heat',
        paint: {
          'fill-color': ['match', ['get', 'band'], 0, colours[0]!, 1, colours[1]!, 2, colours[2]!, colours[3]!],
          'fill-opacity': 0.75,
        },
      });
      instance.addLayer({ id: 'outside', type: 'fill', source: 'outside', paint: { 'fill-color': tokenColour(container, '--background'), 'fill-opacity': 0.8 } });
      instance.addLayer({ id: 'border', type: 'line', source: 'border', paint: { 'line-color': tokenColour(container, '--primary'), 'line-width': 2.5 } });
      instance.addLayer({
        id: 'top',
        type: 'circle',
        source: 'top',
        paint: {
          'circle-radius': 6,
          'circle-color': tokenColour(container, '--card'),
          'circle-stroke-color': tokenColour(container, '--foreground'),
          'circle-stroke-width': 3,
        },
      });
      setMap(instance);

      void Promise.all([
        fetchCadastreAsset(tenant, token, 'city-boundary.geojson'),
        municipalityFrame(tenant, token),
      ]).then(([border, frame]) => {
        if (cancelled) return;
        // No border file: the map shows as it is, unmasked.
        const outside = outsideTown(border);
        if (border && outside) {
          (instance.getSource('outside') as mapboxgl.GeoJSONSource).setData(outside);
          (instance.getSource('border') as mapboxgl.GeoJSONSource).setData(border);
        }
        if (frame.bounds) instance.fitBounds(frame.bounds, { padding: 16, animate: false });
        else instance.jumpTo({ center: frame.centre });
      });
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(container);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      observer.disconnect();
      instance.remove();
      setMap(null);
    };
    // `token` and `t` are left out on purpose: a renewed session must not rebuild the map under the reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenant, locale, dark]);

  useEffect(() => {
    if (!map) return;
    (map.getSource('heat') as mapboxgl.GeoJSONSource).setData(squareFeatures(squares, max));
    const top = squares[0];
    (map.getSource('top') as mapboxgl.GeoJSONSource).setData(
      top ? { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [top.longitude, top.latitude] } } : EMPTY,
    );
  }, [map, squares, max]);

  if (failed) {
    return (
      <p className="flex h-full items-center justify-center gap-2 p-4 text-sm text-muted-foreground">
        <MapPinOff className="size-4 shrink-0" aria-hidden />
        {t('noMap')}
      </p>
    );
  }
  return (
    <>
      {/* Sized, not positioned: mapbox-gl.css sets `position: relative` on its container and loads after ours. */}
      <div ref={containerRef} className="size-full" role="region" aria-label={t('mapLabel')} />
      {!map ? (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" aria-hidden />
        </span>
      ) : null}
    </>
  );
}
