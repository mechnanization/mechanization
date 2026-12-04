import { describe, expect, it } from 'vitest';
import { createFeeNoticeSchema, feeNoticeScopeSchema } from './fee.schema';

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
    const parsed = feeNoticeScopeSchema.safeParse({ categories: ['OFFICE'], unitTypeIds: ['a-mosque'] });
    expect(parsed.success).toBe(false);
    expect(parsed.error!.issues).toEqual([
      expect.objectContaining({ code: 'unrecognized_keys', keys: ['unitTypeIds'] }),
    ]);
  });

  it('refuses each key this sprint plans to store, so a rollback can never bill them unfiltered', () => {
    for (const key of ['unitTypeIds', 'zoneIds', 'propertyNumbers', 'unitIds', 'feeTypeId']) {
      expect(feeNoticeScopeSchema.safeParse({ [key]: ['x'] }).success).toBe(false);
    }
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
