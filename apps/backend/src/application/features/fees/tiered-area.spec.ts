import type { FeeBearer, FeeMatrixBracket } from '@mechanization/shared-schemas';
import type { BillablePropertyEntry, LinkedUnit } from '../../../domain/entities/billable-unit';
import { assessCitizen } from './fees.service';
import { splitSharedUnitBills, type TieredCitizen } from './tiered-area';
import { indexTypeTargets } from './unit-type-targets';

/**
 * «الرسم حسب فئة المساحة» — a TIERED_AREA notice priced, and the shared unit
 * bill (decisions D1, D5 and D7 of 2026-10-23,
 * docs/fees-system-rearchitecture-specification.md §5 and §8).
 */

const bracket = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'minArea' | 'maxArea' | 'amount'>): FeeMatrixBracket => ({
  labelAr: `الفئة ${row.code}`,
  unitTypes: ['APARTMENT'],
  levels: 1,
  ...row,
});

const TABLE: FeeMatrixBracket[] = [
  bracket({ code: 'A', minArea: 0, maxArea: 100, amount: 1_000_000 }),
  bracket({ code: 'B', minArea: 100, maxArea: 150, amount: 1_500_000 }),
  bracket({ code: 'C', minArea: 150, maxArea: null, amount: 2_000_000 }),
  bracket({ code: 'D2', levels: 2, minArea: 0, maxArea: null, amount: 2_500_000 }),
  bracket({ code: 'S', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 30_000_000 }),
];

type Flat = Partial<LinkedUnit> & { id: string };

/** One مبنى card listing census flats, filed by an owner unless told otherwise. */
const card = (flats: Flat[], occupancyType = 'OWNER', lineArea?: number | null): BillablePropertyEntry => ({
  propertyType: 'BUILDING',
  propertyNumber: '352',
  occupancyType,
  unitType: null,
  unitArea: null,
  units: flats.map((flat) => ({
    unitType: flat.unitType ?? 'APARTMENT',
    unitArea: lineArea === undefined ? flat.unitArea ?? null : lineArea,
    unitStatus: flat.unitStatus ?? null,
    unit: { unitType: 'APARTMENT', unitArea: null, unitCode: flat.id.toUpperCase(), ...flat },
  })),
});

const tiered = (entries: BillablePropertyEntry[], bearer: FeeBearer = 'OCCUPANT') =>
  assessCitizen(entries, { amount: 0, basis: 'TIERED_AREA', bearer, matrixBrackets: TABLE });

/** One citizen's assessment as the run holds it. */
function citizen(citizenId: string, entries: BillablePropertyEntry[], bearer: FeeBearer = 'OCCUPANT'): TieredCitizen {
  const outcome = tiered(entries, bearer);
  if (outcome.kind !== 'assessed') throw new Error(`${citizenId} unassessable: ${outcome.reason}`);
  return { citizenId, amount: outcome.amount, assessment: outcome.assessment, tieredUnits: outcome.tieredUnits };
}

