// @vitest-environment jsdom
import { StrictMode, createElement, useEffect, useRef } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type mapboxgl from 'mapbox-gl';
import en from '@/messages/en.json';
import ar from '@/messages/ar.json';
import type { LiveLocationListener } from '@/lib/live-location';

/*
  «موقعي» on the map: the hook, the dot and the button together, over a recorder in place of Mapbox (jsdom has
  no WebGL) and sensors driven by hand (`live-location-dom.test.ts` covers the real ones).
*/
const sensors = vi.hoisted(() => ({ made: [] as { listener: LiveLocationListener; started: number; stopped: number }[] }));
vi.mock('@/lib/live-location', () => ({
  createLiveLocation: (listener: LiveLocationListener) => {
    const entry = { listener, started: 0, stopped: 0 };
    sensors.made.push(entry);
    return { start: () => void entry.started++, stop: () => void entry.stopped++ };
  },
}));

const markers = vi.hoisted(() => ({ made: [] as { element: HTMLElement; on: boolean; at: unknown; rotation: number }[] }));
class FakeMarker {
  private entry;
  constructor({ element }: { element: HTMLElement }) {
    this.entry = { element, on: false, at: null as unknown, rotation: 0 };
    markers.made.push(this.entry);
  }
  setLngLat(at: unknown) { this.entry.at = at; return this; }
  setRotation(degrees: number) { this.entry.rotation = degrees; return this; }
  addTo() { this.entry.on = true; return this; }
  remove() { this.entry.on = false; return this; }
}

import { LocateButton } from '@/components/admin/map/locate-button';
import { useLiveLocation, type LiveLocationControl } from '@/components/admin/map/use-live-location';

type Call = { name: string; options: { center?: unknown; zoom?: number }; data: unknown };

/** A map 360×640 whose middle is `centre`, at a thousand pixels to a hundredth of a degree. */
class FakeMap {
  handlers = new Map<string, Set<(event: unknown) => void>>();
  calls: Call[] = [];
  centre = [35.0, 33.0];
  moving = false;
  removed = false;
  on(type: string, handler: (event: unknown) => void) { (this.handlers.get(type) ?? this.handlers.set(type, new Set()).get(type)!).add(handler); }
  off(type: string, handler: (event: unknown) => void) {
    if (this.removed) throw new Error('the map was destroyed before the dot let go of it');
    this.handlers.get(type)?.delete(handler);
  }
  fire(type: string, event: unknown = {}) { for (const handler of [...(this.handlers.get(type) ?? [])]) handler(event); }
  project([lng, lat]: [number, number]) { return { x: 180 + (lng - this.centre[0]!) * 1e5, y: 320 - (lat - this.centre[1]!) * 1e5 }; }
  getZoom() { return 13.5; }
  getContainer() { return { clientWidth: 360, clientHeight: 640 }; }
  isMoving() { return this.moving; }
  flyTo(options: Call['options'], data: unknown) { this.move('flyTo', options, data); }
  easeTo(options: Call['options'], data: unknown) { this.move('easeTo', options, data); }
  private move(name: string, options: Call['options'], data: unknown) {
    this.calls.push({ name, options, data });
    this.fire('movestart', data);
    this.centre = options.center as number[];
  }
  listening() { return [...this.handlers.values()].reduce((total, set) => total + set.size, 0); }
}

let map: FakeMap;
let control: LiveLocationControl;
const onFollow = vi.fn();

/** As the fullscreen map does it: the hook first, then the effect that builds the map and destroys it. */
function Harness() {
  const mapRef = useRef<mapboxgl.Map | null>(null);
  control = useLiveLocation(() => mapRef.current && { map: mapRef.current, Marker: FakeMarker as unknown as typeof mapboxgl.Marker }, onFollow);
  useEffect(() => {
    map = new FakeMap();
    const own = map;
    mapRef.current = own as unknown as mapboxgl.Map;
    return () => { own.removed = true; mapRef.current = null; };
  }, []);
  return createElement(LocateButton, { status: control.status, following: control.following, toggle: control.toggle });
}

