'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import type { FeatureCollection } from 'geojson';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Coins,
  Building2,
  Crosshair,
  Eye,
  EyeOff,
  Info,
  Layers,
  Loader2,
  Maximize2,
  Printer,
  Ruler,
  Search,
  SlidersHorizontal,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  checkPropertyNumber,
  getBuildingMapPins,
  getZone,
  getZones,
  getZonesGeoJson,
  logApiError,
  type BuildingMapPin,
  type RegisteredParcel,
  type ZoneSummary,
} from '@/lib/api-client';
import { buildingTypeName, getLabels } from '@mechanization/shared-schemas';
import { useTranslations } from 'next-intl';
import { systemTypeOf, useBuildingTypes } from '@/lib/building-types';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  BUILDING_LAYER,
  BUILDING_SOURCE,
  BUILDING_ZOOM,
  buildingLegend,
  buildingsGeoJson,
  damageRingExpression,
  ensureStructureIcons,
  parcelRollupGeoJson,
  structureIconExpression,
  lifecycleOpacityExpression,
  surveyFillExpression,
} from './building-map-layer';
import { fetchCadastreAsset } from '@/lib/cadastre-assets';
import { FALLBACK_CENTRE, municipalityFrame, type MunicipalityFrame } from '@/lib/municipality-frame';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  computePolygonArea,
  computeTotalDistance,
  formatArea,
  formatDistance,
} from '@/lib/map-geometry';
import { MapLayerControl } from './map-layer-control';
import { MapLoadingCover } from './map/map-loading';
import { LocateButton } from './map/locate-button';
import { KEEPS_FOLLOWING, useLiveLocation } from './map/use-live-location';
import { CitizenDetailDrawer } from './citizen-detail-drawer';
import { ZoneLegend } from './zone-legend';
import { MapExportDialog } from './map-export-dialog';
import { ZoneInfoDialog } from './zone-info-dialog';
import { MAPBOX_ACCESS_TOKEN } from '@/lib/public-config';
import {
  basemapById,
  ensureRtlTextPlugin,
  styleFor,
  type BasemapId,
  DEFAULT_BASEMAP,
} from './map-styles';
import { DOT, HUE, MEASURE, MODE_DOT, PAYMENT_STATUS_COLOR, PROPERTY_USAGE_COLOR, boundaryFill, boundaryLine, labelHalo, labelText } from '@/components/admin/map/map-palette';
import { LAYER, SOURCE, DOT_LIFT, ZONE_FILL_OPACITY, ZONE_LINE_OPACITY, applyZoneOpacity } from '@/components/admin/map/map-layers';

// Never a real project token here, since this file is committed: set
// NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN in `.env`/`.env.local` (both gitignored), read in
// `lib/public-config.ts`.
mapboxgl.accessToken = MAPBOX_ACCESS_TOKEN;

/**
 * One map tool: on a phone a tile of the four-column grid, the icon over its name; from `sm` the button of the
 * row beside the search.
 */
const TOOL =
  'relative h-14 w-full flex-col gap-1 rounded-lg px-1 text-xs font-semibold cursor-pointer transition-colors coarse:h-14 sm:h-8 sm:w-auto sm:flex-row sm:gap-1.5 sm:px-2.5 sm:coarse:h-12 sm:coarse:min-w-touch';
const TOOL_ICON = 'size-5 sm:size-3.5';
const TOOL_ON = 'bg-primary/10 text-primary hover:bg-primary/20';
const TOOL_OFF = 'text-muted-foreground hover:bg-accent hover:text-foreground';
/** A tool's menu: in place of the tiles on a phone, so it never adds its height to theirs; dropped under its button from `sm`. */
const TOOL_MENU =
  'absolute inset-x-0 top-0 z-50 max-h-[50dvh] min-h-full w-auto overflow-y-auto rounded-xl border border-border/80 bg-popover p-1.5 text-popover-foreground shadow-xl outline-none animate-in fade-in-0 zoom-in-95 sm:inset-x-auto sm:end-0 sm:top-full sm:mt-1.5 sm:max-h-[60dvh] sm:min-h-0';

/** Parcel numbers only become legible — and useful — this far in. */
const PARCEL_LABEL_MIN_ZOOM = 16;

/** Albazourieh's cadastre sits here; the fallback view before data loads. */
const FALLBACK_ZOOM = 13.5;

/**
 * Where the officer was looking, kept for the length of the tab.
 *
 * A building pin now leads to a full page rather than a panel over the map, and
 * the one thing the panel was protecting is this: coming back from a building
 * used to leave the officer at the town's default view, hunting for the street
 * they had just zoomed into — on a phone, in a stairwell, having surveyed four
 * flats. `sessionStorage` rather than a URL parameter because the viewport is
 * not a destination anybody should be able to link to or bookmark, and because
 * the map's `?lat=&lng=` already means something else: drop a pin here.
 *
 * Per tab and cleared when it closes, which is the right lifetime — a viewport
 * from last week is not where anybody is standing today.
 */
/*
  Namespaced per municipality, for the reason the session token is: a staff
  member may hold accounts in two of them, and one tab's viewport restored into
  the other town's map drops the officer somewhere they have never been — with
  `fittedRef` set, so the fit-to-parcels that would have corrected it stands
  down.
*/
const viewportKey = (tenant: string) => `map:viewport:${tenant}`;

type Viewport = { lng: number; lat: number; zoom: number; bearing: number; pitch: number };

/**
 * Both halves are `try`-wrapped: `sessionStorage` throws outright in a private
 * window and in an iframe with site data blocked, and a map that refuses to
 * open because it could not remember where it was would be a far worse bug than
 * the one this fixes.
 */
function rememberedViewport(tenant: string): Viewport | null {
  try {
    const raw = window.sessionStorage.getItem(viewportKey(tenant));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Viewport>;
    const { lng, lat, zoom } = parsed;
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || !Number.isFinite(zoom)) return null;
    return {
      lng: lng as number,
      lat: lat as number,
      zoom: zoom as number,
      bearing: Number.isFinite(parsed.bearing) ? (parsed.bearing as number) : 0,
      pitch: Number.isFinite(parsed.pitch) ? (parsed.pitch as number) : 0,
    };
  } catch {
    return null;
  }
}

function rememberViewport(map: mapboxgl.Map, tenant: string): void {
  try {
    const center = map.getCenter();
    window.sessionStorage.setItem(
      viewportKey(tenant),
      JSON.stringify({
        lng: center.lng,
        lat: center.lat,
        zoom: map.getZoom(),
        bearing: map.getBearing(),
        pitch: map.getPitch(),
      } satisfies Viewport),
    );
  } catch {
    // Not being able to remember the viewport costs a pan, not a survey.
  }
}


/**
 * Classifies a parcel's primary property usage category.
 */
function getParcelUsageCategory(parcel: RegisteredParcel): 'RESIDENTIAL' | 'COMMERCIAL' | 'INDUSTRIAL' {
  /*
    Every structure on the parcel, not only each registrant's first.

    `propertyType`/`occupancyType` on the registrant are that citizen's opening
    card and are already the first entry of `structures`, so reading both would
    weigh it twice. The fallback covers a response predating `structures`.
  */
  const allTypes = parcel.registrants.flatMap((r) =>
    r.structures && r.structures.length > 0
      ? r.structures.map((s) => `${s.propertyType} ${s.occupancyType}`.toUpperCase())
      : [`${r.propertyType} ${r.occupancyType}`.toUpperCase()],
  );
  if (allTypes.some((t) => t.includes('COMMERCIAL') || t.includes('STORE') || t.includes('SHOP') || t.includes('OFFICE'))) {
    return 'COMMERCIAL';
  }
  if (allTypes.some((t) => t.includes('INDUSTRIAL') || t.includes('FACTORY') || t.includes('WORKSHOP'))) {
    return 'INDUSTRIAL';
  }
  return 'RESIDENTIAL';
}

/**
 * Whether each map's *style spec* has finished parsing — the only condition
 * `addSource`/`addLayer`/`getSource` actually require.
 *
 * `map.isStyleLoaded()` cannot answer that question. It is Mapbox's
 * `Style.loaded()`, which also returns false while **any** source still has
 * tiles in flight — which on this screen is most of the time: a megabyte of
 * cadastre GeoJSON streams in, then the sector overlay, then a flyTo to zoom
 * 17 pulls a fresh round of basemap tiles.
 */
const styleSpecLoaded = new WeakMap<mapboxgl.Map, boolean>();

/**
 * Wires a map so `attachWhenReady` can tell "the style is still parsing" apart
 * from "tiles are still downloading". Persistent rather than `once`, because
 * `style.load` fires again for every `setStyle` (i.e. every basemap switch).
 */
function trackStyleSpec(map: mapboxgl.Map): void {
  styleSpecLoaded.set(map, false);
  map.on('style.load', () => styleSpecLoaded.set(map, true));
}

/** Call immediately before `setStyle` — the old style is gone from that moment. */
function markStyleSwapping(map: mapboxgl.Map): void {
  styleSpecLoaded.set(map, false);
}

/**
 * Runs a layer-mutating callback once the map's style spec is parsed.
 *
 * Deferring to `style.load` is only correct while the style really is loading:
 * that event fires once per style, so anything queued on it *after* it has
 * already fired is lost for good. Testing `isStyleLoaded()` did exactly that,
 * and it is why arriving from a citizen's «عرض على الخريطة» landed on a map
 * with parcel numbers drawn and not one registered dot — the parcels response
 * came back mid-flight, tiles were loading, so the `setData` that fills the
 * dot source was queued on an event that never came again.
 */
function attachWhenReady(map: mapboxgl.Map, fn: () => void): void {
  if (styleSpecLoaded.get(map)) {
    fn();
  } else {
    map.once('style.load', fn);
  }
}

/**
 * How far to lift a flown-to parcel so the sheet about to open does not cover
 * it.
 *
 * Below `sm` that sheet is a bottom drawer over as much as 75dvh of the map,
 * so a parcel centred in the container lands behind it and the officer flies
 * to a pin they cannot see. Centre it in the strip that stays visible instead.
 * From `sm` up the sheet is a side panel and the vertical centre is already
 * right, so the offset is zero.
 */
function sheetOffset(map: mapboxgl.Map): [number, number] {
  if (window.matchMedia('(min-width: 640px)').matches) return [0, 0];
  const height = map.getContainer().clientHeight;
  const visible = height * 0.25;
  return [0, -(height / 2 - visible / 2)];
}

/**
 * Keeps the registered-parcel dots visually above whatever layers got added
 * after them. Moving a layer with `moveLayer` throws if the layer does not
 * exist yet (e.g. while data is still loading), so each move is guarded.
 */
function raiseRegistered(map: mapboxgl.Map): void {
  for (const id of [LAYER.registeredHalo, LAYER.registeredDots, LAYER.registeredCount]) {
    if (map.getLayer(id)) {
      map.moveLayer(id);
    }
  }
}

