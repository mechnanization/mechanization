import type { FeatureCollection } from 'geojson';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
  The building page asks for the parcel outlines on its first render, before the session is read, and again
  with the token a moment later. A municipality whose file only the API holds answers the first ask with
  nothing: the second one must still reach the API, though the first has not come back yet.
*/
const fetchCadastreAsset = vi.hoisted(() => vi.fn());
vi.mock('@/lib/cadastre-assets', () => ({ fetchCadastreAsset }));

const { loadParcelOutlines, outlineCache } = await import('@/components/admin/parcel-pin-picker');

const outlines: FeatureCollection = { type: 'FeatureCollection', features: [] };
const pending: ((found: FeatureCollection | null) => void)[] = [];

beforeEach(() => {
  outlineCache.clear();
  pending.length = 0;
  fetchCadastreAsset.mockReset().mockImplementation(() => new Promise((resolve) => pending.push(resolve)));
});

describe('the parcel outlines asked for before the session is read', () => {
  it('asks the API once there is a token, though the first ask is still on its way', async () => {
    const before = loadParcelOutlines('maarakeh', null);
    const after = loadParcelOutlines('maarakeh', 'staff-token');
    pending[0]!(null);
    await expect(before).resolves.toBeNull();
    await vi.waitFor(() => expect(pending).toHaveLength(2));
    pending[1]!(outlines);
    await expect(after).resolves.toBe(outlines);
    expect(fetchCadastreAsset.mock.calls.map((call) => call[1])).toEqual([null, 'staff-token']);
  });

  it('downloads nothing twice when the portal carries the file', async () => {
    void loadParcelOutlines('albazourieh', null);
    const after = loadParcelOutlines('albazourieh', 'staff-token');
    pending[0]!(outlines);
    await expect(after).resolves.toBe(outlines);
    await expect(loadParcelOutlines('albazourieh', 'staff-token')).resolves.toBe(outlines);
    expect(fetchCadastreAsset).toHaveBeenCalledTimes(1);
  });
});
