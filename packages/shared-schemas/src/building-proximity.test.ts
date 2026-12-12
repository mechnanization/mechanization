import { describe, expect, it } from 'vitest';
import { mayBeSameBuilding, metresBetween, SAME_BUILDING_METRES } from './building-proximity';

describe('two structures on one parcel', () => {
  it('asks about one at the limit and not about one past it, in whole metres', () => {
    expect(SAME_BUILDING_METRES).toBe(5);
    expect(mayBeSameBuilding(0)).toBe(true);
    expect(mayBeSameBuilding(5.4)).toBe(true);
    expect(mayBeSameBuilding(5.5)).toBe(false);
    expect(mayBeSameBuilding(40)).toBe(false);
  });

  it('asks when the distance cannot be measured', () => {
    expect(mayBeSameBuilding(null)).toBe(true);
  });

  it('measures metres between two pins', () => {
    const pin = { latitude: 33.2, longitude: 35.26 };
    expect(metresBetween(pin, pin)).toBe(0);
    // 0.00003° of latitude is about 3.3 m.
    expect(metresBetween(pin, { latitude: 33.20003, longitude: 35.26 })).toBeCloseTo(3.34, 1);
  });
});
