import type { FeatureCollection } from 'geojson';
import { getCadastreAsset, type CadastreAssetName } from './api-client';

/**
 * The assets this tab has learnt the portal does not carry, as `tenant/asset`.
 *
 * Asking the portal for a file it does not have is not a cheap miss: the path
 * has a dot, so the middleware lets it through, and Next routes it into
 * `[tenant]/[locale]/…` as a municipality called `tenants` — a server render and
 * a registry lookup, just to answer 404 — before the API is asked. Every
 * municipality but البازورية pays that on every file, on every visit to the map.
 * Learnt once per tab (and kept in `sessionStorage`, so a reload does not learn
 * it again), the API is asked straight away after that.
 */
const portalMisses = new Set<string>();
const MISSES_KEY = 'mechanization.cadastre.portalMisses';

function knownMiss(key: string): boolean {
  if (portalMisses.has(key)) return true;
  try {
    const stored = JSON.parse(window.sessionStorage.getItem(MISSES_KEY) ?? '[]') as unknown;
    if (Array.isArray(stored)) for (const entry of stored) if (typeof entry === 'string') portalMisses.add(entry);
  } catch {
    // A private window or blocked storage: the miss is learnt again next visit, nothing worse.
  }
  return portalMisses.has(key);
}

function rememberMiss(key: string): void {
  portalMisses.add(key);
  try {
    window.sessionStorage.setItem(MISSES_KEY, JSON.stringify([...portalMisses]));
  } catch {
    // As above: only the saving is lost.
  }
}

/**
 * A cadastre map layer, from wherever this deployment has it.
 *
 * The portal's own copy first (`public/tenants/<slug>/`, same origin, no trip
 * through the API), then the API's (`getCadastreAsset`), signed in with the
 * session token and renewed by `apiFetch` like any other read. A municipality
 * whose files were never committed to the portal (Zahle has only
 * `cadastre.geojson` there) is served by the API alone, which is not public:
 * fetched without the token, its parcels and outlines never reached the map.
 *
 * `null` when neither answers: no cadastre imported, or no token yet to ask
 * the API with. Never throws: a map without a parcel layer still works, and
 * every caller draws what it has.
 */
async function loadCadastreAsset(
  tenant: string,
  token: string | null | undefined,
  asset: CadastreAssetName,
  version?: string | number,
): Promise<FeatureCollection | null> {
  const bust = version ? `?v=${encodeURIComponent(String(version))}` : '';
  const miss = `${tenant}/${asset}`;
  if (!knownMiss(miss)) {
    try {
      const response = await fetch(`/tenants/${encodeURIComponent(tenant)}/${asset}${bust}`);
      if (response.ok) {
        try {
          return (await response.json()) as FeatureCollection;
        } catch {
          // An answer that is not GeoJSON (a page, not the file): the portal does not carry it.
          rememberMiss(miss);
        }
      } else if (response.status === 404) {
        rememberMiss(miss);
      }
    } catch {
      // No answer at all (offline, a dropped connection): not a miss to remember. Ask the API.
    }
  }

  if (!token) return null;
  try {
    return await getCadastreAsset(tenant, token, { asset, version });
  } catch {
    return null;
  }
}

/**
 * Downloads started before the map asked for them, each handed to the first
 * caller that asks and then forgotten, so nothing large is kept once drawn.
 */
const early = new Map<string, { at: number; promise: Promise<FeatureCollection | null> }>();
/** An early download older than this is not handed out: a cadastre import may have replaced the file since. */
const EARLY_FOR_MS = 60_000;

const earlyKey = (tenant: string, asset: CadastreAssetName, version?: string | number): string =>
  `${tenant}/${asset}/${version ?? ''}`;

/**
 * Starts downloading layers the map will ask for, before it can ask.
 *
 * The map asked for its parcel layers only once Mapbox had drawn its first view
 * (`load`), so the megabyte of cadastre waited behind the map's own code, its
 * style and every first tile. The page knows it will need them the moment it
 * has a session, while the map's code is still arriving.
 */
export function prefetchCadastreAssets(
  tenant: string,
  token: string | null | undefined,
  assets: readonly CadastreAssetName[],
  version?: string | number,
): void {
  const now = Date.now();
  for (const asset of assets) {
    const key = earlyKey(tenant, asset, version);
    const held = early.get(key);
    if (held && now - held.at < EARLY_FOR_MS) continue;
    early.set(key, { at: now, promise: loadCadastreAsset(tenant, token, asset, version) });
  }
}

/** See `loadCadastreAsset`: what the caller gets, from an early download when there is a fresh one. */
export async function fetchCadastreAsset(
  tenant: string,
  token: string | null | undefined,
  asset: CadastreAssetName,
  version?: string | number,
): Promise<FeatureCollection | null> {
  const key = earlyKey(tenant, asset, version);
  const held = early.get(key);
  if (held) {
    early.delete(key);
    if (Date.now() - held.at < EARLY_FOR_MS) {
      const data = await held.promise;
      // Started before a token was known, it may have found nothing the API would give now.
      if (data || !token) return data;
    }
  }
  return loadCadastreAsset(tenant, token, asset, version);
}

/**
 * See `fetchCadastreAsset`, but a fresh early download is read and left in place for the layer that asked for it
 * to take. For a caller that wants only a glance at a file the map is about to draw: taking it would make the map
 * download it again. With no early download there is nothing to share, and the file is read and not kept.
 */
export async function peekCadastreAsset(
  tenant: string,
  token: string | null | undefined,
  asset: CadastreAssetName,
  version?: string | number,
): Promise<FeatureCollection | null> {
  const held = early.get(earlyKey(tenant, asset, version));
  if (held && Date.now() - held.at < EARLY_FOR_MS) {
    const data = await held.promise;
    if (data || !token) return data;
  }
  return loadCadastreAsset(tenant, token, asset, version);
}
