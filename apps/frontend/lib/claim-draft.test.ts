import { describe, expect, it } from 'vitest';
import { chargeCitizenSchema, recordViolationFineSchema } from '@mechanization/shared-schemas';
import {
  CLAIM_KEY_SCOPE,
  chargePayload,
  chargeRefusals,
  claimIssues,
  claimKindOf,
  claimReady,
  claimReducer,
  claimStepFields,
  claimStepIssues,
  claimStepOf,
  finePayload,
  fineRefusals,
  claimSteps,
  emptyClaim,
  emptyNotice,
  type ChargeDraft,
  type ClaimDraft,
  type FineDraft,
} from '@/lib/claim-draft';
import { emptyBracket, noticePayload, type NoticeDraft } from '@/lib/fee-notice-draft';

const CITIZEN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const WORDS = { citizenId: 'citizen', title: 'title', amount: 'amount', dueDate: 'due', latePenaltyPercent: 'rate' } as const;

const fee = (patch: Partial<NoticeDraft> = {}): ClaimDraft => ({ kind: 'fee', notice: { ...emptyNotice(), ...patch } });
const charge = (patch: Partial<ChargeDraft> = {}): ClaimDraft => ({
  kind: 'charge',
  charge: { citizenId: CITIZEN, title: 'رسم نفايات', amount: '1,500,000', dueDate: '2026-12-31', lateFeeApplies: true, latePenaltyPercent: '', ...patch },
});
const TYPE = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const UNIT = '9b2d6f50-1c1e-4d0a-8f6e-3a4b5c6d7e8f';
const fine = (patch: Partial<FineDraft> = {}): ClaimDraft => ({
  kind: 'fine',
  fine: {
    citizenId: CITIZEN,
    violationTypeId: TYPE,
    amount: '750,000',
    referenceNumber: 'محضر 125/2026',
    referenceDate: '',
    violationDate: '2026-11-20',
    reason: '',
    unitId: '',
    propertyNumber: '',
    ...patch,
  },
});
const fineOf = (draft: ClaimDraft): FineDraft => {
  if (draft.kind !== 'fine') throw new Error('not a fine');
  return draft.fine;
};
const noticeOf = (draft: ClaimDraft): NoticeDraft => {
  if (draft.kind !== 'fee') throw new Error('not a fee');
  return draft.notice;
};
const chargeOf = (draft: ClaimDraft): ChargeDraft => {
  if (draft.kind !== 'charge') throw new Error('not a charge');
  return draft.charge;
};
const completeFee = (patch: Partial<NoticeDraft> = {}) => fee({ title: 'رسم نظافة', amount: '500,000', dueDate: '2026-12-31', ...patch });

describe('the kind in the address', () => {
  it('reads the three kinds the flow offers', () => {
    expect(claimKindOf('fee')).toBe('fee');
    expect(claimKindOf('charge')).toBe('charge');
    expect(claimKindOf('fine')).toBe('fine');
  });

  it('opens the fee for no kind and for an unknown one', () => {
    for (const param of [null, undefined, '', 'FINE', 'CHARGE', 'fee,charge', '__proto__']) {
      expect(claimKindOf(param), String(param)).toBe('fee');
    }
  });
});

describe('a fresh draft', () => {
  it('is the fee that always opened the wizard: flat, the occupant bears it, every category, kind of file and status', () => {
    const notice = noticeOf(emptyClaim('fee'));
    expect(notice).toMatchObject({
      title: '',
      amount: '',
      basis: 'FLAT',
      bearer: 'OCCUPANT',
      frequency: 'MONTHLY',
      audience: 'ALL',
      unitStates: null,
      scopeConfirmed: false,
      duplicatesConfirmed: [],
      matrixBrackets: [],
      feeTypeId: '',
    });
    expect(notice.categories.length).toBeGreaterThan(1);
    expect(notice.residences.length).toBeGreaterThan(1);
  });

  it('ticks built property, every unit type, no place and every unit of one person, and leaves land and tents unticked (audit finding 12)', () => {
    const notice = noticeOf(emptyClaim('fee'));
    expect(notice.categories).toEqual(['BUILDING', 'HOUSE']);
    expect(notice.unitTypeIds).toBeNull();
    expect(notice.zoneIds).toEqual([]);
    expect(notice.parcels).toBe('');
    expect(notice.unitIds).toBeNull();
  });

  it('sends that as a notice to the categories ticked, and sends «جميع المواطنين» once land and tents are ticked', () => {
    const fresh = { ...noticeOf(emptyClaim('fee')), title: 'Fee', amount: '1,000' };
    const sent = noticePayload(fresh);
    expect(sent.targetType).toBe('BUILDING_CATEGORY');
    expect(sent.targetCategories).toEqual(['BUILDING', 'HOUSE']);

    const all = noticePayload({ ...fresh, categories: [...fresh.categories, 'LAND', 'TENT'] });
    expect(all.targetType).toBe('ALL_CITIZENS');
    expect(all.targetCategories).toBeUndefined();
  });

  it('gives each kind only its own fields, and never shares a list between two drafts', () => {
    expect(emptyClaim('charge')).toEqual({
      kind: 'charge',
      charge: { citizenId: '', title: '', amount: '', dueDate: '', lateFeeApplies: true, latePenaltyPercent: '' },
    });
    const [a, b] = [noticeOf(emptyClaim('fee')), noticeOf(emptyClaim('fee'))];
    a.categories.pop();
    expect(b.categories.length).toBeGreaterThan(a.categories.length);
  });
});

