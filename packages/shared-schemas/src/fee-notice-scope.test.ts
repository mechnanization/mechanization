import { describe, expect, it } from 'vitest';
import {
  createFeeNoticeSchema,
  FEE_NOTICE_PARCELS_MAX,
  FEE_NOTICE_UNIT_TYPES_MAX,
  FEE_NOTICE_UNITS_MAX,
  FEE_NOTICE_ZONES_MAX,
  feeNoticeScopeSchema,
} from './fee.schema';

/**
 * The stored scope's reader is strict (BF-02, review R19): a build that meets a
 * key it does not know refuses the read instead of dropping the key and billing
 * the notice unfiltered. The request schemas borrow its fields and stay as they are.
 */
describe('feeNoticeScopeSchema, the stored scope reader', () => {
  it("reads every shape today's builds store", () => {
    const shapes = [
      {},
      { categories: ['SHOP'] },
      { categories: ['SHOP', 'OFFICE'], unitStates: ['RENTED', 'OWNER_OCCUPIED'] },
      { residences: ['RESIDENT', 'NON_RESIDENT_OWNER'] },
      { unitStates: ['VACANT'], acknowledgedWarnings: ['UNOCCUPIED_CHARGED'] },
      {
        categories: ['BUILDING'],
        unitStates: ['RENTED'],
        residences: ['ESTATE'],
        acknowledgedWarnings: ['STATE_LEFT_OUT', 'RESIDENCE_LEFT_OUT'],
      },
    ];
    for (const scope of shapes) {
      expect(feeNoticeScopeSchema.safeParse(scope)).toMatchObject({ success: true, data: scope });
    }
  });

  it('refuses a key it does not know, and names it, instead of dropping it', () => {
    const parsed = feeNoticeScopeSchema.safeParse({ categories: ['OFFICE'], streetIds: ['a-street'] });
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues).toEqual([
      expect.objectContaining({ code: 'unrecognized_keys', keys: ['streetIds'] }),
    ]);
  });

  it('refuses a key it has never heard of, so a rollback can never bill a newer notice unfiltered', () => {
    for (const key of ['streetIds', 'feeTypeId']) {
      expect(feeNoticeScopeSchema.safeParse({ [key]: ['x'] }).success).toBe(false);
    }
  });

  it('reads the unit types a notice names by id, beside its categories (BF-24)', () => {
    const mosque = '11111111-1111-4111-8111-111111111111';
    const school = '22222222-2222-4222-8222-222222222222';
    const scope = { categories: ['BUILDING'], unitTypeIds: [mosque, school] };
    expect(feeNoticeScopeSchema.safeParse(scope)).toMatchObject({ success: true, data: scope });
    expect(feeNoticeScopeSchema.safeParse({ unitTypeIds: [mosque] }).success).toBe(true);
  });

  it('refuses unit types that are not ids, an empty list, a repeat, and more than a municipality has', () => {
    const mosque = '11111111-1111-4111-8111-111111111111';
    expect(feeNoticeScopeSchema.safeParse({ unitTypeIds: ['a-mosque'] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ unitTypeIds: [] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ unitTypeIds: [mosque, mosque.toUpperCase()] }).success).toBe(false);
    const many = Array.from({ length: FEE_NOTICE_UNIT_TYPES_MAX + 1 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`);
    expect(feeNoticeScopeSchema.safeParse({ unitTypeIds: many }).success).toBe(false);
  });

  it('lets a notice to a building category name only types, and refuses types on any other target (BF-24)', () => {
    const mosque = '11111111-1111-4111-8111-111111111111';
    const base = {
      clientRequestId: '6f1c2a40-1b2c-4d3e-8f90-0a1b2c3d4e5f',
      title: 'رسم',
      amount: 100_000,
      basis: 'PER_UNIT',
      bearer: 'OCCUPANT',
      frequency: 'ANNUALLY',
      dueDate: '2026-12-31',
    };
    expect(createFeeNoticeSchema.safeParse({ ...base, targetType: 'BUILDING_CATEGORY', unitTypeIds: [mosque] }).success).toBe(true);
    expect(createFeeNoticeSchema.safeParse({ ...base, targetType: 'BUILDING_CATEGORY' }).success).toBe(false);
    expect(createFeeNoticeSchema.safeParse({ ...base, targetType: 'ALL_CITIZENS', unitTypeIds: [mosque] }).success).toBe(false);
  });

  it('still refuses a value out of shape', () => {
    expect(feeNoticeScopeSchema.safeParse({ categories: [] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ unitStates: ['NOT_A_STATE'] }).success).toBe(false);
  });

  it('leaves the request schema as it was: a key it does not know is dropped there, not refused', () => {
    const parsed = createFeeNoticeSchema.safeParse({
      clientRequestId: '6f1c2a40-1b2c-4d3e-8f90-0a1b2c3d4e5f',
      title: 'رسم النفايات',
      amount: 50_000,
      basis: 'FLAT',
      bearer: 'OCCUPANT',
      frequency: 'ANNUALLY',
      targetType: 'ALL_CITIZENS',
      dueDate: '2027-01-31',
      somethingNew: true,
    });
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty('somethingNew');
  });
});

describe('feeNoticeScopeSchema, the units one person is charged for (BF-25)', () => {
  const flatA = '11111111-1111-4111-8111-111111111111';
  const flatB = '22222222-2222-4222-8222-222222222222';

  it('reads the units chosen, beside the categories and types that narrow them', () => {
    const scope = { categories: ['SHOP'], unitIds: [flatA, flatB] };
    expect(feeNoticeScopeSchema.safeParse(scope)).toMatchObject({ success: true, data: scope });
    expect(feeNoticeScopeSchema.safeParse({ unitIds: [flatA] }).success).toBe(true);
  });

  it('refuses an empty list, a repeated unit, a value that is not an id and too many', () => {
    expect(feeNoticeScopeSchema.safeParse({ unitIds: [] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ unitIds: [flatA, flatA.toUpperCase()] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ unitIds: ['x'] }).success).toBe(false);
    const many = Array.from({ length: FEE_NOTICE_UNITS_MAX + 1 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`);
    expect(feeNoticeScopeSchema.safeParse({ unitIds: many }).success).toBe(false);
  });
});

