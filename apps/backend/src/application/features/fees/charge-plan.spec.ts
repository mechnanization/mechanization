import type { FeeBasis, FeeBearer, FeeMatrixBracket } from '@mechanization/shared-schemas';
import type { BillablePropertyEntry } from '../../../domain/entities/billable-unit';
import { planCharges, type ChargeHolder, type ChargePlanNotice, type PlannedCharge } from './charge-plan';
import { assessCitizen } from './fees.service';

/**
 * BF-11's planner (docs/billing-charges-plan.md §3–§4): each rule on its own,
 * the totals `assessCitizen` gives wherever its rule is kept, and — over random
 * households — that a unit's parts add up to its whole and no unit is charged
 * twice.
 */

const RATE = 100_000;

interface FlatOptions {
  card?: string;
  line?: string;
  unit?: string | null;
  role?: string;
  unitType?: string;
  area?: number | null;
  status?: string | null;
  share?: { mode: string; numerator: number; denominator: number };
  undecidable?: boolean;
  levels?: number;
  exempt?: boolean;
  uninhabitable?: boolean;
  underReview?: boolean;
}

let next = 0;
const id = (prefix: string) => `${prefix}-${++next}`;

/** A مبنى card with one line, linked to its census unit when `unit` is given. */
function flatCard(options: FlatOptions = {}): BillablePropertyEntry {
  const unitId = options.unit === undefined ? id('U') : options.unit;
  return {
    id: options.card ?? id('C'),
    propertyType: 'BUILDING',
    propertyNumber: '45',
    occupancyType: options.role ?? 'OWNER',
    unitType: null,
    unitArea: null,
    units: [
      {
        id: options.line ?? id('L'),
        unitType: options.unitType ?? 'APARTMENT',
        unitArea: options.area === undefined ? 100 : options.area,
        unitStatus: options.status ?? null,
        unit: unitId
          ? {
              id: unitId,
              unitType: options.unitType ?? 'APARTMENT',
              unitArea: options.area === undefined ? 100 : options.area,
              unitStatus: options.status ?? null,
              unitCode: `0${unitId}`,
              ...(options.share ? { ownerShare: options.share } : {}),
              ...(options.undecidable ? { ownerShareUndecidable: true } : {}),
              ...(options.levels ? { levels: options.levels } : {}),
              ...(options.exempt ? { exempt: true } : {}),
              ...(options.uninhabitable ? { uninhabitable: true } : {}),
              ...(options.underReview ? { underReview: true } : {}),
            }
          : null,
      },
    ],
  };
}

/** A card with no lines: a house, land or a tent, priced from the card (S6), or its census unit when it has one. */
function bareCard(propertyType: string, options: { unitType?: string; area?: number | null; unit?: string; levels?: number } = {}) {
  return {
    id: id('C'),
    propertyType,
    propertyNumber: '12',
    occupancyType: 'OWNER',
    unitType: options.unitType ?? null,
    unitArea: options.area === undefined ? 400 : options.area,
    soleUnitId: options.unit ?? null,
    ...(options.levels ? { levels: options.levels } : {}),
    units: [],
  } satisfies BillablePropertyEntry;
}

const holder = (citizenId: string, ...entries: BillablePropertyEntry[]): ChargeHolder => ({ citizenId, entries });
const notice = (basis: FeeBasis, over: Partial<ChargePlanNotice> = {}): ChargePlanNotice => ({
  amount: basis === 'PER_AREA' ? 1_000 : basis === 'TIERED_AREA' ? 0 : RATE,
  basis,
  ...over,
});
const amounts = (charges: readonly PlannedCharge[]) =>
  Object.fromEntries(charges.map((charge) => [charge.liableCitizenId, charge.amount]));