describe('assessCitizen under TIERED_AREA', () => {
  it('charges each unit the bracket its area falls in, an area on a boundary in the upper one (T-3)', () => {
    const outcome = tiered([card([{ id: 'u1', unitArea: 100 }, { id: 'u2', unitArea: 60 }])]);
    expect(outcome).toMatchObject({
      kind: 'assessed',
      amount: 2_500_000,
      assessment: { basis: 'TIERED_AREA', rate: 0, unitCount: 2, totalArea: 160 },
    });
    if (outcome.kind !== 'assessed') return;
    expect(outcome.assessment.lines.map((line) => [line.unitCode, line.bracketCode, line.unitArea])).toEqual([
      ['U1', 'B', 100],
      ['U2', 'A', 60],
    ]);
  });

  it('prices a duplex from the duplex brackets, with no roof factor (T-4, D1)', () => {
    const outcome = tiered([card([{ id: 'dup', unitArea: 220, levels: 2 }])]);
    expect(outcome).toMatchObject({ kind: 'assessed', amount: 2_500_000 });
    if (outcome.kind !== 'assessed') return;
    expect(outcome.assessment.lines[0]).toMatchObject({ bracketCode: 'D2', levels: 2 });
    expect(outcome.assessment.lines[0]!.levelFactor).toBeUndefined();
  });

  it('reports a triplex the table has no brackets for instead of pricing it (T-5), with the unit a screen words', () => {
    expect(tiered([card([{ id: 'tri', unitArea: 300, levels: 3 }])])).toEqual({
      kind: 'unassessable',
      reason: 'وحدة TRI على العقار 352 لا تقع في أي فئة من جدول الفئات لنوعها وعدد طوابقها (3)',
      code: 'NO_BRACKET',
      unit: { unitCode: 'TRI', propertyNumber: '352', unitType: 'APARTMENT', unitArea: 300, levels: 3 },
      tieredUnits: [],
    });
  });

  it('reports a unit with no area rather than guess its bracket', () => {
    expect(tiered([card([{ id: 'u1' }])])).toEqual({
      kind: 'unassessable',
      reason: 'وحدة U1 على العقار 352 بلا مساحة مسجّلة',
      code: 'NO_AREA',
      unit: { unitCode: 'U1', propertyNumber: '352', unitType: 'APARTMENT', unitArea: null, levels: 1 },
      tieredUnits: [],
    });
  });

  it('reports a unit with an area of 0 as unmeasured, never as the first bracket (BF-61, finding 15)', () => {
    // The table's first bracket starts at 0, so 0 used to price as «الفئة A».
    expect(tiered([card([{ id: 'u1', unitArea: 0 }])])).toMatchObject({
      kind: 'unassessable',
      code: 'NO_AREA',
      unit: { unitCode: 'U1', unitArea: 0 },
    });
    expect(tiered([card([{ id: 'u1', unitArea: -5 }])])).toMatchObject({ kind: 'unassessable', code: 'NO_AREA' });
  });

  it('reports a building whose units were never counted by its parcel, as UNSURVEYED', () => {
    const unsurveyed: BillablePropertyEntry = { ...card([]), units: [] };
    expect(tiered([unsurveyed])).toMatchObject({
      kind: 'unassessable',
      code: 'UNSURVEYED',
      unit: { unitCode: null, propertyNumber: '352', unitType: null, unitArea: null, levels: 1 },
    });
  });

  it('withholds the own bill over a unit with no area, and still prices the rest for the run (D10)', () => {
    const outcome = tiered([card([{ id: 'u1' }, { id: 'shop', unitType: 'SHOP', unitArea: 40 }])], 'OWNER');
    expect(outcome).toMatchObject({ kind: 'unassessable', reason: 'وحدة U1 على العقار 352 بلا مساحة مسجّلة' });
    if (outcome.kind !== 'unassessable') return;
    expect(outcome.tieredUnits?.map((unit) => [unit.unitId, unit.bracketCode, unit.amount])).toEqual([['shop', 'S', 30_000_000]]);
  });

  it('withholds the own bill over an unsurveyed building, and still prices the rest for the run (D10)', () => {
    const unsurveyed: BillablePropertyEntry = {
      propertyType: 'BUILDING',
      propertyNumber: '400',
      occupancyType: 'OWNER',
      unitType: null,
      unitArea: null,
      units: [],
    };
    const outcome = tiered([unsurveyed, card([{ id: 'shop', unitType: 'SHOP', unitArea: 40 }])], 'OWNER');
    expect(outcome).toMatchObject({ kind: 'unassessable', reason: 'مبنى على العقار 400 لم تُجرد وحداته بعد' });
    if (outcome.kind !== 'unassessable') return;
    expect(outcome.tieredUnits?.map((unit) => unit.unitId)).toEqual(['shop']);
  });

  it('leaves out a type the table does not name, and a plot with no unit type, and counts them (D11)', () => {
    const plot: BillablePropertyEntry = {
      propertyType: 'LAND',
      propertyNumber: '512',
      occupancyType: 'OWNER',
      unitType: null,
      unitArea: 900,
      units: [],
    };
    const outcome = tiered([card([{ id: 'u1', unitArea: 80 }, { id: 'garage', unitType: 'GARAGE', unitArea: 20 }]), plot], 'OWNER');
    expect(outcome).toMatchObject({
      kind: 'assessed',
      amount: 1_000_000,
      assessment: { unitCount: 1, outsideTableUnitCount: 2 },
    });
    if (outcome.kind !== 'assessed') return;
    expect(outcome.outsideUnits).toEqual([
      { unitId: 'garage', unitType: 'GARAGE' },
      { unitId: null, unitType: null },
    ]);
  });

  it('writes the census unit on each line, for a later run of the period to read back (D8)', () => {
    const outcome = tiered([card([{ id: 'u1', unitArea: 80 }])]);
    if (outcome.kind !== 'assessed') throw new Error('expected an assessment');
    expect(outcome.assessment.lines[0]).toMatchObject({ unitId: 'u1', unitCode: 'U1', bracketCode: 'A' });
  });

  it('relieves a vacant flat under an occupant-borne notice, and counts it (T-6)', () => {
    const outcome = tiered([card([{ id: 'u1', unitArea: 80, unitStatus: 'OWNER_OCCUPIED' }, { id: 'u2', unitArea: 80, unitStatus: 'VACANT' }])]);
    // Outside the notice's unit states (0100), not a unit someone else pays for.
    expect(outcome).toMatchObject({
      kind: 'assessed',
      amount: 1_000_000,
      assessment: { unitCount: 1, excludedUnitCount: 0, outOfScopeUnitCount: 1 },
    });
  });

  it('charges a flat whose status nobody recorded (T-7)', () => {
    expect(tiered([card([{ id: 'u1', unitArea: 80 }])])).toMatchObject({ kind: 'assessed', amount: 1_000_000 });
  });

  it('charges an exempt or an uninhabitable flat nothing, and says so (T-13)', () => {
    const outcome = tiered([
      card([
        { id: 'u1', unitArea: 80 },
        { id: 'mosque', unitArea: 400, exempt: true },
        { id: 'ruin', unitArea: 90, uninhabitable: true },
      ]),
    ]);
    expect(outcome).toMatchObject({
      kind: 'assessed',
      amount: 1_000_000,
      exemptUnitIds: ['mosque'],
      uninhabitableUnitIds: ['ruin'],
      assessment: { exemptUnitCount: 1, uninhabitableUnitCount: 1, unitCount: 1 },
    });
  });

  it('ignores the co-owner methods: the unit is priced whole and billed once by the run (D5)', () => {
    const responsibleIsAnother = { mode: 'RESPONSIBLE_OWNER', numerator: 0, denominator: 1 };
    const outcome = tiered([card([{ id: 'shop', unitType: 'SHOP', unitArea: 40, ownerShare: responsibleIsAnother }])], 'OWNER');
    expect(outcome).toMatchObject({ kind: 'assessed', amount: 30_000_000, coOwnerPaidUnitIds: [] });

    // «حسب الأسهم» with an owner's أسهم missing stops PER_UNIT; it does not stop a bracket fee.
    const undecidable = tiered([card([{ id: 'shop', unitType: 'SHOP', unitArea: 40, ownerShareUndecidable: true }])], 'OWNER');
    expect(undecidable).toMatchObject({ kind: 'assessed', amount: 30_000_000 });
  });

  it('prices a flat once when it reaches one citizen twice', () => {
    const outcome = tiered([card([{ id: 'u1', unitArea: 80 }]), card([{ id: 'u1', unitArea: 80 }])]);
    expect(outcome).toMatchObject({ kind: 'assessed', amount: 1_000_000, assessment: { unitCount: 1 } });
  });

  describe('with brackets that name the municipality’s unit types (per-type brackets)', () => {
    const MOSQUE = '11111111-1111-4111-8111-111111111111';
    const OFFICE = '33333333-3333-4333-8333-333333333333';
    const types = indexTypeTargets([
      { id: MOSQUE, baseType: 'OFFICE', isSystem: false },
      { id: OFFICE, baseType: 'OFFICE', isSystem: true },
    ]);
    const table: FeeMatrixBracket[] = [
      bracket({ code: 'O', unitTypes: ['OFFICE'], minArea: 0, maxArea: null, amount: 500_000 }),
      bracket({ code: 'M', unitTypes: [], unitTypeIds: [MOSQUE], minArea: 0, maxArea: null, amount: 50_000 }),
    ];
    const priced = (flat: Flat) =>
      assessCitizen([card([{ unitType: 'OFFICE', unitArea: 80, ...flat }])], { amount: 0, basis: 'TIERED_AREA', bearer: 'OCCUPANT', matrixBrackets: table, unitTypes: types });

    it('prices a mosque by its own bracket, though its base is «مكتب»', () => {
      expect(priced({ id: 'm1', unitTypeId: MOSQUE })).toMatchObject({ kind: 'assessed', amount: 50_000, tieredUnits: [{ bracketCode: 'M' }] });
    });

    it('prices an office, typed or not, by the base’s bracket', () => {
      expect(priced({ id: 'o1', unitTypeId: OFFICE })).toMatchObject({ kind: 'assessed', amount: 500_000 });
      expect(priced({ id: 'o2' })).toMatchObject({ kind: 'assessed', amount: 500_000 });
    });

    it('prices a mosque as an office when the run was handed no type map: the table is read as it was before per-type brackets', () => {
      const withoutTypes = assessCitizen([card([{ id: 'm1', unitType: 'OFFICE', unitArea: 80, unitTypeId: MOSQUE }])], {
        amount: 0,
        basis: 'TIERED_AREA',
        bearer: 'OCCUPANT',
        matrixBrackets: table,
      });
      expect(withoutTypes).toMatchObject({ kind: 'assessed', amount: 50_000 });
    });
  });
});

