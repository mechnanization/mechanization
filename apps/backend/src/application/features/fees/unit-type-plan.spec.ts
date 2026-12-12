import type { FeeBasis, FeeMatrixBracket } from '@mechanization/shared-schemas';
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

describe('a TIERED_AREA notice whose brackets name the municipality’s unit types (per-type brackets)', () => {
  const bracket = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'amount'>): FeeMatrixBracket => ({
    labelAr: `الفئة ${row.code}`,
    unitTypes: [],
    levels: 1,
    minArea: 0,
    maxArea: null,
    ...row,
  });
  /** «مكتب» priced by the base; «مسجد» priced on its own; «محل» not in the table at all. */
  const TABLE: FeeMatrixBracket[] = [
    bracket({ code: 'O', unitTypes: ['OFFICE'], amount: 500_000 }),
    bracket({ code: 'M', unitTypeIds: [MOSQUE], amount: 50_000 }),
  ];
  const tiered = (holders: ChargeHolder[], brackets: FeeMatrixBracket[] = TABLE) =>
    planCharges({
      notice: { amount: 0, basis: 'TIERED_AREA' as FeeBasis, matrixBrackets: brackets, unitTypes: types },
      holders,
    });
  const amounts = (result: ReturnType<typeof tiered>) =>
    Object.fromEntries(result.charges.map((charge) => [charge.liableCitizenId, charge.amount]));

  const town = [
    holder('mosque', flat({ census: MOSQUE })),
    holder('office', flat({ census: OFFICE })),
    holder('untypedOffice', flat({ census_unit: false })),
    holder('shop', flat({ base: 'SHOP', census_unit: false })),
  ];

  it('prices a mosque by its own bracket and an office by the base’s, side by side on one base', () => {
    expect(amounts(tiered(town))).toEqual({ mosque: 50_000, office: 500_000, untypedOffice: 500_000 });
  });

  it('prices a type nobody gave a bracket by its base: a school added later still follows «مكتب»', () => {
    const SCHOOL = '55555555-5555-4555-8555-555555555555';
    const withSchool = planCharges({
      notice: {
        amount: 0,
        basis: 'TIERED_AREA' as FeeBasis,
        matrixBrackets: TABLE,
        unitTypes: indexTypeTargets([
          { id: MOSQUE, baseType: 'OFFICE', isSystem: false },
          { id: OFFICE, baseType: 'OFFICE', isSystem: true },
          { id: SCHOOL, baseType: 'OFFICE', isSystem: false },
        ]),
      },
      holders: [holder('school', flat({ census: SCHOOL }))],
    });
    expect(amounts(withSchool)).toEqual({ school: 500_000 });
  });

  it('leaves a type outside the table once it has a table of its own that does not reach the unit', () => {
    // A mosque of 400 m² against a mosque table that stops at 100: it is not priced as an office, as the base would be.
    const narrow = [
      bracket({ code: 'O', unitTypes: ['OFFICE'], amount: 500_000 }),
      bracket({ code: 'M', unitTypeIds: [MOSQUE], maxArea: 100, amount: 50_000 }),
    ];
    const result = tiered([holder('mosque', flat({ census: MOSQUE, area: 400 }))], narrow);
    expect(result.charges).toEqual([]);
  });

  it('reads a card-only shop as the system type «محل» and a card-only line’s own type as its type', () => {
    const SHOP_TABLE = [bracket({ code: 'S', unitTypeIds: [SHOP], amount: 70_000 }), ...TABLE];
    expect(amounts(tiered([holder('cardShop', flat({ base: 'SHOP', census_unit: false }))], SHOP_TABLE))).toEqual({ cardShop: 70_000 });
    expect(amounts(tiered([holder('cardMosque', flat({ line: MOSQUE, census_unit: false }))]))).toEqual({ cardMosque: 50_000 });
  });

  it('counts a unit no bracket names outside the table, by its type, and charges nothing', () => {
    const result = tiered(town);
    expect(result.outsideTableByType).toEqual([{ unitType: 'SHOP', unitTypeId: null, count: 1 }]);
    expect(result.counts.outsideTable).toBe(1);
  });

  it('lists an outside-table unit of the municipality’s own type as its own row, apart from its base', () => {
    const noMosque = [bracket({ code: 'S', unitTypes: ['SHOP'], amount: 70_000 })];
    const result = tiered(town, noMosque);
    expect(result.outsideTableByType).toEqual(
      expect.arrayContaining([
        { unitType: 'OFFICE', unitTypeId: MOSQUE, count: 1 },
        { unitType: 'OFFICE', unitTypeId: OFFICE, count: 1 },
      ]),
    );
  });

  it('compares a type id without regard to case: a bracket saved upper case still names the unit', () => {
    const upper = [bracket({ code: 'M', unitTypeIds: [MOSQUE.toUpperCase()], amount: 50_000 })];
    expect(amounts(tiered([holder('mosque', flat({ census: MOSQUE }))], upper))).toEqual({ mosque: 50_000 });
  });
});