describe('the reducer', () => {
  it('applies a fee edit and keeps what it did not touch', () => {
    const next = claimReducer(fee({ title: 'old', amount: '5' }), { type: 'notice', patch: { title: 'new' } });
    expect(noticeOf(next)).toMatchObject({ title: 'new', amount: '5' });
  });

  it('seeds the municipality’s rate into an empty rate field, never over one typed, and never into a fine (BF-90)', () => {
    const seeded = claimReducer(emptyClaim('fee'), { type: 'seedRate', rate: 2.5 });
    expect(noticeOf(seeded).latePenaltyPercent).toBe('2.5');
    expect(chargeOf(claimReducer(emptyClaim('charge'), { type: 'seedRate', rate: 3 })).latePenaltyPercent).toBe('3');
    expect(claimReducer(seeded, { type: 'seedRate', rate: 4 })).toBe(seeded);
    const theFine = emptyClaim('fine');
    expect(claimReducer(theFine, { type: 'seedRate', rate: 2 })).toBe(theFine);
  });

  it('makes a new draft for every edit, so the form can tell it was edited', () => {
    const before = emptyClaim('fee');
    expect(claimReducer(before, { type: 'notice', patch: { title: 'x' } })).not.toBe(before);
  });

  it('starts a new bearer from its own statuses, and keeps them when the bearer is only named again', () => {
    const ticked = fee({ bearer: 'OCCUPANT', unitStates: ['VACANT'] });
    expect(noticeOf(claimReducer(ticked, { type: 'notice', patch: { bearer: 'OWNER' } })).unitStates).toBeNull();
    expect(noticeOf(claimReducer(ticked, { type: 'notice', patch: { bearer: 'OCCUPANT' } })).unitStates).toEqual(['VACANT']);
  });

  it('keeps the statuses a preset of «من يدفع» names together with the bearer it changes', () => {
    const start = fee({ bearer: 'OCCUPANT', unitStates: null });
    const next = noticeOf(
      claimReducer(start, { type: 'notice', patch: { bearer: 'OWNER', unitStates: ['VACANT', 'UNDER_CONSTRUCTION'] } }),
    );
    expect(next.bearer).toBe('OWNER');
    expect(next.unitStates).toEqual(['VACANT', 'UNDER_CONSTRUCTION']);
  });

  it.each(['basis', 'bearer', 'audience', 'categories', 'unitStates', 'residences'] as const)(
    'asks the scope’s confirmation again when %s changes',
    (field) => {
      const confirmed = fee({ scopeConfirmed: true, unitStates: ['VACANT'], bearer: 'OWNER' });
      const patch = {
        basis: { basis: 'PER_UNIT' },
        bearer: { bearer: 'OCCUPANT' },
        audience: { audience: 'INDIVIDUAL' },
        categories: { categories: ['HOUSE'] },
        unitStates: { unitStates: ['RENTED'] },
        residences: { residences: ['HOUSEHOLD'] },
      }[field] as Partial<NoticeDraft>;
      expect(noticeOf(claimReducer(confirmed, { type: 'notice', patch })).scopeConfirmed).toBe(false);
    },
  );

  it('keeps the confirmation when something that is not the scope changes', () => {
    const confirmed = fee({ scopeConfirmed: true });
    for (const patch of [{ title: 'x' }, { amount: '9' }, { dueDate: '2027-01-01' }, { instructions: 'y' }]) {
      expect(noticeOf(claimReducer(confirmed, { type: 'notice', patch })).scopeConfirmed, JSON.stringify(patch)).toBe(true);
    }
  });

  it('applies a charge edit', () => {
    const next = claimReducer(charge({ title: 'old' }), { type: 'charge', patch: { title: 'new', amount: '7' } });
    expect(chargeOf(next)).toMatchObject({ title: 'new', amount: '7', citizenId: CITIZEN });
  });

  it('applies a fine edit and keeps what it did not touch', () => {
    const next = claimReducer(fine({ referenceNumber: 'old' }), { type: 'fine', patch: { referenceNumber: 'new', amount: '9' } });
    expect(fineOf(next)).toMatchObject({ referenceNumber: 'new', amount: '9', citizenId: CITIZEN, violationTypeId: TYPE });
  });

  it('drops the property when another person is chosen, since it came from the last one’s file', () => {
    const other = '11111111-2222-4333-8444-555555555555';
    const next = claimReducer(fine({ unitId: UNIT }), { type: 'fine', patch: { citizenId: other } });
    expect(fineOf(next)).toMatchObject({ citizenId: other, unitId: '', propertyNumber: '' });
    // The same person named again keeps it.
    expect(fineOf(claimReducer(fine({ unitId: UNIT }), { type: 'fine', patch: { citizenId: CITIZEN } })).unitId).toBe(UNIT);
  });

  it('keeps one way of naming the property: a unit clears a typed parcel, and a parcel clears the unit', () => {
    const typed = fine({ propertyNumber: '1553' });
    expect(fineOf(claimReducer(typed, { type: 'fine', patch: { unitId: UNIT } }))).toMatchObject({ unitId: UNIT, propertyNumber: '' });
    const chosen = fine({ unitId: UNIT });
    expect(fineOf(claimReducer(chosen, { type: 'fine', patch: { propertyNumber: '1553' } }))).toMatchObject({ unitId: '', propertyNumber: '1553' });
    // Clearing the unit does not wipe a parcel that is typed.
    expect(fineOf(claimReducer(fine({ propertyNumber: '1553' }), { type: 'fine', patch: { unitId: '' } })).propertyNumber).toBe('1553');
  });

  it('ignores an edit meant for the other kind, returning the draft itself', () => {
    const aCharge = charge();
    const aFee = fee();
    expect(claimReducer(aCharge, { type: 'notice', patch: { title: 'x' } })).toBe(aCharge);
    expect(claimReducer(aCharge, { type: 'touchBrackets' })).toBe(aCharge);
    expect(claimReducer(aFee, { type: 'charge', patch: { title: 'x' } })).toBe(aFee);
    expect(claimReducer(aFee, { type: 'fine', patch: { amount: '1' } })).toBe(aFee);
    expect(claimReducer(aCharge, { type: 'fine', patch: { amount: '1' } })).toBe(aCharge);
  });

  it('shows every bracket’s problems once a refused «التالي» says so', () => {
    const drafts = [emptyBracket(), emptyBracket()];
    expect(drafts.some((bracket) => bracket.touched)).toBe(false);
    const next = claimReducer(fee({ basis: 'TIERED_AREA', matrixBrackets: drafts }), { type: 'touchBrackets' });
    expect(noticeOf(next).matrixBrackets.every((bracket) => bracket.touched)).toBe(true);
  });
});

