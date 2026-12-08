import type { BillablePropertyEntry } from '../../../domain/entities/billable-unit';
import { billsFromCharges } from './charge-bills';
import { planCharges, type ChargeHolder, type ChargePlanNotice } from './charge-plan';
import { leftOutPage, payerCharges, payersMatching, payersPage, roleKindOf, summariseBreakdowns, summariseLeftOut, summarisePeople } from './preview-summary';

/**
 * BF-33's figures, read from the plan the issue writes: who a notice reaches and what becomes of them, the money
 * grouped four ways, a page of payers and one payer's charges. Every total below is checked against the bills the
 * same plan makes, so the preview cannot say one thing and the issue write another.
 */

const RATE = 100_000;

interface Options {
  unit?: string;
  role?: string;
  status?: string | null;
  unitType?: string;
  area?: number | null;
  share?: { mode: string; numerator: number; denominator: number };
  exempt?: boolean;
  propertyNumber?: string;
}

let next = 0;
const id = (prefix: string) => `${prefix}-${++next}`;

/** A مبنى card with one line on a census unit. */
function card(options: Options = {}): BillablePropertyEntry {
  const unitId = options.unit ?? id('U');
  const unitType = options.unitType ?? 'APARTMENT';
  const area = options.area === undefined ? 100 : options.area;
  return {
    id: id('C'),
    propertyType: 'BUILDING',
    propertyNumber: options.propertyNumber ?? '45',
    occupancyType: options.role ?? 'OWNER',
    unitType: null,
    unitArea: null,
    units: [
      {
        id: id('L'),
        unitType,
        unitArea: area,
        unitStatus: options.status ?? null,
        unit: {
          id: unitId,
          unitType,
          unitArea: area,
          unitStatus: options.status ?? null,
          unitCode: `0${unitId}`,
          ...(options.share ? { ownerShare: options.share } : {}),
          ...(options.exempt ? { exempt: true } : {}),
        },
      },
    ],
  };
}

const holder = (citizenId: string, ...entries: BillablePropertyEntry[]): ChargeHolder => ({ citizenId, entries });
const notice = (over: Partial<ChargePlanNotice> = {}): ChargePlanNotice => ({ amount: RATE, basis: 'PER_UNIT', ...over });

function read(holders: ChargeHolder[], over: Partial<ChargePlanNotice> = {}) {
  const input = notice(over);
  const plan = planCharges({ notice: input, holders });
  const bills = billsFromCharges(plan, input);
  return { plan, bills, reached: holders.map((one) => one.citizenId) };
}

describe('the preview’s breakdown by who pays', () => {
  it('tells an owner, a tenant and a free occupant apart, each unit once', () => {
    const { bills } = read([
      holder('ann', card()),
      holder('bob', card({ role: 'TENANT' })),
      holder('cara', card({ role: 'FREE_OCCUPANT' })),
    ]);
    const byRole = summariseBreakdowns(bills).byRole;
    expect(byRole.map((row) => row.key).sort()).toEqual(['freeOccupant', 'owner', 'tenant']);
    expect(byRole.every((row) => row.units === 1 && row.amount === RATE)).toBe(true);
  });

  it('puts the owner of an empty unit in a group of their own', () => {
    const { bills, plan } = read([holder('ann', card({ status: 'VACANT' }), card())], { bearer: 'OWNER' });
    const byRole = summariseBreakdowns(bills).byRole;
    expect(byRole).toEqual(
      expect.arrayContaining([
        { key: 'ownerOfEmpty', units: 1, amount: RATE },
        { key: 'owner', units: 1, amount: RATE },
      ]),
    );
    expect(plan.charges.map((charge) => roleKindOf(charge)).sort()).toEqual(['owner', 'ownerOfEmpty']);
  });
});