const mount = (locale: 'en' | 'ar' = 'en', strict = false) => {
  const tree = createElement(NextIntlClientProvider, { locale, messages: locale === 'en' ? en : ar } as never, createElement(Harness));
  return render(strict ? createElement(StrictMode, null, tree) : tree);
};

const button = (name: string) => screen.getByRole('button', { name });
const last = () => sensors.made.at(-1)!;
const fixAt = (lng: number, lat: number, accuracy = 8) =>
  act(() => { last().listener.onFix({ lng, lat, accuracy }); last().listener.onStatus('live'); });
const words = en.mapScreen.location;

beforeEach(() => {
  sensors.made = [];
  markers.made = [];
  onFollow.mockClear();
  window.localStorage.setItem('map:location-note-read', '1');
  window.matchMedia = ((query: string) => ({ matches: query.includes('reduced-motion') })) as never;
});
afterEach(cleanup);

/** Off, then on and centred on the first fix. */
function locate() {
  fireEvent.click(button(words.start));
  act(() => last().listener.onStatus('locating'));
  fixAt(35.2, 33.25);
}

describe('the button', () => {
  it('opening the map asks for nothing', () => {
    mount();
    expect(sensors.made).toEqual([]);
    expect(markers.made).toEqual([]);
    expect(button(words.start).getAttribute('aria-pressed')).toBe('false');
    expect(control.activeRef.current).toBe(false);
  });

  it('a tap starts it, and the first fix draws the dot and centres the map on it', () => {
    mount();
    fireEvent.click(button(words.start));
    expect(last().started).toBe(1);
    expect(control.activeRef.current).toBe(true);
    act(() => last().listener.onStatus('locating'));
    expect(button(words.locating)).toBeTruthy();
    expect(markers.made[0]!.on).toBe(false);

    fixAt(35.2, 33.25);
    expect(markers.made[0]).toMatchObject({ on: true, at: { lng: 35.2, lat: 33.25 } });
    expect(map.calls).toHaveLength(1);
    expect(map.calls[0]).toMatchObject({ name: 'flyTo', options: { center: [35.2, 33.25], zoom: 17 } });
    expect(onFollow).toHaveBeenCalled();
    expect(button(words.stop).getAttribute('aria-pressed')).toBe('true');
  });

  it('centred, a tap turns everything off', () => {
    mount();
    locate();
    fireEvent.click(button(words.stop));
    expect(last().stopped).toBe(1);
    expect(markers.made[0]!.on).toBe(false);
    expect(map.listening()).toBe(0);
    expect(control.activeRef.current).toBe(false);
    expect(button(words.start)).toBeTruthy();
  });

  it('while still looking, a tap cancels', () => {
    mount();
    fireEvent.click(button(words.start));
    act(() => last().listener.onStatus('locating'));
    fireEvent.click(button(words.locating));
    expect(last().stopped).toBe(1);
    expect(button(words.start)).toBeTruthy();
  });

  it('a refusal is explained, leaves nothing running, and the next tap tries again', () => {
    mount();
    fireEvent.click(button(words.start));
    act(() => last().listener.onStatus('denied'));
    expect(screen.getByRole('status').textContent).toBe(words.denied);
    expect(last().stopped).toBe(1);
    expect(map.listening()).toBe(0);
    fireEvent.click(button(words.start));
    expect(sensors.made).toHaveLength(2);
    expect(last().started).toBe(1);
  });

  it('says who can see the dot the first time, in the page’s language, until it is read', () => {
    window.localStorage.clear();
    const { unmount } = mount('ar');
    expect(screen.queryByText(ar.mapScreen.location.privacy)).toBeNull();
    fireEvent.click(button(ar.mapScreen.location.start));
    act(() => last().listener.onStatus('locating'));
    expect(screen.getByText(ar.mapScreen.location.privacy)).toBeTruthy();
    fireEvent.click(button(ar.mapScreen.location.dismiss));
    expect(screen.queryByText(ar.mapScreen.location.privacy)).toBeNull();
    unmount();
    mount('ar');
    fireEvent.click(button(ar.mapScreen.location.start));
    act(() => last().listener.onStatus('locating'));
    expect(screen.queryByText(ar.mapScreen.location.privacy)).toBeNull();
    // Nothing but the note is ever written.
    expect(Object.keys(window.localStorage)).toEqual(['map:location-note-read']);
    expect(window.sessionStorage.length).toBe(0);
  });
});

