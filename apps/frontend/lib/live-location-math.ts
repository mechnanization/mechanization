/*
  The arithmetic behind «موقعي» on the map: which way the phone faces, how the dot eases towards a new
  reading, and how many pixels the GPS's margin of error covers. Pure, so it is tested without a phone.
*/

/** A fix under this many metres is drawn at street level; a worse one is framed whole instead. */
const FOLLOW_ZOOM = 17;

/** Metres per pixel at zoom 0 on the equator: the Earth's circumference over Mapbox's 512px tile. */
const METRES_PER_PIXEL_Z0 = 40_075_016.686 / 512;

const RAD = Math.PI / 180;

/** Any angle as a compass bearing, 0 ≤ x < 360. */
export function normaliseDegrees(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

/** The short way round from one bearing to another, −180 < x ≤ 180: 350° to 10° is +20, not −340. */
export function turnBetween(from: number, to: number): number {
  const turn = normaliseDegrees(to - from);
  return turn > 180 ? turn - 360 : turn;
}

/** The parts of a `deviceorientation` event read here; `webkitCompass*` exist on iOS only. */
export interface OrientationReading {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean;
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

/**
 * The bearing the top of the *screen* faces, or null when the reading does not say.
 *
 * `screenAngle` is `screen.orientation.angle`. The sensor reports the device's own top edge, so a phone
 * held sideways is off by exactly the quarter turn the screen made.
 *
 * iOS gives a compass heading. Everywhere else it is worked out from the three angles, and not as
 * `360 − alpha`: that is only right while the phone is flat or upright in portrait. Adding the direction
 * the screen's top points to the direction its back points gives one that holds from flat on the palm to
 * upright at eye level, in either orientation, because whichever of the two is vertical adds nothing.
 */
export function screenHeading(reading: OrientationReading, screenAngle: number): number | null {
  const { webkitCompassHeading: compass, webkitCompassAccuracy: accuracy } = reading;
  if (typeof compass === 'number') {
    // A negative accuracy is iOS saying the compass is not calibrated.
    if (!Number.isFinite(compass) || (typeof accuracy === 'number' && accuracy < 0)) return null;
    return normaliseDegrees(compass + screenAngle);
  }

  // Without `absolute`, alpha counts from wherever the phone was when the page opened, not from north.
  if (!reading.absolute || reading.alpha === null || reading.beta === null || reading.gamma === null) return null;

  const [sinA, cosA] = [Math.sin(reading.alpha * RAD), Math.cos(reading.alpha * RAD)];
  const [sinB, cosB] = [Math.sin(reading.beta * RAD), Math.cos(reading.beta * RAD)];
  const [sinG, cosG] = [Math.sin(reading.gamma * RAD), Math.cos(reading.gamma * RAD)];
  const [sinS, cosS] = [Math.sin(screenAngle * RAD), Math.cos(screenAngle * RAD)];

  // East and north of the device's right edge (x), top edge (y) and face (z): W3C's Z-X'-Y'' rotation.
  const x = [cosA * cosG - sinA * sinB * sinG, sinA * cosG + cosA * sinB * sinG] as const;
  const y = [-sinA * cosB, cosA * cosB] as const;
  const z = [cosA * sinG + sinA * sinB * cosG, sinA * sinG - cosA * sinB * cosG] as const;

  const east = cosS * y[0] + sinS * x[0] - z[0];
  const north = cosS * y[1] + sinS * x[1] - z[1];
  // Face down: the two cancel and there is no direction to show.
  if (Math.hypot(east, north) < 0.1) return null;
  return normaliseDegrees(Math.atan2(east, north) / RAD);
}

/** How many pixels `metres` covers on the map at this latitude and zoom. */
export function metresToPixels(metres: number, latitude: number, zoom: number): number {
  return (metres * 2 ** zoom) / (METRES_PER_PIXEL_Z0 * Math.cos(latitude * RAD));
}

/**
 * The zoom to centre a fix at: street level or nearer if the map already is, but never so near that the
 * margin of error runs off the screen — a laptop placed within 3 km must not look placed on one house.
 */
export function followZoom(accuracy: number, latitude: number, currentZoom: number, viewportPixels: number): number {
  const wanted = Math.max(currentZoom, FOLLOW_ZOOM);
  if (!(accuracy > 0) || !(viewportPixels > 0)) return wanted;
  const widthAtZ0 = metresToPixels(accuracy * 2, latitude, 0);
  return Math.min(wanted, Math.log2((viewportPixels * 0.8) / widthAtZ0));
}

/** The share of the remaining way to cover in `elapsed` ms, so easing looks the same at any frame rate. */
export function easeShare(elapsed: number, settle = 120): number {
  return 1 - Math.exp(-Math.max(0, elapsed) / settle);
}