describe('the preview’s breakdowns add up to the bills', () => {
  const holders = [
    holder('ann', card({ unitType: 'APARTMENT' }), card({ unitType: 'OFFICE', status: 'RENTED', role: 'OWNER' })),
    holder('bob', card({ unitType: 'SHOP', role: 'TENANT' })),
  ];

  it('sums the same money four ways, whatever the key', () => {
    const { bills } = read(holders, { bearer: 'OWNER' });
    const total = bills.reduce((sum, bill) => sum + bill.amount, 0);
    const breakdowns = summariseBreakdowns(bills);
    for (const rows of Object.values(breakdowns)) {
      expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(total);
    }
    // Bob is a tenant and the owner bears it: only Ann's two units are charged, one of each type.
    expect(total).toBe(2 * RATE);
    expect(breakdowns.byUnitType.map((row) => row.key).sort()).toEqual(['APARTMENT', 'OFFICE']);
    expect(breakdowns.byPropertyKind).toEqual([{ key: 'BUILDING', units: 2, amount: total }]);
  });

  it('counts a co-owned unit once, and its parts add up to its amount', () => {
    const half = { mode: 'SHARES', numerator: 1, denominator: 2 };
    const { bills } = read([holder('ann', card({ unit: 'U-shared', share: half })), holder('bob', card({ unit: 'U-shared', share: half }))]);
    const byType = summariseBreakdowns(bills).byUnitType;
    expect(byType).toEqual([{ key: 'APARTMENT', units: 1, amount: RATE }]);
  });

  it('is empty under FLAT, whose charge is a person’s and has no unit', () => {
    const { bills } = read([holder('ann', card())], { basis: 'FLAT', amount: 50_000 });
    expect(summariseBreakdowns(bills)).toEqual({ byRole: [], byUnitType: [], byPropertyKind: [], byState: [], byZone: [] });
  });
});

describe('the people a notice reaches', () => {
  it('counts who is reached, who is billed and who is not, with the reason', () => {
    const half = { mode: 'SHARES', numerator: 1, denominator: 2 };
    const holders = [
      holder('ann', card()),
      holder('exempt', card({ exempt: true })),
      holder('nothing'),
      holder('noarea', card({ area: null })),
      holder('co1', card({ unit: 'U-co', share: half })),
      holder('co2', card({ unit: 'U-co', share: half })),
    ];
    const { plan, bills, reached } = read(holders, { basis: 'PER_AREA', amount: 1_000 });
    const people = summarisePeople(reached, bills, plan);
    expect(people).toMatchObject({ reached: 6, charged: 3, notBilled: 3, onlyAsCoOwner: 2 });
    expect(Object.fromEntries(people.notBilledByReason.map((row) => [row.reason, row.count]))).toEqual({
      EXEMPT: 1,
      NOTHING_HELD: 1,
      UNASSESSABLE: 1,
    });
  });

  it('says a unit already charged in the period is why, not that nothing was held', () => {
    const held = card({ unit: 'U-taken' });
    const input = notice();
    const plan = planCharges({ notice: input, holders: [holder('ann', held)], alreadyCharged: new Set(['unit:U-taken']) });
    const bills = billsFromCharges(plan, input);
    expect(summarisePeople(['ann'], bills, plan).notBilledByReason).toEqual([{ reason: 'ALREADY_CHARGED', count: 1 }]);
  });
});

