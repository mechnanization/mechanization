import type { FeeBasis } from '@mechanization/shared-schemas';
import { billableUnits, type BillablePropertyEntry } from '../../../domain/entities/billable-unit';
import { planCharges, type ChargeHolder, type ChargePlanNotice } from './charge-plan';
import { indexTypeTargets } from './unit-type-targets';

/**
 * A notice aimed at «نوع الوحدة» by id, through the charge planner (BF-24, D1): ticking a type charges units of exactly that
 * type, an old notice on a base keeps its wide meaning, and a unit nobody gave a type is its base's system type.
 */
const MOSQUE = '11111111-1111-4111-8111-111111111111';
const OFFICE = '33333333-3333-4333-8333-333333333333';
const SHOP = '44444444-4444-4444-8444-444444444444';
const types = indexTypeTargets([
  { id: MOSQUE, baseType: 'OFFICE', isSystem: false },
  { id: OFFICE, baseType: 'OFFICE', isSystem: true },
  { id: SHOP, baseType: 'SHOP', isSystem: true },
]);
const RATE = 100_000;

let next = 0;
const id = (prefix: string) => `${prefix}-${++next}`;

interface Flat {
  /** The census unit's own type id; absent is a unit nobody typed. */
  census?: string | null;
  /** The card line's own type id, where the census unit has none. */
  line?: string | null;
  base?: string;
  area?: number | null;
  census_unit?: boolean;
}

/** A مبنى card with one line, on a census unit unless `census_unit` is false (a card-only unit). */
function flat(options: Flat = {}): BillablePropertyEntry {
  const base = options.base ?? 'OFFICE';
  const area = options.area === undefined ? 100 : options.area;
  const unitId = id('U');
  return {
    id: id('C'),
    propertyType: 'BUILDING',
    propertyNumber: '45',
    occupancyType: 'OWNER',
    unitType: null,
    unitArea: null,
    units: [
      {
        id: id('L'),
        unitType: base,
        unitTypeId: options.line ?? null,
        unitArea: area,
        unitStatus: null,
        unit:
          options.census_unit === false
            ? null
            : { id: unitId, unitType: base, unitTypeId: options.census ?? null, unitArea: area, unitStatus: null, unitCode: `0${unitId}` },
      },
    ],
  };
}

const holder = (citizenId: string, ...entries: BillablePropertyEntry[]): ChargeHolder => ({ citizenId, entries });
const plan = (targets: string[] | undefined, holders: ChargeHolder[], over: Partial<ChargePlanNotice> = {}) =>
  planCharges({
    notice: { amount: RATE, basis: 'PER_UNIT' as FeeBasis, targetCategories: targets, unitTypes: types, ...over },
    holders,
  });
const billed = (result: ReturnType<typeof plan>) => result.charges.map((charge) => charge.liableCitizenId).sort();

describe('a notice on a unit type', () => {
  const town = [
    holder('mosque', flat({ census: MOSQUE })),
    holder('office', flat({ census: OFFICE })),
    holder('untypedOffice', flat({ census_unit: false })),
    holder('shop', flat({ base: 'SHOP', census_unit: false })),
  ];

  it('charges exactly the mosques: the matrix’s own type, and nothing else on the same base', () => {
    expect(billed(plan([MOSQUE], town))).toEqual(['mosque']);
  });

  it('charges a mosque that is only on a card: the line’s own type, with no census unit behind it', () => {
    const cardOnly = [holder('cardMosque', flat({ line: MOSQUE, census_unit: false })), ...town];
    expect(billed(plan([MOSQUE], cardOnly))).toEqual(['cardMosque', 'mosque']);
  });

  it('prefers the census unit’s type to the card line’s: the municipality’s own record wins', () => {
    const conflicting = [holder('retyped', flat({ census: OFFICE, line: MOSQUE }))];
    expect(billed(plan([MOSQUE], conflicting))).toEqual([]);
    expect(billed(plan([OFFICE], conflicting))).toEqual(['retyped']);
  });

  it('charges no mosque on «مكتب», but does charge an office nobody typed: the system type reaches its base’s untyped units', () => {
    expect(billed(plan([OFFICE], town))).toEqual(['office', 'untypedOffice']);
  });

  it('counts a card-only shop with no type id as «محل»', () => {
    expect(billed(plan([SHOP], town))).toEqual(['shop']);
  });

  it('keeps an old notice on the base in its wide meaning: every unit on the base OFFICE, the mosque included', () => {
    expect(billed(plan(['OFFICE'], town))).toEqual(['mosque', 'office', 'untypedOffice']);
  });

  it('charges the union of a property kind, a base and a type: a unit is charged when any one names it', () => {
    expect(billed(plan(['SHOP', MOSQUE], town))).toEqual(['mosque', 'shop']);
  });

  it('charges every unit of a type to every holder, and nothing under another type', () => {
    const two = [holder('a', flat({ census: MOSQUE })), holder('b', flat({ census: MOSQUE })), holder('c', flat({ census: OFFICE }))];
    expect(billed(plan([MOSQUE], two))).toEqual(['a', 'b']);
  });

  it('names no unit a type it does not hold, even with no types read: an unknown id matches only a unit that carries it', () => {
    const none = planCharges({
      notice: { amount: RATE, basis: 'PER_UNIT', targetCategories: [MOSQUE] },
      holders: [holder('mosque', flat({ census: MOSQUE })), holder('untyped', flat({ census_unit: false }))],
    });
    expect(billed(none)).toEqual(['mosque']);
  });
});

