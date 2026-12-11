import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureCollection } from 'geojson';

/**
 * FX-11 (D-3): one helper frames the municipality for the pin picker, the full map and the zone editor.
 * City boundary first, then the cadastre, then the old constant; a file that fails falls through, silently.
 */

const fetchCadastreAsset = vi.fn();
const peekCadastreAsset = vi.fn();
vi.mock('./cadastre-assets', () => ({
  fetchCadastreAsset: (...args: unknown[]) => fetchCadastreAsset(...args),
  peekCadastreAsset: (...args: unknown[]) => peekCadastreAsset(...args),
}));

import { FALLBACK_CENTRE, collectionBounds, municipalityFrame, resetMunicipalityFrames } from './municipality-frame';

const polygon = (ring: [number, number][]): FeatureCollection => ({
  type: 'FeatureCollection',
  features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }],
});
const BOUNDARY = polygon([[35.0, 33.0], [35.2, 33.0], [35.2, 33.4], [35.0, 33.4], [35.0, 33.0]]);
const CADASTRE = polygon([[36.0, 33.8], [36.2, 33.8], [36.2, 34.0], [36.0, 34.0], [36.0, 33.8]]);

beforeEach(() => {
  resetMunicipalityFrames();
  fetchCadastreAsset.mockReset().mockResolvedValue(null);
  peekCadastreAsset.mockReset().mockResolvedValue(null);
});

describe('collectionBounds', () => {
  it('is the union of every feature, as [west, south, east, north]', () => {
    const two: FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [35.5, 33.1] } },
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[35.1, 33.9], [35.9, 33.2]] } },
      ],
    };
    expect(collectionBounds(two)).toEqual([35.1, 33.1, 35.9, 33.9]);
  });

  it('is null for nothing, for an empty file and for a file that is not a collection', () => {
    expect(collectionBounds(null)).toBeNull();
    expect(collectionBounds({ type: 'FeatureCollection', features: [] })).toBeNull();
    expect(collectionBounds({ type: 'FeatureCollection' } as unknown as FeatureCollection)).toBeNull();
    expect(collectionBounds({ features: [{ type: 'Feature', geometry: null }] } as unknown as FeatureCollection)).toBeNull();
  });

  it('is null for coordinates that are not degrees (a projected file)', () => {
    expect(collectionBounds(polygon([[735000, 3700000], [736000, 3700000], [736000, 3701000], [735000, 3700000]]))).toBeNull();
  });
});

describe('municipalityFrame', () => {
  it('frames the city boundary first, centred on its bbox', async () => {
    fetchCadastreAsset.mockResolvedValue(BOUNDARY);
    peekCadastreAsset.mockResolvedValue(CADASTRE);

    const frame = await municipalityFrame('albazourieh', 'tok');

    expect(frame.bounds).toEqual([35.0, 33.0, 35.2, 33.4]);
    expect(frame.centre[0]).toBeCloseTo(35.1);
    expect(frame.centre[1]).toBeCloseTo(33.2);
    expect(fetchCadastreAsset).toHaveBeenCalledWith('albazourieh', 'tok', 'city-boundary.geojson');
    expect(peekCadastreAsset).not.toHaveBeenCalled();
  });

  it('frames the cadastre when there is no boundary (Zahle), and never the old constant', async () => {
    peekCadastreAsset.mockResolvedValue(CADASTRE);

    const frame = await municipalityFrame('zahle', 'tok');

    expect(frame.bounds).toEqual([36.0, 33.8, 36.2, 34.0]);
    expect(frame.centre[0]).toBeCloseTo(36.1);
    expect(frame.centre[1]).toBeCloseTo(33.9);
    expect(peekCadastreAsset).toHaveBeenCalledWith('zahle', 'tok', 'cadastre.geojson');
  });

  it('falls through a malformed boundary to the cadastre, without throwing', async () => {
    fetchCadastreAsset.mockResolvedValue({ type: 'FeatureCollection', features: 'nope' });
    peekCadastreAsset.mockResolvedValue(CADASTRE);

    await expect(municipalityFrame('maarakeh', 'tok')).resolves.toMatchObject({ bounds: [36.0, 33.8, 36.2, 34.0] });
  });

  it('keeps the old constant, with no bounds, for a tenant with no assets', async () => {
    await expect(municipalityFrame('nowhere', 'tok')).resolves.toEqual({ centre: FALLBACK_CENTRE, bounds: null });
  });

  it('asks each file once per tenant, however many maps ask', async () => {
    fetchCadastreAsset.mockResolvedValue(BOUNDARY);

    const [a, b] = await Promise.all([municipalityFrame('albazourieh', 'tok'), municipalityFrame('albazourieh', 'tok')]);
    await municipalityFrame('albazourieh', 'tok');

    expect(a).toBe(b);
    expect(fetchCadastreAsset).toHaveBeenCalledTimes(1);
  });

  it('keeps tenants apart', async () => {
    fetchCadastreAsset.mockImplementation(async (tenant: string) => (tenant === 'a' ? BOUNDARY : null));
    peekCadastreAsset.mockResolvedValue(CADASTRE);

    expect((await municipalityFrame('a', 'tok')).bounds).toEqual([35.0, 33.0, 35.2, 33.4]);
    expect((await municipalityFrame('b', 'tok')).bounds).toEqual([36.0, 33.8, 36.2, 34.0]);
  });

  it('does not keep a fallback learnt without a token: the next call asks again', async () => {
    await expect(municipalityFrame('zahle', null)).resolves.toMatchObject({ bounds: null });

    peekCadastreAsset.mockResolvedValue(CADASTRE);
    await expect(municipalityFrame('zahle', 'tok')).resolves.toMatchObject({ bounds: [36.0, 33.8, 36.2, 34.0] });
  });

  it('keeps a fallback learnt with a token, so a tenant with nothing is not asked again', async () => {
    await municipalityFrame('nowhere', 'tok');
    await municipalityFrame('nowhere', 'tok');
    expect(fetchCadastreAsset).toHaveBeenCalledTimes(1);
  });
});
