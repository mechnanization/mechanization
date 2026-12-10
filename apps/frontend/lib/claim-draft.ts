import { CITIZEN_RESIDENCE, chargeCitizenSchema, recordViolationFineSchema } from '@mechanization/shared-schemas';
import type { ChargeCitizen, RecordViolationFineInput } from '@mechanization/shared-schemas';
import type { KeyScope } from '@/lib/request-id';
import { LATE_PENALTY_DEFAULT, latePenaltyPayload, seedRate, type LatePenaltyChoice } from '@/lib/late-penalty-choice';
import {
  defaultCategories,
  noticeIssues,
  STEP_FIELDS,
  stepOf,
  typedAmount,
  type CheckedStep,
  type NoticeDraft,
  type NoticeField,
} from '@/lib/fee-notice-draft';

/*
  «إصدار مطالبة»'s one draft model (BF-30, D3-475).

  The wizard's state was a `NoticeDraft` held by the form, with the rules for what
  one edit resets written inside its `set`, and «تكليف مباشر» kept a second draft of
  its own in a dialog. This is both, as plain data: a draft is one of the kinds
  below, a reducer applies an edit, the steps follow from the kind and the basis,
  and each kind has one payload builder that the server's own schema checks.

  Nothing here reads the DOM, the clock or the network.
*/

/** What the flow can raise: a fee, a direct charge, and «غرامة مخالفة» (BF-41), which owes nothing until the manager approves it. */
const CLAIM_KINDS = ['fee', 'charge', 'fine'] as const;
export type ClaimKind = (typeof CLAIM_KINDS)[number];

/** `?kind=` as the address carries it. Anything else, or nothing, is the fee: the flow's front door. */
export function claimKindOf(param: string | null | undefined): ClaimKind {
  return (CLAIM_KINDS as readonly string[]).includes(param ?? '') ? (param as ClaimKind) : 'fee';
}

/** «تكليف مباشر»'s fields, as typed: one charge on one citizen. */
export interface ChargeDraft extends LatePenaltyChoice {
  citizenId: string;
  title: string;
  /** As typed: `CurrencyInput` writes it through `formatTypedAmount`, `typedAmount` reads it. */
  amount: string;
  dueDate: string;
}

/**
 * «غرامة مخالفة»'s fields, as typed (BF-41): one fine on one citizen, from a «محضر ضبط» or a decision. Recorded, it owes
 * nothing; the manager approves it. The property is optional and either one of his units or a رقم العقار, never both.
 */
export interface FineDraft {
  citizenId: string;
  violationTypeId: string;
  /** As typed, like a charge's. */
  amount: string;
  /** رقم محضر الضبط or the decision's number. */
  referenceNumber: string;
  /** The reference's date; '' is none. */
  referenceDate: string;
  violationDate: string;
  reason: string;
  /** One of his units, by the id `GET fees/citizens/:id/units` gives; '' is none. */
  unitId: string;
  /** A رقم العقار he holds, typed; '' is none. */
  propertyNumber: string;
}

export type ClaimDraft =
  | { kind: 'fee'; notice: NoticeDraft }
  | { kind: 'charge'; charge: ChargeDraft }
  | { kind: 'fine'; fine: FineDraft };

