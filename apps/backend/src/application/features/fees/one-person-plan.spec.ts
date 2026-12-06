import type { FeeBasis } from '@mechanization/shared-schemas';
import type { BillablePropertyEntry } from '../../../domain/entities/billable-unit';
import { planCharges, unitChosen, type ChargeHolder, type ChargePlanNotice } from './charge-plan';
import { sameTarget } from './duplicate-notice';

/**
 * A notice to one named person that charges some of what he holds (BF-25): his shops, or the units picked one by one.
 * Through the charge planner, which every bill is planned by (the preview, the issue and the nightly run).
 */
const RATE = 100_000;
let next = 0;
const id = (prefix: string) => `${prefix}-${++next}`;

/** A مبنى card with one line on a census unit, `base` its type, `area` its metres. */
function flat(base: string, area = 100, over: { unitId?: string; census?: boolean } = {}): BillablePropertyEntry {
  const unitId = over.unitId ?? id('U');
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
        unitArea: area,
        unitStatus: null,
        unit:
          over.census === false
            ? null
            : { id: unitId, unitType: base, unitArea: area, unitStatus: null, unitCode: `0${unitId}` },
      },
    ],
  };
}

const person = (...entries: BillablePropertyEntry[]): ChargeHolder[] => [{ citizenId: 'he', entries }];
const plan = (holders: ChargeHolder[], over: Partial<ChargePlanNotice> = {}) =>
  planCharges({ notice: { amount: RATE, basis: 'PER_UNIT' as FeeBasis, ...over }, holders });
const total = (result: ReturnType<typeof plan>) => result.charges.reduce((sum, charge) => sum + charge.amount, 0);

describe('one person, charged for some of what he holds', () => {
  const shop1 = flat('SHOP', 40, { unitId: 'shop-1' });
  const shop2 = flat('SHOP', 60, { unitId: 'shop-2' });
  const home = flat('APARTMENT', 120, { unitId: 'home-1' });
  const holder = () => person(shop1, shop2, home);

  it('charges all he holds when the notice narrows nothing, as before', () => {
    expect(plan(holder()).charges).toHaveLength(3);
  });

  it('charges only his shops when the notice names «محل»', () => {
    const result = plan(holder(), { targetCategories: ['SHOP'] });
    expect(result.charges.map((charge) => charge.unitKey).sort()).toEqual(['unit:shop-1', 'unit:shop-2']);
  });

  it('charges the two units chosen, and no other he holds', () => {
    const result = plan(holder(), { unitIds: ['shop-2', 'home-1'] });
    expect(result.charges.map((charge) => charge.unitKey).sort()).toEqual(['unit:home-1', 'unit:shop-2']);
  });

  it('charges a unit that is among the chosen and of the kind, and none that is only one of the two', () => {
    const result = plan(holder(), { targetCategories: ['SHOP'], unitIds: ['shop-1', 'home-1'] });
    expect(result.charges.map((charge) => charge.unitKey)).toEqual(['unit:shop-1']);
  });

  it('reads the choice case-insensitively, as ids are stored lower case', () => {
    expect(plan(holder(), { unitIds: ['SHOP-1'] }).charges).toHaveLength(1);
  });

  it('charges a unit chosen by its card line, or by its card when it has neither a census unit nor a line', () => {
    const cardOnly = flat('SHOP', 30, { census: false });
    const line = cardOnly.units![0]!;
    expect(plan(person(cardOnly), { unitIds: [line.id!] }).charges).toHaveLength(1);
    expect(unitChosen({ unitType: 'SHOP', unitArea: 1, unitStatus: null, occupancyType: 'OWNER', propertyType: 'HOUSE', propertyNumber: '1', underReview: false, uninhabitable: false, propertyEntryId: 'card-9' }, ['CARD-9'])).toBe(true);
  });

  it('charges nothing for a unit he does not hold: another person’s id names nothing of his', () => {
    expect(plan(holder(), { unitIds: ['someone-elses'] }).charges).toHaveLength(0);
  });

  it('prices each basis by the chosen units alone', () => {
    const chosen = { unitIds: ['shop-1', 'shop-2'] };
    expect(total(plan(holder(), { ...chosen, basis: 'PER_UNIT' }))).toBe(2 * RATE);
    expect(total(plan(holder(), { ...chosen, basis: 'PER_AREA', amount: 1_000 }))).toBe((40 + 60) * 1_000);
  });

  it('charges a FLAT amount once, however many of the chosen units he holds (BF-21)', () => {
    const result = plan(holder(), { basis: 'FLAT', amount: 50_000, unitIds: ['shop-1', 'shop-2'] });
    expect(result.charges.map((charge) => [charge.liableCitizenId, charge.amount])).toEqual([['he', 50_000]]);
  });

  it('charges a FLAT amount to nobody when none of the chosen units is his', () => {
    expect(plan(holder(), { basis: 'FLAT', amount: 50_000, unitIds: ['someone-elses'] }).charges).toHaveLength(0);
  });

  it('charges a FLAT amount for his shops once, and not at all when he holds none', () => {
    expect(plan(holder(), { basis: 'FLAT', amount: 50_000, targetCategories: ['SHOP'] }).charges).toHaveLength(1);
    expect(plan(person(home), { basis: 'FLAT', amount: 50_000, targetCategories: ['SHOP'] }).charges).toHaveLength(0);
  });

  it('keeps a unit he sold out of the next period: the chosen id no longer names a unit he holds (D14)', () => {
    const before = plan(holder(), { unitIds: ['shop-1', 'shop-2'] });
    const after = plan(person(shop1, home), { unitIds: ['shop-1', 'shop-2'] });
    expect(before.charges).toHaveLength(2);
    expect(after.charges.map((charge) => charge.unitKey)).toEqual(['unit:shop-1']);
  });
});

describe('the duplicate guard for notices to one person', () => {
  const him = { targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: 'HE' };
  it('sees the same person with no narrowing as the same thing', () => {
    expect(sameTarget({ ...him }, { ...him, targetCitizenId: 'he' })).toBe(true);
  });
  it('does not see two notices on different chosen units as one', () => {
    expect(sameTarget({ ...him, unitIds: ['a'] }, { ...him, unitIds: ['b'] })).toBe(false);
    expect(sameTarget({ ...him, unitIds: ['a', 'b'] }, { ...him, unitIds: ['B'] })).toBe(true);
  });
  it('does not see his shops and his offices as one, but sees his shops and everything he holds as one', () => {
    expect(sameTarget({ ...him, categories: ['SHOP'] }, { ...him, categories: ['OFFICE'] })).toBe(false);
    expect(sameTarget({ ...him, categories: ['SHOP'] }, { ...him })).toBe(true);
  });
  it('is never the same notice for two different people', () => {
    expect(sameTarget({ ...him }, { ...him, targetCitizenId: 'she' })).toBe(false);
  });
});
