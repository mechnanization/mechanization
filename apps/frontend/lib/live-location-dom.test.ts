// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLiveLocation, type LiveLocation, type LocationFix, type LocationStatus } from './live-location';

/*
  The sensors' lifetime, against a phone made of stubs. What matters is what is still running: every case
  counts the GPS watches and the compass listeners the page holds, not only what the screen was told.
*/

type Watch = { ok: PositionCallback; fail: PositionErrorCallback };
const watches = new Map<number, Watch>();
/** Every watch ever opened: a cleared one can still be answered, as a slow browser does. */
let opened: Watch[] = [];
let compass: Set<EventListenerOrEventListenerObject>;
let visibility: DocumentVisibilityState;

let location: LiveLocation;
let statuses: LocationStatus[];
let fixes: LocationFix[];
let headings: (number | null)[];

const position = (lat = 33.25, lng = 35.22, accuracy = 8) => ({ coords: { latitude: lat, longitude: lng, accuracy } }) as GeolocationPosition;
const failure = (code: 1 | 2 | 3) => ({ code }) as GeolocationPositionError;
const running = () => ({ gps: watches.size, compass: compass.size });
const turnTo = (alpha: number) => {
  for (const listener of [...compass]) (listener as (event: unknown) => void)({ alpha, beta: 0, gamma: 0, absolute: true });
};
const show = (next: DocumentVisibilityState) => {
  visibility = next;
  document.dispatchEvent(new Event('visibilitychange'));
};
const askIos = (answer: Promise<string>) =>
  vi.stubGlobal('DeviceOrientationEvent', Object.assign(function () {}, { requestPermission: vi.fn(() => answer) }));

beforeEach(() => {
  watches.clear();
  opened = [];
  compass = new Set();
  visibility = 'visible';
  statuses = [];
  fixes = [];
  headings = [];
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('DeviceOrientationEvent', function () {});
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      watchPosition: (ok: PositionCallback, fail: PositionErrorCallback) => {
        opened.push({ ok, fail });
        watches.set(opened.length, { ok, fail });
        return opened.length;
      },
      clearWatch: (id: number) => watches.delete(id),
    },
  });
  const { addEventListener, removeEventListener } = window;
  vi.spyOn(window, 'addEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => {
    if (type.startsWith('deviceorientation')) compass.add(listener);
    else addEventListener.call(window, type, listener);
  });
  vi.spyOn(window, 'removeEventListener').mockImplementation((type: string, listener: EventListenerOrEventListenerObject) => {
    if (type.startsWith('deviceorientation')) compass.delete(listener);
    else removeEventListener.call(window, type, listener);
  });
  location = createLiveLocation({
    onStatus: (status) => statuses.push(status),
    onFix: (fix) => fixes.push(fix),
    onHeading: (heading) => headings.push(heading),
  });
});

afterEach(() => {
  location.stop();
  vi.unstubAllGlobals();
});

describe('starting and stopping', () => {
  it('nothing runs until it is started', () => {
    expect(running()).toEqual({ gps: 0, compass: 0 });
    show('hidden');
    show('visible');
    expect(running()).toEqual({ gps: 0, compass: 0 });
  });

  it('reports the fix and the way the phone faces, then stops both sensors', () => {
    location.start();
    expect(running()).toEqual({ gps: 1, compass: 1 });
    opened[0]!.ok(position());
    turnTo(270);
    expect(statuses).toEqual(['locating', 'live']);
    expect(fixes).toEqual([{ lng: 35.22, lat: 33.25, accuracy: 8 }]);
    expect(headings[0]).toBeCloseTo(90);

    location.stop();
    expect(running()).toEqual({ gps: 0, compass: 0 });
    expect(statuses.at(-1)).toBe('off');
  });

  it('two taps open one watch', () => {
    location.start();
    location.start();
    expect(opened).toHaveLength(1);
    expect(running()).toEqual({ gps: 1, compass: 1 });
    opened[0]!.ok(position());
    expect(fixes).toHaveLength(1);
  });

  it('an answer that arrives after it was turned off is dropped', () => {
    location.start();
    location.stop();
    opened[0]!.ok(position());
    opened[0]!.fail(failure(1));
    expect(fixes).toEqual([]);
    expect(statuses).toEqual(['locating', 'off']);
  });

  it('the first session’s late answer does not reach the second', () => {
    location.start();
    location.stop();
    location.start();
    opened[0]!.ok(position(1, 1));
    expect(fixes).toEqual([]);
    opened[1]!.ok(position());
    expect(fixes).toHaveLength(1);
  });
});