describe('the camera', () => {
  it('follows the walk, but not every step of it', () => {
    mount();
    locate();
    fixAt(35.2001, 33.25); // 10px
    expect(map.calls).toHaveLength(1);
    fixAt(35.2005, 33.25); // 50px
    expect(map.calls.at(-1)).toMatchObject({ name: 'easeTo', options: { center: [35.2005, 33.25] } });
    expect(control.following).toBe(true);
  });

  it('a fix during the first flight does not cut it short', () => {
    mount();
    locate();
    map.moving = true;
    fixAt(35.21, 33.25);
    expect(map.calls).toHaveLength(1);
    map.moving = false;
    fixAt(35.21, 33.25);
    expect(map.calls).toHaveLength(2);
  });

  it.each([['the reader’s finger', { originalEvent: { type: 'touchmove' } }], ['a search that flew elsewhere', {}]])(
    'lets go for %s, keeps the dot, and comes back on a tap',
    (_name, event) => {
      mount();
      locate();
      act(() => map.fire('movestart', event));
      fixAt(35.3, 33.3);
      expect(map.calls).toHaveLength(1);
      expect(markers.made[0]).toMatchObject({ on: true, at: { lng: 35.3, lat: 33.3 } });
      fireEvent.click(button(words.recentre));
      expect(map.calls.at(-1)).toMatchObject({ name: 'flyTo', options: { center: [35.3, 33.3] } });
      expect(button(words.stop)).toBeTruthy();
    },
  );

  it('a resized screen, or looking round before the first fix, does not let go', () => {
    mount();
    fireEvent.click(button(words.start));
    act(() => map.fire('movestart', { originalEvent: { type: 'touchmove' } }));
    fixAt(35.2, 33.25);
    expect(map.calls).toHaveLength(1);
    act(() => map.fire('movestart', { originalEvent: { type: 'resize' } }));
    expect(control.following).toBe(true);
  });
});

describe('the dot', () => {
  it('turns grey when the position is not current, and says so', () => {
    mount();
    locate();
    act(() => last().listener.onStatus('stale'));
    expect(markers.made[0]!.element.hasAttribute('data-stale')).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(words.stale);
    fixAt(35.2, 33.25);
    expect(markers.made[0]!.element.hasAttribute('data-stale')).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('has a cone only while the phone knows which way it faces', () => {
    mount();
    locate();
    const { element } = markers.made[0]!;
    expect(element.hasAttribute('data-heading')).toBe(false);
    act(() => last().listener.onHeading(90));
    expect(element.hasAttribute('data-heading')).toBe(true);
    expect(markers.made[0]!.rotation).toBe(90);
    act(() => last().listener.onHeading(null));
    expect(element.hasAttribute('data-heading')).toBe(false);
  });
});

describe('leaving the map', () => {
  it('stops the sensors and takes the dot off before the map is destroyed', () => {
    const { unmount } = mount();
    locate();
    unmount();
    expect(last().stopped).toBe(1);
    expect(markers.made[0]!.on).toBe(false);
    expect(map.listening()).toBe(0);
  });

  it('a map rebuilt while the screen stays is stopped first, and the button starts again on the new one', () => {
    mount();
    locate();
    act(() => control.stop());
    expect(last().stopped).toBe(1);
    expect(map.listening()).toBe(0);
    expect(control.activeRef.current).toBe(false);
    fireEvent.click(button(words.start));
    expect(sensors.made).toHaveLength(2);
  });

  it('works under StrictMode’s double mount', () => {
    mount('en', true);
    expect(sensors.made).toEqual([]);
    locate();
    expect(sensors.made).toHaveLength(1);
    expect(map.calls).toHaveLength(1);
  });
});
