import { setUnitFeeExemptionSchema } from '@mechanization/shared-schemas';
import { assessCitizen, flatCategoryCharge } from './fees.service';
import type { BillablePropertyEntry, LinkedUnit } from '../../../domain/entities/billable-unit';

/**
 * «معفاة من الرسوم» (migration 0077) and «غير صالحة للسكن», on one person's
 * bill — the two ways a unit is charged nothing at all (the user's decisions of
 * 2026-10-07: the mosque itself is exempt; not habitable → exempt).
 */

const card = (unit: Partial<LinkedUnit>, occupancyType = 'OWNER', status = 'OWNER_OCCUPIED'): BillablePropertyEntry => ({
  propertyType: 'BUILDING',
  propertyNumber: '19',
  occupancyType,
  unitType: null,
  unitArea: null,
  units: [
    {
      unitType: 'OFFICE',
      unitArea: 400,
      unitStatus: status,
      unit: { id: 'mosque-0001', unitType: 'OFFICE', unitArea: 400, unitStatus: status, unitCode: '0001', ...unit },
    },
  ],
});

describe('a unit «معفاة من الرسوم»', () => {
  it('is charged nothing under an occupant-borne notice, and the bill says why', () => {
    const outcome = assessCitizen([card({ exempt: true })], { amount: 1000, basis: 'PER_AREA', bearer: 'OCCUPANT' });
    expect(outcome).toMatchObject({
      kind: 'assessed',
      amount: 0,
      exemptUnitIds: ['mosque-0001'],
      assessment: { exemptUnitCount: 1, excludedUnitCount: 0, unitCount: 0 },
    });
  });

  it('is charged nothing under an owner-borne notice either — the waqf is not billed for the mosque', () => {
    const outcome = assessCitizen([card({ exempt: true })], { amount: 1000, basis: 'PER_UNIT', bearer: 'OWNER' });
    expect(outcome).toMatchObject({ kind: 'assessed', amount: 0, assessment: { exemptUnitCount: 1 } });
  });

  it('exempts whoever occupies it — a tenant of an exempt unit pays nothing for it', () => {
    const outcome = assessCitizen([card({ exempt: true }, 'TENANT', 'RENTED')], { amount: 1000, basis: 'PER_UNIT' });
    expect(outcome).toMatchObject({ kind: 'assessed', amount: 0, assessment: { exemptUnitCount: 1 } });
  });

  it('is reported as exempt, not as held, when it is also under review or uninhabitable', () => {
    const outcome = assessCitizen([card({ exempt: true, underReview: true, uninhabitable: true })], {
      amount: 1000,
      basis: 'PER_UNIT',
    });
    expect(outcome).toMatchObject({
      kind: 'assessed',
      amount: 0,
      assessment: { exemptUnitCount: 1, heldUnitCount: 0, uninhabitableUnitCount: 0 },
    });
  });

  it('needs no area, since nothing is charged on it', () => {
    const outcome = assessCitizen([card({ exempt: true, unitArea: null })], { amount: 1000, basis: 'PER_AREA' });
    expect(outcome.kind).toBe('assessed');
  });

  it('leaves the waqf’s rented shop beside it billed to its tenant as usual', () => {
    const shop = card({ id: 'shop-0002', unitCode: '0002', unitType: 'SHOP', unitArea: 30 }, 'TENANT', 'RENTED');
    const outcome = assessCitizen([shop], { amount: 1000, basis: 'PER_AREA' });
    expect(outcome).toMatchObject({ kind: 'assessed', amount: 30_000, assessment: { exemptUnitCount: 0 } });
  });
});

describe('setUnitFeeExemptionSchema', () => {
  it('needs the reason in words under «سبب آخر», and nothing more for the named reasons', () => {
    expect(setUnitFeeExemptionSchema.safeParse({ reason: 'OTHER' }).success).toBe(false);
    expect(setUnitFeeExemptionSchema.safeParse({ reason: 'OTHER', note: 'قرار المجلس البلدي' }).success).toBe(true);
    expect(setUnitFeeExemptionSchema.safeParse({ reason: 'PLACE_OF_WORSHIP' }).success).toBe(true);
    expect(setUnitFeeExemptionSchema.safeParse({ reason: 'CHARITY' }).success).toBe(false);
  });

  it('needs a lift’s reason in words since 0104 (decision of 2026-11-16)', () => {
    expect(setUnitFeeExemptionSchema.safeParse({ reason: null }).success).toBe(false);
    expect(setUnitFeeExemptionSchema.safeParse({ reason: null, liftReason: 'انتهى القرار' }).success).toBe(true);
  });
});