describe('a FLAT notice aimed at a unit type', () => {
  it('charges a holder once if they bear a unit of exactly that type, and nobody else', () => {
    const result = plan(
      [MOSQUE],
      [holder('mosque', flat({ census: MOSQUE }), flat({ census: MOSQUE })), holder('office', flat({ census: OFFICE }))],
      { basis: 'FLAT', amount: 50_000 },
    );
    expect(result.charges.map((charge) => [charge.liableCitizenId, charge.amount])).toEqual([['mosque', 50_000]]);
  });
});

describe('a house, whose census flat is the record that wins (audit finding 9)', () => {
  const house = (over: Partial<BillablePropertyEntry>): BillablePropertyEntry => ({
    id: id('C'),
    propertyType: 'HOUSE',
    propertyNumber: '12',
    occupancyType: 'OWNER',
    unitType: 'INDEPENDENT_HOUSE',
    unitArea: 120,
    units: [],
    soleUnitId: id('U'),
    soleUnitCode: '0001',
    ...over,
  });

  it('reads its census flat’s area before its card’s', () => {
    expect(billableUnits(house({ soleUnitArea: 200 }))[0]).toMatchObject({ unitArea: 200 });
    expect(billableUnits(house({}))[0]).toMatchObject({ unitArea: 120 });
    // A census flat with no area leaves the card's: a record is a field-by-field answer, never a gap.
    expect(billableUnits(house({ soleUnitArea: null }))[0]).toMatchObject({ unitArea: 120 });
  });

  it('prices a house by its census area under PER_AREA, the card’s being older', () => {
    const result = plan(undefined, [holder('owner', house({ soleUnitArea: 200 }))], { basis: 'PER_AREA', amount: 1_000 });
    expect(result.charges[0]!.amount).toBe(200_000);
  });

  it('reads its census flat’s type, and its id, before the card’s', () => {
    const unit = billableUnits(house({ soleUnitType: 'APARTMENT', soleUnitTypeId: OFFICE, unitTypeId: MOSQUE }))[0]!;
    expect(unit).toMatchObject({ unitType: 'APARTMENT', unitTypeId: OFFICE });
    expect(billableUnits(house({ unitTypeId: MOSQUE }))[0]).toMatchObject({ unitType: 'INDEPENDENT_HOUSE', unitTypeId: MOSQUE });
  });

  it('weighs a house on two storeys as two roofs under PER_UNIT (D28), and the census type decides which type it is', () => {
    // A house is one roof per storey whatever the flat factor says: the factor is for a duplex flat.
    const duplex = house({ levels: 2, soleUnitType: 'INDEPENDENT_HOUSE', soleUnitTypeId: MOSQUE });
    expect(plan(undefined, [holder('owner', duplex)], { levelFactors: { 2: 1.8 } }).charges.map((charge) => charge.amount)).toEqual([200_000]);
    // Typed by its census flat, not the card: a notice on that type reaches it, and one on another type does not.
    expect(billed(plan([MOSQUE], [holder('owner', duplex)]))).toEqual(['owner']);
    expect(billed(plan([OFFICE], [holder('owner', duplex)]))).toEqual([]);
  });
});