/** A fee's draft before anything is typed. */
export function emptyNotice(): NoticeDraft {
  return {
    title: '',
    amount: '',
    // Flat by default, deliberately. Moving a fee onto a per-unit basis changes
    // what residents owe, so it is a thing a clerk chooses on purpose.
    basis: 'FLAT',
    /*
      And the occupant bears it by default — the commoner case, and the one that
      changes nothing.

      On a register where حالة الوحدة has not been recorded, an unmarked unit
      reads as occupied by its owner, so this bills the owner for everything they
      hold and each tenant for their own card: exactly the arithmetic that came
      before any of this existed. Choosing المالك instead is a real change to
      what residents owe, which is why it is a visible choice next to the basis
      rather than a default anyone can arrive at without meaning to.
    */
    bearer: 'OCCUPANT',
    frequency: 'MONTHLY',
    /*
      «من يشمل الإشعار» (0100) starts where a notice to everyone always started:
      the statuses the bearer charges, every kind of file, and every category but
      land and tents (`defaultCategories`, BF-32: they are the clerk's to tick), so a
      new notice names its categories where it used to name none.
    */
    audience: 'ALL',
    categories: defaultCategories(),
    // Every type, no place, and every unit of one person: nothing narrows until the clerk asks (BF-32).
    unitTypeIds: null,
    zoneIds: [],
    parcels: '',
    unitIds: null,
    unitStates: null,
    residences: [...CITIZEN_RESIDENCE],
    scopeConfirmed: false,
    duplicatesConfirmed: [],
    targetCitizenId: '',
    dueDate: '',
    instructions: '',
    matrixBrackets: [],
    feeTypeId: '',
    // Art. 109 on this notice's bills (BF-90): ticked with no type, the rate the municipality's once read.
    ...LATE_PENALTY_DEFAULT,
  };
}

export function emptyClaim(kind: ClaimKind): ClaimDraft {
  if (kind === 'fee') return { kind, notice: emptyNotice() };
  if (kind === 'charge') return { kind, charge: { citizenId: '', title: '', amount: '', dueDate: '', ...LATE_PENALTY_DEFAULT } };
  return {
    kind,
    fine: {
      citizenId: '',
      violationTypeId: '',
      amount: '',
      referenceNumber: '',
      referenceDate: '',
      violationDate: '',
      reason: '',
      unitId: '',
      propertyNumber: '',
    },
  };
}

/**
 * The retry key each kind is sent under (`heldKey`, `spendKey`): one scope per kind, so a lost answer on
 * one never lends its key to another, and kept by the rules every key follows (`keyIsSpent`).
 */
export const CLAIM_KEY_SCOPE = {
  fee: 'fee-notice:new',
  charge: 'charge:new',
  fine: 'violation-fine:new',
} as const satisfies Record<ClaimKind, KeyScope>;

/** The fee's fields whose change makes the scope's warnings, and so their confirmation, another question. */
const SCOPE_INPUTS = [
  'basis',
  'bearer',
  'audience',
  'categories',
  'unitTypeIds',
  'zoneIds',
  'parcels',
  'unitIds',
  'unitStates',
  'residences',
] as const;

export type ClaimAction =
  | { type: 'notice'; patch: Partial<NoticeDraft> }
  | { type: 'charge'; patch: Partial<ChargeDraft> }
  | { type: 'fine'; patch: Partial<FineDraft> }
  /** «التالي» was refused on the bracket table: every bracket shows its problems now. */
  | { type: 'touchBrackets' }
  /** The municipality's rate, read: an empty rate field takes it (`seedRate`); one the clerk typed is kept. */
  | { type: 'seedRate'; rate: number };

/**
 * One edit. An edit meant for the other kind is ignored: a draft never holds
 * a kind's fields it was not opened for.
 */
