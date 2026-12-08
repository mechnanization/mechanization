import type { FeeBasis } from '@mechanization/shared-schemas';
import type { BillablePropertyEntry } from '../../../domain/entities/billable-unit';
import { planCharges, type ChargeHolder, type ChargePlanNotice } from './charge-plan';
import { placeOf } from './place-targets';
import { leftOutPage, summarisePeople, summariseLeftOut } from './preview-summary';
import { indexTypeTargets } from './unit-type-targets';

/**
 * What a notice does not aim at, said as «ما لا يُحتسب» (BF-33): the units a reached person holds that no ticked kind or type
 * names, that sit outside the place, that a notice to him did not choose, or that nobody typed and a ticked custom type
 * might describe. Each unit once, under one reason; the person-level reason when nothing of his is charged.
 */
const RATE = 100_000;
const MOSQUE = '11111111-1111-4111-8111-111111111111';
const OFFICE = '22222222-2222-4222-8222-222222222222';
const SHOP = '33333333-3333-4333-8333-333333333333';
const types = indexTypeTargets([
  { id: MOSQUE, baseType: 'OFFICE', isSystem: false },
  { id: OFFICE, baseType: 'OFFICE', isSystem: true },
  { id: SHOP, baseType: 'SHOP', isSystem: true },
]);

let next = 0;
const id = (prefix: string) => `${prefix}-${++next}`;

function flat(base: string, parcel: string, over: { typeId?: string | null; propertyType?: string } = {}): BillablePropertyEntry {
  const unitId = id('U');
  return {
    id: id('C'),
    propertyType: over.propertyType ?? 'BUILDING',
    propertyNumber: parcel,
    building: { parcelNumber: parcel },
    occupancyType: 'OWNER',
    unitType: null,
    unitArea: null,
    units: [
      {
        id: id('L'),
        unitType: base,
        unitArea: 50,
        unitStatus: null,
        unit: { id: unitId, unitType: base, unitTypeId: over.typeId ?? null, unitArea: 50, unitStatus: null, unitCode: `0${unitId}` },
      },
    ],
  };
}
const holder = (citizenId: string, ...entries: BillablePropertyEntry[]): ChargeHolder => ({ citizenId, entries });
const plan = (holders: ChargeHolder[], over: Partial<ChargePlanNotice> = {}) =>
  planCharges({ notice: { amount: RATE, basis: 'PER_UNIT' as FeeBasis, unitTypes: types, ...over }, holders });
const reasons = (result: ReturnType<typeof plan>) =>
  Object.fromEntries(summariseLeftOut(result).map((row) => [row.reason, row.units]));

describe('the units a notice does not aim at', () => {
  it('lists a kind or type the clerk did not tick, once per unit, and charges the rest', () => {
    const he = holder('he', flat('SHOP', '1'), flat('APARTMENT', '1'), flat('APARTMENT', '2'));
    const result = plan([he], { targetCategories: ['SHOP'] });
    expect(result.charges).toHaveLength(1);
    expect(reasons(result)).toEqual({ NOT_TICKED: 2 });
    expect(result.counts.notTicked).toBe(2);
  });

  it('counts a unit two people hold once, and lists both holders under it', () => {
    const shared = flat('APARTMENT', '1');
    const result = plan([holder('a', shared, flat('SHOP', '2')), holder('b', shared)], { targetCategories: ['SHOP'] });
    expect(reasons(result)).toEqual({ NOT_TICKED: 1 });
    expect(leftOutPage(result, { reason: 'NOT_TICKED', limit: 10, offset: 0 }).items[0]).toMatchObject({ holders: 2 });
  });

  it('says a unit nobody typed is unconfirmed when a ticked custom type sits on its base, and not ticked otherwise', () => {
    const untypedOffice = flat('OFFICE', '1');
    const typedOffice = flat('OFFICE', '2', { typeId: OFFICE });
    const untypedShop = flat('SHOP', '3');
    const result = plan([holder('a', untypedOffice, typedOffice, untypedShop)], { targetCategories: [MOSQUE] });
    expect(result.charges).toHaveLength(0);
    // The untyped office might be a mosque; the typed office is known not to be; the shop is no office at all.
    expect(reasons(result)).toEqual({ NOT_TICKED: 2, UNCONFIRMED_TYPE: 1 });
    expect(leftOutPage(result, { reason: 'UNCONFIRMED_TYPE', limit: 10, offset: 0 }).items).toHaveLength(1);
  });

  it('charges an untyped unit when the system type of its base is ticked, as a notice on the base always did', () => {
    const result = plan([holder('a', flat('OFFICE', '1'))], { targetCategories: [MOSQUE, OFFICE] });
    expect(result.charges).toHaveLength(1);
    expect(reasons(result)).toEqual({});
  });

  it('lists the units outside the place, ahead of any kind that was not ticked', () => {
    const he = holder('he', flat('SHOP', '1'), flat('SHOP', '2'), flat('APARTMENT', '2'));
    const result = plan([he], { places: placeOf(['1']), targetCategories: ['SHOP'] });
    expect(result.charges).toHaveLength(1);
    expect(reasons(result)).toEqual({ OUTSIDE_PLACE: 2 });
  });

  it('lists the units of one person that the notice to him did not choose', () => {
    const a = flat('SHOP', '1');
    const he = holder('he', a, flat('SHOP', '1'), flat('APARTMENT', '1'));
    const result = plan([he], { unitIds: [a.units![0]!.unit!.id!] });
    expect(result.charges).toHaveLength(1);
    expect(reasons(result)).toEqual({ NOT_CHOSEN: 2 });
  });

  it('lists them under a FLAT notice too, which charges the person once', () => {
    const he = holder('he', flat('SHOP', '1'), flat('APARTMENT', '1'));
    const result = plan([he], { basis: 'FLAT', amount: 50_000, targetCategories: ['SHOP'] });
    expect(result.charges.map((charge) => charge.amount)).toEqual([50_000]);
    expect(reasons(result)).toEqual({ NOT_TICKED: 1 });
  });

  it('charges and lists nothing for a notice that names no kind, type, place or unit: everything is aimed at', () => {
    const result = plan([holder('he', flat('SHOP', '1'), flat('APARTMENT', '2'))]);
    expect(result.charges).toHaveLength(2);
    expect(summariseLeftOut(result)).toEqual([]);
  });

  it('gives a reached person nothing is charged to the reason their units are not aimed at, instead of «nothing held»', () => {
    const outside = holder('outside', flat('SHOP', '9'));
    const home = holder('home', flat('APARTMENT', '1'));
    const unconfirmed = holder('unconfirmed', flat('OFFICE', '1'));
    const result = plan([outside, home, unconfirmed], { places: placeOf(['1']), targetCategories: [MOSQUE] });
    const summary = summarisePeople(['outside', 'home', 'unconfirmed'], [], result);
    expect(Object.fromEntries(summary.notBilledByReason.map((row) => [row.reason, row.count]))).toEqual({
      OUTSIDE_PLACE: 1,
      NOT_TICKED: 1,
      UNCONFIRMED_TYPE: 1,
    });
  });

  it('keeps the money as it was: the units a notice does not aim at never change a charge', () => {
    const he = holder('he', flat('SHOP', '1'), flat('APARTMENT', '1'));
    const aimed = plan([he], { targetCategories: ['SHOP'] });
    const alone = plan([holder('he', he.entries[0]!)], { targetCategories: ['SHOP'] });
    expect(aimed.charges.map((charge) => charge.amount)).toEqual(alone.charges.map((charge) => charge.amount));
  });
});