describe('the steps follow from the kind and the basis', () => {
  it('a fee: details, who, then the review — and the bracket table between them only under TIERED_AREA', () => {
    expect(claimSteps(completeFee({ basis: 'FLAT' }))).toEqual(['details', 'target', 'review']);
    expect(claimSteps(completeFee({ basis: 'PER_UNIT' }))).toEqual(['details', 'target', 'review']);
    expect(claimSteps(completeFee({ basis: 'PER_AREA' }))).toEqual(['details', 'target', 'review']);
    expect(claimSteps(completeFee({ basis: 'TIERED_AREA' }))).toEqual(['details', 'brackets', 'target', 'review']);
  });

  it('a fine: the violation, then the review', () => {
    expect(claimSteps(fine())).toEqual(['fine', 'review']);
    expect(claimSteps(emptyClaim('fine'))).toEqual(['fine', 'review']);
  });

  it('a charge: who and how much, then the review', () => {
    expect(claimSteps(charge())).toEqual(['charge', 'review']);
    expect(claimSteps(emptyClaim('charge'))).toEqual(['charge', 'review']);
  });

  it('every checked step names its fields, and each field names its step back', () => {
    for (const draft of [completeFee({ basis: 'TIERED_AREA' }), charge()]) {
      for (const step of claimSteps(draft)) {
        if (step === 'review') continue;
        const fields = claimStepFields(step);
        expect(fields.length, step).toBeGreaterThan(0);
        for (const field of fields) expect(claimStepOf(field), `${step}: ${field}`).toBe(step);
      }
    }
  });
});

