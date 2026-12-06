import { basesOfTypeTargets, indexTypeTargets, isUnitTypeId, unitHasType } from './unit-type-targets';

/**
 * «نوع الوحدة» as a target (BF-24, D1): a unit is of a type by its own id, else by the system type of its base, so ticking a
 * system type still reaches the card-only units of its base and ticking a custom one means exactly that type.
 */
const MOSQUE = '11111111-1111-4111-8111-111111111111';
const OFFICE = '33333333-3333-4333-8333-333333333333';
const SHOP = '44444444-4444-4444-8444-444444444444';
const types = indexTypeTargets([
  { id: MOSQUE, baseType: 'OFFICE', isSystem: false },
  { id: OFFICE, baseType: 'OFFICE', isSystem: true },
  { id: SHOP, baseType: 'SHOP', isSystem: true },
]);

describe('a target that is a unit type', () => {
  it('is a uuid, which no category value ever is', () => {
    expect(isUnitTypeId(MOSQUE)).toBe(true);
    expect(isUnitTypeId('OFFICE')).toBe(false);
    expect(isUnitTypeId('BUILDING')).toBe(false);
  });
});

describe('whether a unit is of a type', () => {
  it('is its own type, by id alone: a mosque is not an office although both sit on the base OFFICE', () => {
    const mosque = { unitTypeId: MOSQUE, unitType: 'OFFICE' };
    expect(unitHasType(mosque, MOSQUE, types)).toBe(true);
    expect(unitHasType(mosque, OFFICE, types)).toBe(false);
  });

  it('is the system type of its base when nobody gave it one: a card-only shop is a «محل»', () => {
    const shop = { unitTypeId: null, unitType: 'SHOP' };
    expect(unitHasType(shop, SHOP, types)).toBe(true);
    expect(unitHasType(shop, OFFICE, types)).toBe(false);
    // …and a card-only office is a «مكتب», never a mosque.
    expect(unitHasType({ unitType: 'OFFICE' }, OFFICE, types)).toBe(true);
    expect(unitHasType({ unitType: 'OFFICE' }, MOSQUE, types)).toBe(false);
  });

  it('is of no type when it has neither an id nor a base', () => {
    expect(unitHasType({ unitTypeId: null, unitType: null }, SHOP, types)).toBe(false);
  });

  it('compares ids in any case', () => {
    expect(unitHasType({ unitTypeId: MOSQUE.toUpperCase(), unitType: 'OFFICE' }, MOSQUE, types)).toBe(true);
  });
});

describe('the bases a set of targets reaches by type', () => {
  it('names each named type’s base, and none for a category or a type nobody knows', () => {
    expect([...basesOfTypeTargets([MOSQUE, SHOP, 'OFFICE', '99999999-9999-4999-8999-999999999999'], types)].sort()).toEqual(['OFFICE', 'SHOP']);
    expect(basesOfTypeTargets(undefined, types).size).toBe(0);
  });
});
