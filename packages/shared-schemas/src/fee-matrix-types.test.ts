import { describe, expect, it } from 'vitest';
import { bracketScales, feeMatrixSchema, matchBracket } from './fee.schema';

/*
  BF-86: a bracket may name the municipality's own unit types by id, beside the bases. A restaurant and a mosque are
  priced apart from the shop and the office they sit on; a type nobody priced apart still follows its base.
*/

const SHOP_SYSTEM = '11111111-1111-4111-8111-111111111111';
const OFFICE_SYSTEM = '22222222-2222-4222-8222-222222222222';
const RESTAURANT = '33333333-3333-4333-8333-333333333333';
const MOSQUE = '44444444-4444-4444-8444-444444444444';
const PHARMACY = '55555555-5555-4555-8555-555555555555';
const types = {
  systemIdByBase: new Map([
    ['SHOP', SHOP_SYSTEM],
    ['OFFICE', OFFICE_SYSTEM],
  ]),
};

function bracket(over: Record<string, unknown>) {
  return { code: 'A', labelAr: 'أ', unitTypes: [] as string[], levels: 1, minArea: 0, maxArea: null as number | null, amount: 100_000, ...over };
}

describe('the table schema', () => {
  it('takes a bracket that names only municipality types', () => {
    expect(feeMatrixSchema.safeParse([bracket({ unitTypeIds: [RESTAURANT] })]).success).toBe(true);
  });

  it('still takes a bracket that names only bases, as every stored table does', () => {
    expect(feeMatrixSchema.safeParse([bracket({ unitTypes: ['SHOP'] })]).success).toBe(true);
  });

  it('refuses a bracket that names nothing', () => {
    const result = feeMatrixSchema.safeParse([bracket({})]);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([0, 'unitTypes']);
    expect(feeMatrixSchema.safeParse([bracket({ unitTypeIds: [] })]).success).toBe(false);
  });

  it('refuses a type named twice in one bracket, in any letter case, and an id that is not one', () => {
    expect(feeMatrixSchema.safeParse([bracket({ unitTypeIds: [RESTAURANT, RESTAURANT.toUpperCase()] })]).success).toBe(false);
    expect(feeMatrixSchema.safeParse([bracket({ unitTypeIds: ['not-an-id'] })]).success).toBe(false);
  });

  it('keeps a type\'s scale apart from its base\'s: a restaurant\'s brackets need not agree with the shops\'', () => {
    const table = [
      bracket({ code: 'S1', unitTypes: ['SHOP'], minArea: 0, maxArea: 50, amount: 100_000 }),
      bracket({ code: 'S2', unitTypes: ['SHOP'], minArea: 50, maxArea: null, amount: 200_000 }),
      // A restaurant's own scale starts and breaks elsewhere.
      bracket({ code: 'R1', unitTypeIds: [RESTAURANT], minArea: 0, maxArea: 80, amount: 400_000 }),
      bracket({ code: 'R2', unitTypeIds: [RESTAURANT], minArea: 80, maxArea: null, amount: 600_000 }),
    ];
    expect(feeMatrixSchema.safeParse(table).success).toBe(true);
    expect(bracketScales(table)).toHaveLength(2);
  });

  it('still refuses an overlap or a gap on a type\'s own scale', () => {
    const overlap = [
      bracket({ code: 'R1', unitTypeIds: [RESTAURANT], minArea: 0, maxArea: 80 }),
      bracket({ code: 'R2', unitTypeIds: [RESTAURANT], minArea: 60, maxArea: null }),
    ];
    expect(feeMatrixSchema.safeParse(overlap).success).toBe(false);
    const gap = [
      bracket({ code: 'R1', unitTypeIds: [RESTAURANT], minArea: 0, maxArea: 80 }),
      bracket({ code: 'R2', unitTypeIds: [RESTAURANT], minArea: 90, maxArea: null }),
    ];
    expect(feeMatrixSchema.safeParse(gap).success).toBe(false);
  });

  it('puts one type named by two brackets in two letter cases on the same scale', () => {
    const table = [
      bracket({ code: 'R1', unitTypeIds: [RESTAURANT], minArea: 0, maxArea: 80 }),
      bracket({ code: 'R2', unitTypeIds: [RESTAURANT.toUpperCase()], minArea: 0, maxArea: null }),
    ];
    expect(feeMatrixSchema.safeParse(table).success).toBe(false);
  });
});