const BRACKETS: FeeMatrixBracket[] = [
  { code: 'A', labelAr: 'الفئة أ', unitTypes: ['APARTMENT'], levels: 1, minArea: 0, maxArea: 120, amount: 1_000_000 },
  { code: 'B', labelAr: 'الفئة ب', unitTypes: ['APARTMENT'], levels: 1, minArea: 120, maxArea: null, amount: 1_500_000 },
  { code: 'D', labelAr: 'دوبلكس', unitTypes: ['APARTMENT'], levels: 2, minArea: 0, maxArea: null, amount: 2_500_000 },
];

describe('planCharges — one owner, one flat', () => {
  it.each<[FeeBasis, number]>([
    ['PER_UNIT', 100_000],
    ['PER_AREA', 100_000],
    ['TIERED_AREA', 1_000_000],
    ['FLAT', 100_000],
  ])('%s charges the flat once, to its owner', (basis, expected) => {
    const plan = planCharges({ notice: notice(basis, { matrixBrackets: BRACKETS }), holders: [holder('A', flatCard({ unit: 'U1' }))] });
    expect(plan.charges).toHaveLength(1);
    expect(plan.charges[0]).toMatchObject({
      liableCitizenId: 'A',
      amount: expected,
      part: { numerator: 1, denominator: 1 },
      unitKey: basis === 'FLAT' ? null : 'unit:U1',
    });
  });
});

describe('planCharges — an owner and a tenant on one flat', () => {
  const owner = holder('OWN', flatCard({ unit: 'U1', status: 'RENTED' }));
  const tenant = holder('TEN', flatCard({ unit: 'U1', role: 'TENANT', status: 'RENTED' }));

  it.each<[FeeBearer, string]>([
    ['OCCUPANT', 'TEN'],
    ['OWNER', 'OWN'],
  ])('under %s, only %s is charged', (bearer, payer) => {
    const plan = planCharges({ notice: notice('PER_UNIT', { bearer }), holders: [owner, tenant] });
    expect(plan.charges.map((charge) => charge.liableCitizenId)).toEqual([payer]);
    expect(plan.counts.notBorne).toBe(0);
  });
});

describe('planCharges — co-owners pay parts under every basis (D16), summing to the whole', () => {
  const owners = (shares: Array<[string, number, number]>, mode: string, over: FlatOptions = {}) =>
    shares.map(([citizen, numerator, denominator]) =>
      holder(citizen, flatCard({ unit: 'U1', share: { mode, numerator, denominator }, ...over })),
    );

  it('three equal owners of a 100,000 flat pay 33,334 / 33,333 / 33,333 (finding 14)', () => {
    const plan = planCharges({ notice: notice('PER_UNIT'), holders: owners([['A', 1, 3], ['B', 1, 3], ['C', 1, 3]], 'EQUAL') });
    expect(amounts(plan.charges)).toEqual({ A: 33_334, B: 33_333, C: 33_333 });
  });

  it.each<[FeeBasis, number]>([
    ['PER_UNIT', 100_000],
    ['PER_AREA', 100_000],
    ['TIERED_AREA', 1_000_000],
  ])('أسهم 1200/800/400 under %s add up to the whole', (basis, whole) => {
    const plan = planCharges({
      notice: notice(basis, { matrixBrackets: BRACKETS }),
      holders: owners([['A', 1200, 2400], ['B', 800, 2400], ['C', 400, 2400]], 'BY_SHARES'),
    });
    expect(plan.charges.reduce((sum, charge) => sum + charge.amount, 0)).toBe(whole);
    expect(plan.charges.every((charge) => charge.unitAmount === whole)).toBe(true);
    expect(plan.charges.find((charge) => charge.liableCitizenId === 'A')!.amount).toBe(whole / 2);
  });

  it('a responsible owner pays the whole and the others nothing, counted', () => {
    const plan = planCharges({
      notice: notice('TIERED_AREA', { matrixBrackets: BRACKETS }),
      holders: owners([['A', 1, 1], ['B', 0, 1], ['C', 0, 1]], 'RESPONSIBLE_OWNER'),
    });
    expect(amounts(plan.charges)).toEqual({ A: 1_000_000 });
    expect(plan.counts.coOwnerPaid).toBe(1);
  });

  it('refuses a co-owner whose أسهم are missing, and charges the others their own parts only', () => {
    const plan = planCharges({
      notice: notice('PER_UNIT'),
      holders: [
        holder('A', flatCard({ unit: 'U1', share: { mode: 'BY_SHARES', numerator: 1200, denominator: 2400 } })),
        holder('B', flatCard({ unit: 'U1', undecidable: true })),
      ],
    });
    expect(plan.refusals).toEqual([expect.objectContaining({ citizenId: 'B', code: 'SHARES_MISSING' })]);
    expect(amounts(plan.charges)).toEqual({ A: 50_000 });
  });

  it('holds a unit two people would each pay in full, rather than charge it twice (D14)', () => {
    const plan = planCharges({
      notice: notice('PER_UNIT'),
      holders: [holder('A', flatCard({ unit: 'U1' })), holder('B', flatCard({ unit: 'U1' }))],
    });
    expect(plan.charges).toEqual([]);
    expect(plan.counts.conflicting).toBe(1);
  });
});

