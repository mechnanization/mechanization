import type { FeeBasis } from '@mechanization/shared-schemas';
import type { BillablePropertyEntry } from '../../../domain/entities/billable-unit';
import { planCharges, type ChargeHolder, type ChargePlanNotice } from './charge-plan';
import { sameTarget } from './duplicate-notice';
import { inPlace, parcelSpellings, placeKey, placeOf, placesOverlap } from './place-targets';

/**
 * A notice aimed at a place (BF-26): sectors' parcels and pasted أرقام عقارات, as one set a unit's parcel is looked up in, and
 * which intersects the categories. Through the planner, which every bill is planned by.
 */
const RATE = 100_000;
let next = 0;
const id = (prefix: string) => `${prefix}-${++next}`;

/** A مبنى card with one line on a census unit; `parcel` is its building's number, `card` what the card itself says. */
function flat(base: string, parcel: string | null, over: { card?: string | null; census?: boolean; status?: string } = {}): BillablePropertyEntry {
  const unitId = id('U');
  return {
    id: id('C'),
    propertyType: 'BUILDING',
    propertyNumber: over.card === undefined ? parcel : over.card,
    building: parcel === null || over.census === false ? null : { parcelNumber: parcel },
    occupancyType: 'OWNER',
    unitType: null,
    unitArea: null,
    units: [
      {
        id: id('L'),
        unitType: base,
        unitArea: 50,
        unitStatus: over.status ?? null,
        unit:
          over.census === false
            ? null
            : { id: unitId, unitType: base, unitArea: 50, unitStatus: over.status ?? null, unitCode: `0${unitId}` },
      },
    ],
  };
}

const holder = (citizenId: string, ...entries: BillablePropertyEntry[]): ChargeHolder => ({ citizenId, entries });
const plan = (holders: ChargeHolder[], over: Partial<ChargePlanNotice> = {}) =>
  planCharges({ notice: { amount: RATE, basis: 'PER_UNIT' as FeeBasis, ...over }, holders });
const billed = (result: ReturnType<typeof plan>) => result.charges.map((charge) => charge.liableCitizenId).sort();

describe('the place as a set of parcels', () => {
  it('folds a parcel to its key: trimmed, Latin digits', () => {
    expect(placeKey(' ١٥٥٣ ')).toBe('1553');
    expect(placeKey('۹۰')).toBe('90');
    expect(placeKey('')).toBeNull();
    expect(placeKey(null)).toBeNull();
  });

  it('is every parcel when the notice names none, and only its own when it does', () => {
    expect(inPlace(undefined, 'anything')).toBe(true);
    expect(inPlace(undefined, null)).toBe(true);
    const place = placeOf(['100', '٢٠٠'], ['300']);
    expect(inPlace(place, '200')).toBe(true);
    expect(inPlace(place, '٣٠٠')).toBe(true);
    expect(inPlace(place, '400')).toBe(false);
    // A unit with no parcel at all is in no named place.
    expect(inPlace(place, null)).toBe(false);
  });

  it('counts a parcel in two sectors once', () => {
    expect(placeOf(['100', '200'], ['200', '300']).size).toBe(3);
  });

  it('gives the database every spelling a stored number may have', () => {
    expect(parcelSpellings(placeOf(['155']))).toEqual(expect.arrayContaining(['155', '١٥٥', '۱۵۵']));
  });

  it('overlaps when a parcel is shared, and a notice with no place overlaps everything', () => {
    expect(placesOverlap(placeOf(['1', '2']), placeOf(['2', '3']))).toBe(true);
    expect(placesOverlap(placeOf(['1']), placeOf(['2']))).toBe(false);
    expect(placesOverlap(undefined, placeOf(['2']))).toBe(true);
  });
});