describe('the list of payers', () => {
  const holders = [
    holder('c1', card({ unitType: 'APARTMENT' })),
    holder('c2', card({ unitType: 'APARTMENT' }), card({ unitType: 'SHOP' })),
    holder('c3', card({ role: 'TENANT' })),
  ];
  const names = new Map([
    ['c1', 'أحمد نور'],
    ['c2', 'إبراهيم سعد'],
    ['c3', 'Rima Haddad'],
  ]);
  const { bills } = read(holders);

  it('lists the largest bill first and pages without losing anyone', () => {
    const first = payersPage(bills, names, { limit: 2, offset: 0 });
    const second = payersPage(bills, names, { limit: 2, offset: 2 });
    expect(first.total).toBe(3);
    expect(first.items.map((row) => row.citizenId)).toEqual(['c2', expect.any(String)]);
    expect([...first.items, ...second.items].map((row) => row.citizenId).sort()).toEqual(['c1', 'c2', 'c3']);
    expect(first.items[0]).toMatchObject({ units: 2, amount: 2 * RATE, roles: ['owner'] });
  });

  it('searches the name with the Arabic spellings folded together, and counts the matches, not the page', () => {
    expect(payersPage(bills, names, { search: 'ابراهيم', limit: 10, offset: 0 }).items.map((row) => row.citizenId)).toEqual(['c2']);
    expect(payersPage(bills, names, { search: 'احمد', limit: 10, offset: 0 }).total).toBe(1);
    expect(payersPage(bills, names, { search: 'rima', limit: 1, offset: 0 })).toMatchObject({ total: 1 });
    expect(payersPage(bills, names, { search: 'nobody', limit: 10, offset: 0 })).toEqual({ items: [], total: 0 });
  });

  it('exports the same rows in the same order as the pages, whole, and with the same search (BF-33a)', () => {
    const pages = [0, 1, 2].flatMap((offset) => payersPage(bills, names, { limit: 1, offset }).items);
    expect(payersMatching(bills, names)).toEqual(pages);
    expect(payersMatching(bills, names, 'ابراهيم').map((row) => row.citizenId)).toEqual(['c2']);
    expect(payersMatching(bills, names, 'nobody')).toEqual([]);
  });

  it('names no رقم مرجعي and nothing but what a row needs', () => {
    expect(Object.keys(payersPage(bills, names, { limit: 1, offset: 0 }).items[0]!).sort()).toEqual(['amount', 'citizenId', 'name', 'roles', 'units']);
  });
});

describe('one payer’s charges', () => {
  it('lists each unit with its type, area, part, amount and why', () => {
    const { bills } = read([holder('ann', card({ unit: 'U-1', propertyNumber: '45' }), card({ unit: 'U-2', status: 'VACANT' }))], {
      bearer: 'OWNER',
      basis: 'PER_AREA',
      amount: 1_000,
    });
    const rows = payerCharges(bills, 'ann');
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ unitCode: '0U-1', propertyNumber: '45', unitType: 'APARTMENT', area: 100, amount: 100_000, role: 'owner', part: { numerator: 1, denominator: 1 } }),
        expect.objectContaining({ unitCode: '0U-2', role: 'ownerOfEmpty', state: 'VACANT' }),
      ]),
    );
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(bills[0]!.amount);
  });

  it('is empty for a person the notice would not bill', () => {
    const { bills } = read([holder('ann', card())]);
    expect(payerCharges(bills, 'nobody')).toEqual([]);
  });
});

describe('the breakdown by zone', () => {
  const zones = new Map([
    ['45', { code: 'SEC-A', name: 'القطاع أ' }],
    ['46', { code: 'SEC-B', name: 'القطاع ب' }],
  ]);

  it('groups the charges by the zone their رقم العقار belongs to, named, and a parcel in no zone under the null key', () => {
    const { bills } = read([
      holder('ann', card({ propertyNumber: '45' }), card({ propertyNumber: '45' })),
      holder('bob', card({ propertyNumber: '46' })),
      holder('cara', card({ propertyNumber: '99' })),
    ]);
    const byZone = summariseBreakdowns(bills, zones).byZone;
    expect(byZone).toEqual(
      expect.arrayContaining([
        { key: 'SEC-A', label: 'القطاع أ', units: 2, amount: 2 * RATE },
        { key: 'SEC-B', label: 'القطاع ب', units: 1, amount: RATE },
        { key: null, units: 1, amount: RATE },
      ]),
    );
    expect(byZone.reduce((sum, row) => sum + row.amount, 0)).toBe(bills.reduce((sum, bill) => sum + bill.amount, 0));
  });

  it('is all one null group when the municipality has drawn no zones', () => {
    const { bills } = read([holder('ann', card({ propertyNumber: '45' }))]);
    expect(summariseBreakdowns(bills).byZone).toEqual([{ key: null, units: 1, amount: RATE }]);
  });
});