describe('matchBracket by type', () => {
  const table = [
    bracket({ code: 'S1', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 100_000 }),
    bracket({ code: 'R1', unitTypeIds: [RESTAURANT], minArea: 0, maxArea: 80, amount: 400_000 }),
    bracket({ code: 'M1', unitTypeIds: [MOSQUE], minArea: 0, maxArea: null, amount: 0 }),
  ];
  const match = (unit: Record<string, unknown>) =>
    matchBracket({ unitType: 'SHOP', unitArea: 60, ...unit } as never, table as never, types);
  const code = (result: ReturnType<typeof match>) => (result.kind === 'matched' ? (result.bracket as { code: string }).code : result.reason);

  it('prices a restaurant by its own bracket, not the shop it sits on', () => {
    expect(code(match({ unitTypeId: RESTAURANT }))).toBe('R1');
  });

  it('reads the ids in either letter case', () => {
    expect(code(match({ unitTypeId: RESTAURANT.toUpperCase() }))).toBe('R1');
  });

  it('leaves a type nobody priced apart on its base: a pharmacy is a shop', () => {
    expect(code(match({ unitTypeId: PHARMACY }))).toBe('S1');
  });

  it('reads a unit with no type of its own as the system type of its base', () => {
    expect(code(match({ unitTypeId: null }))).toBe('S1');
    const byType = [bracket({ code: 'SYS', unitTypeIds: [SHOP_SYSTEM], minArea: 0, maxArea: null })];
    expect(matchBracket({ unitType: 'SHOP', unitTypeId: null, unitArea: 60 }, byType as never, types)).toMatchObject({ kind: 'matched' });
    // …and not one whose type is something else on that base.
    expect(matchBracket({ unitType: 'SHOP', unitTypeId: RESTAURANT, unitArea: 60 }, byType as never, types)).toEqual({
      kind: 'miss',
      reason: 'NOT_IN_TABLE',
    });
  });

  it('reads a unit by its base when the caller gave no type map, as before', () => {
    expect(matchBracket({ unitType: 'SHOP', unitArea: 60 }, table as never)).toMatchObject({ kind: 'matched' });
    const byType = [bracket({ code: 'SYS', unitTypeIds: [SHOP_SYSTEM] })];
    expect(matchBracket({ unitType: 'SHOP', unitArea: 60 }, byType as never)).toEqual({ kind: 'miss', reason: 'NOT_IN_TABLE' });
  });

  it('never falls back to the base once the type has a table of its own', () => {
    // 90 m² is past the restaurant's table, which ends at 80, though the shop's table has no ceiling.
    expect(match({ unitTypeId: RESTAURANT, unitArea: 90 })).toEqual({ kind: 'miss', reason: 'NO_BRACKET' });
    // …and a level count the type's table lacks.
    expect(match({ unitTypeId: RESTAURANT, levels: 2 })).toEqual({ kind: 'miss', reason: 'NO_BRACKET' });
  });

  it('keeps a type outside the table when neither it nor its base is named', () => {
    expect(matchBracket({ unitType: 'WAREHOUSE', unitTypeId: PHARMACY, unitArea: 60 }, table as never, types)).toEqual({
      kind: 'miss',
      reason: 'NOT_IN_TABLE',
    });
    expect(matchBracket({ unitType: null, unitArea: 60 }, table as never, types)).toEqual({ kind: 'miss', reason: 'NOT_IN_TABLE' });
  });

  it('asks for an area before pricing a named type, as for a base', () => {
    expect(match({ unitTypeId: RESTAURANT, unitArea: null })).toEqual({ kind: 'miss', reason: 'NO_AREA' });
  });
});
