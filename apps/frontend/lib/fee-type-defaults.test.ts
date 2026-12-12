import { describe, expect, it } from 'vitest';
import type { FeeTypeView } from '@mechanization/shared-schemas';
import { changeFeeType, editedByClerk, feeTypeDefaults, feeTypeLines } from '@/lib/fee-type-defaults';
import { emptyNotice } from '@/lib/claim-draft';
import { noticePayload } from '@/lib/fee-notice-draft';

const type = (over: Partial<FeeTypeView> = {}): FeeTypeView => ({
  id: '11111111-1111-4111-8111-111111111111',
  nameAr: 'القيمة التأجيرية',
  nameEn: 'Rental value',
  legalBasis: 'القانون 60/1988، المادة 79',
  frequency: 'ANNUALLY',
  defaultBearer: 'OWNER',
  defaultBasis: 'PER_AREA',
  lateFeeApplies: true,
  revenueArticle: null,
  isSystem: true,
  isActive: true,
  sortOrder: 0,
  noticeCount: 0,
  ...over,
});
const sidewalks = type({
  id: '22222222-2222-4222-8222-222222222222',
  nameAr: 'رسم صيانة الأرصفة',
  nameEn: null,
  legalBasis: null,
  frequency: 'ONCE',
  defaultBearer: 'OCCUPANT',
  defaultBasis: null,
});

describe('what picking a fee type fills in (BF-31)', () => {
  it('fills the bill’s title, the basis it names, who pays and how often', () => {
    expect(feeTypeDefaults(type())).toEqual({
      feeTypeId: '11111111-1111-4111-8111-111111111111',
      title: 'القيمة التأجيرية',
      basis: 'PER_AREA',
      bearer: 'OWNER',
      unitStates: null,
      frequency: 'ANNUALLY',
      lateFeeApplies: true,
    });
  });

  it('starts the late-penalty box as the type says (BF-90)', () => {
    expect(feeTypeDefaults(type({ lateFeeApplies: false })).lateFeeApplies).toBe(false);
  });

  it('leaves the basis to the clerk when the type names none', () => {
    expect(feeTypeDefaults(sidewalks)).not.toHaveProperty('basis');
  });

  it('titles the bill in Arabic whatever the page’s language: the bill is printed for the citizen', () => {
    expect(feeTypeDefaults(type()).title).toBe('القيمة التأجيرية');
  });

  it('is sent: a notice names its type (BF-29), whose frequency the server holds it to', () => {
    const draft = { ...emptyNotice(), ...feeTypeDefaults(type()), amount: '500,000', dueDate: '2026-12-31' };
    expect(noticePayload(draft)).toMatchObject({ feeTypeId: type().id, frequency: 'ANNUALLY' });
    expect(noticePayload({ ...draft, feeTypeId: '' }).feeTypeId).toBeUndefined();
  });
});

describe('what the clerk changed since the type filled the fields', () => {
  it('is nothing on a blank draft, and nothing right after a type is picked', () => {
    expect(editedByClerk(emptyNotice(), null)).toEqual([]);
    const picked = { ...emptyNotice(), ...feeTypeDefaults(type()) };
    expect(editedByClerk(picked, type())).toEqual([]);
  });

  it('names a field the clerk typed over, whatever the type', () => {
    expect(editedByClerk({ ...emptyNotice(), title: 'رسم النظافة' }, null)).toEqual(['title']);
    const picked = { ...emptyNotice(), ...feeTypeDefaults(type()), title: 'القيمة التأجيرية 2026' };
    expect(editedByClerk(picked, type())).toEqual(['title']);
  });

  it('counts the bearer and its ticked statuses as one: who pays', () => {
    const base = { ...emptyNotice(), ...feeTypeDefaults(type()) };
    expect(editedByClerk({ ...base, unitStates: ['RENTED'] }, type())).toEqual(['payer']);
    expect(editedByClerk({ ...base, bearer: 'OCCUPANT' }, type())).toEqual(['payer']);
  });
});

describe('picking another fee type', () => {
  it('replaces untouched fields without asking', () => {
    const change = changeFeeType(emptyNotice(), null, type());
    expect(change.overwrites).toEqual([]);
    expect(change.patch.frequency).toBe('ANNUALLY');
  });

  it('replaces the previous type’s own values without asking: they are not the clerk’s', () => {
    const picked = { ...emptyNotice(), ...feeTypeDefaults(type()) };
    expect(changeFeeType(picked, type(), sidewalks).overwrites).toEqual([]);
  });

  it('asks before a type resets a late-penalty box the clerk changed, and not before one it left alone (BF-90)', () => {
    const picked = { ...emptyNotice(), ...feeTypeDefaults(type()) };
    // Unticked by hand: a type that takes a penalty would tick it again, so it asks; one that takes none agrees.
    expect(changeFeeType({ ...picked, lateFeeApplies: false }, type(), sidewalks).overwrites).toEqual(['penalty']);
    expect(changeFeeType({ ...picked, lateFeeApplies: false }, type(), type({ id: '33333333-3333-4333-8333-333333333333', lateFeeApplies: false })).overwrites).toEqual([]);
    const off = type({ id: '44444444-4444-4444-8444-444444444444', lateFeeApplies: false });
    const change = changeFeeType(picked, type(), off);
    expect(change.overwrites).toEqual([]);
    expect(change.patch.lateFeeApplies).toBe(false);
  });

  it('asks before it overwrites what the clerk edited, naming only those fields', () => {
    const edited = { ...emptyNotice(), ...feeTypeDefaults(type()), title: 'القيمة التأجيرية 2026', unitStates: ['RENTED' as const] };
    expect(changeFeeType(edited, type(), sidewalks).overwrites).toEqual(['title', 'payer']);
  });

  it('does not ask about an edit the new type would leave as it is', () => {
    // The clerk made it flat-owner-yearly by hand; the type asks for the same values it already holds.
    const byHand = { ...emptyNotice(), title: 'القيمة التأجيرية', basis: 'PER_AREA' as const, bearer: 'OWNER' as const, frequency: 'ANNUALLY' as const };
    expect(changeFeeType(byHand, null, type()).overwrites).toEqual([]);
  });

  it('leaves a basis the clerk chose alone when the new type names none, and does not ask about it', () => {
    const chosen = { ...emptyNotice(), basis: 'PER_UNIT' as const };
    const change = changeFeeType(chosen, null, sidewalks);
    expect(change.overwrites).toEqual([]);
    expect(change.patch).not.toHaveProperty('basis');
  });
});

describe('the lines under the picker', () => {
  it('says the legal basis and that the frequency is the type’s', () => {
    expect(feeTypeLines(type())).toEqual({ legalBasis: 'القانون 60/1988، المادة 79', frequencyFixed: true, penaltyLockedOff: false });
  });

  it('locks the late-penalty box off for a type that takes none, and never with no type', () => {
    expect(feeTypeLines(type({ lateFeeApplies: false })).penaltyLockedOff).toBe(true);
    expect(feeTypeLines(null).penaltyLockedOff).toBe(false);
  });

  it('says no legal basis for a type without one, and nothing at all with no type', () => {
    expect(feeTypeLines(sidewalks)).toEqual({ legalBasis: null, frequencyFixed: true, penaltyLockedOff: false });
    expect(feeTypeLines(null)).toEqual({ legalBasis: null, frequencyFixed: false, penaltyLockedOff: false });
  });
});
