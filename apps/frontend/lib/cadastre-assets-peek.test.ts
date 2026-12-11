import { beforeEach, describe, expect, it, vi } from 'vitest';

/** FX-11: a glance at a layer the map is about to draw must not make the map download it again. */

vi.mock('./session', () => ({
  loadSession: vi.fn(() => null),
  updateSession: vi.fn(),
  saveSession: vi.fn(),
  clearSession: vi.fn(),
}));

type Module = typeof import('./cadastre-assets');
let mod: Module;
let fetchMock: ReturnType<typeof vi.fn>;

const COLLECTION = { type: 'FeatureCollection', features: [] };
const ok = () => new Response(JSON.stringify(COLLECTION), { status: 200 });

beforeEach(async () => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  vi.resetModules();
  mod = await import('./cadastre-assets');
});

describe('peekCadastreAsset', () => {
  it('reads the early download and leaves it for the layer that asked for it', async () => {
    fetchMock.mockImplementation(async () => ok());
    mod.prefetchCadastreAssets('albazourieh', 'tok', ['cadastre.geojson']);

    await expect(mod.peekCadastreAsset('albazourieh', 'tok', 'cadastre.geojson')).resolves.toEqual(COLLECTION);
    await expect(mod.fetchCadastreAsset('albazourieh', 'tok', 'cadastre.geojson')).resolves.toEqual(COLLECTION);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('downloads the file itself when nothing is on its way', async () => {
    fetchMock.mockImplementation(async () => ok());

    await expect(mod.peekCadastreAsset('albazourieh', 'tok', 'cadastre.geojson')).resolves.toEqual(COLLECTION);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
