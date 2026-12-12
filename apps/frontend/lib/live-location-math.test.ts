import { describe, expect, it } from 'vitest';
import { easeShare, followZoom, metresToPixels, normaliseDegrees, screenHeading, turnBetween } from './live-location-math';

const android = (alpha: number, beta: number, gamma: number) => ({ alpha, beta, gamma, absolute: true });

/** Bearings are compared round the circle: 359.999 is north. */
const facing = (heading: number | null, expected: number) => {
  expect(heading).not.toBeNull();
  expect(Math.abs(turnBetween(heading!, expected))).toBeLessThan(0.5);
};

describe('bearings', () => {
  it('come back between 0 and 360', () => {
    expect([normaliseDegrees(-90), normaliseDegrees(360), normaliseDegrees(725)]).toEqual([270, 0, 5]);
  });

  it('turn the short way past north', () => {
    expect([turnBetween(350, 10), turnBetween(10, 350), turnBetween(0, 180)]).toEqual([20, -20, 180]);
  });
});

describe('which way the screen faces', () => {
  it('alpha counts anticlockwise, so facing east is alpha 270', () => {
    facing(screenHeading(android(0, 0, 0), 0), 0);
    facing(screenHeading(android(270, 0, 0), 0), 90);
  });

  it.each([0, 30, 60, 90])('holds in portrait from the palm to eye level (tilted %s°)', (beta) => {
    facing(screenHeading(android(270, beta, 0), 0), 90);
  });

  /*
    The phone turned on its left side, top edge pointing west, so its right edge — the screen's top now —
    points at the horizon in front of it. Flat that is alpha 90; upright, gamma carries the tilt.
  */
  it('is corrected for a phone held sideways, flat', () => {
    facing(screenHeading(android(90, 0, 0), 90), 0);
    facing(screenHeading(android(270, 0, 0), 270), 0);
  });

  it.each([-20, -45, -70, -89])('is corrected for a phone held sideways and tilted up (%s°)', (gamma) => {
    facing(screenHeading(android(90, 0, gamma), 90), 0);
  });

  it('takes the iOS compass as it is, with the same correction, north included', () => {
    const ios = { alpha: 12, beta: 0, gamma: 0, absolute: false, webkitCompassAccuracy: 10 };
    expect(screenHeading({ ...ios, webkitCompassHeading: 0 }, 0)).toBe(0);
    expect(screenHeading({ ...ios, webkitCompassHeading: 300 }, 90)).toBe(30);
  });

  it('says nothing rather than something wrong', () => {
    expect(screenHeading({ ...android(90, 0, 0), absolute: false }, 0)).toBeNull();
    expect(screenHeading({ alpha: null, beta: null, gamma: null, absolute: true }, 0)).toBeNull();
    expect(
      screenHeading({ alpha: 0, beta: 0, gamma: 0, absolute: false, webkitCompassHeading: 40, webkitCompassAccuracy: -1 }, 0),
    ).toBeNull();
  });
});

describe('the margin of error on the map', () => {
  it('doubles with each zoom, and 10 m at zoom 17 in south Lebanon is about 20px', () => {
    expect(metresToPixels(10, 33.25, 18)).toBeCloseTo(2 * metresToPixels(10, 33.25, 17));
    expect(metresToPixels(10, 33.25, 17)).toBeCloseTo(20.02, 1);
  });

  it('centres a good fix at street level, and keeps a nearer view', () => {
    expect(followZoom(8, 33.25, 13.5, 360)).toBe(17);
    expect(followZoom(8, 33.25, 18.2, 360)).toBe(18.2);
  });

  it('backs out until a poor fix fits the screen', () => {
    const zoom = followZoom(3000, 33.25, 17, 360);
    expect(zoom).toBeLessThan(13);
    expect(metresToPixels(6000, 33.25, zoom)).toBeCloseTo(288);
  });
});

describe('easing', () => {
  it('covers the same ground in one long frame as in two short ones', () => {
    const twice = 1 - (1 - easeShare(16)) ** 2;
    expect(easeShare(32)).toBeCloseTo(twice);
    expect(easeShare(-5)).toBe(0);
  });
});