describe('planCharges — levels, cards and periods', () => {
  it('weighs a duplex at the factor under PER_UNIT, and by its own scale under TIERED_AREA', () => {
    const duplex = holder('A', flatCard({ unit: 'U1', levels: 2 }));
    expect(planCharges({ notice: notice('PER_UNIT', { levelFactors: { '2': 1.8 } }), holders: [duplex] }).charges[0]).toMatchObject({
      amount: 180_000,
      line: expect.objectContaining({ levels: 2, levelFactor: 1.8 }),
    });
    expect(planCharges({ notice: notice('TIERED_AREA', { matrixBrackets: BRACKETS }), holders: [duplex] }).charges[0]!.amount).toBe(
      2_500_000,
    );
    expect(planCharges({ notice: notice('PER_UNIT'), holders: [duplex] }).refusals[0]!.code).toBe('NO_LEVEL_FACTOR');
  });

  it('charges one flat on two of a person’s cards once (finding 7)', () => {
    const plan = planCharges({
      notice: notice('PER_UNIT'),
      holders: [holder('A', flatCard({ unit: 'U1' }), flatCard({ unit: 'U1' }))],
    });
    expect(plan.charges).toHaveLength(1);
  });

  it('charges nobody for a unit already charged this period, whoever holds it now (D14)', () => {
    const plan = planCharges({
      notice: notice('PER_UNIT'),
      holders: [holder('NEW', flatCard({ unit: 'U1' })), holder('B', flatCard({ unit: 'U2' }))],
      alreadyCharged: new Set(['unit:U1']),
    });
    expect(plan.charges.map((charge) => charge.unitKey)).toEqual(['unit:U2']);
    expect(plan.counts.alreadyCharged).toBe(1);
  });
});

describe('planCharges — exclusions first, each unit counted once', () => {
  it('leaves exempt, uninhabitable and under-review units uncharged and counts each once across people', () => {
    const plan = planCharges({
      notice: notice('PER_UNIT'),
      holders: [
        holder('A', flatCard({ unit: 'EX', exempt: true }), flatCard({ unit: 'UN', uninhabitable: true }), flatCard({ unit: 'RV', underReview: true })),
        holder('B', flatCard({ unit: 'EX', exempt: true, role: 'TENANT' })),
      ],
    });
    expect(plan.charges).toEqual([]);
    expect(plan.counts).toMatchObject({ exempt: 1, uninhabitable: 1, underReview: 1 });
  });

  it('holds a unit under review only under an occupancy fee', () => {
    const plan = planCharges({ notice: notice('PER_UNIT', { bearer: 'OWNER' }), holders: [holder('A', flatCard({ underReview: true }))] });
    expect(plan.charges).toHaveLength(1);
  });

  it('refuses an area of 0 under PER_AREA (BF-61), naming the unit', () => {
    const plan = planCharges({ notice: notice('PER_AREA'), holders: [holder('A', flatCard({ unit: 'U9', area: 0 }))] });
    expect(plan.refusals[0]).toMatchObject({ code: 'NO_AREA', unit: expect.objectContaining({ unitCode: '0U9' }) });
    expect(plan.charges).toEqual([]);
  });
});

