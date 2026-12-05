import { Prisma } from '../../../generated/tenant-client';
import { ConflictError } from '../../common/exceptions';
import { scopeOf, scopeTargets } from './fees.service';
import { classifyBillingFailure } from './recurring-billing.service';

/**
 * The stored scope's reader (BF-02, review R19). A scope written by a newer
 * build carries keys this one does not know; dropped, they would leave a
 * recurring notice on «مسجد» billing the whole town every night after a
 * rollback. The read is refused instead, coded and naming the notice.
 */
describe('scopeOf, the stored notice scope', () => {
  const NOTICE = '3d6f0b8e-6a4c-4f2b-9d7e-1c2b3a4d5e6f';

  it('reads a notice with no stored scope as the behaviour before 0100', () => {
    expect(scopeOf({ id: NOTICE, targetCategory: null, scope: null })).toEqual({
      categories: undefined,
      unitStates: undefined,
      residences: undefined,
      acknowledgedWarnings: undefined,
    });
  });

  it("falls back to the notice's one targetCategory when the scope names no list", () => {
    expect(scopeOf({ id: NOTICE, targetCategory: 'SHOP', scope: null }).categories).toEqual(['SHOP']);
    expect(
      scopeOf({ id: NOTICE, targetCategory: 'SHOP', scope: { residences: ['RESIDENT'] } }),
    ).toMatchObject({ categories: ['SHOP'], residences: ['RESIDENT'] });
  });

  it("reads every key today's builds store", () => {
    const stored = {
      categories: ['SHOP', 'OFFICE'],
      unitStates: ['RENTED', 'VACANT'],
      residences: ['RESIDENT', 'ESTATE'],
      acknowledgedWarnings: ['UNOCCUPIED_CHARGED'],
    };
    expect(scopeOf({ id: NOTICE, targetCategory: null, scope: stored })).toEqual(stored);
  });

  it('reads the unit types a notice names by id, beside its categories, as one list of targets (BF-24)', () => {
    const mosque = '11111111-1111-4111-8111-111111111111';
    const read = scopeOf({ id: NOTICE, targetCategory: null, scope: { categories: ['BUILDING'], unitTypeIds: [mosque] } });
    expect(read).toMatchObject({ categories: ['BUILDING'], unitTypeIds: [mosque] });
    expect(scopeTargets(read)).toEqual(['BUILDING', mosque]);
    // A notice that names none is aimed at everything, as before.
    expect(scopeTargets(scopeOf({ id: NOTICE, targetCategory: null, scope: null }))).toBeUndefined();
  });

  it('refuses a unit type that is not an id, and an empty or repeated list', () => {
    const read = (unitTypeIds: unknown) => () => scopeOf({ id: NOTICE, targetCategory: null, scope: { unitTypeIds } });
    expect(read(['mosque'])).toThrow(ConflictError);
    expect(read([])).toThrow(ConflictError);
    expect(read(['11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'])).toThrow(ConflictError);
  });

  it('refuses a scope carrying a key from a newer build, coded, naming the notice and the key', () => {
    const read = () =>
      scopeOf({ id: NOTICE, targetCategory: null, scope: { categories: ['OFFICE'], streetIds: ['street-a'] } });
    expect(read).toThrow(ConflictError);
    try {
      read();
    } catch (error) {
      expect(error).toMatchObject({
        code: 'FEE_NOTICE_SCOPE_UNREADABLE',
        params: { noticeId: NOTICE, keys: 'streetIds' },
      });
      // The log line names the notice and the key, never a value from the row.
      expect((error as Error).message).toContain(NOTICE);
      expect((error as Error).message).not.toContain('mosque');
    }
  });

  it('refuses a value out of shape the same way, with no unknown key to name', () => {
    expect(() => scopeOf({ id: NOTICE, targetCategory: null, scope: { unitStates: ['NOT_A_STATE'] } })).toThrow(
      expect.objectContaining({ code: 'FEE_NOTICE_SCOPE_UNREADABLE', params: { noticeId: NOTICE, keys: '' } }),
    );
  });
});

describe('classifyBillingFailure, what a FAILED run records', () => {
  it('records a coded refusal by its code', () => {
    const refusal = new ConflictError({ code: 'FEE_NOTICE_SCOPE_UNREADABLE', message: 'x', params: { noticeId: 'n' } });
    expect(classifyBillingFailure(refusal)).toBe('FEE_NOTICE_SCOPE_UNREADABLE');
  });

  it('records a Prisma error by its code and anything else by its class, never its message', () => {
    const unique = new Prisma.PrismaClientKnownRequestError('Unique constraint failed on 12345678', {
      code: 'P2002',
      clientVersion: 'test',
    });
    expect(classifyBillingFailure(unique)).toBe('prisma:P2002');
    expect(classifyBillingFailure(new TypeError('national id 12345678'))).toBe('TypeError');
    expect(classifyBillingFailure('a string')).toBe('unknown');
  });
});
