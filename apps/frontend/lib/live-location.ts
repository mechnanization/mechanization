import { screenHeading, turnBetween, type OrientationReading } from './live-location-math';

/*
  Where the person holding the phone is, for the map they are looking at — and for nobody else.

  This is the only file in the app allowed to read the device's position or its compass, and it has no
  way to send or keep one: it imports arithmetic, hands each reading to the map that asked, and holds
  nothing after `stop()`. No request, no storage, no log, no Sentry. `lib/live-location-privacy.test.ts`
  fails when another file reaches for the sensor, or when this one gains a way out.

  Both sensors run only between `start()` (a tap) and `stop()`, and only while the page is on screen.
  Mapbox's own `GeolocateControl` is not used: in 3.27.0 its `onRemove` clears the GPS watch but leaves the
  compass listener on `window`, it does not pause when the screen locks, it ignores a phone held sideways,
  and it disables its button for good after one refusal.
*/

export interface LocationFix {
  lng: number;
  lat: number;
  /** Radius in metres the device is 95% sure of. */
  accuracy: number;
}

/**
 * - `off`: nothing is running.
 * - `locating`: asked, no position yet.
 * - `live`: the position is current.
 * - `stale`: there is a position, but it is not current (signal lost, or just back to the page).
 * - `noSignal`: no position yet and the device says it cannot find one; still trying.
 * - `denied` / `unsupported`: stopped, and why.
 */
export type LocationStatus = 'off' | 'locating' | 'live' | 'stale' | 'noSignal' | 'denied' | 'unsupported';

export interface LiveLocationListener {
  onStatus(status: LocationStatus): void;
  onFix(fix: LocationFix): void;
  /** The bearing the screen faces, or null when the device cannot say. */
  onHeading(heading: number | null): void;
}

export interface LiveLocation {
  /** Call from the tap itself: a browser that asks before sharing the compass refuses it to anything else. */
  start(): void;
  stop(): void;
}

/** Compass noise: a phone held still wanders by about this much. */
const HEADING_STEP_DEGREES = 2;

const POSITION_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  // Never a remembered position: a dot that says «here» must be about now.
  maximumAge: 0,
  timeout: 20_000,
};

const PERMISSION_DENIED = 1;

type IosOrientationEvent = { requestPermission?: () => Promise<'granted' | 'denied' | 'default'> };

function screenAngle(): number {
  const angle = window.screen?.orientation?.angle;
  if (typeof angle === 'number') return angle;
  // iOS before 16.4.
  const legacy = (window as { orientation?: unknown }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
}

export function createLiveLocation(listener: LiveLocationListener): LiveLocation {
  /*
    The running session, replaced by each start and cleared by each stop. Every callback the browser holds
    compares itself to it, so an answer that arrives after a stop — a slow first fix, a permission sheet
    answered late — finds a session that is no longer the current one and does nothing.
  */
  let session: symbol | null = null;
  let status: LocationStatus = 'off';
  let hasFix = false;
  let watchId: number | null = null;
  let compassAllowed = false;
  let compassEvent: 'deviceorientation' | 'deviceorientationabsolute' | null = null;
  let heading: number | null = null;

  const setStatus = (next: LocationStatus) => {
    if (next === status) return;
    status = next;
    listener.onStatus(next);
  };

  const setHeading = (next: number | null) => {
    if (next === null ? heading === null : heading !== null && Math.abs(turnBetween(heading, next)) < HEADING_STEP_DEGREES) return;
    heading = next;
    listener.onHeading(next);
  };

  const onOrientation = (event: Event) => setHeading(screenHeading(event as unknown as OrientationReading, screenAngle()));

  const startCompass = () => {
    if (!compassAllowed || compassEvent || watchId === null) return;
    compassEvent = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(compassEvent, onOrientation);
  };

  const pause = () => {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    if (compassEvent) window.removeEventListener(compassEvent, onOrientation);
    compassEvent = null;
  };

  const resume = (mine: symbol) => {
    if (session !== mine || watchId !== null || document.visibilityState === 'hidden') return;
    watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        if (session !== mine || watchId === null) return;
        hasFix = true;
        listener.onFix({ lng: coords.longitude, lat: coords.latitude, accuracy: coords.accuracy });
        setStatus('live');
      },
      (error) => {
        if (session !== mine || watchId === null) return;
        if (error.code === PERMISSION_DENIED) end('denied');
        else setStatus(hasFix ? 'stale' : 'noSignal');
      },
      POSITION_OPTIONS,
    );
    startCompass();
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      pause();
      setHeading(null);
      setStatus(hasFix ? 'stale' : 'locating');
    } else if (session) {
      resume(session);
    }
  };

  const end = (reason: LocationStatus) => {
    session = null;
    pause();
    document.removeEventListener('visibilitychange', onVisibility);
    hasFix = false;
    heading = null;
    setStatus(reason);
  };

  /** iOS and recent Chromium ask before they share the compass; others just have it. A refusal only costs the cone. */
  const askForCompass = (mine: symbol) => {
    const ask = typeof DeviceOrientationEvent === 'undefined' ? undefined : (DeviceOrientationEvent as IosOrientationEvent).requestPermission;
    if (!ask) {
      compassAllowed = true;
      return;
    }
    ask.call(DeviceOrientationEvent).then(
      (answer) => {
        if (session !== mine) return;
        compassAllowed = answer === 'granted';
        startCompass();
      },
      () => undefined,
    );
  };

  return {
    start() {
      if (session) return;
      if (!window.isSecureContext || !navigator.geolocation) {
        setStatus('unsupported');
        return;
      }
      const mine = Symbol('live location');
      session = mine;
      setStatus('locating');
      document.addEventListener('visibilitychange', onVisibility);
      askForCompass(mine);
      resume(mine);
    },
    stop() {
      end('off');
    },
  };
}