describe('planCharges — houses, land, tents and unsurveyed buildings', () => {
  it('prices a house from its census unit, and keys one without by its card (S6)', () => {
    const withUnit = bareCard('HOUSE', { unitType: 'INDEPENDENT_HOUSE', unit: 'H1', levels: 2 });
    const without = bareCard('HOUSE', { unitType: 'INDEPENDENT_HOUSE' });
    const plan = planCharges({ notice: notice('PER_UNIT'), holders: [holder('A', withUnit), holder('B', without)] });
    expect(plan.charges.map((charge) => [charge.unitKey, charge.amount])).toEqual([
      ['unit:H1', 200_000],
      [`card:${without.id}`, 100_000],
    ]);
  });

  it('charges land and a tent only when the notice names them', () => {
    const land = holder('A', bareCard('LAND'), bareCard('TENT'), flatCard({ unit: 'U1' }));
    const onBuilt = planCharges({ notice: notice('PER_UNIT', { targetCategories: ['BUILDING'] }), holders: [land] });
    expect(onBuilt.charges.map((charge) => charge.unitKey)).toEqual(['unit:U1']);
    const onLand = planCharges({ notice: notice('PER_AREA', { targetCategories: ['LAND', 'TENT'] }), holders: [land] });
    expect(onLand.charges.map((charge) => charge.amount)).toEqual([400_000, 400_000]);
  });

  it('refuses a person with an unsurveyed building, unless the notice could not reach its units', () => {
    const unsurveyed: BillablePropertyEntry = { ...bareCard('BUILDING'), unitArea: null };
    const person = holder('A', unsurveyed, bareCard('LAND'));
    expect(planCharges({ notice: notice('PER_UNIT'), holders: [person] }).refusals[0]!.code).toBe('UNSURVEYED');
    expect(planCharges({ notice: notice('PER_AREA', { targetCategories: ['LAND'] }), holders: [person] }).charges).toHaveLength(1);
  });
});

describe('planCharges — FLAT is a person’s charge', () => {
  it('charges everyone once with no category, and lets off a holder whose every matching unit is exempt', () => {
    const plan = planCharges({
      notice: notice('FLAT', { amount: 50_000, targetCategories: ['SHOP'] }),
      holders: [
        holder('A', flatCard({ unitType: 'SHOP' }), flatCard({ unitType: 'SHOP' })),
        holder('B', flatCard({ unitType: 'SHOP', exempt: true })),
      ],
    });
    expect(amounts(plan.charges)).toEqual({ A: 50_000 });
    expect(plan.charges[0]!.unitKey).toBeNull();
    expect(plan.counts.exempt).toBe(1);
  });
});

describe('planCharges — the totals assessCitizen gives where its rule is kept', () => {
  const cases: Array<[string, FeeBasis, BillablePropertyEntry[]]> = [
    ['two flats and a shop', 'PER_UNIT', [flatCard(), flatCard(), flatCard({ unitType: 'SHOP' })]],
    ['two flats by area', 'PER_AREA', [flatCard({ area: 85.5 }), flatCard({ area: 140 })]],
    ['a rented flat the owner does not bear', 'PER_UNIT', [flatCard({ status: 'RENTED' }), flatCard()]],
    ['a duplex and a flat', 'PER_UNIT', [flatCard({ levels: 2 }), flatCard()]],
    ['tiered flats', 'TIERED_AREA', [flatCard({ area: 90 }), flatCard({ area: 130 })]],
    ['an exempt flat beside a charged one', 'PER_AREA', [flatCard({ exempt: true }), flatCard()]],
  ];

  it.each(cases)('%s (%s)', (_name, basis, entries) => {
    const terms = notice(basis, { matrixBrackets: BRACKETS, levelFactors: { '2': 1.8 } });
    const today = assessCitizen(entries, terms);
    const plan = planCharges({ notice: terms, holders: [holder('A', ...entries)] });
    expect(today.kind).toBe('assessed');
    expect(plan.charges.reduce((sum, charge) => sum + charge.amount, 0)).toBe(today.kind === 'assessed' ? today.amount : NaN);
  });
});

