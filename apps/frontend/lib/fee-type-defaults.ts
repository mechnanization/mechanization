import type { FeeBasis, FeeBearer, FeeFrequency, FeeTypeView } from '@mechanization/shared-schemas';
import type { NoticeDraft } from '@/lib/fee-notice-draft';

/*
  «نوع الرسم» on the fee's step «الرسم» (BF-31, D3-476; the catalogue is BF-28).

  Picking a type fills what the type knows — the name on the bill, how it is counted when it says, who pays by
  default, how often, whether art. 109's late penalty applies (BF-90) — and the clerk may change all but the frequency, which a type fixes (S5, decision of
  2026-12-03: «once per fee type per period» has one meaning only if a type has one frequency). Everything here
  is a pure function of the draft and the type, so the step draws it and the tests read it without a screen.

  The type's id goes on the wire with the notice (`noticePayload`, BF-29): the server charges a unit once per type
  and period across notices and holds a typed notice to the type's frequency.
*/

/** What a type can fill, as the overwrite question names it. */
const FEE_TYPE_FIELDS = ['title', 'basis', 'payer', 'frequency', 'penalty'] as const;
export type FeeTypeField = (typeof FEE_TYPE_FIELDS)[number];

/** The slice of a notice a type speaks for. */
type Filled = Pick<NoticeDraft, 'title' | 'basis' | 'bearer' | 'unitStates' | 'frequency' | 'lateFeeApplies'>;

/** What picking a type puts in the draft. A basis the type does not name is the clerk's, and is not in the patch. */
export function feeTypeDefaults(type: FeeTypeView): Partial<NoticeDraft> & Pick<NoticeDraft, 'feeTypeId'> {
  return {
    feeTypeId: type.id,
    // The Arabic name, whatever the clerk's language: the bill is printed for the citizen, and `nameAr` is the one name a type always has.
    title: type.nameAr,
    ...(type.defaultBasis ? { basis: type.defaultBasis as FeeBasis } : {}),
    // The bearer's own statuses: «من يدفع» is a preset of the two together, and a type names only the bearer.
    bearer: type.defaultBearer as FeeBearer,
    unitStates: null,
    frequency: type.frequency as FeeFrequency,
    // The type's switch (BF-90): a type that is off locks the box off; one that is on starts it ticked.
    lateFeeApplies: type.lateFeeApplies,
  };
}

/** The values a draft holds before the clerk has touched a field a type fills. */
const UNTOUCHED: Filled = {
  title: '',
  basis: 'FLAT',
  bearer: 'OCCUPANT',
  unitStates: null,
  frequency: 'MONTHLY',
  lateFeeApplies: true,
};

function sameStates(a: Filled['unitStates'], b: Filled['unitStates']): boolean {
  if (a === null || b === null) return a === b;
  return a.length === b.length && a.every((state) => b.includes(state));
}

/** The fields of `draft` that differ from `from`, by the names the overwrite question uses. */
function differing(draft: Filled, from: Filled): FeeTypeField[] {
  const fields: FeeTypeField[] = [];
  if (draft.title !== from.title) fields.push('title');
  if (draft.basis !== from.basis) fields.push('basis');
  if (draft.bearer !== from.bearer || !sameStates(draft.unitStates, from.unitStates)) fields.push('payer');
  if (draft.frequency !== from.frequency) fields.push('frequency');
  if (draft.lateFeeApplies !== from.lateFeeApplies) fields.push('penalty');
  return fields;
}

/**
 * What the clerk changed since the type on screen (or the blank draft, with none) filled the fields: the
 * values the draft would hold if no one had touched them.
 */
export function editedByClerk(draft: Filled, applied: FeeTypeView | null): FeeTypeField[] {
  const baseline: Filled = applied ? { ...UNTOUCHED, ...(feeTypeDefaults(applied) as Partial<Filled>) } : UNTOUCHED;
  return differing(draft, baseline);
}

/**
 * Picking `next`: the patch to apply, and which fields it would overwrite that the clerk had edited. A field
 * the clerk never touched changes without a word; one they did is asked about (`overwrites`), so a type never
 * quietly undoes a choice. Empty `overwrites` means apply at once.
 */
export function changeFeeType(
  draft: Filled,
  applied: FeeTypeView | null,
  next: FeeTypeView,
): { patch: ReturnType<typeof feeTypeDefaults>; overwrites: FeeTypeField[] } {
  const patch = feeTypeDefaults(next);
  const wouldBe: Filled = { ...draft, ...(patch as Partial<Filled>) };
  const edited = editedByClerk(draft, applied);
  const changing = differing(draft, wouldBe);
  return { patch, overwrites: FEE_TYPE_FIELDS.filter((field) => edited.includes(field) && changing.includes(field)) };
}

/**
 * The lines under the picker: the type's legal basis, whether it fixes the frequency, and whether it takes no late
 * penalty (the box is then locked off, BF-90). Pure, so tested.
 */
export function feeTypeLines(type: FeeTypeView | null): { legalBasis: string | null; frequencyFixed: boolean; penaltyLockedOff: boolean } {
  return { legalBasis: type?.legalBasis?.trim() || null, frequencyFixed: type !== null, penaltyLockedOff: type?.lateFeeApplies === false };
}