describe('the page off screen', () => {
  it('stops both sensors, and starts them again on return with the old position marked stale', () => {
    location.start();
    opened[0]!.ok(position());
    show('hidden');
    expect(running()).toEqual({ gps: 0, compass: 0 });
    expect(statuses.at(-1)).toBe('stale');

    show('visible');
    expect(running()).toEqual({ gps: 1, compass: 1 });
    expect(statuses.at(-1)).toBe('stale');
    opened[1]!.ok(position());
    expect(statuses.at(-1)).toBe('live');
  });

  it('a fix from the watch that was paused is dropped', () => {
    location.start();
    show('hidden');
    opened[0]!.ok(position());
    expect(fixes).toEqual([]);
  });

  it('turned off while away, it stays off on return', () => {
    location.start();
    show('hidden');
    location.stop();
    show('visible');
    show('hidden');
    expect(running()).toEqual({ gps: 0, compass: 0 });
    expect(statuses).toEqual(['locating', 'off']);
  });

  it('returning twice opens one watch', () => {
    location.start();
    show('hidden');
    show('visible');
    show('visible');
    expect(running()).toEqual({ gps: 1, compass: 1 });
  });
});

describe('when the device says no', () => {
  it('a refusal stops everything, and the next tap asks again', () => {
    location.start();
    opened[0]!.fail(failure(1));
    expect(running()).toEqual({ gps: 0, compass: 0 });
    expect(statuses.at(-1)).toBe('denied');

    location.start();
    expect(opened).toHaveLength(2);
    expect(statuses.at(-1)).toBe('locating');
  });

  it('no signal keeps trying, and recovers', () => {
    location.start();
    opened[0]!.fail(failure(2));
    expect(statuses.at(-1)).toBe('noSignal');
    expect(running().gps).toBe(1);
    opened[0]!.ok(position());
    expect(statuses.at(-1)).toBe('live');
    opened[0]!.fail(failure(3));
    expect(statuses.at(-1)).toBe('stale');
  });

  it('an insecure page or a browser without GPS is said, and nothing runs', () => {
    vi.stubGlobal('isSecureContext', false);
    location.start();
    expect(statuses).toEqual(['unsupported']);
    expect(running()).toEqual({ gps: 0, compass: 0 });
  });
});

describe('the compass', () => {
  it('a phone held still is not redrawn', () => {
    location.start();
    turnTo(270);
    turnTo(271);
    turnTo(269.5);
    expect(headings).toHaveLength(1);
    turnTo(266);
    expect(headings).toHaveLength(2);
  });

  it('on iOS it is asked for in the tap, and listened to only once allowed', async () => {
    let answer!: (value: string) => void;
    askIos(new Promise((resolve) => (answer = resolve)));
    location.start();
    expect(running()).toEqual({ gps: 1, compass: 0 });
    answer('granted');
    await Promise.resolve();
    expect(running()).toEqual({ gps: 1, compass: 1 });
    show('hidden');
    show('visible');
    expect(running()).toEqual({ gps: 1, compass: 1 });
  });

  it.each([
    ['a refusal', () => Promise.resolve('denied')],
    ['an error', () => Promise.reject(new Error('not a gesture'))],
  ])(
    'on iOS, %s costs the cone and not the dot',
    async (_name, answer) => {
      askIos(answer());
      location.start();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(running()).toEqual({ gps: 1, compass: 0 });
      opened[0]!.ok(position());
      expect(statuses.at(-1)).toBe('live');
    },
  );

  it('on iOS, allowed after it was turned off, it does not start', async () => {
    let answer!: (value: string) => void;
    askIos(new Promise((resolve) => (answer = resolve)));
    location.start();
    location.stop();
    answer('granted');
    await Promise.resolve();
    expect(running()).toEqual({ gps: 0, compass: 0 });
  });
});