describe('planCharges — over random households', () => {
  /** A small deterministic generator, so a failure names its seed and replays. */
  const random = (seed: number) => () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed / 2 ** 31;
  };

  it.each(Array.from({ length: 200 }, (_, n) => n + 1))('seed %i: parts sum to the whole, and no unit is charged twice', (seed) => {
    const pick = random(seed);
    const units = Array.from({ length: 1 + Math.floor(pick() * 4) }, (_, n) => `R${seed}-${n}`);
    const holders: ChargeHolder[] = [];
    for (const unit of units) {
      const owners = 1 + Math.floor(pick() * 4);
      const mode = (['EQUAL', 'BY_SHARES', 'RESPONSIBLE_OWNER'] as const)[Math.floor(pick() * 3)]!;
      const shares = Array.from({ length: owners }, () => 1 + Math.floor(pick() * 2400));
      const total = shares.reduce((sum, value) => sum + value, 0);
      const rented = pick() < 0.3;
      // One census unit: every copy reads its area (`preferLinked`).
      const area = 50 + Math.floor(pick() * 150);
      for (let owner = 0; owner < owners; owner++) {
        const share =
          owners === 1
            ? undefined
            : mode === 'EQUAL'
              ? { mode, numerator: 1, denominator: owners }
              : mode === 'BY_SHARES'
                ? { mode, numerator: shares[owner]!, denominator: total }
                : { mode, numerator: owner === 0 ? 1 : 0, denominator: 1 };
        holders.push(holder(`P${owner}`, flatCard({ unit, share, area, status: rented ? 'RENTED' : null })));
      }
      if (rented) holders.push(holder(`T-${unit}`, flatCard({ unit, role: 'TENANT', status: 'RENTED', area })));
    }
    // One person may hold several units: merge their cards.
    const byPerson = new Map<string, BillablePropertyEntry[]>();
    for (const entry of holders) byPerson.set(entry.citizenId, [...(byPerson.get(entry.citizenId) ?? []), ...entry.entries]);
    const people = [...byPerson].map(([citizenId, entries]) => holder(citizenId, ...entries));

    for (const basis of ['PER_UNIT', 'TIERED_AREA'] as const) {
      for (const bearer of ['OCCUPANT', 'OWNER'] as const) {
        const plan = planCharges({ notice: notice(basis, { bearer, matrixBrackets: BRACKETS }), holders: people });
        const pairs = plan.charges.map((charge) => `${charge.unitKey}|${charge.liableCitizenId}`);
        expect(new Set(pairs).size).toBe(pairs.length);
        const byUnit = new Map<string, PlannedCharge[]>();
        for (const charge of plan.charges) byUnit.set(charge.unitKey!, [...(byUnit.get(charge.unitKey!) ?? []), charge]);
        for (const list of byUnit.values()) {
          const sum = list.reduce((total, charge) => total + charge.amount, 0);
          const parts = list.reduce((total, charge) => total + charge.part.numerator / charge.part.denominator, 0);
          expect(parts).toBeLessThanOrEqual(1 + 1e-9);
          expect(sum).toBe(Math.round(list[0]!.unitAmount * parts));
        }
      }
    }
  });
});