describe('the units left out, by reason', () => {
  const half = { mode: 'SHARES', numerator: 1, denominator: 2 };
  const holders = [
    holder('ann', card({ unit: 'U-ok', propertyNumber: '45' })),
    holder('exempt', card({ unit: 'U-ex', propertyNumber: '46', exempt: true })),
    holder('tenant', card({ unit: 'U-ok', role: 'TENANT', propertyNumber: '45' })),
    holder('co1', card({ unit: 'U-co', share: half, propertyNumber: '47' })),
    holder('co2', card({ unit: 'U-co', share: half, propertyNumber: '47' })),
    holder('vac', card({ unit: 'U-vac', status: 'VACANT', propertyNumber: '48' })),
  ];
  const { plan } = read(holders);

  it('counts each unit once under a reason, in the contract’s order, and lists what the counts say', () => {
    const counts = summariseLeftOut(plan);
    expect(Object.fromEntries(counts.map((row) => [row.reason, row.units]))).toEqual({ EXEMPT: 1, OUT_OF_SCOPE: 1, CONFLICT: 1 });
    for (const { reason, units } of counts) {
      expect(leftOutPage(plan, { reason, limit: 100, offset: 0 }).total).toBe(units);
    }
  });

  it('names the unit, its parcel, type, area and state, and how many people hold it', () => {
    const page = leftOutPage(plan, { reason: 'EXEMPT', limit: 10, offset: 0 });
    expect(page.items).toEqual([
      { unitCode: '0U-ex', propertyNumber: '46', unitType: 'APARTMENT', propertyType: 'BUILDING', area: 100, state: 'OWNER_OCCUPIED', holders: 1 },
    ]);
  });

  it('lists a unit two people claim as in conflict, once, with both its holders counted', () => {
    // Ann owns U-ok and lives in it; the tenant's card says it is rented to them: under an occupant-pays notice both
    // would pay the whole unit, so it is held, never charged twice.
    const conflict = leftOutPage(plan, { reason: 'CONFLICT', limit: 10, offset: 0 });
    expect(conflict.items).toMatchObject([{ unitCode: '0U-ok', holders: 2 }]);
  });

  it('puts a unit under two headings once in each: charged to its owner, and not borne by the tenant’s card', () => {
    const owned = read([holder('ann', card({ unit: 'U-ok', propertyNumber: '45' })), holder('tenant', card({ unit: 'U-ok', role: 'TENANT', propertyNumber: '45' }))], { bearer: 'OWNER' });
    expect(owned.plan.charges.map((charge) => charge.unitId)).toEqual(['U-ok']);
    expect(leftOutPage(owned.plan, { reason: 'NOT_BORNE', limit: 10, offset: 0 }).items.map((row) => row.unitCode)).toEqual(['0U-ok']);
    expect(summariseLeftOut(owned.plan)).toEqual([{ reason: 'NOT_BORNE', units: 1 }]);
  });

  it('searches by unit code or parcel, pages, and sorts by parcel then unit', () => {
    const many = read(Array.from({ length: 5 }, (_, index) => holder(`h${index}`, card({ unit: `U${index}`, propertyNumber: String(10 - index), exempt: true }))));
    const all = leftOutPage(many.plan, { reason: 'EXEMPT', limit: 100, offset: 0 });
    expect(all.items.map((row) => row.propertyNumber)).toEqual(['6', '7', '8', '9', '10']);
    expect(leftOutPage(many.plan, { reason: 'EXEMPT', limit: 2, offset: 2 })).toMatchObject({ total: 5, items: [{ propertyNumber: '8' }, { propertyNumber: '9' }] });
    expect(leftOutPage(many.plan, { reason: 'EXEMPT', search: '0U3', limit: 10, offset: 0 }).items).toHaveLength(1);
    expect(leftOutPage(many.plan, { reason: 'EXEMPT', search: '10', limit: 10, offset: 0 }).items).toHaveLength(1);
  });

  it('names no person: a row carries a count of holders, never an id or a name', () => {
    const row = leftOutPage(plan, { reason: 'EXEMPT', limit: 1, offset: 0 }).items[0]!;
    expect(Object.keys(row).sort()).toEqual(['area', 'holders', 'propertyNumber', 'propertyType', 'state', 'unitCode', 'unitType']);
  });
});
