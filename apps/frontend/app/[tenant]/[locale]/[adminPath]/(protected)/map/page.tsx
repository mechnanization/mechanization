'use client';

import { use, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useFeatureShown } from '@/lib/tenant-features';
import { getRegisteredParcels } from '@/lib/api-client';
import type { RegisteredParcel } from '@/lib/api-client';
import { prefetchCadastreAssets } from '@/lib/cadastre-assets';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useStaffSession } from '@/lib/use-staff-session';
import { navLabel } from '@/components/admin/nav';
import { MapLoadingCover } from '@/components/admin/map/map-loading';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';

/**
 * Mapbox GL JS plus a megabyte of cadastre GeoJSON, loaded only when a staff
 * member opens this route — never on the citizen wizard, which is the bundle
 * that actually matters. While its code arrives the page shows the map's own
 * loading screen, the one `FullscreenMap` keeps up until its first view is drawn.
 */
const FullscreenMap = dynamic(
  () => import('@/components/admin/fullscreen-map').then((m) => m.FullscreenMap),
  { ssr: false, loading: () => <MapLoadingCover /> },
);

/** The parcel layers every visit draws; the outlines (`parcel-polygons`) wait for the census layer to be asked for. */
const FIRST_LAYERS = ['cadastre.geojson', 'parcels.geojson'] as const;

const NO_PARCELS: RegisteredParcel[] = [];

/**
 * `flex h-full flex-col`: a header in normal flow, the map filling exactly
 * the remainder via `flex-1`. `h-full` rather than `h-screen` because this
 * page now renders inside the admin sidebar layout's own `h-screen` flex
 * row — sizing to the viewport a second time here would just add a nested
 * scrollbar instead of filling the space the layout already gave it.
 */
export default function FullscreenMapPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const router = useRouter();
  const t = useTranslations('mapScreen');
  const reportingShown = useFeatureShown('reporting');
  const base = `/${tenant}/${locale}/${adminPath}`;

  const { token } = useStaffSession(tenant, base);

  /*
    The registered parcels through the query cache: coming back to the map draws
    the dots it had at once and re-reads them behind it, where a fetch of its own
    showed an empty map until the whole register had come back again. A 401 sends
    the reader to sign in (`useStaffQuery`), as the fetch here used to.
  */
  const parcelsQuery = useStaffQuery({
    queryKey: ['map-parcels', tenant],
    queryFn: async (tok) => (await getRegisteredParcels(tenant, tok)).parcels,
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });
  const parcels = parcelsQuery.data ?? NO_PARCELS;

  // The parcel layers start downloading now, while the map's own code is still on its way (`prefetchCadastreAssets`).
  useEffect(() => {
    if (token) prefetchCadastreAssets(tenant, token, FIRST_LAYERS);
  }, [tenant, token]);

  /**
   * Arriving from a citizen's profile ("عرض على الخريطة") carries where to
   * point the map: `parcel` when the property is a registered one (the common
   * case — flies in and opens the same drawer a marker click would), `lat`/
   * `lng` as a fallback the map can still pin even if the property number
   * doesn't resolve to a registered parcel.
   *
   * `useSearchParams` rather than reading `window.location.search` once on
   * mount: this page is one route (`/map`), so going from one citizen's pin
   * straight to another's — or back to the plain map and in again — changes
   * only the query string, which does not always remount this component. A
   * mount-only read went stale exactly in that case; this hook re-renders
   * whenever the query string itself changes, mount or not.
   */
  const searchParams = useSearchParams();
  const focus = useMemo(() => {
    const parcelNumber = searchParams.get('parcel') ?? undefined;
    const lat = searchParams.get('lat');
    const lng = searchParams.get('lng');
    if (!parcelNumber && !(lat && lng)) return null;
    return {
      parcelNumber,
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
    };
  }, [searchParams]);

  /*
    A failed read with nothing to draw replaces the map; a failed re-read keeps
    the dots already on it (STA-1), as the query cache leaves them.
  */
  const failed = parcelsQuery.error && !parcelsQuery.data ? parcelsQuery.error : null;

  return (
    <div className="flex h-full flex-col">
      {/* The map takes the whole screen by design, so the heading is for
          assistive technology only — see the sector editor, which does the
          same. A page without an `<h1>` has nothing to be announced by. */}
      <h1 className="sr-only">{navLabel('map', locale)}</h1>
      <div className="relative flex-1">
        {!token ? (
          <MapLoadingCover />
        ) : failed ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2">
            <ErrorState description={failed} offline={parcelsQuery.offline} onRetry={parcelsQuery.refetch} />
            {/* The dashboard is the Reporting feature's: without it there is no page to go back to (D3-201). */}
            {reportingShown ? (
              <Button variant="outline" onClick={() => router.push(`${base}/dashboard`)}>
                {t('backToDashboard')}
              </Button>
            ) : null}
          </div>
        ) : (
          <FullscreenMap
            tenant={tenant}
            base={base}
            token={token}
            parcels={parcels}
            citizenHref={(citizenId) => `${base}/citizens/${citizenId}`}
            /*
              A building pin leads to the ledger's own full-page matrix rather
              than to a panel over the map. Same route the census list opens, so
              there is one screen for a building and not two.
            */
            buildingHref={(buildingId) => `${base}/buildings/${buildingId}/matrix`}
            focusParcelNumber={focus?.parcelNumber}
            focusLat={focus?.lat}
            focusLng={focus?.lng}
            locale={locale}
          />
        )}
      </div>
    </div>
  );
}
