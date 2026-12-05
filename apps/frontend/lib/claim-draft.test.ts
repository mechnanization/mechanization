import { describe, expect, it } from 'vitest';
import { chargeCitizenSchema } from '@mechanization/shared-schemas';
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
  claimSteps,
  emptyClaim,
  emptyNotice,
  type ChargeDraft,
  type ClaimDraft,
} from '@/lib/claim-draft';
import { emptyBracket, noticePayload, type NoticeDraft } from '@/lib/fee-notice-draft';

const CITIZEN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const WORDS = { citizenId: 'citizen', title: 'title', amount: 'amount', dueDate: 'due' } as const;

const fee = (patch: Partial<NoticeDraft> = {}): ClaimDraft => ({ kind: 'fee', notice: { ...emptyNotice(), ...patch } });
const charge = (patch: Partial<ChargeDraft> = {}): ClaimDraft => ({
  kind: 'charge',
  charge: { citizenId: CITIZEN, title: 'رسم نفايات', amount: '1,500,000', dueDate: '2026-12-31', ...patch },
});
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
  it('reads the two kinds the flow offers', () => {
    expect(claimKindOf('fee')).toBe('fee');
    expect(claimKindOf('charge')).toBe('charge');
  });

  it('opens the fee for no kind, an unknown one, and «غرامة» until BF-41 gives it a door', () => {
    for (const param of [null, undefined, '', 'fine', 'CHARGE', 'fee,charge', '__proto__']) {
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

  it('ticks built property and the units inside it, and leaves land and tents unticked (audit finding 12)', () => {
    const { categories } = noticeOf(emptyClaim('fee'));
    expect(categories).toEqual(expect.arrayContaining(['BUILDING', 'HOUSE', 'APARTMENT']));
    expect(categories).not.toContain('LAND');
    expect(categories).not.toContain('TENT');
  });

  it('sends that as a notice to the categories ticked, and sends «جميع المواطنين» once land and tents are ticked', () => {
    const fresh = { ...noticeOf(emptyClaim('fee')), title: 'Fee', amount: '1,000' };
    const sent = noticePayload(fresh);
    expect(sent.targetType).toBe('BUILDING_CATEGORY');
    expect(sent.targetCategories).toEqual(expect.arrayContaining(['BUILDING', 'HOUSE']));
    expect(sent.targetCategories).not.toContain('LAND');

    const all = noticePayload({ ...fresh, categories: [...fresh.categories, 'LAND', 'TENT'] });
    expect(all.targetType).toBe('ALL_CITIZENS');
    expect(all.targetCategories).toBeUndefined();
  });

  it('gives each kind only its own fields, and never shares a list between two drafts', () => {
    expect(emptyClaim('charge')).toEqual({ kind: 'charge', charge: { citizenId: '', title: '', amount: '', dueDate: '' } });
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

  it('ignores an edit meant for the other kind, returning the draft itself', () => {
    const aCharge = charge();
    const aFee = fee();
    expect(claimReducer(aCharge, { type: 'notice', patch: { title: 'x' } })).toBe(aCharge);
    expect(claimReducer(aCharge, { type: 'touchBrackets' })).toBe(aCharge);
    expect(claimReducer(aFee, { type: 'charge', patch: { title: 'x' } })).toBe(aFee);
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
  it('sends the four fields the schema takes, the amount read as a number', () => {
    expect(chargePayload(chargeOf(charge()))).toEqual({
      citizenId: CITIZEN,
      title: 'رسم نفايات',
      amount: 1_500_000,
      dueDate: '2026-12-31',
    });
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
  it('is one scope per kind, the ones the server’s two acts already use', () => {
    expect(CLAIM_KEY_SCOPE).toEqual({ fee: 'fee-notice:new', charge: 'charge:new' });
    expect(new Set(Object.values(CLAIM_KEY_SCOPE)).size).toBe(Object.keys(CLAIM_KEY_SCOPE).length);
  });
});