describe('feeNoticeScopeSchema, the place a notice is aimed at (BF-26)', () => {
  const zoneA = '11111111-1111-4111-8111-111111111111';
  const zoneB = '22222222-2222-4222-8222-222222222222';

  it('reads sectors and a list of أرقام عقارات beside the categories they intersect', () => {
    const scope = { categories: ['SHOP'], zoneIds: [zoneA, zoneB], propertyNumbers: ['1553', '90/2'] };
    expect(feeNoticeScopeSchema.safeParse(scope)).toMatchObject({ success: true, data: scope });
    expect(feeNoticeScopeSchema.safeParse({ zoneIds: [zoneA] }).success).toBe(true);
    expect(feeNoticeScopeSchema.safeParse({ propertyNumbers: ['7'] }).success).toBe(true);
  });

  it('saves a pasted رقم العقار trimmed and in Latin digits, as everywhere else', () => {
    const parsed = feeNoticeScopeSchema.parse({ propertyNumbers: [' ١٥٥٣ ', '۹۰'] });
    expect(parsed.propertyNumbers).toEqual(['1553', '90']);
  });

  it('refuses a list that repeats a parcel once the digits are folded, an empty list and a value that is no sector', () => {
    expect(feeNoticeScopeSchema.safeParse({ propertyNumbers: ['1553', '١٥٥٣'] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ propertyNumbers: [] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ zoneIds: [] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ zoneIds: ['x'] }).success).toBe(false);
    expect(feeNoticeScopeSchema.safeParse({ zoneIds: [zoneA, zoneA.toUpperCase()] }).success).toBe(false);
  });

  it('bounds how many a notice may name', () => {
    const zones = Array.from({ length: FEE_NOTICE_ZONES_MAX + 1 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`);
    expect(feeNoticeScopeSchema.safeParse({ zoneIds: zones }).success).toBe(false);
    const parcels = Array.from({ length: FEE_NOTICE_PARCELS_MAX + 1 }, (_, i) => String(i + 1));
    expect(feeNoticeScopeSchema.safeParse({ propertyNumbers: parcels }).success).toBe(false);
  });

  it('lets a notice be aimed at a place alone, and only on a notice to building categories', () => {
    const base = {
      title: 'رصيف',
      amount: 100_000,
      basis: 'PER_UNIT',
      frequency: 'ONCE',
      dueDate: '2026-12-31',
      clientRequestId: '6f1c1f0e-8d4b-4a8e-9a43-1f0f7c9d2a11',
    } as const;
    expect(createFeeNoticeSchema.safeParse({ ...base, targetType: 'BUILDING_CATEGORY', zoneIds: [zoneA] }).success).toBe(true);
    expect(createFeeNoticeSchema.safeParse({ ...base, targetType: 'BUILDING_CATEGORY', propertyNumbers: ['1'] }).success).toBe(true);
    expect(createFeeNoticeSchema.safeParse({ ...base, targetType: 'BUILDING_CATEGORY' }).success).toBe(false);
    for (const targetType of ['ALL_CITIZENS', 'INDIVIDUAL_CITIZEN']) {
      const result = createFeeNoticeSchema.safeParse({ ...base, targetType, targetCitizenId: zoneB, zoneIds: [zoneA] });
      expect(result.success).toBe(false);
    }
  });
});
