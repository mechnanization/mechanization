import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type mapboxgl from 'mapbox-gl';
import { createLiveLocation, type LiveLocation, type LocationFix, type LocationStatus } from '@/lib/live-location';
import { followZoom } from '@/lib/live-location-math';
import { createLocationDot, type LocationDot, type MapHandle } from './location-dot';

/**
 * Put on a camera move that is not the reader's doing — ours, or the canvas being resized under them — so
 * «following» ends only when they (or a search they ran) really take the map somewhere else.
 */
export const KEEPS_FOLLOWING = { keepsFollowing: true } as const;

/** The map is left alone until the dot has drifted this far from the middle: fewer redraws, fewer tiles. */
const DRIFT_PIXELS = 32;

type CameraEvent = { keepsFollowing?: boolean; originalEvent?: { type?: string } };

interface Session {
  map: mapboxgl.Map;
  dot: LocationDot;
  sensors: LiveLocation;
  fix: LocationFix | null;
  following: boolean;
  onMoveStart: (event: unknown) => void;
}

export interface LiveLocationControl {
  status: LocationStatus;
  following: boolean;
  /** Off → on and centred; on but looking elsewhere → back to the dot; centred → off. */
  toggle: () => void;
  /** Keeps the dot, lets go of the camera. */
  release: () => void;
  /** Off, from wherever it was. For an effect that destroys its map while the screen stays: call it first. */
  stop: () => void;
  /** Whether a session is running, for a map's own handlers: no saving the view, no moving the camera elsewhere. */
  activeRef: MutableRefObject<boolean>;
}

/**
 * «موقعي» on one map: the sensors, the dot and the camera, for as long as the map is on screen.
 *
 * `getMap` is asked at the tap, and nothing is created before it. Call this hook **above** the effect that builds the map: React
 * runs clean-ups in order, and the dot has to leave the map before the map is destroyed.
 */
export function useLiveLocation(getMap: () => MapHandle | null, onFollow?: () => void): LiveLocationControl {
  const [status, setStatus] = useState<LocationStatus>('off');
  const [following, setFollowing] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const activeRef = useRef(false);
  const onFollowRef = useRef(onFollow);
  onFollowRef.current = onFollow;

  const dispose = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;
    activeRef.current = false;
    session.sensors.stop();
    session.map.off('movestart', session.onMoveStart);
    session.dot.remove();
  }, []);

  useEffect(() => dispose, [dispose]);

  const release = useCallback(() => {
    if (sessionRef.current) sessionRef.current.following = false;
    setFollowing(false);
  }, []);

  const stop = useCallback(() => {
    if (!sessionRef.current) return;
    dispose();
    setFollowing(false);
    setStatus('off');
  }, [dispose]);

  const centre = (session: Session, force: boolean) => {
    const { map, fix } = session;
    if (!fix) return;
    const { clientWidth, clientHeight } = map.getContainer();
    if (!force) {
      // A fix a second into the first flight would stop it halfway up; the next one after it lands will do.
      if (map.isMoving()) return;
      const at = map.project([fix.lng, fix.lat]);
      if (Math.hypot(at.x - clientWidth / 2, at.y - clientHeight / 2) < DRIFT_PIXELS) return;
      map.easeTo({ center: [fix.lng, fix.lat], duration: 500 }, KEEPS_FOLLOWING);
      return;
    }
    map.flyTo(
      {
        center: [fix.lng, fix.lat],
        zoom: followZoom(fix.accuracy, fix.lat, map.getZoom(), Math.min(clientWidth, clientHeight)),
        duration: 900,
      },
      KEEPS_FOLLOWING,
    );
  };

  const follow = (session: Session) => {
    session.following = true;
    setFollowing(true);
    onFollowRef.current?.();
    centre(session, true);
  };

  const start = (handle: MapHandle) => {
    const { map } = handle;
    const session: Session = {
      map,
      dot: createLocationDot(handle),
      fix: null,
      following: false,
      onMoveStart: (event) => {
        const { keepsFollowing, originalEvent } = event as CameraEvent;
        // Before the first fix there is nothing to let go of: looking around must not cancel the trip to the dot.
        if (keepsFollowing || originalEvent?.type === 'resize' || !session.fix) return;
        release();
      },
      sensors: createLiveLocation({
        onStatus: (next) => {
          // `stop()` reports «off» to a session already disposed; whoever disposed it has said why.
          if (sessionRef.current !== session) return;
          session.dot.setStale(next === 'stale');
          if (next === 'denied' || next === 'unsupported') {
            dispose();
            setFollowing(false);
          }
          setStatus(next);
        },
        onFix: (fix) => {
          const first = !session.fix;
          session.fix = fix;
          session.dot.moveTo(fix);
          if (session.following) centre(session, first);
        },
        onHeading: (heading) => session.dot.turnTo(heading),
      }),
    };
    sessionRef.current = session;
    activeRef.current = true;
    map.on('movestart', session.onMoveStart);
    follow(session);
    session.sensors.start();
  };

  const toggle = () => {
    const session = sessionRef.current;
    if (session && session.fix && !session.following) {
      follow(session);
    } else if (session) {
      stop();
    } else {
      const handle = getMap();
      if (handle) start(handle);
    }
  };

  return { status, following, toggle, release, stop, activeRef };
}