describe('a notice aimed at a place, through the planner', () => {
  const town = () => [
    holder('shopHere', flat('SHOP', '100')),
    holder('officeHere', flat('OFFICE', '100')),
    holder('shopThere', flat('SHOP', '500')),
    // A card-only shop: no building, so its card's رقم العقار is its parcel, typed in Arabic digits.
    holder('cardShop', flat('SHOP', null, { card: '٦٠٠', census: false })),
  ];

  it('charges every unit of the place, whatever its kind, and none outside it', () => {
    expect(billed(plan(town(), { places: placeOf(['100']) }))).toEqual(['officeHere', 'shopHere']);
  });

  it('reads a unit’s parcel from its building, not from what the card says', () => {
    const drifted = [holder('drifted', flat('SHOP', '100', { card: '999' }))];
    expect(billed(plan(drifted, { places: placeOf(['100']) }))).toEqual(['drifted']);
    expect(billed(plan(drifted, { places: placeOf(['999']) }))).toEqual([]);
  });

  it('reads a card-only unit’s parcel from its card, in any digits', () => {
    expect(billed(plan(town(), { places: placeOf(['600']) }))).toEqual(['cardShop']);
  });

  it('intersects the categories: «محل» in this sector, not every shop and not every unit there', () => {
    const result = plan(town(), { places: placeOf(['100', '500']), targetCategories: ['SHOP'] });
    expect(billed(result)).toEqual(['shopHere', 'shopThere']);
  });

  it('intersects the states as well: the rented shops of this sector', () => {
    const rented = [
      holder('rentedHere', flat('SHOP', '100', { status: 'RENTED' })),
      holder('ownerHere', flat('SHOP', '100', { status: 'OWNER_OCCUPIED' })),
      holder('rentedThere', flat('SHOP', '500', { status: 'RENTED' })),
    ];
    // RENTED shops are the occupant's under OCCUPANT; the filter keeps this sector's only.
    const result = plan(rented, { places: placeOf(['100']), targetCategories: ['SHOP'], unitStates: ['RENTED'], bearer: 'OWNER' });
    expect(billed(result)).toEqual(['rentedHere']);
  });

  it('charges a FLAT amount once to a holder with a unit in the place', () => {
    const two = [holder('he', flat('SHOP', '100'), flat('OFFICE', '100'), flat('SHOP', '500'))];
    const result = plan(two, { basis: 'FLAT', amount: 50_000, places: placeOf(['100']) });
    expect(result.charges.map((charge) => [charge.liableCitizenId, charge.amount])).toEqual([['he', 50_000]]);
    expect(plan(two, { basis: 'FLAT', amount: 50_000, places: placeOf(['999']) }).charges).toHaveLength(0);
  });

  it('is not refused for an unsurveyed building outside the place, and is for one inside it', () => {
    const unsurveyed = (parcel: string): BillablePropertyEntry => ({
      id: id('C'),
      propertyType: 'BUILDING',
      propertyNumber: parcel,
      building: { parcelNumber: parcel },
      occupancyType: 'OWNER',
      unitType: null,
      unitArea: null,
      units: [],
    });
    const person = [holder('he', flat('SHOP', '100'), unsurveyed('500'))];
    expect(plan(person, { places: placeOf(['100']) }).refusals).toHaveLength(0);
    expect(plan(person, { places: placeOf(['500']) }).refusals.map((refusal) => refusal.code)).toEqual(['UNSURVEYED']);
  });
});

describe('the duplicate guard for notices aimed at a place', () => {
  const kind = { targetType: 'BUILDING_CATEGORY', categories: ['SHOP'] };
  it('calls two notices on one sector the same thing, and two on different streets not', () => {
    expect(sameTarget({ ...kind, places: placeOf(['1', '2']) }, { ...kind, places: placeOf(['2', '3']) })).toBe(true);
    expect(sameTarget({ ...kind, places: placeOf(['1']) }, { ...kind, places: placeOf(['3']) })).toBe(false);
  });
  it('overlaps a notice with no place, which reaches everywhere, and a place alone with any category list', () => {
    expect(sameTarget({ ...kind, places: placeOf(['1']) }, { ...kind })).toBe(true);
    expect(sameTarget({ targetType: 'BUILDING_CATEGORY', places: placeOf(['1']) }, { ...kind, places: placeOf(['1']) })).toBe(true);
    expect(sameTarget({ targetType: 'BUILDING_CATEGORY', places: placeOf(['1']) }, { ...kind, places: placeOf(['2']) })).toBe(false);
  });
});