describe('splitSharedUnitBills', () => {
  it('bills a shop three brothers own once, in full, to all three (T-8)', () => {
    const shop = { id: 'shop', unitType: 'SHOP', unitArea: 40 };
    const brothers = ['c3', 'c1', 'c2'].map((id) => citizen(id, [card([shop])], 'OWNER'));

    const { own, shared, conflicts } = splitSharedUnitBills(brothers);

    expect(conflicts).toEqual([]);
    expect(shared).toHaveLength(1);
    expect(shared[0]).toMatchObject({
      unitId: 'shop',
      amount: 30_000_000,
      debtors: [
        { citizenId: 'c1', role: 'OWNER' },
        { citizenId: 'c2', role: 'OWNER' },
        { citizenId: 'c3', role: 'OWNER' },
      ],
      assessment: { basis: 'TIERED_AREA', unitCount: 1, sharedBillDebtorCount: 3, lines: [{ bracketCode: 'S' }] },
    });
    // Nothing left on their own bills: no bill for zero is raised.
    expect(own.map((entry) => [entry.citizenId, entry.amount, entry.assessment?.sharedBillUnitCount])).toEqual([
      ['c3', 0, 1],
      ['c1', 0, 1],
      ['c2', 0, 1],
    ]);
  });

  it('keeps a citizen’s own flat on their own bill and moves only the shared one', () => {
    const shop = { id: 'shop', unitType: 'SHOP', unitArea: 40 };
    const withHome = citizen('c1', [card([shop, { id: 'home', unitArea: 120 }])], 'OWNER');
    const partner = citizen('c2', [card([shop])], 'OWNER');

    const { own, shared } = splitSharedUnitBills([withHome, partner]);

    expect(shared.map((bill) => bill.unitId)).toEqual(['shop']);
    expect(own[0]).toMatchObject({
      citizenId: 'c1',
      amount: 1_500_000,
      assessment: { unitCount: 1, sharedBillUnitCount: 1, lines: [{ unitCode: 'HOME', bracketCode: 'B' }] },
    });
  });

  it('bills a flat once to its owner and its tenant when nobody recorded that it is let', () => {
    const owner = citizen('owner', [card([{ id: 'u1', unitArea: 80 }])]);
    const tenant = citizen('tenant', [card([{ id: 'u1', unitArea: 80 }], 'TENANT')]);
    const { shared } = splitSharedUnitBills([owner, tenant]);
    expect(shared[0]?.debtors).toEqual([
      { citizenId: 'owner', role: 'OWNER' },
      { citizenId: 'tenant', role: 'TENANT' },
    ]);
  });

  it('leaves a let flat to its tenant alone: the bearer rule already took it off the owner', () => {
    const owner = citizen('owner', [card([{ id: 'u1', unitArea: 80, unitStatus: 'RENTED' }])]);
    const tenant = citizen('tenant', [card([{ id: 'u1', unitArea: 80, unitStatus: 'RENTED' }], 'TENANT')]);
    const { own, shared } = splitSharedUnitBills([owner, tenant]);
    expect(shared).toEqual([]);
    expect(own.map((entry) => [entry.citizenId, entry.amount])).toEqual([
      ['owner', 0],
      ['tenant', 1_000_000],
    ]);
  });

  it('leaves a card-only unit on each holder’s bill: with no census id it cannot be matched', () => {
    const house = (): BillablePropertyEntry => ({
      propertyType: 'HOUSE',
      propertyNumber: '17',
      occupancyType: 'OWNER',
      unitType: 'APARTMENT',
      unitArea: 90,
      units: [],
    });
    const { own, shared } = splitSharedUnitBills([citizen('c1', [house()]), citizen('c2', [house()])]);
    expect(shared).toEqual([]);
    expect(own.map((entry) => entry.amount)).toEqual([1_000_000, 1_000_000]);
  });

  it('reports a flat whose holders’ records put it in different brackets, and bills it to nobody', () => {
    // The census unit has no area; each card measured its own.
    const first = citizen('c1', [card([{ id: 'u1' }], 'OWNER', 90)], 'OWNER');
    const second = citizen('c2', [card([{ id: 'u1' }], 'OWNER', 120)], 'OWNER');

    const { own, shared, conflicts } = splitSharedUnitBills([first, second]);

    expect(shared).toEqual([]);
    expect(conflicts).toEqual([
      { unitId: 'u1', unitCode: 'U1', propertyNumber: '352', citizenIds: ['c1', 'c2'], bracketCodes: ['A', 'B'] },
    ]);
    // Off both bills, and each bill says so rather than reading as a smaller holding.
    expect(own.map((entry) => [entry.amount, entry.assessment?.sharedBillUnitCount, entry.assessment?.sharedConflictUnitCount])).toEqual([
      [0, undefined, 1],
      [0, undefined, 1],
    ]);
  });

  it('changes nothing when no unit is charged to more than one citizen', () => {
    const run = [citizen('c1', [card([{ id: 'u1', unitArea: 80 }])]), citizen('c2', [card([{ id: 'u2', unitArea: 120 }])])];
    const { own, shared } = splitSharedUnitBills(run);
    expect(shared).toEqual([]);
    expect(own).toEqual(run);
  });

  /** A citizen whose own bill is withheld, as `assessTargets` hands them to the run. */
  function withheld(citizenId: string, entries: BillablePropertyEntry[], bearer: FeeBearer = 'OCCUPANT'): TieredCitizen {
    const outcome = tiered(entries, bearer);
    if (outcome.kind !== 'unassessable') throw new Error(`${citizenId} was assessable`);
    return { citizenId, amount: 0, assessment: null, tieredUnits: outcome.tieredUnits ?? [] };
  }

  it('keeps a brother whose own bill is withheld a debtor on the shop he shares (D10)', () => {
    const shop = { id: 'shop', unitType: 'SHOP', unitArea: 40 };
    const brothers = ['c1', 'c2'].map((id) => citizen(id, [card([shop])], 'OWNER'));
    // The youngest also owns a flat nobody measured: no bill of his own.
    const youngest = withheld('c3', [card([shop, { id: 'unmeasured' }])], 'OWNER');

    const { own, shared } = splitSharedUnitBills(brothers, { withheld: [youngest] });

    expect(shared).toHaveLength(1);
    expect(shared[0]?.debtors.map((debtor) => debtor.citizenId)).toEqual(['c1', 'c2', 'c3']);
    expect(shared[0]?.assessment.sharedBillDebtorCount).toBe(3);
    expect(own.map((entry) => entry.citizenId)).toEqual(['c1', 'c2']);
  });

  it('bills a shop two co-owners hold as shared even when one of them is withheld, not to the other alone (D10)', () => {
    const shop = { id: 'shop', unitType: 'SHOP', unitArea: 40 };
    const ali = citizen('ali', [card([shop])], 'OWNER');
    const hassan = withheld('hassan', [card([shop, { id: 'unmeasured' }])], 'OWNER');

    const { own, shared } = splitSharedUnitBills([ali], { withheld: [hassan] });

    expect(shared.map((bill) => bill.debtors.map((debtor) => debtor.citizenId))).toEqual([['ali', 'hassan']]);
    expect(own).toMatchObject([{ citizenId: 'ali', amount: 0, assessment: { sharedBillUnitCount: 1 } }]);
  });

  it('bills nobody for a unit only a withheld citizen holds: that waits for the record (D10)', () => {
    const lone = withheld('c1', [card([{ id: 'u1', unitArea: 80 }, { id: 'unmeasured' }])]);
    const { own, shared } = splitSharedUnitBills([], { withheld: [lone] });
    expect(own).toEqual([]);
    expect(shared).toEqual([]);
  });

  it('bills a unit already billed in the period to nobody again, and says so on the bill (D8)', () => {
    // On the 1st: Ali alone owned the flat and his own bill charged it. On the 10th Hassan was
    // recorded as a co-owner; he also holds a shop of his own.
    const flat = { id: 'flat', unitArea: 120 };
    const ali = citizen('ali', [card([flat])], 'OWNER');
    const hassan = citizen('hassan', [card([flat, { id: 'shop', unitType: 'SHOP', unitArea: 40 }])], 'OWNER');

    const { own, shared } = splitSharedUnitBills([ali, hassan], { alreadyBilled: new Set(['flat']) });

    // No second bill for the flat this period: not shared, not on Hassan's own.
    expect(shared).toEqual([]);
    expect(own.map((entry) => [entry.citizenId, entry.amount, entry.assessment?.billedElsewhereUnitCount])).toEqual([
      ['ali', 0, 1],
      ['hassan', 30_000_000, 1],
    ]);
    expect(own[1]?.assessment?.lines.map((line) => line.unitId)).toEqual(['shop']);
  });

  it('leaves a shared unit already billed in the period alone too, cancelled bills included (D8)', () => {
    const shop = { id: 'shop', unitType: 'SHOP', unitArea: 40 };
    const brothers = ['c1', 'c2'].map((id) => citizen(id, [card([shop])], 'OWNER'));
    const { own, shared } = splitSharedUnitBills(brothers, { alreadyBilled: new Set(['shop']) });
    expect(shared).toEqual([]);
    expect(own.every((entry) => entry.amount === 0)).toBe(true);
  });
});
