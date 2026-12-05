import { describe, expect, it } from 'vitest';
import { createFeeNoticeSchema, FEE_NOTICE_UNIT_TYPES_MAX, FEE_NOTICE_UNITS_MAX, feeNoticeScopeSchema } from './fee.schema';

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
    const parsed = feeNoticeScopeSchema.safeParse({ categories: ['OFFICE'], zoneIds: ['a-sector'] });
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues).toEqual([
      expect.objectContaining({ code: 'unrecognized_keys', keys: ['zoneIds'] }),
    ]);
  });

  it('refuses each key this sprint plans to store, so a rollback can never bill them unfiltered', () => {
    for (const key of ['zoneIds', 'propertyNumbers', 'feeTypeId']) {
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