/**
 * Attaches the measurement line and polygon layers.
 */
function attachMeasureLayers(map: mapboxgl.Map): void {
  if (!map.getSource(SOURCE.measure)) {
    map.addSource(SOURCE.measure, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }

  if (!map.getLayer(LAYER.measureFill)) {
    map.addLayer({
      id: LAYER.measureFill,
      type: 'fill',
      source: SOURCE.measure,
      filter: ['==', '$type', 'Polygon'],
      paint: {
        'fill-color': MEASURE.fill,
        'fill-opacity': 0.22,
      },
    });
  }

  if (!map.getLayer(LAYER.measureLine)) {
    map.addLayer({
      id: LAYER.measureLine,
      type: 'line',
      source: SOURCE.measure,
      filter: ['==', '$type', 'LineString'],
      paint: {
        'line-color': MEASURE.line,
        'line-width': 3,
        'line-dasharray': [2, 2],
      },
    });
  }

  if (!map.getLayer(LAYER.measurePoints)) {
    map.addLayer({
      id: LAYER.measurePoints,
      type: 'circle',
      source: SOURCE.measure,
      filter: ['==', '$type', 'Point'],
      paint: {
        'circle-radius': 5.5,
        'circle-color': MEASURE.point,
        'circle-stroke-width': 2.5,
        'circle-stroke-color': MEASURE.pointStroke,
      },
    });
  }
}

export function FullscreenMap({
  parcels,
  tenant,
  base,
  token,
  refreshToken,
  citizenHref,
  focusParcelNumber,
  focusLat,
  focusLng,
  buildingHref,
  locale = 'ar',
}: {
  parcels: RegisteredParcel[];
  tenant: string;
  /** `/{tenant}/{locale}/{adminPath}`, for the reads that send a lapsed session to sign in. */
  base: string;
  token?: string;
  refreshToken?: string | number;
  citizenHref: (citizenId: string) => string;
  focusParcelNumber?: string;
  focusLat?: number;
  focusLng?: number;
  /**
   * Where a building pin leads — the ledger's full-page unit matrix.
   *
   * Built by the page, like `citizenHref` beside it: this component is handed
   * links rather than reconstructing `/{tenant}/{locale}/{adminPath}` itself.
   */
  buildingHref: (buildingId: string) => string;
  locale?: string;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);

  const [basemap, setBasemap] = useState<BasemapId>(DEFAULT_BASEMAP);
  const appliedBasemapRef = useRef<BasemapId>(DEFAULT_BASEMAP);

  const [selected, setSelected] = useState<RegisteredParcel | null>(null);
  const [cadastreReady, setCadastreReady] = useState(false);

  const [mapReady, setMapReady] = useState(false);

  /** What «إعادة الضبط» returns to: the town's frame once it is known, the fallback point until then. */
  const frameRef = useRef<MunicipalityFrame>({ centre: FALLBACK_CENTRE, bounds: null });
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const [query, setQuery] = useState('');
  const [searchStatus, setSearchStatus] = useState<'idle' | 'searching' | 'not-found'>('idle');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [matchesOpen, setMatchesOpen] = useState(false);

  const [zones, setZones] = useState<ZoneSummary[]>([]);
  const [zonesGeoJson, setZonesGeoJson] = useState<FeatureCollection | null>(null);
  const [zonesVisible, setZonesVisible] = useState(true);
  const [zoneLabelsVisible, setZoneLabelsVisible] = useState(true);
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [zoneParcelNumbers, setZoneParcelNumbers] = useState<Set<string> | null>(null);

  // Map Controls & Filters
  const [registeredVisible, setRegisteredVisible] = useState(true);
  const [colorMode, setColorMode] = useState<'default' | 'paymentStatus' | 'propertyType'>('default');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'NO_BILLS'>('ALL');
  const [propertyTypeFilter, setPropertyTypeFilter] = useState<'ALL' | 'RESIDENTIAL' | 'COMMERCIAL' | 'INDUSTRIAL'>('ALL');
  const [financeMenuOpen, setFinanceMenuOpen] = useState(false);
  /**
   * Phone only: the tool cluster is folded behind one button, because five
   * controls plus a search field cannot share a 360px strip without the field
   * shrinking to nothing. Ignored from `sm` up, where the row always shows.
   */
  const [toolsOpen, setToolsOpen] = useState(false);
  /** Phone only too: the sectors panel is opened from the tools. From `sm` up it is always in its corner. */
  const [sectorsOpen, setSectorsOpen] = useState(false);

  // GIS Measurement Tools
  const [measureMode, setMeasureMode] = useState<'none' | 'distance' | 'area'>('none');
  const [measurePoints, setMeasurePoints] = useState<[number, number][]>([]);
  const [measureMenuOpen, setMeasureMenuOpen] = useState(false);
  const measureModeRef = useRef(measureMode);
  measureModeRef.current = measureMode;

  // Map Export Dialog
  const [exportOpen, setExportOpen] = useState(false);
  const [mapDataUrl, setMapDataUrl] = useState<string | null>(null);

  // Zone Info Dialog
  const [selectedZoneInfo, setSelectedZoneInfo] = useState<ZoneSummary | null>(null);
  const [zoneInfoOpen, setZoneInfoOpen] = useState(false);

  // ── The census layer (P3-T5) ───────────────────────────────────────
  const [buildingPins, setBuildingPins] = useState<BuildingMapPin[]>([]);
  const [buildingsVisible, setBuildingsVisible] = useState(false);
  const [buildingLegendOpen, setBuildingLegendOpen] = useState(false);

  /*
    Read through a ref by the click handler, which binds to the Mapbox instance
    once and must not be re-bound every time the page re-renders a new arrow —
    the same reason `selectedRef` and `measureModeRef` exist above.
  */
  const buildingHrefRef = useRef(buildingHref);
  buildingHrefRef.current = buildingHref;

  const zonesVisibleRef = useRef(zonesVisible);
  zonesVisibleRef.current = zonesVisible;
  const activeZoneIdRef = useRef(activeZoneId);
  activeZoneIdRef.current = activeZoneId;
  // Read when a cadastre layer falls back to the API, which needs it.
  const tokenRef = useRef(token);
  tokenRef.current = token;

  const dark = basemapById(basemap).dark;
  const trimmedQuery = query.trim();

  const localMatches = trimmedQuery
    ? parcels.filter((parcel) => parcel.propertyNumber.startsWith(trimmedQuery)).slice(0, 6)
    : [];

  const attachRegisteredRef = useRef<((map: mapboxgl.Map) => void) | null>(null);
  const selectedPinRef = useRef<mapboxgl.Marker | null>(null);
  const citizenPinRef = useRef<mapboxgl.Marker | null>(null);
  const searchMarkerRef = useRef<mapboxgl.Marker | null>(null);
  const focusMatchedRef = useRef<string | null>(null);

  // ── Measurement Calculations ─────────────────────────────────────────
  const liveDistance = useMemo(() => computeTotalDistance(measurePoints), [measurePoints]);
  const liveArea = useMemo(() => computePolygonArea(measurePoints), [measurePoints]);

  const attachCadastre = useCallback(
    async (map: mapboxgl.Map, force = false) => {
      const [cadastre, parcelPoints] = await Promise.all([
        fetchCadastreAsset(tenant, tokenRef.current, 'cadastre.geojson', refreshToken),
        fetchCadastreAsset(tenant, tokenRef.current, 'parcels.geojson', refreshToken),
      ]);

      if (!mapRef.current || mapRef.current !== map) return;

      if (force) {
        if (map.getLayer(LAYER.cadastreLines)) map.removeLayer(LAYER.cadastreLines);
        if (map.getSource(SOURCE.cadastre)) map.removeSource(SOURCE.cadastre);
        if (map.getLayer(LAYER.parcelLabels)) map.removeLayer(LAYER.parcelLabels);
        if (map.getSource(SOURCE.parcels)) map.removeSource(SOURCE.parcels);
      }

      if (cadastre && !map.getSource(SOURCE.cadastre)) {
        map.addSource(SOURCE.cadastre, { type: 'geojson', data: cadastre });
        map.addLayer({
          id: LAYER.cadastreLines,
          type: 'line',
          source: SOURCE.cadastre,
          paint: {
            'line-color': boundaryLine(dark),
            // Clear enough to read a plot's edge over imagery at street level, thin enough not to fill in the
            // town when it is all on screen; always under the sector outline (3px at zoom 17).
            'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.5, 16, 1.8, 18, 2.8],
            'line-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0.4, 16, 0.95],
          },
        });
      }

      if (parcelPoints && !map.getSource(SOURCE.parcels)) {
        map.addSource(SOURCE.parcels, { type: 'geojson', data: parcelPoints });
        map.addLayer({
          id: LAYER.parcelLabels,
          type: 'symbol',
          source: SOURCE.parcels,
          minzoom: PARCEL_LABEL_MIN_ZOOM,
          layout: {
            'text-field': ['get', 'parcelNumber'],
            'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 16, 10, 19, 15],
            'text-allow-overlap': false,
          },
          paint: {
            'text-color': labelText(dark),
            'text-halo-color': labelHalo(dark),
            'text-halo-width': 1.6,
          },
        });
      }

      raiseRegistered(map);
      attachMeasureLayers(map);
      setCadastreReady(Boolean(cadastre || parcelPoints));
    },
    [tenant, dark, refreshToken],
  );

  const attachCadastreSafely = useCallback(
    (map: mapboxgl.Map, force = false): void => {
      void attachCadastre(map, force).catch(() => {
        map.once('style.load', () => {
          if (mapRef.current === map) void attachCadastre(map, force).catch(() => {});
        });
      });
    },
    [attachCadastre],
  );

  const attachZones = useCallback(
    (map: mapboxgl.Map, data: FeatureCollection) => {
      if (map.getLayer(LAYER.zoneLabels)) map.removeLayer(LAYER.zoneLabels);
      if (map.getLayer(LAYER.zoneLines)) map.removeLayer(LAYER.zoneLines);
      if (map.getLayer(LAYER.zoneFills)) map.removeLayer(LAYER.zoneFills);
      if (map.getSource(SOURCE.zones)) map.removeSource(SOURCE.zones);

      map.addSource(SOURCE.zones, { type: 'geojson', data });
      const beneathLabels = map.getLayer(LAYER.parcelLabels) ? LAYER.parcelLabels : undefined;

      map.addLayer(
        {
          id: LAYER.zoneFills,
          type: 'fill',
          source: SOURCE.zones,
          paint: { 'fill-color': ['to-color', ['get', 'color']], 'fill-opacity': ZONE_FILL_OPACITY },
        },
        beneathLabels,
      );

      map.addLayer(
        {
          id: LAYER.zoneLines,
          type: 'line',
          source: SOURCE.zones,
          paint: {
            'line-color': ['to-color', ['get', 'color']],
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.2, 17, 3],
            'line-opacity': ZONE_LINE_OPACITY,
          },
        },
        beneathLabels,
      );

      map.addLayer({
        id: LAYER.zoneLabels,
        type: 'symbol',
        source: SOURCE.zones,
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 17, 18],
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': labelText(dark),
          'text-halo-color': labelHalo(dark),
          'text-halo-width': 1.8,
        },
      });

      const visibility = zonesVisibleRef.current ? 'visible' : 'none';
      for (const id of [LAYER.zoneFills, LAYER.zoneLines, LAYER.zoneLabels]) {
        map.setLayoutProperty(id, 'visibility', visibility);
      }
      applyZoneOpacity(map, activeZoneIdRef.current);

      raiseRegistered(map);
      attachMeasureLayers(map);
    },
    [dark],
  );

  // ── The census layer (P3-T5) ───────────────────────────────────────

  /**
   * The pins, fetched once per session and only when they are asked for.
   *
   * Gated on `buildingsVisible` rather than loaded with the page: this is a
   * second full request beside the registered parcels, and the map is opened
   * far more often to find a citizen than to read the census. The state is kept
   * after the layer is hidden again, so toggling it back on is free.
   */
  useEffect(() => {
    if (!token || !buildingsVisible || buildingPins.length > 0) return;
    let cancelled = false;

    getBuildingMapPins(tenant, token)
      .then((response) => {
        if (!cancelled) setBuildingPins(response.buildings);
      })
      .catch((caught) => {
        // The map still works without the census layer, so a failure costs the
        // toggle rather than the screen.
        logApiError(caught);
      });

    return () => {
      cancelled = true;
    };
  }, [tenant, token, buildingsVisible, buildingPins.length]);

  const censusLegend = useMemo(() => buildingLegend(getLabels(locale)), [locale]);

  /*
    «نوع المبنى» (0106): one type at a time, or all. A pin with no type yet reads as its
    structure's system type, as the ledger names it. The legend lists the types the
    layer holds, with how many of each; the icon still draws the structure.
  */
  const tTypes = useTranslations('buildingTypes');
  const tCommon = useTranslations('common');
  const tTools = useTranslations('mapScreen.tools');
  const typesQuery = useBuildingTypes(tenant, base, token ?? null, { includeInactive: true, errorMessage: tTypes('loadError') });
  const [typeFilter, setTypeFilter] = useState('');
  const typeOfPin = useCallback(
    (pin: BuildingMapPin) => pin.buildingTypeId ?? systemTypeOf(typesQuery.data ?? [], pin.structureType)?.id ?? '',
    [typesQuery.data],
  );
  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pin of buildingPins) counts.set(typeOfPin(pin), (counts.get(typeOfPin(pin)) ?? 0) + 1);
    return (typesQuery.data ?? [])
      .filter((type) => counts.has(type.id))
      .map((type) => ({ type, count: counts.get(type.id)! }));
  }, [buildingPins, typeOfPin, typesQuery.data]);
  const shownPins = useMemo(
    () => (typeFilter ? buildingPins.filter((pin) => typeOfPin(pin) === typeFilter) : buildingPins),
    [buildingPins, typeFilter, typeOfPin],
  );
  const buildingData = useMemo(() => buildingsGeoJson(shownPins), [shownPins]);
  const parcelRollupData = useMemo(() => parcelRollupGeoJson(shownPins), [shownPins]);

  /**
   * The parcel outlines the plan asks for, from the asset that already exists.
   *
   * Drawn under everything else and deliberately faint: this is the ground the
   * building pins stand on, not a layer to read on its own — `cadastre.geojson`
   * already draws the boundary lines, and what the polygons add is a *fill* a
   * pin can be seen to be inside.
   */
  const attachParcelPolygons = useCallback(
    async (map: mapboxgl.Map) => {
      if (map.getSource(BUILDING_SOURCE.polygons)) return;

      const polygons = await fetchCadastreAsset(tenant, tokenRef.current, 'parcel-polygons.geojson');
      if (!polygons || !mapRef.current || mapRef.current !== map) return;
      if (map.getSource(BUILDING_SOURCE.polygons)) return;

      map.addSource(BUILDING_SOURCE.polygons, { type: 'geojson', data: polygons });

      map.addLayer({
        id: BUILDING_LAYER.polygonFill,
        type: 'fill',
        source: BUILDING_SOURCE.polygons,
        paint: {
          'fill-color': boundaryFill(dark),
          'fill-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.04, 18, 0.12],
        },
      });

      map.addLayer({
        id: BUILDING_LAYER.polygonLine,
        type: 'line',
        source: BUILDING_SOURCE.polygons,
        paint: {
          'line-color': boundaryLine(dark),
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.3, 18, 1.1],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.25, 17, 0.6],
        },
      });
    },
    [tenant, dark],
  );

  /**
   * The three channels, plus the parcel aggregate below the building zoom.
   *
   * Layer order is load-bearing: the ring is drawn first and largest so the
   * fill sits inside it, and the icon last so nothing occludes it. Three layers
   * over one source rather than one styled layer is what makes the channels
   * *independent* — a building can be fully surveyed and unsafe to enter, and
   * the reader has to see both at once.
   */
  const attachBuildings = useCallback(
    (map: mapboxgl.Map) => {
      ensureStructureIcons(map);

      const existing = map.getSource(BUILDING_SOURCE.buildings) as
        | mapboxgl.GeoJSONSource
        | undefined;
      if (existing) {
        existing.setData(buildingData);
        (
          map.getSource(BUILDING_SOURCE.parcelRollup) as mapboxgl.GeoJSONSource | undefined
        )?.setData(parcelRollupData);
        return;
      }

      map.addSource(BUILDING_SOURCE.buildings, { type: 'geojson', data: buildingData });
      map.addSource(BUILDING_SOURCE.parcelRollup, { type: 'geojson', data: parcelRollupData });

      // ── Below the building zoom: one dot per parcel, worst status (D11) ──
      map.addLayer({
        id: BUILDING_LAYER.parcelDot,
        type: 'circle',
        source: BUILDING_SOURCE.parcelRollup,
        maxzoom: BUILDING_ZOOM,
        paint: {
          'circle-color': surveyFillExpression(),
          'circle-stroke-color': damageRingExpression(),
          'circle-stroke-width': 2.5,
          'circle-opacity': 0.9,
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            ['case', ['>', ['get', 'buildings'], 1], 7, 5],
            16,
            ['case', ['>', ['get', 'buildings'], 1], 13, 9],
          ],
        },
      });

      map.addLayer({
        id: BUILDING_LAYER.parcelCount,
        type: 'symbol',
        source: BUILDING_SOURCE.parcelRollup,
        maxzoom: BUILDING_ZOOM,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9, 16, 13],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': HUE.white },
      });

      // ── At building zoom: one pin per structure, three channels ──
      map.addLayer({
        id: BUILDING_LAYER.ring,
        type: 'circle',
        source: BUILDING_SOURCE.buildings,
        minzoom: BUILDING_ZOOM,
        paint: {
          // Transparent fill: this layer exists only for its stroke, which is
          // the damage channel. A filled disc here would put a second colour
          // under the survey fill and muddy both.
          'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-color': damageRingExpression(),
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 16, 2.5, 19, 4],
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 16, 11, 19, 18],
        },
      });

      map.addLayer({
        id: BUILDING_LAYER.fill,
        type: 'circle',
        source: BUILDING_SOURCE.buildings,
        minzoom: BUILDING_ZOOM,
        paint: {
          'circle-color': surveyFillExpression(),
          /*
            The lifecycle's channel: a structure nobody can be inside is drawn
            faint rather than in a colour of its own. Three hues already compete
            on this dot, and a permitted plot must not read as urgent work.
          */
          'circle-opacity': lifecycleOpacityExpression(),
          'circle-stroke-color': HUE.white,
          'circle-stroke-width': 1,
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 16, 9, 19, 15],
        },
      });

      map.addLayer({
        id: BUILDING_LAYER.icon,
        type: 'symbol',
        source: BUILDING_SOURCE.buildings,
        minzoom: BUILDING_ZOOM,
        layout: {
          'icon-image': structureIconExpression(),
          'icon-size': ['interpolate', ['linear'], ['zoom'], 16, 0.5, 19, 0.85],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
      });
    },
    [buildingData, parcelRollupData],
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !buildingsVisible) return;
    attachWhenReady(map, () => {
      void attachParcelPolygons(map).catch(() => {});
      attachBuildings(map);
      raiseRegistered(map);
    });
  }, [buildingsVisible, attachBuildings, attachParcelPolygons]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const visibility = buildingsVisible ? 'visible' : 'none';
    for (const id of Object.values(BUILDING_LAYER)) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
    }
  }, [buildingsVisible, buildingData]);

  /**
   * Clicking a pin opens that building's matrix — the ledger's full page, not a
   * slide-over; clicking a parcel aggregate flies in far enough for its
   * buildings to separate.
   *
   * It used to be a drawer over the map. A مبنى of twelve flats does not fit in
   * one: the matrix is a spatial drawing of the building, and squeezing it into
   * a panel on a phone left the officer scrolling a drawing sideways inside a
   * page they could also scroll. The full page is the same component the census
   * ledger opens (`buildings/[id]/matrix`), so an officer who arrives from the
   * map and one who arrives from the ledger are on one screen, not two.
   *
   * The map position is not lost by going there: `BackLink` returns through the
   * history entry this push creates, so «رجوع» lands back on the same
   * viewport — which is what the drawer existed to protect.
   *
   * The same fingertip-sized box the registered dots use, and for the same
   * reason: a 9px circle is not a tap target on a phone in a stairwell.
   */
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const onClick = (event: mapboxgl.MapMouseEvent) => {
      if (measureModeRef.current !== 'none') return;
      if (!buildingsVisible) return;

      const slop = window.matchMedia?.('(pointer: coarse)').matches ? 14 : 4;
      const box: [[number, number], [number, number]] = [
        [event.point.x - slop, event.point.y - slop],
        [event.point.x + slop, event.point.y + slop],
      ];

      const layers = [BUILDING_LAYER.fill, BUILDING_LAYER.parcelDot].filter((id) =>
        map.getLayer(id),
      );
      if (layers.length === 0) return;

      const hit = map.queryRenderedFeatures(box, { layers })[0];
      if (!hit) return;

      const buildingId = hit.properties?.id as string | undefined;
      if (buildingId) {
        router.push(buildingHrefRef.current(buildingId));
        return;
      }

      /*
        A parcel aggregate. Zooming past the split point is the useful action
        rather than opening something: the only reason it is one dot is that its
        buildings overlap at this zoom, and the officer's next question is which
        of them they meant.
      */
      if (hit.geometry.type === 'Point') {
        map.flyTo({
          center: hit.geometry.coordinates as [number, number],
          zoom: Math.max(map.getZoom(), BUILDING_ZOOM + 0.6),
          duration: 600,
        });
      }
    };

    map.on('click', onClick);
    return () => {
      map.off('click', onClick);
    };
  }, [buildingsVisible, router]);

  // ── «موقعي» ────────────────────────────────────────────────────────
  // Above the effect that builds the map, so its clean-up runs first (`useLiveLocation`).
  const liveLocation = useLiveLocation(() => mapRef.current && { map: mapRef.current, Marker: mapboxgl.Marker }, () => {
    // Being centred on the reader *is* the fit: parcels that load later must not pull the map off them.
    fittedRef.current = true;
  });
  const { activeRef: locationActiveRef, release: releaseLocation } = liveLocation;
  useEffect(() => {
    // A measurement needs the map to hold still under the finger.
    if (measureMode !== 'none') releaseLocation();
  }, [measureMode, releaseLocation]);

  // ── Map lifecycle ──────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    ensureRtlTextPlugin();

    /*
      Where this tab was last looking, if anywhere. Restored at construction
      rather than flown to afterwards, so the officer never sees the town-wide
      default flash past on the way back to their street.

      `?parcel=` / `?lat=` win: those arrive from a citizen's file saying «عرض
      على الخريطة» about a specific property, which is a destination somebody
      asked for and not a viewport they happened to leave behind.
    */
    const restored = focusParcelNumber || (focusLat != null && focusLng != null)
      ? null
      : rememberedViewport(tenant);

    const map = new mapboxgl.Map({
      container: containerRef.current,
      style: styleFor(DEFAULT_BASEMAP),
      center: restored ? [restored.lng, restored.lat] : FALLBACK_CENTRE,
      zoom: restored ? restored.zoom : FALLBACK_ZOOM,
      bearing: restored?.bearing ?? 0,
      pitch: restored?.pitch ?? 0,
      preserveDrawingBuffer: true,
    });

    // Restoring *is* the fit, so the fit-to-all-parcels below stands down.
    if (restored) fittedRef.current = true;

    /*
      The town's own view once it is known (`municipalityFrame`), for a map that has no better place to look:
      not a restored view, not a parcel or coordinates the page was opened on, not the fit to every parcel,
      and not a map the user has already moved (a move with an `originalEvent` is their hand).
    */
    let handMoved = false;
    let unmounted = false;
    map.on('movestart', (event) => {
      if ((event as { originalEvent?: unknown }).originalEvent) handMoved = true;
    });
    const opensOnTown = !restored && !focusParcelNumber && focusLat == null && focusLng == null;
    void municipalityFrame(tenant, tokenRef.current).then((frame) => {
      frameRef.current = frame;
      if (unmounted || !opensOnTown || handMoved || fittedRef.current || selectedRef.current) return;
      if (frame.bounds) map.fitBounds(frame.bounds, { padding: 24, duration: 0 });
      else map.jumpTo({ center: frame.centre });
    });

    trackStyleSpec(map);

    map.addControl(new mapboxgl.NavigationControl(), 'top-left');
    map.addControl(new mapboxgl.ScaleControl({ unit: 'metric' }), 'bottom-left');

    appliedBasemapRef.current = DEFAULT_BASEMAP;

    /*
      The parcel layers as soon as the style is parsed — all `addSource` needs —
      not on `load`, which waits for the first view's every tile: the layers'
      download (started by the page, `prefetchCadastreAssets`) no longer queues
      behind the basemap's. `trackStyleSpec` listened first, so `attachWhenReady`
      already reads the style as ready inside this handler.
    */
    map.once('style.load', () => {
      attachCadastreSafely(map);
      attachMeasureLayers(map);
    });
    const onMoveEnd = () => {
      // While «موقعي» is on, the middle of the map is where the reader is standing: never written down.
      if (!locationActiveRef.current) rememberViewport(map, tenant);
    };
    map.on('moveend', onMoveEnd);
    mapRef.current = map;

    return () => {
      unmounted = true;
      map.off('moveend', onMoveEnd);
      map.remove();
      mapRef.current = null;
    };
    // Mount-only: attachCadastre is re-run explicitly on basemap change below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => mapRef.current?.resize(KEEPS_FOLLOWING));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // ── Basemap switching ──────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedBasemapRef.current === basemap) return;
    appliedBasemapRef.current = basemap;

    setCadastreReady(false);
    markStyleSwapping(map);
    map.setStyle(styleFor(basemap));
    map.once('style.load', () => {
      attachCadastreSafely(map);
      attachRegisteredRef.current?.(map);
      attachMeasureLayers(map);
    });
  }, [basemap, attachCadastreSafely]);

  // ── Cadastre refresh ───────────────────────────────────────────────
  const appliedRefreshRef = useRef(refreshToken);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedRefreshRef.current === refreshToken) return;
    appliedRefreshRef.current = refreshToken;

    setCadastreReady(false);
    attachCadastreSafely(map, true);
  }, [refreshToken, attachCadastreSafely]);

  // ── Zone overlay ───────────────────────────────────────────────────
  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    getZones(tenant, token)
      .then((list) => {
        if (!cancelled) setZones(list.zones);
      })
      .catch(() => {
        if (!cancelled) setZones([]);
      });

    getZonesGeoJson(tenant, token)
      .then((geojson) => {
        if (!cancelled) setZonesGeoJson(geojson);
      })
      .catch(() => {
        if (!cancelled) setZonesGeoJson(null);
      });

    return () => {
      cancelled = true;
    };
  }, [tenant, token, refreshToken]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !zonesGeoJson) return;
    attachWhenReady(map, () => {
      if (mapRef.current === map) attachZones(map, zonesGeoJson);
    });
  }, [zonesGeoJson, cadastreReady, attachZones]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer(LAYER.zoneFills)) return;

    const fillVisibility = zonesVisible ? 'visible' : 'none';
    for (const id of [LAYER.zoneFills, LAYER.zoneLines]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', fillVisibility);
    }
    const labelVisibility = zonesVisible && zoneLabelsVisible ? 'visible' : 'none';
    if (map.getLayer(LAYER.zoneLabels)) {
      map.setLayoutProperty(LAYER.zoneLabels, 'visibility', labelVisibility);
    }
  }, [zonesVisible, zoneLabelsVisible, zonesGeoJson, cadastreReady]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.getLayer(LAYER.zoneFills)) return;
    applyZoneOpacity(map, activeZoneId);
  }, [activeZoneId, zonesGeoJson, cadastreReady]);

  useEffect(() => {
    if (!token || !activeZoneId) {
      setZoneParcelNumbers(null);
      return;
    }
    let cancelled = false;

    getZone(tenant, token, activeZoneId)
      .then((detail) => {
        if (!cancelled) setZoneParcelNumbers(new Set(detail.parcelNumbers));
      })
      .catch(() => {
        if (!cancelled) setZoneParcelNumbers(null);
      });

    return () => {
      cancelled = true;
    };
  }, [tenant, token, activeZoneId]);

  const openParcel = useCallback((parcel: RegisteredParcel) => {
    setSelected(parcel);
    setMatchesOpen(false);
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({
      center: [parcel.longitude, parcel.latitude],
      zoom: 17,
      duration: 600,
      offset: sheetOffset(map),
    });
  }, []);

  // ── Registration dots GeoJSON & Coloring ───────────────────────────
  const registeredGeoJson = useMemo<FeatureCollection>(() => {
    let visible = zoneParcelNumbers
      ? parcels.filter((parcel) => zoneParcelNumbers.has(parcel.propertyNumber))
      : parcels;

    if (colorMode === 'paymentStatus' && statusFilter !== 'ALL') {
      visible = visible.filter((p) => (p.financials?.status ?? 'NO_BILLS') === statusFilter);
    }

    if (colorMode === 'propertyType' && propertyTypeFilter !== 'ALL') {
      visible = visible.filter((p) => getParcelUsageCategory(p) === propertyTypeFilter);
    }

    return {
      type: 'FeatureCollection',
      features: visible.map((parcel) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [parcel.longitude, parcel.latitude] },
        properties: {
          propertyNumber: parcel.propertyNumber,
          registrants: parcel.registrants.length,
          focused: parcel.propertyNumber === focusParcelNumber ? 1 : 0,
          paymentStatus: parcel.financials?.status ?? 'NO_BILLS',
          propertyType: getParcelUsageCategory(parcel),
          label: parcel.registrants.length > 1 ? String(parcel.registrants.length) : '',
        },
      })),
    };
  }, [parcels, zoneParcelNumbers, focusParcelNumber, colorMode, statusFilter, propertyTypeFilter]);

  const parcelsRef = useRef(parcels);
  parcelsRef.current = parcels;
  const fittedRef = useRef(false);

  const fillExpression: mapboxgl.ExpressionSpecification = useMemo(() => {
    if (colorMode === 'paymentStatus') {
      return [
        'case',
        ['==', ['get', 'focused'], 1],
        PAYMENT_STATUS_COLOR.focused,
        ['==', ['get', 'paymentStatus'], 'PAID'],
        PAYMENT_STATUS_COLOR.PAID,
        ['==', ['get', 'paymentStatus'], 'PARTIALLY_PAID'],
        PAYMENT_STATUS_COLOR.PARTIALLY_PAID,
        ['==', ['get', 'paymentStatus'], 'UNPAID'],
        PAYMENT_STATUS_COLOR.UNPAID,
        PAYMENT_STATUS_COLOR.none,
      ];
    }
    if (colorMode === 'propertyType') {
      return [
        'case',
        ['==', ['get', 'focused'], 1],
        PROPERTY_USAGE_COLOR.focused,
        ['==', ['get', 'propertyType'], 'RESIDENTIAL'],
        PROPERTY_USAGE_COLOR.RESIDENTIAL,
        ['==', ['get', 'propertyType'], 'COMMERCIAL'],
        PROPERTY_USAGE_COLOR.COMMERCIAL,
        ['==', ['get', 'propertyType'], 'INDUSTRIAL'],
        PROPERTY_USAGE_COLOR.INDUSTRIAL,
        PROPERTY_USAGE_COLOR.other,
      ];
    }
    return [
      'case',
      ['==', ['get', 'focused'], 1],
      dark ? DOT.focusDark : DOT.focus,
      dark ? DOT.fillDark : DOT.fill,
    ];
  }, [colorMode, dark]);

  const attachRegistered = useCallback(
    (map: mapboxgl.Map) => {
      const existing = map.getSource(SOURCE.registered) as mapboxgl.GeoJSONSource | undefined;
      if (existing) {
        existing.setData(registeredGeoJson);
        return;
      }

      map.addSource(SOURCE.registered, { type: 'geojson', data: registeredGeoJson });

      map.addLayer({
        id: LAYER.registeredHalo,
        type: 'circle',
        source: SOURCE.registered,
        paint: {
          'circle-color': fillExpression,
          'circle-blur': 0.65,
          'circle-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0.18, 17, 0.35],
          'circle-translate': DOT_LIFT,
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            ['case', ['>', ['get', 'registrants'], 1], 11, 8],
            18,
            ['case', ['>', ['get', 'registrants'], 1], 26, 19],
          ],
        },
      });

      map.addLayer({
        id: LAYER.registeredDots,
        type: 'circle',
        source: SOURCE.registered,
        paint: {
          'circle-color': fillExpression,
          'circle-stroke-color': DOT.stroke,
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 17, 2.4],
          'circle-translate': DOT_LIFT,
          'circle-radius': [
            'interpolate',
            ['linear'],
            ['zoom'],
            12,
            ['case', ['>', ['get', 'registrants'], 1], 6, 4.5],
            18,
            ['case', ['>', ['get', 'registrants'], 1], 15, 10],
          ],
        },
      });

      map.addLayer({
        id: LAYER.registeredCount,
        type: 'symbol',
        source: SOURCE.registered,
        layout: {
          'text-field': ['get', 'label'],
          'text-font': ['Open Sans Bold', 'Arial Unicode MS Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9, 18, 15],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': DOT.stroke, 'text-translate': DOT_LIFT },
      });

      const visibility = registeredVisible ? 'visible' : 'none';
      for (const id of [LAYER.registeredHalo, LAYER.registeredDots, LAYER.registeredCount]) {
        if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
      }
    },
    [registeredGeoJson, fillExpression, registeredVisible],
  );
  attachRegisteredRef.current = attachRegistered;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    attachWhenReady(map, () => attachRegistered(map));
  }, [attachRegistered]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getLayer(LAYER.registeredHalo)) {
      map.setPaintProperty(LAYER.registeredHalo, 'circle-color', fillExpression);
    }
    if (map.getLayer(LAYER.registeredDots)) {
      map.setPaintProperty(LAYER.registeredDots, 'circle-color', fillExpression);
    }
  }, [fillExpression]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const visibility = registeredVisible ? 'visible' : 'none';
    for (const id of [LAYER.registeredHalo, LAYER.registeredDots, LAYER.registeredCount]) {
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visibility);
    }
  }, [registeredVisible]);

  // ── Measurement tool GeoJSON synchronization ───────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource(SOURCE.measure) as mapboxgl.GeoJSONSource | undefined;
    if (!source) return;

    if (measurePoints.length === 0 || measureMode === 'none') {
      source.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const features: GeoJSON.Feature[] = [];

    // Points
    for (const pt of measurePoints) {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: pt },
        properties: {},
      });
    }

    // Line / Polygon
    if (measurePoints.length >= 2) {
      const lineCoords = [...measurePoints];
      if (measureMode === 'area' && measurePoints.length >= 3) {
        lineCoords.push(measurePoints[0]);
        features.push({
          type: 'Feature',
          geometry: {
            type: 'Polygon',
            coordinates: [lineCoords],
          },
          properties: {},
        });
      }

      features.push({
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: lineCoords,
        },
        properties: {},
      });
    }

    source.setData({
      type: 'FeatureCollection',
      features,
    });
  }, [measurePoints, measureMode]);

  // ── Measurement cursor & map click handling ─────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (measureMode !== 'none') {
      map.getCanvas().style.cursor = 'crosshair';
    } else {
      map.getCanvas().style.cursor = '';
      setMeasurePoints([]);
    }
  }, [measureMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const handleMapClick = (e: mapboxgl.MapMouseEvent) => {
      if (measureModeRef.current !== 'none') {
        setMeasurePoints((pts) => [...pts, [e.lngLat.lng, e.lngLat.lat]]);
      }
    };

    map.on('click', handleMapClick);
    return () => {
      map.off('click', handleMapClick);
    };
  }, []);

  // ── Dot interaction handlers ───────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    /**
     * A fingertip is not a cursor. A dot renders 4.5–10px wide, and a
     * layer-scoped `click` is an exact hit test, which made opening a parcel
     * on a phone a game of luck. Query a small box around the tap instead,
     * widened on coarse pointers to roughly a fingertip.
     */
    const onClick = (e: mapboxgl.MapMouseEvent) => {
      if (measureModeRef.current !== 'none') return;
      if (!map.getLayer(LAYER.registeredDots)) return;

      const slop = window.matchMedia?.('(pointer: coarse)').matches ? 14 : 4;
      const box: [[number, number], [number, number]] = [
        [e.point.x - slop, e.point.y - slop],
        [e.point.x + slop, e.point.y + slop],
      ];

      const propertyNumber = map.queryRenderedFeatures(box, {
        layers: [LAYER.registeredDots],
      })[0]?.properties?.propertyNumber;
      if (!propertyNumber) return;
      const matched = parcelsRef.current.find((p) => p.propertyNumber === propertyNumber);
      if (matched) openParcel(matched);
    };

    const enter = () => {
      if (measureModeRef.current === 'none') map.getCanvas().style.cursor = 'pointer';
    };
    const leave = () => {
      if (measureModeRef.current === 'none') map.getCanvas().style.cursor = '';
    };

    map.on('click', onClick);
    map.on('mouseenter', LAYER.registeredDots, enter);
    map.on('mouseleave', LAYER.registeredDots, leave);

    return () => {
      map.off('click', onClick);
      map.off('mouseenter', LAYER.registeredDots, enter);
      map.off('mouseleave', LAYER.registeredDots, leave);
    };
  }, [openParcel]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || fittedRef.current) return;
    if (focusParcelNumber || selectedRef.current) return;

    const features = registeredGeoJson.features;
    if (features.length === 0) return;

    const bounds = new mapboxgl.LngLatBounds();
    for (const feature of features) {
      if (feature.geometry.type !== 'Point') continue;
      bounds.extend(feature.geometry.coordinates as [number, number]);
    }
    map.fitBounds(bounds, { padding: 96, maxZoom: 16, duration: 0 });
    fittedRef.current = true;
  }, [registeredGeoJson, focusParcelNumber]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selected) return;

    const element = document.createElement('div');
    element.className = 'map-selected-pin';
    selectedPinRef.current?.remove();
    selectedPinRef.current = new mapboxgl.Marker({ element, anchor: 'bottom' })
      .setLngLat([selected.longitude, selected.latitude])
      .addTo(map);

    return () => {
      selectedPinRef.current?.remove();
      selectedPinRef.current = null;
    };
  }, [selected]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || focusLat == null || focusLng == null) return;

    const element = document.createElement('div');
    element.className = 'map-citizen-pin';
    citizenPinRef.current?.remove();
    citizenPinRef.current = new mapboxgl.Marker({ element })
      .setLngLat([focusLng, focusLat])
      .addTo(map);
    map.flyTo({ center: [focusLng, focusLat], zoom: 17, duration: 900 });

    return () => {
      citizenPinRef.current?.remove();
      citizenPinRef.current = null;
    };
  }, [focusLat, focusLng]);

  useEffect(() => {
    if (!focusParcelNumber || focusMatchedRef.current === focusParcelNumber) return;
    const matched = parcels.find((parcel) => parcel.propertyNumber === focusParcelNumber);
    if (!matched) return;

    focusMatchedRef.current = focusParcelNumber;
    citizenPinRef.current?.remove();
    citizenPinRef.current = null;
    openParcel(matched);
  }, [parcels, focusParcelNumber, openParcel]);

  // ── Search by رقم العقار ────────────────────────────────────────────
  const runSearch = useCallback(
    async (term?: string) => {
      const map = mapRef.current;
      const propertyNumber = (term ?? query).trim();
      if (!map || !propertyNumber) return;

      if (term) setQuery(term);
      setMatchesOpen(false);
      setSuggestions([]);
      setSearchStatus('searching');

      const local = parcels.find((p) => p.propertyNumber === propertyNumber);
      if (local) {
        setSearchStatus('idle');
        openParcel(local);
        return;
      }

      try {
        const result = await checkPropertyNumber(tenant, propertyNumber);

        if (result.location) {
          setSearchStatus('idle');

          const element = document.createElement('div');
          element.className = 'map-search-pin';
          searchMarkerRef.current?.remove();
          searchMarkerRef.current = new mapboxgl.Marker({ element })
            .setLngLat([result.location.longitude, result.location.latitude])
            .addTo(map);

          map.flyTo({
            center: [result.location.longitude, result.location.latitude],
            zoom: 17,
            duration: 800,
          });
        } else {
          setSearchStatus('not-found');
          setSuggestions(result.suggestions ?? []);
        }
      } catch {
        setSearchStatus('not-found');
      }
    },
    [tenant, query, parcels, openParcel],
  );

  /*
    The cover lifts on `load` — the style and the first view's tiles are in and
    drawn — rather than on the first `idle`, which also waits for every source
    to finish tiling and every fade to end: on a municipality with a large
    cadastre that held a finished map behind the spinner. What arrives after
    (the registered dots, the sectors) draws on the visible map.
  */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapReady) return;
    if (map.loaded()) {
      setMapReady(true);
      return;
    }

    const onLoad = () => setMapReady(true);
    map.once('load', onLoad);

    return () => {
      map.off('load', onLoad);
    };
  }, [mapReady]);

  const clearSearch = useCallback(() => {
    setQuery('');
    setSearchStatus('idle');
    setSuggestions([]);
    setMatchesOpen(false);
    searchMarkerRef.current?.remove();
    searchMarkerRef.current = null;
  }, []);

  /** A tool was used: on a phone its panel folds, so the map shows the result. Nothing to see from `sm` up but the menu closing. */
  const closeTools = () => {
    setToolsOpen(false);
    setFinanceMenuOpen(false);
    setMeasureMenuOpen(false);
  };

  // ── Map Export Trigger ──────────────────────────────────────────────
  const handleExportMap = () => {
    const map = mapRef.current;
    if (!map) return;
    try {
      const dataUrl = map.getCanvas().toDataURL('image/png');
      setMapDataUrl(dataUrl);
      setExportOpen(true);
    } catch {
      // ignore
    }
  };

  // ── Reset View Trigger ──────────────────────────────────────────────
  const handleResetView = () => {
    const map = mapRef.current;
    if (!map) return;
    const { centre, bounds } = frameRef.current;
    if (bounds) {
      map.fitBounds(bounds, { padding: 24, bearing: 0, pitch: 0, duration: 800 });
      return;
    }
    map.flyTo({
      center: centre,
      zoom: FALLBACK_ZOOM,
      bearing: 0,
      pitch: 0,
      duration: 800,
    });
  };

  return (
    <div
      className="group/map relative h-full w-full"
      data-sheet-open={selected ? "true" : undefined}
      data-measuring={measureMode !== 'none' ? 'true' : undefined}
    >
      <div ref={containerRef} className="h-full w-full" aria-label={tCommon('parcelsMap')} />

      {/* The same screen the page showed while this code loaded, faded out once the first view is drawn. */}
      <MapLoadingCover hidden={mapReady} />

      {/*
        Top Map Toolbar: Search + Controls.

      {/*
        Top Map Toolbar: Search + Controls.

        Two rows on a phone — a full-width sleek search field, then the tool cluster
        when it is asked for — collapsing to the single centred row from `sm`
        up via `sm:contents`.
      */}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex flex-col gap-2 sm:inset-x-3 sm:top-3">
        {/* Above the panels under it, for its menus. The side padding keeps a full row off Mapbox's zoom buttons. */}
        <div className="relative z-10 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-center sm:px-12">
          <div className="flex items-center gap-2 sm:contents">
            {/* Search by رقم العقار */}
            <div className="pointer-events-auto relative min-w-0 flex-1 shrink sm:w-[15rem] sm:flex-none md:w-[17rem]">
              <div className="flex items-center gap-1.5 rounded-xl border border-border/80 bg-card/95 p-1 shadow-lg backdrop-blur-md transition-shadow focus-within:ring-2 focus-within:ring-primary/20">
                <Search className="ms-2.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <Input
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setMatchesOpen(true);
                    if (searchStatus === 'not-found') setSearchStatus('idle');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void runSearch();
                    if (e.key === 'Escape') clearSearch();
                  }}
                  placeholder={locale === 'en' ? 'Search parcel number…' : 'ابحث برقم العقار…'}
                  aria-label={locale === 'en' ? 'Search parcel number' : 'ابحث برقم العقار'}
                  className="h-9 min-w-0 flex-1 border-0 bg-transparent px-1 text-base shadow-none sm:text-sm focus-visible:ring-0 focus-visible:ring-offset-0 sm:h-8"
                />
                {query ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={clearSearch}
                    aria-label={locale === 'en' ? 'Clear search' : 'مسح البحث'}
                    className="size-8 shrink-0 cursor-pointer text-muted-foreground hover:text-foreground sm:size-7"
                  >
                    <X className="size-3.5" aria-hidden />
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  onClick={() => void runSearch()}
                  disabled={searchStatus === 'searching' || !query.trim()}
                  className="h-8 shrink-0 px-3 text-xs font-semibold rounded-xl bg-primary text-primary-foreground shadow-xs cursor-pointer hover:bg-primary/90 transition-colors sm:h-7"
                >
                  {searchStatus === 'searching' ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    locale === 'en' ? 'Search' : 'بحث'
                  )}
                </Button>
              </div>

              {/* Typeahead match list */}
              {matchesOpen && localMatches.length > 0 ? (
                <ul className="absolute left-0 right-0 top-full mt-1.5 overflow-hidden rounded-xl border bg-card/95 shadow-xl backdrop-blur-md z-50">
                  {localMatches.map((parcel) => (
                    <li key={parcel.propertyNumber}>
                      <button
                        type="button"
                        onClick={() => {
                          setQuery(parcel.propertyNumber);
                          setMatchesOpen(false);
                          setSearchStatus('idle');
                          openParcel(parcel);
                        }}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm transition-colors hover:bg-accent cursor-pointer"
                      >
                        <span className="font-medium">
                          {locale === 'en' ? `Parcel #${parcel.propertyNumber}` : `العقار رقم ${parcel.propertyNumber}`}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {locale === 'en'
                            ? `${parcel.registrants.length} registered`
                            : `${parcel.registrants.length} مسجّل`}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {searchStatus === 'not-found' ? (
                <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl border bg-card/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md z-50">
                  <p className="text-xs font-medium text-destructive">
                    {locale === 'en' ? 'No parcel found with this number' : 'لا يوجد عقار بهذا الرقم'}
                  </p>
                  {suggestions.length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">
                        {locale === 'en' ? 'Did you mean:' : 'هل تقصد'}
                      </span>
                      {suggestions.map((suggestion) => (
                        <Button
                          key={suggestion}
                          variant="outline"
                          size="sm"
                          onClick={() => void runSearch(suggestion)}
                          className="h-6 px-2 text-xs rounded-lg cursor-pointer"
                        >
                          {suggestion}
                        </Button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => {
                const open = !toolsOpen;
                closeTools();
                setToolsOpen(open);
                setSectorsOpen(false);
              }}
              aria-expanded={toolsOpen}
              aria-label={toolsOpen ? tTools('close') : tTools('open')}
              className={cn(
                'pointer-events-auto size-11 shrink-0 rounded-xl border border-border/80 bg-card/95 shadow-lg backdrop-blur-md sm:hidden transition flex items-center justify-center',
                toolsOpen || colorMode !== 'default' || measureMode !== 'none' || !registeredVisible
                  ? 'border-primary text-primary ring-2 ring-primary/30'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent',
              )}
            >
              {toolsOpen ? <X className="size-5" aria-hidden /> : <SlidersHorizontal className="size-5" aria-hidden />}
            </Button>
          </div>

          {/*
            Toolbar Controls.
          */}
          <div
            className={cn(
              'pointer-events-auto relative max-w-full grid-cols-4 gap-1 rounded-xl border border-border/80 bg-card/95 p-1.5 shadow-lg backdrop-blur-md animate-in fade-in-0 slide-in-from-top-1 duration-200',
              'sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:p-1 sm:shadow-md sm:animate-none',
              toolsOpen ? 'grid' : 'hidden',
            )}
          >
            {/* Toggle Points Button */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setRegisteredVisible((v) => !v)}
              aria-pressed={registeredVisible}
              title={
                registeredVisible
                  ? (locale === 'en' ? 'Hide Registered Points' : 'إخفاء نقاط العقارات')
                  : (locale === 'en' ? 'Show Registered Points' : 'إظهار نقاط العقارات')
              }
              className={cn(TOOL, registeredVisible ? TOOL_ON : TOOL_OFF)}
            >
              {registeredVisible ? <Eye className={TOOL_ICON} aria-hidden /> : <EyeOff className={TOOL_ICON} aria-hidden />}
              <span>{tTools('points')}</span>
            </Button>

            {/* Toggle the census layer (P3-T5) */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setBuildingsVisible((v) => !v);
                setBuildingLegendOpen((open) => (buildingsVisible ? false : open));
              }}
              aria-pressed={buildingsVisible}
              title={
                buildingsVisible
                  ? locale === 'en'
                    ? 'Hide the building census'
                    : 'إخفاء سجل المباني'
                  : locale === 'en'
                    ? 'Show the building census'
                    : 'إظهار سجل المباني'
              }
              className={cn(TOOL, buildingsVisible ? TOOL_ON : TOOL_OFF)}
            >
              <Building2 className={TOOL_ICON} aria-hidden />
              <span>{locale === 'en' ? 'Buildings' : 'المباني'}</span>
            </Button>

            {/*
              The three channels need explaining, so the legend rides with them. On a phone its tile waits
              disabled instead, so the grid keeps its eight places.
            */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!buildingsVisible}
              onClick={() => {
                setBuildingLegendOpen((open) => !open);
                closeTools();
              }}
              aria-expanded={buildingLegendOpen}
              title={locale === 'en' ? 'Census legend' : 'مفتاح سجل المباني'}
              className={cn(TOOL, buildingLegendOpen ? TOOL_ON : TOOL_OFF, !buildingsVisible && 'sm:hidden')}
            >
              <Info className={TOOL_ICON} aria-hidden />
              <span>{locale === 'en' ? 'Legend' : 'المفتاح'}</span>
            </Button>

            {/* The sectors panel, which a phone shows only when it is asked for. */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSectorsOpen(true);
                closeTools();
              }}
              className={cn(TOOL, 'sm:hidden', activeZoneId ? TOOL_ON : TOOL_OFF)}
            >
              <Layers className={TOOL_ICON} aria-hidden />
              <span>{tTools('sectors')}</span>
            </Button>

            {/* Color & Filter Dropdown Menu */}
            <div className="static sm:relative">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFinanceMenuOpen((o) => !o);
                  setMeasureMenuOpen(false);
                }}
                title={locale === 'en' ? 'Point Color & Filter Mode' : 'وضع تلوين وتصفية النقاط'}
                aria-expanded={financeMenuOpen}
                className={cn(
                  TOOL,
                  colorMode !== 'default' ? 'bg-warning/15 text-foreground hover:bg-warning/25 border border-warning/30' : TOOL_OFF,
                )}
              >
                <Coins className={TOOL_ICON} aria-hidden />
                <span>{locale === 'en' ? 'Color' : 'تلوين'}</span>
                {colorMode !== 'default' ? (
                  <span
                    className="absolute end-2 top-2 size-2 shrink-0 rounded-full sm:static"
                    style={{ backgroundColor: MODE_DOT[colorMode] }}
                  />
                ) : null}
                <ChevronDown className="hidden size-3 opacity-60 sm:block" aria-hidden />
              </Button>

              {financeMenuOpen ? (
                <div className={cn(TOOL_MENU, 'sm:w-60')}>
                  <div className="mb-1 flex items-center gap-1 border-b border-border/40 text-xs font-bold text-muted-foreground">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setFinanceMenuOpen(false)}
                      aria-label={tTools('back')}
                      className="sm:hidden"
                    >
                      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
                    </Button>
                    <span className="px-2 py-1 max-sm:px-0">{locale === 'en' ? 'Point Color Mode' : 'وضع تلوين وتصنيف النقاط'}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setColorMode('default');
                      setStatusFilter('ALL');
                      setPropertyTypeFilter('ALL');
                      closeTools();
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                      colorMode === 'default' ? 'bg-primary text-primary-foreground font-semibold' : 'hover:bg-accent',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: MODE_DOT.default }} />
                      {locale === 'en' ? 'Default (Blue)' : 'الافتراضي (أزرق)'}
                    </span>
                    {colorMode === 'default' ? <Check className="size-3.5" /> : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setColorMode('paymentStatus');
                      closeTools();
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                      colorMode === 'paymentStatus' ? 'bg-primary text-primary-foreground font-semibold' : 'hover:bg-accent',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: MODE_DOT.paymentStatus }} />
                      {locale === 'en' ? 'By Payment Status' : 'حسب تسديد الرسوم'}
                    </span>
                    {colorMode === 'paymentStatus' ? <Check className="size-3.5" /> : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setColorMode('propertyType');
                      closeTools();
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                      colorMode === 'propertyType' ? 'bg-primary text-primary-foreground font-semibold' : 'hover:bg-accent',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="size-2.5 rounded-full inline-block" style={{ backgroundColor: MODE_DOT.propertyType }} />
                      {locale === 'en' ? 'By Property Usage' : 'حسب نوع الإشغال'}
                    </span>
                    {colorMode === 'propertyType' ? <Check className="size-3.5" /> : null}
                  </button>

                  {colorMode === 'paymentStatus' ? (
                    <div className="mt-2 pt-2 border-t border-border/40 space-y-1">
                      <div className="px-2 text-xs font-bold text-muted-foreground">
                        {locale === 'en' ? 'Filter on map:' : 'تصفية العرض:'}
                      </div>

                      {[
                        { id: 'ALL' as const, labelAr: 'عرض جميع العقارات', labelEn: 'Show All' },
                        { id: 'UNPAID' as const, labelAr: '🔴 غير مسدد فقط (ذمم)', labelEn: '🔴 Unpaid Debt Only' },
                        { id: 'PARTIALLY_PAID' as const, labelAr: '🟡 مسدد جزئياً فقط', labelEn: '🟡 Partially Paid Only' },
                        { id: 'PAID' as const, labelAr: '🟢 مسدد بالكامل فقط', labelEn: '🟢 Fully Paid Only' },
                        { id: 'NO_BILLS' as const, labelAr: '⚪ لا توجد رسوم', labelEn: '⚪ No Active Bills' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setStatusFilter(f.id);
                            closeTools();
                          }}
                          className={cn(
                            'flex w-full items-center justify-between rounded-md px-2 py-1 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                            statusFilter === f.id ? 'bg-accent font-bold text-foreground' : 'text-muted-foreground hover:bg-accent/50',
                          )}
                        >
                          <span>{locale === 'en' ? f.labelEn : f.labelAr}</span>
                          {statusFilter === f.id ? <Check className="size-3" /> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {colorMode === 'propertyType' ? (
                    <div className="mt-2 pt-2 border-t border-border/40 space-y-1">
                      <div className="px-2 text-xs font-bold text-muted-foreground">
                        {locale === 'en' ? 'Filter usage:' : 'تصفية الإشغال:'}
                      </div>

                      {[
                        { id: 'ALL' as const, labelAr: 'عرض الكل', labelEn: 'Show All' },
                        { id: 'RESIDENTIAL' as const, labelAr: '🔵 سكني فقط', labelEn: '🔵 Residential Only' },
                        { id: 'COMMERCIAL' as const, labelAr: '🟣 تجاري ومحلات فقط', labelEn: '🟣 Commercial Only' },
                        { id: 'INDUSTRIAL' as const, labelAr: '🟠 صناعي / أخرى', labelEn: '🟠 Industrial / Other' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setPropertyTypeFilter(f.id);
                            closeTools();
                          }}
                          className={cn(
                            'flex w-full items-center justify-between rounded-md px-2 py-1 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                            propertyTypeFilter === f.id ? 'bg-accent font-bold text-foreground' : 'text-muted-foreground hover:bg-accent/50',
                          )}
                        >
                          <span>{locale === 'en' ? f.labelEn : f.labelAr}</span>
                          {propertyTypeFilter === f.id ? <Check className="size-3" /> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* GIS Measurement Tools */}
            <div className="static sm:relative">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setMeasureMenuOpen((o) => !o);
                  setFinanceMenuOpen(false);
                }}
                title={locale === 'en' ? 'GIS Measurement Tools (Distance & Area)' : 'أدوات القياس (مسافات ومساحات)'}
                aria-expanded={measureMenuOpen}
                className={cn(
                  TOOL,
                  measureMode !== 'none' ? 'bg-primary/20 text-primary font-bold border border-primary/30' : TOOL_OFF,
                )}
              >
                <Ruler className={TOOL_ICON} aria-hidden />
                <span>
                  {measureMode === 'distance'
                    ? (locale === 'en' ? 'Distance' : 'مسافة')
                    : measureMode === 'area'
                      ? (locale === 'en' ? 'Area' : 'مساحة')
                      : (locale === 'en' ? 'Measure' : 'قياس')}
                </span>
                <ChevronDown className="hidden size-3 opacity-60 sm:block" aria-hidden />
              </Button>

              {measureMenuOpen ? (
                <div className={cn(TOOL_MENU, 'sm:w-52')}>
                  <div className="mb-1 flex items-center gap-1 border-b border-border/40 text-xs font-bold text-muted-foreground">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setMeasureMenuOpen(false)}
                      aria-label={tTools('back')}
                      className="sm:hidden"
                    >
                      <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
                    </Button>
                    <span className="px-2 py-1 max-sm:px-0">{locale === 'en' ? 'Measurement Mode' : 'نوع القياس'}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setMeasureMode('distance');
                      setMeasurePoints([]);
                      closeTools();
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                      measureMode === 'distance' ? 'bg-primary text-primary-foreground font-semibold' : 'hover:bg-accent',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Ruler className="size-3.5" />
                      {locale === 'en' ? 'Distance (Meters / KM)' : 'قياس المسافة (متر / كم)'}
                    </span>
                    {measureMode === 'distance' ? <Check className="size-3.5" /> : null}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMeasureMode('area');
                      setMeasurePoints([]);
                      closeTools();
                    }}
                    className={cn(
                      'flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-start coarse:min-h-touch cursor-pointer transition-colors',
                      measureMode === 'area' ? 'bg-primary text-primary-foreground font-semibold' : 'hover:bg-accent',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Maximize2 className="size-3.5" />
                      {locale === 'en' ? 'Area (m² / Dunams)' : 'قياس المساحة (م² / دونم)'}
                    </span>
                    {measureMode === 'area' ? <Check className="size-3.5" /> : null}
                  </button>

                  {measureMode !== 'none' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setMeasureMode('none');
                        setMeasurePoints([]);
                        closeTools();
                      }}
                      className="mt-1 w-full rounded-lg px-2 py-1 text-xs text-start coarse:min-h-touch text-destructive hover:bg-destructive/10 cursor-pointer transition-colors"
                    >
                      {locale === 'en' ? 'Stop Measuring' : 'إيقاف القياس'}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/* Export & Print Button */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                handleExportMap();
                closeTools();
              }}
              title={locale === 'en' ? 'Export & Print Map View' : 'طباعة وتصدير المخطط'}
              className={cn(TOOL, TOOL_OFF)}
            >
              <Printer className={TOOL_ICON} aria-hidden />
              <span className="sm:hidden lg:inline">{locale === 'en' ? 'Export' : 'طباعة'}</span>
            </Button>

            {/* Reset Municipality View Button */}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                handleResetView();
                closeTools();
              }}
              title={locale === 'en' ? 'Reset to full municipality view' : 'إعادة التمركز للبلدية'}
              className={cn(TOOL, TOOL_OFF)}
            >
              <Crosshair className={TOOL_ICON} aria-hidden />
              <span className="sm:sr-only">{tTools('fullView')}</span>
            </Button>
          </div>
        </div>

        {/*
          The sectors, the count and the colour legends: in the same column as the search and the tools, so a bar
          that wraps onto a second row pushes them down and never lies over them. The right edge in both
          languages, as Mapbox keeps its zoom buttons on the left in both.
        */}
        <div
          className={cn(
            'flex-col items-end gap-1.5 rtl:items-start sm:flex [&>*]:pointer-events-auto',
            // On a phone the open tools stand alone over the map.
            toolsOpen ? 'hidden' : 'flex',
          )}
        >
          <div className={cn('w-64 max-w-full sm:block sm:w-60', sectorsOpen ? 'block' : 'hidden')}>
            <ZoneLegend
              zones={zones}
              visible={zonesVisible}
              onVisibleChange={setZonesVisible}
              labelsVisible={zoneLabelsVisible}
              onLabelsVisibleChange={setZoneLabelsVisible}
              activeZoneId={activeZoneId}
              onSelectZone={setActiveZoneId}
              onOpenZoneInfo={(zone) => {
                setSelectedZoneInfo(zone);
                setZoneInfoOpen(true);
              }}
              onClose={() => setSectorsOpen(false)}
            />
          </div>

          {/* Parcel count badge: Compact chip on mobile, full card on desktop */}
          <div className="rounded-xl border border-border/80 bg-card/95 px-3 py-1.5 shadow-lg backdrop-blur-md sm:w-60 sm:shadow-md">
            <p className="text-xs font-bold text-foreground pointer-events-none flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-primary inline-block shrink-0 sm:hidden" />
              <span>
                {zoneParcelNumbers
                  ? parcels.filter((parcel) => zoneParcelNumbers.has(parcel.propertyNumber)).length
                  : parcels.length}{' '}
                {locale === 'en' ? 'registered parcels' : 'عقار مسجّل'}
              </span>
            </p>
            {activeZoneId ? (
              <div className="flex items-center justify-between gap-3 pt-0.5 border-t border-border/40 mt-1">
                <p className="text-xs text-primary font-semibold truncate pointer-events-none">
                  {zones.find((zone) => zone.id === activeZoneId)?.name ?? ''}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const z = zones.find((zone) => zone.id === activeZoneId);
                    if (z) {
                      setSelectedZoneInfo(z);
                      setZoneInfoOpen(true);
                    }
                  }}
                  className="text-xs font-bold text-primary underline underline-offset-2 flex items-center gap-0.5 shrink-0 cursor-pointer"
                >
                  <span>{locale === 'en' ? 'Area & Info' : 'المساحة'}</span>
                </button>
              </div>
            ) : cadastreReady ? (
              <p className="hidden sm:block text-xs text-muted-foreground truncate pointer-events-none">
                {locale === 'en' ? 'Pins on registered parcels' : 'النقاط على العقارات المسجّلة'}
              </p>
            ) : null}
          </div>

          {/* Financial Mini Legend when Payment Status mode is active */}
          {colorMode === 'paymentStatus' ? (
            <div className="rounded-xl border border-border/80 bg-card/95 p-2 shadow-md sm:w-60 backdrop-blur text-xs space-y-1 animate-in fade-in-0 duration-200">
              <div className="flex items-center gap-1 font-bold text-xs text-muted-foreground">
                <Coins className="size-3 text-primary" />
                <span>{locale === 'en' ? 'Payment Legend' : 'دليل حالة الرسوم'}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PAYMENT_STATUS_COLOR.PAID }} />
                  <span>{locale === 'en' ? 'Paid' : 'مسدد'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PAYMENT_STATUS_COLOR.PARTIALLY_PAID }} />
                  <span>{locale === 'en' ? 'Partial' : 'جزئي'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PAYMENT_STATUS_COLOR.UNPAID }} />
                  <span>{locale === 'en' ? 'Unpaid' : 'غير مسدد'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PAYMENT_STATUS_COLOR.none }} />
                  <span>{locale === 'en' ? 'No Bills' : 'بدون رسوم'}</span>
                </span>
              </div>
            </div>
          ) : null}

          {/* Usage Mini Legend when Property Type mode is active */}
          {colorMode === 'propertyType' ? (
            <div className="rounded-xl border border-border/80 bg-card/95 p-2 shadow-md sm:w-60 backdrop-blur text-xs space-y-1 animate-in fade-in-0 duration-200">
              <div className="flex items-center gap-1 font-bold text-xs text-muted-foreground">
                <Coins className="size-3 text-primary" />
                <span>{locale === 'en' ? 'Usage Legend' : 'دليل نوع الإشغال'}</span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-xs">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PROPERTY_USAGE_COLOR.RESIDENTIAL }} />
                  <span>{locale === 'en' ? 'Residential' : 'سكني'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PROPERTY_USAGE_COLOR.COMMERCIAL }} />
                  <span>{locale === 'en' ? 'Commercial' : 'تجاري'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PROPERTY_USAGE_COLOR.INDUSTRIAL }} />
                  <span>{locale === 'en' ? 'Industrial' : 'صناعي'}</span>
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ backgroundColor: PROPERTY_USAGE_COLOR.other }} />
                  <span>{locale === 'en' ? 'Other' : 'أخرى'}</span>
                </span>
              </div>
            </div>
          ) : null}
        </div>

      </div>

      {/*
        The measuring bar, in the basemap switcher's own place: the switcher steps aside until «إنهاء», so there
        is one bar along the bottom and not two. One row at 360px, which is why «تراجع» and «مسح» are icons there.
      */}
      {measureMode !== 'none' ? (
        <div
          className={cn(
            'absolute inset-x-2 bottom-4 z-20 flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-card/95 px-3 py-2 shadow-lg backdrop-blur-md animate-in fade-in-0',
            'sm:inset-x-0 sm:bottom-6 sm:mx-auto sm:w-max sm:px-4',
            'group-data-[sheet-open]/map:bottom-[calc(75dvh_+_0.75rem)] sm:group-data-[sheet-open]/map:bottom-6',
          )}
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
              <Ruler className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {measureMode === 'distance'
                  ? (locale === 'en' ? 'Distance' : 'المسافة')
                  : (locale === 'en' ? 'Area' : 'المساحة')}
              </p>
              <p className="text-sm font-bold tabular-nums text-foreground">
                {measureMode === 'distance'
                  ? formatDistance(liveDistance.meters, locale)
                  : formatArea(liveArea.squareMeters, locale)}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMeasurePoints((pts) => pts.slice(0, -1))}
              disabled={measurePoints.length === 0}
              className="h-9 min-w-9 gap-1 px-2 text-xs coarse:min-w-touch sm:h-8"
              title={locale === 'en' ? 'Undo last point' : 'تراجع عن آخر نقطة'}
              aria-label={locale === 'en' ? 'Undo last point' : 'تراجع عن آخر نقطة'}
            >
              <Undo2 className="size-4 sm:size-3" aria-hidden />
              <span className="hidden sm:inline">{locale === 'en' ? 'Undo' : 'تراجع'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMeasurePoints([])}
              disabled={measurePoints.length === 0}
              className="h-9 min-w-9 gap-1 px-2 text-xs text-destructive hover:text-destructive coarse:min-w-touch sm:h-8"
              title={locale === 'en' ? 'Clear points' : 'مسح القياس'}
              aria-label={locale === 'en' ? 'Clear points' : 'مسح القياس'}
            >
              <Trash2 className="size-4 sm:size-3" aria-hidden />
              <span className="hidden sm:inline">{locale === 'en' ? 'Clear' : 'مسح'}</span>
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setMeasureMode('none')}
              className="h-9 px-3 text-xs font-semibold sm:h-8"
            >
              {locale === 'en' ? 'Done' : 'إنهاء'}
            </Button>
          </div>
        </div>
      ) : null}

      <style>{`
        .map-selected-pin {
          position: relative;
          width: 28px; height: 28px;
          border-radius: 50% 50% 50% 0;
          transform: rotate(-45deg);
          background: hsl(var(--warning));
          border: 3px solid ${HUE.white};
          box-shadow: 0 2px 10px rgba(15, 23, 42, 0.55);
        }
        .map-selected-pin::before {
          content: '';
          position: absolute;
          inset: 6px;
          border-radius: 9999px;
          background: ${HUE.white};
        }
        .map-selected-pin::after {
          content: '';
          position: absolute;
          inset: -10px;
          border-radius: 9999px;
          border: 2px solid hsl(var(--warning));
          animation: map-search-pulse 1.8s ease-out 3;
        }

        .map-citizen-pin {
          position: relative;
          width: 20px; height: 20px;
          border-radius: 9999px;
          background: hsl(var(--warning));
          border: 3px solid ${HUE.white};
          box-shadow: 0 2px 8px rgba(15, 23, 42, 0.45);
          animation: map-search-pulse 1.6s ease-out infinite;
        }

        .map-search-pin {
          width: 22px; height: 22px;
          border-radius: 9999px;
          border: 3px solid hsl(var(--destructive));
          box-shadow: 0 0 0 4px rgba(0,0,0,0.08);
          animation: map-search-pulse 1.4s ease-out 2;
        }
        @keyframes map-search-pulse {
          0% { transform: scale(0.6); opacity: 0.9; }
          70% { transform: scale(1.6); opacity: 0; }
          100% { transform: scale(1.6); opacity: 0; }
        }

        @media (max-width: 639px) {
          /* Clears the parcel sheet, which tops out at 75dvh. */
          [data-sheet-open] .mapboxgl-ctrl-bottom-left,
          [data-sheet-open] .mapboxgl-ctrl-bottom-right {
            bottom: calc(75dvh + 0.5rem);
            /* Undoes the basemap-switcher clearance below, which the sheet
               has already lifted these well past. */
            margin-bottom: 0;
            transition: bottom 300ms ease;
          }

          /* The zoom/compass stack sits exactly where the search row now is.
             Pinch already zooms on touch and «إعادة التمركز» in the toolbar is
             the compass reset, so nothing is lost by dropping it. */
          .mapboxgl-ctrl-top-left {
            display: none;
          }

          /* Above the basemap switcher, centred at the same height. */
          .mapboxgl-ctrl-bottom-left {
            margin-bottom: 3rem;
          }

          /* The measuring bar is the width of the screen: the scale, the logo and the attribution sit above it. */
          [data-measuring] .mapboxgl-ctrl-bottom-left,
          [data-measuring] .mapboxgl-ctrl-bottom-right {
            margin-bottom: 5rem;
          }
        }
      `}</style>

      {measureMode === 'none' ? <MapLayerControl value={basemap} onChange={setBasemap} locale={locale} /> : null}

      {/* Above whatever is open along the bottom on a phone: the census legend, the measuring bar with the attribution over it, the basemap switcher. */}
      <LocateButton
        status={liveLocation.status}
        following={liveLocation.following}
        toggle={liveLocation.toggle}
        className={cn(
          buildingsVisible && buildingLegendOpen ? 'bottom-[calc(45dvh+5.5rem)]' : measureMode !== 'none' ? 'bottom-32' : 'bottom-20',
          'sm:inset-x-3 sm:bottom-10',
        )}
      />

      <CitizenDetailDrawer
        parcel={selected}
        citizenHref={citizenHref}
        onClose={() => setSelected(null)}
        locale={locale}
      />

      <MapExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        mapDataUrl={mapDataUrl}
        tenant={tenant}
        locale={locale}
      />

      {/*
        The census legend.

        Three channels is two more than a map usually asks a reader to hold, so
        it is spelled out rather than left to be inferred — and it is only
        offered while the layer is on, because a legend for something invisible
        is furniture.
      */}
      {buildingsVisible && buildingLegendOpen ? (
        <div className="pointer-events-auto absolute inset-x-2 bottom-20 z-20 max-h-[45dvh] overflow-y-auto rounded-xl border bg-card/95 p-3 text-xs shadow-lg backdrop-blur sm:left-3 sm:right-auto sm:top-32 sm:bottom-auto sm:w-64">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="font-semibold">
              {locale === 'en' ? 'Building census' : 'سجل المباني'}
            </p>
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => setBuildingLegendOpen(false)}
              aria-label={locale === 'en' ? 'Close the legend' : 'إغلاق المفتاح'}
              className="-me-2 -mt-2 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </Button>
          </div>

          <p className="mb-2 leading-relaxed text-muted-foreground">
            {locale === 'en'
              ? 'Icon = structure · fill = survey · ring = damage. No ring means nobody has assessed it.'
              : 'الأيقونة = نوع المنشأة · التعبئة = حالة المسح · الحلقة = مستوى الضرر. غياب الحلقة يعني أنه لم يُكشف عليه بعد.'}
          </p>

          {typeCounts.length > 0 ? (
            <div className="mb-2 space-y-1">
              <Label htmlFor="map-building-type" className="text-xs font-medium">
                {tTypes('filter')}
              </Label>
              <Select value={typeFilter || 'ALL'} onValueChange={(value) => setTypeFilter(value === 'ALL' ? '' : value)}>
                <SelectTrigger id="map-building-type" className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{tTypes('allTypes')}</SelectItem>
                  {typeCounts.map(({ type }) => (
                    <SelectItem key={type.id} value={type.id}>
                      {buildingTypeName(type, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ul className="space-y-0.5">
                {typeCounts.map(({ type, count }) => (
                  <li key={type.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{buildingTypeName(type, locale)}</span>
                    <span className="tabular-nums text-muted-foreground">{count.toLocaleString('en-US')}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="mb-1 font-medium">
            {locale === 'en' ? 'Fill — survey' : 'التعبئة — حالة المسح'}
          </p>
          <ul className="mb-2 space-y-1">
            {censusLegend.survey.map((entry) => (
              <li key={entry.key} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="size-3 shrink-0 rounded-full border border-black/20"
                  style={{ backgroundColor: entry.color }}
                />
                <span className="truncate">{entry.label}</span>
              </li>
            ))}
          </ul>

          <p className="mb-1 font-medium">
            {locale === 'en' ? 'Ring — damage' : 'الحلقة — مستوى الضرر'}
          </p>
          <ul className="space-y-1">
            {censusLegend.damage.map((entry) => (
              <li key={entry.key} className="flex items-center gap-2">
                <span
                  aria-hidden
                  className="size-3 shrink-0 rounded-full border-2 bg-transparent"
                  style={{ borderColor: entry.color }}
                />
                <span className="truncate">{entry.label}</span>
              </li>
            ))}
          </ul>

          <p className="mt-2 leading-relaxed text-muted-foreground">
            {locale === 'en'
              ? `Below zoom ${BUILDING_ZOOM} a parcel shows one dot carrying its worst status; tap it to zoom in.`
              : `دون مستوى التكبير ${BUILDING_ZOOM} يظهر العقار كنقطة واحدة تحمل أسوأ حالة فيه؛ انقر عليها للتكبير.`}
          </p>
        </div>
      ) : null}

      <ZoneInfoDialog
        zone={selectedZoneInfo}
        open={zoneInfoOpen}
        onOpenChange={setZoneInfoOpen}
        zonesGeoJson={zonesGeoJson}
        parcels={parcels}
        tenant={tenant}
        locale={locale}
      />
    </div>
  );
}
