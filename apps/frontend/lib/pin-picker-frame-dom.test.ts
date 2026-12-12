// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Geometry } from 'geojson';
import { NextIntlClientProvider } from 'next-intl';
import en from '@/messages/en.json';

/**
 * FX-11 (D-3): the entrance map opens on the town it is in, once that is known, and on nothing it was not asked to.
 * jsdom has no WebGL, so mapbox-gl is a recorder: what is under test is which camera call the picker makes.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe() {}
  disconnect() {}
  unobserve() {}
};

const fake = vi.hoisted(() => {
  const state = {
    ctor: null as null | Record<string, unknown>,
    handlers: {} as Record<string, ((event: unknown) => void)[]>,
    calls: [] as { name: string; args: unknown[] }[],
  };
  return state;
});

vi.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}));
vi.mock('mapbox-gl', () => {
  class FakeMap {
    constructor(options: Record<string, unknown>) {
      fake.ctor = options;
      return new Proxy(this, {
        get: (_target, name: string) => {
          if (name === 'on') {
            return (event: string, handler: (e: unknown) => void) => {
              (fake.handlers[event] ??= []).push(handler);
            };
          }
          if (name === 'isStyleLoaded') return () => false;
          if (name === 'getZoom') return () => 15;
          if (name === 'getContainer') return () => ({ clientWidth: 360, clientHeight: 640 });
          if (name === 'project') return () => ({ x: 0, y: 0 });
          return (...args: unknown[]) => {
            fake.calls.push({ name, args });
            return undefined;
          };
        },
      });
    }
  }
  class FakeMarker {
    on() {}
    setLngLat() { return this; }
    setRotation() { return this; }
    addTo() { return this; }
    remove() {}
  }
  class FakeControl {}
  return { default: { Map: FakeMap, Marker: FakeMarker, NavigationControl: FakeControl } };
});
vi.mock('@/lib/public-config', () => ({ MAPBOX_ACCESS_TOKEN: 'pk.test' }));

const frame = vi.hoisted(() => ({ value: Promise.resolve({ centre: [36.1, 33.9] as [number, number], bounds: null as number[] | null }) }));
vi.mock('@/lib/municipality-frame', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/municipality-frame')>()),
  municipalityFrame: () => frame.value,
}));

import { ParcelPinPicker } from '@/components/admin/parcel-pin-picker';
import { FALLBACK_CENTRE } from '@/lib/municipality-frame';

const BOUNDS = [36.0, 33.8, 36.2, 34.0];
const OUTLINE: Geometry = { type: 'Polygon', coordinates: [[[35.1, 33.1], [35.2, 33.1], [35.2, 33.2], [35.1, 33.1]]] };

let host: HTMLDivElement;
let root: Root;

async function mount(props: Partial<Parameters<typeof ParcelPinPicker>[0]> = {}) {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, { locale: 'en', messages: en } as never, createElement(ParcelPinPicker, {
        tenant: 'zahle',
        sessionToken: 'tok',
        outline: null,
        outlineChecked: true,
        fallbackCentre: null,
        pin: null,
        onPick: () => true,
        locale: 'en',
        ...props,
      })),
    );
  });
  // The map is built after a dynamic import, and the frame arrives after that.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const called = (name: string) => fake.calls.filter((call) => call.name === name);

beforeEach(() => {
  fake.ctor = null;
  fake.handlers = {};
  fake.calls = [];
  frame.value = Promise.resolve({ centre: [36.1, 33.9], bounds: BOUNDS });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('the pin picker opens on the town', () => {
  it('is built on the one fallback point, then fits the town the helper found', async () => {
    await mount();

    expect(fake.ctor?.center).toEqual(FALLBACK_CENTRE);
    expect(called('fitBounds')).toHaveLength(1);
    expect(called('fitBounds')[0]!.args[0]).toEqual(BOUNDS);
    expect(called('fitBounds')[0]!.args[1]).toMatchObject({ duration: 0 });
  });

  it('jumps to the centre when the town has no bounds, with no animation', async () => {
    frame.value = Promise.resolve({ centre: FALLBACK_CENTRE, bounds: null });
    await mount();

    expect(called('fitBounds')).toHaveLength(0);
    expect(called('jumpTo')).toHaveLength(1);
    expect(called('jumpTo')[0]!.args[0]).toEqual({ center: FALLBACK_CENTRE });
  });

  it('leaves the camera alone when a parcel, a sector, a typed point or a pin already says where to look', async () => {
    await mount({ outline: OUTLINE });
    expect(called('fitBounds').filter((c) => c.args[0] === BOUNDS)).toHaveLength(0);
    expect(called('jumpTo')).toHaveLength(0);
  });

  it.each([
    ['a typed parcel with no polygon', { fallbackCentre: [35.3, 33.3] as [number, number] }],
    ['a pin', { pin: [35.3, 33.3] as [number, number] }],
    ['a sector', { zoneOutline: OUTLINE }],
  ])('leaves the camera alone for %s', async (_name, props) => {
    await mount(props);
    expect(called('fitBounds').filter((c) => c.args[0] === BOUNDS)).toHaveLength(0);
    expect(called('jumpTo')).toHaveLength(0);
  });

  it('leaves the camera alone once the officer has moved the map', async () => {
    let release!: () => void;
    frame.value = new Promise((resolve) => {
      release = () => resolve({ centre: [36.1, 33.9], bounds: BOUNDS });
    });
    await mount();

    await act(async () => {
      for (const handler of fake.handlers.movestart ?? []) handler({ originalEvent: new Event('mousedown') });
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(called('fitBounds')).toHaveLength(0);
    expect(called('jumpTo')).toHaveLength(0);
  });

  it("does not take the camera's own moves for the officer's", async () => {
    let release!: () => void;
    frame.value = new Promise((resolve) => {
      release = () => resolve({ centre: [36.1, 33.9], bounds: BOUNDS });
    });
    await mount();

    await act(async () => {
      for (const handler of fake.handlers.movestart ?? []) handler({});
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(called('fitBounds')).toHaveLength(1);
  });
});

describe('the pin picker on a phone (FX-14)', () => {
  const setPointer = (coarse: boolean) => {
    (window as { matchMedia?: unknown }).matchMedia = vi.fn((query: string) => ({ matches: coarse && query === '(pointer: coarse)' }));
  };
  const tap = async () => {
    await act(async () => {
      for (const handler of fake.handlers.click ?? []) handler({ lngLat: { lng: 35.15, lat: 33.15 } });
    });
  };

  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it('keeps one-finger-scrolls-the-page on the inline map, and gives the overlay a map one finger pans', async () => {
    await mount();
    expect(fake.ctor?.cooperativeGestures, 'inline').toBe(true);

    await mount({ cooperative: false });
    expect(fake.ctor?.cooperativeGestures, 'the overlay').toBe(false);
  });

  it('pins on a click from a cursor, and not on a tap from a finger, when the map is the inline one', async () => {
    const onPick = vi.fn(() => true);
    await mount({ tapToPin: 'fine', onPick });

    setPointer(false);
    await tap();
    expect(onPick, 'a cursor clicks to pin').toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith([35.15, 33.15]);

    setPointer(true);
    await tap();
    expect(onPick, 'a finger sets no pin inline').toHaveBeenCalledTimes(1);
  });

  it('pins on a tap from a finger in the overlay', async () => {
    const onPick = vi.fn(() => true);
    await mount({ tapToPin: 'always', onPick });

    setPointer(true);
    await tap();
    expect(onPick).toHaveBeenCalledTimes(1);
  });

  it('frames the parcel again when «اعرضه» asks about the number already shown', async () => {
    await mount({ outline: OUTLINE, frameSignal: 0 });
    await act(async () => {
      for (const handler of fake.handlers.load ?? []) handler({});
    });
    fake.calls = [];

    await mount({ outline: OUTLINE, frameSignal: 1 });
    const fits = called('fitBounds');
    expect(fits, 'one frame, from the signal').toHaveLength(1);
    expect(fits[0]!.args[1]).toMatchObject({ duration: 400, maxZoom: 19 });
  });

  it('makes the recentre button a 48px target under a coarse pointer (LAY-7)', async () => {
    await mount({ outline: OUTLINE });
    await act(async () => {
      for (const handler of fake.handlers.load ?? []) handler({});
    });
    const button = [...host.querySelectorAll('button')].find((b) => /Recentre/.test(b.textContent ?? ''));
    expect(button?.className).toContain('coarse:min-h-touch');
  });
});

describe('«موقعي» on the entrance map', () => {
  const phone = { coords: { longitude: 35.21, latitude: 33.21, accuracy: 8 } } as GeolocationPosition;
  let answer: PositionCallback;
  const cleared: number[] = [];

  const locate = async (onPick: () => boolean) => {
    (window as { matchMedia?: unknown }).matchMedia = () => ({ matches: false });
    vi.stubGlobal('isSecureContext', true);
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { watchPosition: (ok: PositionCallback) => { answer = ok; return 7; }, clearWatch: (id: number) => cleared.push(id) },
    });
    cleared.length = 0;
    await mount({ onPick });
    await act(async () => {
      for (const handler of fake.handlers.load ?? []) handler({});
    });
    await act(async () => {
      host.querySelector<HTMLButtonElement>('button[aria-label="My location"]')!.click();
    });
  };

  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
    vi.unstubAllGlobals();
  });

  it('shows the officer where they stand and sets no pin', async () => {
    const onPick = vi.fn(() => true);
    await locate(onPick);
    fake.calls = [];
    await act(async () => answer(phone));
    expect(called('flyTo').map((call) => call.args[0])).toEqual([expect.objectContaining({ center: [35.21, 33.21] })]);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('stops before its map is destroyed, when the map is rebuilt and when the form is left', async () => {
    await locate(() => true);
    await act(async () => answer(phone));
    fake.calls = [];
    // `cooperative` is read when the map is built, so changing it builds another.
    await mount({ cooperative: false });
    expect(cleared).toEqual([7]);
    const order = fake.calls.map((call) => call.name);
    expect(order.indexOf('off')).toBeGreaterThanOrEqual(0);
    expect(order.lastIndexOf('off')).toBeLessThan(order.indexOf('remove'));
  });
});
