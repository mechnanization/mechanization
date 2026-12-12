import type mapboxgl from 'mapbox-gl';
import type { LocationFix } from '@/lib/live-location';
import { easeShare, metresToPixels, normaliseDegrees, turnBetween } from '@/lib/live-location-math';
import { OWN_LOCATION } from './map-palette';

/*
  The «موقعي» dot: where the reader stands, the margin of error round it, and a cone of light the way the
  phone faces.

  One Mapbox `Marker`, so it is an element over the canvas and not a layer in it. That is what keeps it
  through a basemap switch (`setStyle` drops every layer) and out of the exported picture, which is the
  canvas alone. It is moved straight from the sensors, never through React: a compass speaks sixty times a
  second, and this screen is far too large to render for it.
*/

/** Past this, the dot jumps: sliding across a street would draw a walk nobody made. */
const SLIDE_LIMIT_PIXELS = 400;

/** Larger than any screen; the circle of a 3 km fix at street zoom would be a 12,000px element. */
const MAX_CIRCLE_PIXELS = 4000;

const CONE_PIXELS = 144;

/**
 * The circle is never drawn smaller than this, however sure the device is. The registered parcels are blue
 * dots with a white ring too: the halo, the size and the cone are what say «you» and not «a parcel».
 */
const MIN_CIRCLE_PIXELS = 60;

export const LOCATION_DOT_CSS = `
  .map-me { width: 28px; height: 28px; pointer-events: none; z-index: 3; }
  .map-me > span { position: absolute; left: 50%; top: 50%; border-radius: 9999px; transform: translate(-50%, -50%); }
  .map-me__accuracy {
    width: ${MIN_CIRCLE_PIXELS}px; height: ${MIN_CIRCLE_PIXELS}px;
    box-sizing: border-box;
    background: ${OWN_LOCATION.dot};
    border: 2px solid ${OWN_LOCATION.ring};
    opacity: 0.35;
  }
  .map-me__cone {
    width: ${CONE_PIXELS}px; height: ${CONE_PIXELS}px;
    opacity: 0;
    background: conic-gradient(from -34deg, transparent, ${OWN_LOCATION.beam} 14deg 54deg, transparent 68deg);
    -webkit-mask-image: radial-gradient(circle closest-side, black 45%, transparent);
    mask-image: radial-gradient(circle closest-side, black 45%, transparent);
    transition: opacity 200ms ease-out;
  }
  .map-me__dot {
    width: 28px; height: 28px;
    box-sizing: border-box;
    background: ${OWN_LOCATION.dot};
    border: 5px solid ${OWN_LOCATION.ring};
    box-shadow: 0 1px 6px rgba(15, 23, 42, 0.5);
  }
  .map-me[data-heading] .map-me__cone { opacity: 1; }
  .map-me[data-stale] .map-me__dot, .map-me[data-stale] .map-me__accuracy { background: ${OWN_LOCATION.stale}; }
  .map-me[data-stale] .map-me__cone { opacity: 0; }
`;

export interface LocationDot {
  moveTo(fix: LocationFix): void;
  turnTo(heading: number | null): void;
  setStale(stale: boolean): void;
  remove(): void;
}

/** A map and the `Marker` class it came with: the entrance picker loads Mapbox on demand, so nothing here imports it. */
export interface MapHandle {
  map: mapboxgl.Map;
  Marker: typeof mapboxgl.Marker;
}

export function createLocationDot({ map, Marker }: MapHandle): LocationDot {
  const element = document.createElement('div');
  element.className = 'map-me';
  // The button beside the map says what the dot shows; a label on the dot itself would be read without a place.
  element.setAttribute('aria-hidden', 'true');
  const [accuracy, cone, dot] = ['map-me__accuracy', 'map-me__cone', 'map-me__dot'].map((name) => {
    const part = document.createElement('span');
    part.className = name;
    return part;
  }) as [HTMLSpanElement, HTMLSpanElement, HTMLSpanElement];
  element.append(accuracy, cone, dot);

  // Aligned to the map, so north on the marker stays the map's north when the map is turned.
  const marker = new Marker({ element, rotationAlignment: 'map', pitchAlignment: 'map' });

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let target: LocationFix | null = null;
  let drawn: { lng: number; lat: number } | null = null;
  let targetHeading: number | null = null;
  let drawnHeading: number | null = null;
  let frame: number | null = null;
  let lastFrame = 0;

  const resizeCircle = () => {
    if (!target) return;
    const diameter = Math.round(2 * metresToPixels(target.accuracy, target.lat, map.getZoom()));
    const size = Math.max(MIN_CIRCLE_PIXELS, Math.min(MAX_CIRCLE_PIXELS, diameter));
    accuracy.style.width = accuracy.style.height = `${size}px`;
  };

  /** One step towards the last readings. Asks for another frame only while something is still moving. */
  const step = (now: number) => {
    frame = null;
    const share = reducedMotion ? 1 : easeShare(Math.min(now - lastFrame, 100));
    lastFrame = now;
    let moving = false;

    if (target && drawn) {
      const [lng, lat] = [target.lng - drawn.lng, target.lat - drawn.lat];
      // A ten-millionth of a degree is about a centimetre.
      if (Math.abs(lng) + Math.abs(lat) > 1e-7) {
        drawn = { lng: drawn.lng + lng * share, lat: drawn.lat + lat * share };
        marker.setLngLat(drawn);
        moving = true;
      }
    }
    if (targetHeading !== null && drawnHeading !== null) {
      const turn = turnBetween(drawnHeading, targetHeading);
      if (Math.abs(turn) > 0.3) {
        drawnHeading = normaliseDegrees(drawnHeading + turn * share);
        marker.setRotation(drawnHeading);
        moving = true;
      }
    }
    if (moving) frame = requestAnimationFrame(step);
  };

  const animate = () => {
    if (frame !== null) return;
    lastFrame = performance.now();
    frame = requestAnimationFrame(step);
  };

  map.on('zoom', resizeCircle);

  return {
    moveTo(fix) {
      const from = drawn && map.project([drawn.lng, drawn.lat]);
      const to = map.project([fix.lng, fix.lat]);
      target = fix;
      resizeCircle();
      if (from && Math.hypot(from.x - to.x, from.y - to.y) <= SLIDE_LIMIT_PIXELS) {
        animate();
        return;
      }
      const first = !drawn;
      drawn = { lng: fix.lng, lat: fix.lat };
      marker.setLngLat(drawn);
      if (first) marker.addTo(map);
    },
    turnTo(heading) {
      targetHeading = heading;
      element.toggleAttribute('data-heading', heading !== null);
      if (heading === null) {
        drawnHeading = null;
      } else if (drawnHeading === null) {
        drawnHeading = heading;
        marker.setRotation(heading);
      } else {
        animate();
      }
    },
    setStale(stale) {
      element.toggleAttribute('data-stale', stale);
    },
    remove() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      map.off('zoom', resizeCircle);
      marker.remove();
    },
  };
}