describe('a charge, checked against the server’s own schema', () => {
  it('sends the fields the schema takes, the amount read as a number, and the late-penalty box always', () => {
    expect(chargePayload(chargeOf(charge()))).toEqual({
      citizenId: CITIZEN,
      title: 'رسم نفايات',
      amount: 1_500_000,
      dueDate: '2026-12-31',
      lateFeeApplies: true,
    });
  });

  it('sends a typed rate only while the penalty applies (BF-90)', () => {
    expect(chargePayload(chargeOf(charge({ latePenaltyPercent: '٢٫٥' })))).toMatchObject({ lateFeeApplies: true, latePenaltyPercent: 2.5 });
    const off = chargePayload(chargeOf(charge({ lateFeeApplies: false, latePenaltyPercent: '3' })));
    expect(off.lateFeeApplies).toBe(false);
    expect(off).not.toHaveProperty('latePenaltyPercent');
  });

  it('refuses a rate the schema refuses, on the rate field', () => {
    for (const rate of ['0', '101', '2.555', 'x']) {
      expect(claimIssues(charge({ latePenaltyPercent: rate }), WORDS)).toHaveProperty(['charge.latePenaltyPercent'], 'rate');
    }
    expect(claimIssues(charge({ latePenaltyPercent: '3' }), WORDS)).toEqual({});
  });

  it('reads an Arabic keyboard’s digits as the fee’s box does, and a blank box as nothing', () => {
    expect(chargePayload(chargeOf(charge({ amount: '٢٥٠٬٠٠٠' }))).amount).toBe(250_000);
    expect(chargePayload(chargeOf(charge({ amount: '' }))).amount).toBe(0);
  });

  it('is exactly what the schema accepts once the key is added', () => {
    const payload = chargePayload(chargeOf(charge()));
    expect(chargeCitizenSchema.safeParse({ ...payload, clientRequestId: CITIZEN }).success).toBe(true);
    expect(chargeRefusals(chargeOf(charge()))).toEqual([]);
  });

  it('refuses an empty draft on all four fields, in the order the screen shows them', () => {
    expect(chargeRefusals(chargeOf(emptyClaim('charge')))).toEqual(['citizenId', 'title', 'amount', 'dueDate']);
  });

  it.each([
    ['a title of two letters', { title: 'ab' }, ['title']],
    ['no title', { title: '   ' }, ['title']],
    ['an amount of zero', { amount: '0' }, ['amount']],
    ['an amount above the ceiling', { amount: '2,000,000,000' }, ['amount']],
    ['no due date', { dueDate: '' }, ['dueDate']],
    ['a citizen that is not an id', { citizenId: 'c1' }, ['citizenId']],
  ] as const)('refuses %s, and only that field', (_name, patch, fields) => {
    expect(chargeRefusals(chargeOf(charge(patch)))).toEqual(fields);
  });

  it('words each refusal as the caller gives it, never as the schema’s own Arabic', () => {
    const issues = claimIssues(emptyClaim('charge'), WORDS);
    expect(issues).toEqual({
      'charge.citizenId': 'citizen',
      'charge.title': 'title',
      'charge.amount': 'amount',
      'charge.dueDate': 'due',
    });
  });
});

