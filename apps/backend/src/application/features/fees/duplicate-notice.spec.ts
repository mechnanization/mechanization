import { sameMonth, sameTarget, unconfirmed } from './duplicate-notice';
import { indexTypeTargets } from './unit-type-targets';

/** The pure parts of the duplicate notice guard (finding F11); the register's half is the integration spec. */
describe('sameTarget', () => {
  it('matches everyone with everyone', () => {
    expect(sameTarget({ targetType: 'ALL_CITIZENS' }, { targetType: 'ALL_CITIZENS' })).toBe(true);
  });

  it('never matches across target types', () => {
    expect(
      sameTarget({ targetType: 'ALL_CITIZENS' }, { targetType: 'BUILDING_CATEGORY', categories: ['SHOP'] }),
    ).toBe(false);
  });

  it('matches categories that share one, since its holders are billed by both', () => {
    const shops = { targetType: 'BUILDING_CATEGORY', categories: ['SHOP', 'WAREHOUSE'] };
    expect(sameTarget(shops, { targetType: 'BUILDING_CATEGORY', categories: ['WAREHOUSE'] })).toBe(true);
    expect(sameTarget(shops, { targetType: 'BUILDING_CATEGORY', categories: ['APARTMENT'] })).toBe(false);
  });

  it('matches one named citizen only with the same one, in any case', () => {
    const id = '3f2a0000-0000-4000-8000-000000000001';
    expect(
      sameTarget(
        { targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: id },
        { targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: id.toUpperCase() },
      ),
    ).toBe(true);
    expect(
      sameTarget(
        { targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: id },
        { targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: null },
      ),
    ).toBe(false);
  });
});

describe('sameMonth', () => {
  it('reads the month in UTC, as the period keys do', () => {
    expect(sameMonth(new Date('2026-11-01T00:00:00Z'), new Date('2026-11-30T23:59:59Z'))).toBe(true);
    expect(sameMonth(new Date('2026-11-30T23:59:59Z'), new Date('2026-12-01T00:00:00Z'))).toBe(false);
    expect(sameMonth(new Date('2025-11-15T00:00:00Z'), new Date('2026-11-15T00:00:00Z'))).toBe(false);
  });
});

describe('unconfirmed', () => {
  const duplicates = [{ id: 'aaaa-1' }, { id: 'bbbb-2' }];

  it('leaves the duplicates the request did not name', () => {
    expect(unconfirmed(duplicates, ['AAAA-1'])).toEqual([{ id: 'bbbb-2' }]);
  });

  it('leaves them all when nothing was confirmed', () => {
    expect(unconfirmed(duplicates)).toEqual(duplicates);
  });
});

describe('sameTarget by unit type (BF-24)', () => {
  const MOSQUE = '11111111-1111-4111-8111-111111111111';
  const SCHOOL = '22222222-2222-4222-8222-222222222222';
  const OFFICE = '33333333-3333-4333-8333-333333333333';
  const SHOP = '44444444-4444-4444-8444-444444444444';
  const types = indexTypeTargets([
    { id: MOSQUE, baseType: 'OFFICE', isSystem: false },
    { id: SCHOOL, baseType: 'OFFICE', isSystem: false },
    { id: OFFICE, baseType: 'OFFICE', isSystem: true },
    { id: SHOP, baseType: 'SHOP', isSystem: true },
  ]);
  const on = (...categories: string[]) => ({ targetType: 'BUILDING_CATEGORY', categories });

  it('sees an old notice on the base «مكاتب» and a notice on «مسجد» as the same people: the mosque is on that base', () => {
    expect(sameTarget(on('OFFICE'), on(MOSQUE), types)).toBe(true);
    expect(sameTarget(on(MOSQUE), on('OFFICE'), types)).toBe(true);
  });

  it('does not see two types of one base as the same: each means exactly its own units', () => {
    expect(sameTarget(on(MOSQUE), on(SCHOOL), types)).toBe(false);
    expect(sameTarget(on(MOSQUE), on(OFFICE), types)).toBe(false);
  });

  it('sees the same type twice, whatever the case of its id, and a type against an unrelated base as apart', () => {
    expect(sameTarget(on(MOSQUE), on(MOSQUE.toUpperCase()), types)).toBe(true);
    expect(sameTarget(on('SHOP'), on(MOSQUE), types)).toBe(false);
  });

  it('reads a type it does not know as itself alone, never as a base', () => {
    expect(sameTarget(on('OFFICE'), on('99999999-9999-4999-8999-999999999999'), types)).toBe(false);
  });

  it('sees a property kind and a type as apart: the kinds are not bases', () => {
    expect(sameTarget(on('BUILDING'), on(MOSQUE), types)).toBe(false);
  });
});