export function claimReducer(draft: ClaimDraft, action: ClaimAction): ClaimDraft {
  if (action.type === 'seedRate') {
    // A fine takes no penalty; nothing to seed changes nothing, so the draft is the same object.
    if (draft.kind === 'fine') return draft;
    const choice = draft.kind === 'fee' ? draft.notice : draft.charge;
    const latePenaltyPercent = seedRate(choice, action.rate);
    if (latePenaltyPercent === null) return draft;
    return draft.kind === 'fee'
      ? { kind: 'fee', notice: { ...draft.notice, latePenaltyPercent } }
      : { kind: 'charge', charge: { ...draft.charge, latePenaltyPercent } };
  }
  if (action.type === 'charge') {
    return draft.kind === 'charge' ? { kind: 'charge', charge: { ...draft.charge, ...action.patch } } : draft;
  }
  if (action.type === 'fine') {
    if (draft.kind !== 'fine') return draft;
    const next = { ...draft.fine, ...action.patch };
    // Another person is another file: the property chosen from the last one's is not carried over (BF-41).
    if (action.patch.citizenId !== undefined && action.patch.citizenId !== draft.fine.citizenId) {
      next.unitId = '';
      next.propertyNumber = '';
    }
    // A unit and a رقم العقار are two ways of naming one property: choosing one clears the other.
    if (action.patch.unitId) next.propertyNumber = '';
    else if (action.patch.propertyNumber) next.unitId = '';
    return { kind: 'fine', fine: next };
  }
  if (draft.kind !== 'fee') return draft;
  if (action.type === 'touchBrackets') {
    return {
      kind: 'fee',
      notice: {
        ...draft.notice,
        matrixBrackets: draft.notice.matrixBrackets.map((bracket) => ({ ...bracket, touched: true })),
      },
    };
  }
  const { patch } = action;
  const next = { ...draft.notice, ...patch };
  // The statuses follow the bearer until the clerk ticks one under it: a new bearer starts from its own,
  // unless the same change names them (a preset of «من يدفع» sets both).
  if (patch.bearer && patch.bearer !== draft.notice.bearer && !('unitStates' in patch)) next.unitStates = null;
  // A confirmation answers the warnings it was given, not the ones a changed scope raises.
  if (SCOPE_INPUTS.some((field) => field in patch)) next.scopeConfirmed = false;
  return { kind: 'fee', notice: next };
}

/** The wizard's steps. «جدول الفئات» is a step of the fee only under TIERED_AREA, where the table is its money. */
export type ClaimStep = 'details' | 'brackets' | 'target' | 'charge' | 'fine' | 'review';

/** The steps a draft walks, in order: derived from its kind and, for a fee, its basis. */
export function claimSteps(draft: ClaimDraft): ClaimStep[] {
  if (draft.kind === 'charge') return ['charge', 'review'];
  if (draft.kind === 'fine') return ['fine', 'review'];
  return draft.notice.basis === 'TIERED_AREA' ? ['details', 'brackets', 'target', 'review'] : ['details', 'target', 'review'];
}

/** A step «التالي» checks: every step but the review, which only reads back. */
export type CheckedClaimStep = CheckedStep | 'charge' | 'fine';

export type ChargeField = 'citizenId' | 'title' | 'amount' | 'dueDate' | 'latePenaltyPercent';
const CHARGE_FIELDS: readonly ChargeField[] = ['citizenId', 'title', 'amount', 'dueDate', 'latePenaltyPercent'];

export type FineField =
  | 'citizenId'
  | 'violationTypeId'
  | 'amount'
  | 'referenceNumber'
  | 'referenceDate'
  | 'violationDate'
  | 'reason'
  | 'unitId'
  | 'propertyNumber';
const FINE_FIELDS: readonly FineField[] = [
  'citizenId',
  'violationTypeId',
  'amount',
  'referenceNumber',
  'referenceDate',
  'violationDate',
  'reason',
  'unitId',
  'propertyNumber',
];

/** A field the schema can refuse, whichever kind the draft is. A charge's and a fine's are prefixed: their `amount` is not a fee's. */
export type ClaimField = NoticeField | `charge.${ChargeField}` | `fine.${FineField}`;

/** The fields each checked step asks for, in the order the screen shows them. */
export function claimStepFields(step: CheckedClaimStep): readonly ClaimField[] {
  if (step === 'charge') return CHARGE_FIELDS.map((field) => `charge.${field}` as const);
  if (step === 'fine') return FINE_FIELDS.map((field) => `fine.${field}` as const);
  return STEP_FIELDS[step];
}