describe('a FLAT notice aimed at a category (`flatCategoryCharge`)', () => {
  const shop = (unit: Partial<LinkedUnit>, id: string): BillablePropertyEntry => ({
    propertyType: 'BUILDING',
    propertyNumber: '19',
    occupancyType: 'OWNER',
    unitType: null,
    unitArea: null,
    units: [
      {
        unitType: 'SHOP',
        unitArea: 30,
        unitStatus: 'OWNER_OCCUPIED',
        unit: { id, unitType: 'SHOP', unitArea: 30, unitStatus: 'OWNER_OCCUPIED', unitCode: id, ...unit },
      },
    ],
  });
  const notice = { amount: 50_000, targetCategory: 'SHOP' };

  it('charges a holder the flat amount, as every FLAT notice does', () => {
    expect(flatCategoryCharge([shop({}, 'shop-1')], notice)).toEqual({ amount: 50_000, assessment: null });
  });

  it('lets off a holder whose every unit of the category is exempt or uninhabitable, and counts them', () => {
    const outcome = flatCategoryCharge([shop({ exempt: true }, 'shop-1'), shop({ uninhabitable: true }, 'shop-2')], notice);
    expect(outcome).toMatchObject({
      amount: 0,
      exemptUnitIds: ['shop-1'],
      uninhabitableUnitIds: ['shop-2'],
      assessment: { basis: 'FLAT', exemptUnitCount: 1, uninhabitableUnitCount: 1, unitCount: 0 },
    });
  });

  it('still charges a holder with one chargeable unit of the category beside an exempt one', () => {
    expect(flatCategoryCharge([shop({ exempt: true }, 'shop-1'), shop({}, 'shop-2')], notice)).toEqual({
      amount: 50_000,
      assessment: null,
    });
  });

  it('ignores units of another category, and the review hold — a flat amount is a person’s charge', () => {
    // The exempt mosque is an office: it does not make a shop holder exempt from «رسم المحلات».
    const mosque = card({ exempt: true });
    expect(flatCategoryCharge([mosque, shop({ underReview: true }, 'shop-1')], notice)).toEqual({
      amount: 50_000,
      assessment: null,
    });
  });

  describe('a co-owned shop (the user’s decision, 2026-10-08)', () => {
    const coOwned = (mode: string, numerator: number, denominator: number) =>
      shop({ ownerShare: { mode, numerator, denominator } }, 'shop-1');

    it('lets off a co-owner the responsible owner pays for, and counts the shop', () => {
      expect(flatCategoryCharge([coOwned('RESPONSIBLE_OWNER', 0, 1)], notice)).toMatchObject({
        amount: 0,
        coOwnerPaidUnitIds: ['shop-1'],
        assessment: { basis: 'FLAT', coOwnerPaidUnitCount: 1, exemptUnitCount: 0, uninhabitableUnitCount: 0 },
      });
    });

    it('charges the responsible owner the flat amount, whole', () => {
      expect(flatCategoryCharge([coOwned('RESPONSIBLE_OWNER', 1, 1)], notice)).toEqual({
        amount: 50_000,
        assessment: null,
      });
    });

    it('charges every owner the flat amount once under «بالتساوي» and «حسب الأسهم» — a flat amount is not divided', () => {
      expect(flatCategoryCharge([coOwned('EQUAL', 1, 4)], notice).amount).toBe(50_000);
      expect(flatCategoryCharge([coOwned('BY_SHARES', 1, 3)], notice).amount).toBe(50_000);
    });

    it('still charges a co-owner the brothers pay for when they hold a shop of their own beside it', () => {
      expect(flatCategoryCharge([coOwned('RESPONSIBLE_OWNER', 0, 1), shop({}, 'shop-2')], notice).amount).toBe(50_000);
    });

    it('lets off a holder whose shops are each exempt or another owner’s to pay, counting each reason once', () => {
      const outcome = flatCategoryCharge([shop({ exempt: true }, 'shop-2'), coOwned('RESPONSIBLE_OWNER', 0, 1)], notice);
      expect(outcome).toMatchObject({ amount: 0, exemptUnitIds: ['shop-2'], coOwnerPaidUnitIds: ['shop-1'] });
    });

    it('ignores the share on a tenant’s card — a tenant pays for what they occupy', () => {
      const tenant = { ...coOwned('RESPONSIBLE_OWNER', 0, 1), occupancyType: 'TENANT' };
      expect(flatCategoryCharge([tenant], notice).amount).toBe(50_000);
    });
  });

  it('charges nobody the register shows nothing of the category for (BF-21, audit finding 3c)', () => {
    // Only an office (the mosque's card): no shop, so no «رسم المحلات».
    expect(flatCategoryCharge([card({})], notice)).toMatchObject({ amount: 0 });
  });

  describe('who bears the shop, by the payer table (BF-21, audit finding 3b)', () => {
    const let_ = (occupancyType: string, status: string) => ({
      ...shop({ unitStatus: status }, 'shop-9'),
      occupancyType,
      units: [{ ...shop({ unitStatus: status }, 'shop-9').units![0]!, unitStatus: status }],
    });

    it('charges the tenant of a let shop under «الشاغل الفعلي», not its owner', () => {
      const occupant = { ...notice, bearer: 'OCCUPANT' as const };
      expect(flatCategoryCharge([let_('TENANT', 'RENTED')], occupant).amount).toBe(50_000);
      expect(flatCategoryCharge([let_('OWNER', 'RENTED')], occupant)).toMatchObject({
        amount: 0,
        assessment: { excludedUnitCount: 1 },
      });
    });

    it('charges the owner under «المالك», not the tenant', () => {
      const owner = { ...notice, bearer: 'OWNER' as const };
      expect(flatCategoryCharge([let_('OWNER', 'RENTED')], owner).amount).toBe(50_000);
      expect(flatCategoryCharge([let_('TENANT', 'RENTED')], owner).amount).toBe(0);
    });

    it('lets off an owner whose only shop is in a state the fee does not charge, and counts it out of scope', () => {
      expect(flatCategoryCharge([let_('OWNER', 'VACANT')], { ...notice, bearer: 'OCCUPANT' })).toMatchObject({
        amount: 0,
        assessment: { outOfScopeUnitCount: 1 },
      });
    });
  });
});
