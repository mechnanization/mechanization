import { describe, expect, it } from 'vitest';
import { MAX_UNIT_LEVELS, createBuildingSchema, saveBuildingMatrixSchema } from './index';

/**
 * «عدد طوابق المسكن» on the two writes that did not take it (FX-10, D-6): a matrix save's added and updated cells, and
 * the units a building is created with. Absent stays absent (the server reads it as one level on add and unchanged on
 * update); a value goes through `unitLevelsField`, so one to `MAX_UNIT_LEVELS`.
 */
const ID = '3f2b8f5e-7c1d-4c55-9a0e-1d2f3a4b5c6d';
const cell = { floor: 1, startCol: 1, endCol: 1, unitType: 'APARTMENT' as const };
const save = (extra: Record<string, unknown>) =>
  saveBuildingMatrixSchema.safeParse({ building: {}, add: [{ ...cell, ...extra }], update: [{ id: ID, ...cell, ...extra }] });

describe('a matrix save’s cells and `levels`', () => {
  it('lets it be absent, and keeps it absent', () => {
    const parsed = save({});
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect('levels' in parsed.data.add[0]!).toBe(false);
      expect('levels' in parsed.data.update[0]!).toBe(false);
    }
  });

  it.each([1, 2, MAX_UNIT_LEVELS])('takes %i levels, as an added and as an updated cell', (levels) => {
    const parsed = save({ levels });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.add[0]!.levels).toBe(levels);
      expect(parsed.data.update[0]!.levels).toBe(levels);
    }
  });

  it.each([0, MAX_UNIT_LEVELS + 1, 1.5])('refuses %s levels', (levels) => {
    expect(save({ levels }).success).toBe(false);
  });
});

describe('a building created with its units and `levels`', () => {
  const create = (unit: Record<string, unknown>) =>
    createBuildingSchema.safeParse({
      parcelNumber: '12',
      structureType: 'RESIDENTIAL_BUILDING',
      lifecycleStatus: 'IN_USE',
      floorsCount: 2,
      acknowledgedDuplicates: true,
      units: [{ floor: 0, unitType: 'INDEPENDENT_HOUSE', ...unit }],
    });

  it('replays a body queued before the field existed', () => {
    const parsed = create({});
    expect(parsed.success).toBe(true);
    if (parsed.success) expect('levels' in parsed.data.units![0]!).toBe(false);
  });

  it('takes a house at two levels and refuses seven', () => {
    const two = create({ levels: 2 });
    expect(two.success && two.data.units![0]!.levels).toBe(2);
    expect(create({ levels: MAX_UNIT_LEVELS + 1 }).success).toBe(false);
  });
});