/** The step that asks for a field. */
export function claimStepOf(field: ClaimField): CheckedClaimStep {
  if (field.startsWith('charge.')) return 'charge';
  if (field.startsWith('fine.')) return 'fine';
  return stepOf(field as NoticeField);
}

/** «تكليف مباشر» as the API takes it, less the retry key the act is sent under. */
export function chargePayload(charge: ChargeDraft): Omit<ChargeCitizen, 'clientRequestId'> {
  return {
    citizenId: charge.citizenId,
    title: charge.title,
    amount: typedAmount(charge.amount),
    dueDate: charge.dueDate,
    // Art. 109 on this bill (0134): a one-off charge has no type, so only its own box decides.
    ...latePenaltyPayload(charge),
  };
}

/** Which of a charge's fields the server's own schema refuses (`chargeCitizenSchema`), in the screen's order. */
export function chargeRefusals(charge: ChargeDraft): ChargeField[] {
  const parsed = chargeCitizenSchema.omit({ clientRequestId: true }).safeParse(chargePayload(charge));
  if (parsed.success) return [];
  const refused = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  return CHARGE_FIELDS.filter((field) => refused.has(field));
}

/** The retry key the schema needs and the form does not hold until it sends: a placeholder, checked and never sent. */
const PLACEHOLDER_KEY = '00000000-0000-4000-8000-000000000000';

/** «غرامة مخالفة» as the API takes it, less the retry key the act is sent under. */
export function finePayload(fine: FineDraft): Omit<RecordViolationFineInput, 'clientRequestId'> {
  return {
    citizenId: fine.citizenId,
    violationTypeId: fine.violationTypeId,
    amount: typedAmount(fine.amount),
    referenceNumber: fine.referenceNumber,
    referenceDate: fine.referenceDate || undefined,
    violationDate: fine.violationDate,
    reason: fine.reason.trim() || undefined,
    unitId: fine.unitId || undefined,
    propertyNumber: fine.propertyNumber.trim() || undefined,
  };
}

/** Which of a fine's fields the server's own schema refuses (`recordViolationFineSchema`), in the screen's order. */
export function fineRefusals(fine: FineDraft): FineField[] {
  const parsed = recordViolationFineSchema.safeParse({ ...finePayload(fine), clientRequestId: PLACEHOLDER_KEY });
  if (parsed.success) return [];
  const refused = new Set(parsed.error.issues.map((issue) => issue.path[0]));
  return FINE_FIELDS.filter((field) => refused.has(field));
}

/**
 * What the server would refuse in this draft, by field. A fee is refused in the
 * schema's own words (`noticeIssues`); a charge's fields are worded by the caller
 * (`chargeWords`), because its schema's words are for a form that no longer exists.
 */
export function claimIssues(
  draft: ClaimDraft,
  chargeWords: Record<ChargeField, string>,
  fineWords?: Record<FineField, string>,
): Partial<Record<ClaimField, string>> {
  if (draft.kind === 'fee') return noticeIssues(draft.notice);
  const issues: Partial<Record<ClaimField, string>> = {};
  if (draft.kind === 'fine') {
    for (const field of fineRefusals(draft.fine)) issues[`fine.${field}`] = fineWords?.[field] ?? field;
    return issues;
  }
  for (const field of chargeRefusals(draft.charge)) issues[`charge.${field}`] = chargeWords[field];
  return issues;
}

/** The refused fields of one step, in the order the screen shows them. */
export function claimStepIssues(
  draft: ClaimDraft,
  step: CheckedClaimStep,
  issues: Partial<Record<ClaimField, string>>,
): ClaimField[] {
  return claimStepFields(step).filter((field) => issues[field]);
}

/** Whether every checked step of the draft passes: all that is asked before the review's own conditions. */
export function claimReady(draft: ClaimDraft, issues: Partial<Record<ClaimField, string>>): boolean {
  return claimSteps(draft).every((step) => step === 'review' || claimStepIssues(draft, step, issues).length === 0);
}