describe('a fine, checked against the server’s own schema', () => {
  const FINE_WORDS = {
    citizenId: 'citizen',
    violationTypeId: 'type',
    amount: 'amount',
    referenceNumber: 'reference',
    referenceDate: 'refdate',
    violationDate: 'date',
    reason: 'reason',
    unitId: 'unit',
    propertyNumber: 'parcel',
  } as const;

  it('sends what the schema takes, the amount read as a number and what is empty left out', () => {
    expect(finePayload(fineOf(fine()))).toEqual({
      citizenId: CITIZEN,
      violationTypeId: TYPE,
      amount: 750_000,
      referenceNumber: 'محضر 125/2026',
      referenceDate: undefined,
      violationDate: '2026-11-20',
      reason: undefined,
      unitId: undefined,
      propertyNumber: undefined,
    });
  });

  it('is exactly what the schema accepts once the key is added, and ready needs nothing else', () => {
    expect(recordViolationFineSchema.safeParse({ ...finePayload(fineOf(fine())), clientRequestId: CITIZEN }).success).toBe(true);
    expect(fineRefusals(fineOf(fine()))).toEqual([]);
    expect(claimReady(fine(), claimIssues(fine(), WORDS, FINE_WORDS))).toBe(true);
  });

  it('refuses an empty draft on the five required fields, in the order the screen shows them', () => {
    expect(fineRefusals(fineOf(emptyClaim('fine')))).toEqual(['citizenId', 'violationTypeId', 'amount', 'referenceNumber', 'violationDate']);
  });

  it.each([
    ['no reference number', { referenceNumber: '   ' }, ['referenceNumber']],
    ['an amount of zero', { amount: '0' }, ['amount']],
    ['no type', { violationTypeId: '' }, ['violationTypeId']],
    ['a violation dated ahead', { violationDate: '2999-01-01' }, ['violationDate']],
    ['a document dated ahead', { referenceDate: '2999-01-01' }, ['referenceDate']],
    ['a unit and a parcel together', { unitId: UNIT, propertyNumber: '1553' }, ['propertyNumber']],
  ] as const)('refuses %s, and only that field', (_name, patch, fields) => {
    expect(fineRefusals(fineOf(fine(patch)))).toEqual(fields);
  });

  it('words each refusal as the caller gives it, never as the schema’s own Arabic', () => {
    expect(claimIssues(emptyClaim('fine'), WORDS, FINE_WORDS)).toEqual({
      'fine.citizenId': 'citizen',
      'fine.violationTypeId': 'type',
      'fine.amount': 'amount',
      'fine.referenceNumber': 'reference',
      'fine.violationDate': 'date',
    });
  });

  it('names its step from its fields, and the step its fields back', () => {
    expect(claimStepFields('fine')).toContain('fine.referenceNumber');
    expect(claimStepOf('fine.unitId')).toBe('fine');
  });
});

describe('a fee, checked as it always was', () => {
  it('has no refusal when it is complete, and the first step’s when it is not', () => {
    expect(claimIssues(completeFee(), WORDS)).toEqual({});
    const issues = claimIssues(fee(), WORDS);
    expect(Object.keys(issues)).toEqual(expect.arrayContaining(['title', 'amount', 'dueDate']));
    expect(Object.keys(issues).some((key) => key.startsWith('charge.'))).toBe(false);
  });

  it('asks for the bracket table only under TIERED_AREA, and not for an amount there', () => {
    const tiered = claimIssues(completeFee({ basis: 'TIERED_AREA', amount: '' }), WORDS);
    expect(tiered).toHaveProperty('matrixBrackets');
    expect(tiered).not.toHaveProperty('amount');
    expect(claimIssues(completeFee({ basis: 'FLAT' }), WORDS)).not.toHaveProperty('matrixBrackets');
  });

  it('asks for the one person when the notice is for one', () => {
    expect(claimIssues(completeFee({ audience: 'INDIVIDUAL', targetCitizenId: '' }), WORDS)).toHaveProperty('targetCitizenId');
    expect(claimIssues(completeFee({ audience: 'INDIVIDUAL', targetCitizenId: CITIZEN }), WORDS)).toEqual({});
  });
});

describe('what a step and a draft still owe', () => {
  it('lists a step’s refused fields in the order the screen shows them', () => {
    const draft = emptyClaim('charge');
    const issues = claimIssues(draft, WORDS);
    expect(claimStepIssues(draft, 'charge', issues)).toEqual([
      'charge.citizenId',
      'charge.title',
      'charge.amount',
      'charge.dueDate',
    ]);
    expect(claimStepIssues(completeFee(), 'details', claimIssues(completeFee(), WORDS))).toEqual([]);
  });

  it('is ready only when every checked step passes, whatever the kind', () => {
    expect(claimReady(charge(), claimIssues(charge(), WORDS))).toBe(true);
    expect(claimReady(charge({ amount: '' }), claimIssues(charge({ amount: '' }), WORDS))).toBe(false);
    expect(claimReady(completeFee(), claimIssues(completeFee(), WORDS))).toBe(true);
    expect(claimReady(fee(), claimIssues(fee(), WORDS))).toBe(false);
  });

  it('a fee’s unseen bracket table does not hold up a flat fee', () => {
    // Under FLAT no table is sent, so none is asked for even if the draft still carries rows from a switch back.
    const flat = completeFee({ basis: 'FLAT', matrixBrackets: [emptyBracket()] });
    expect(claimReady(flat, claimIssues(flat, WORDS))).toBe(true);
  });
});

describe('the retry key', () => {
  it('is one scope per kind, the first two the ones the server’s acts already use', () => {
    expect(CLAIM_KEY_SCOPE).toEqual({ fee: 'fee-notice:new', charge: 'charge:new', fine: 'violation-fine:new' });
    expect(new Set(Object.values(CLAIM_KEY_SCOPE)).size).toBe(Object.keys(CLAIM_KEY_SCOPE).length);
  });
});
