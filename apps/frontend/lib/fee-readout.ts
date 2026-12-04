import type { FeeBasis, FeeBearer } from '@mechanization/shared-schemas';

/*
  The one-line readouts on the fee's step «الرسم» (BF-31, D3-476): what the amount is *per*, and who pays.

  A clerk who picks a basis or a bearer is deciding what a few hundred households owe, and the bare names
  («المبلغ × عدد الوحدات», «الشاغل») did not say it. Each readout is a pure function of the draft that returns the
  key of its sentence, never the sentence: the words live in `fees.issueForm.readout` in both languages and the
  step draws them, so the rule and its wording cannot drift apart in one file.
*/

/** The key under `fees.issueForm.readout.count`: what one charge is per. */
type CountReadout = 'flat' | 'perUnit' | 'perArea' | 'tiered';

/** The key under `fees.issueForm.readout.nature`: who pays. */
type NatureReadout = 'occupant' | 'owner';

const COUNT: Record<FeeBasis, CountReadout> = {
  FLAT: 'flat',
  PER_UNIT: 'perUnit',
  PER_AREA: 'perArea',
  TIERED_AREA: 'tiered',
};

const NATURE: Record<FeeBearer, NatureReadout> = {
  OCCUPANT: 'occupant',
  OWNER: 'owner',
};

/**
 * The two lines for a basis and a bearer. The nature is null under FLAT: a flat fee charges a person, the register
 * is never asked what they hold, and the step does not ask who bears it, so the kept choice must not speak.
 */
export function feeReadout(draft: { basis: FeeBasis; bearer: FeeBearer }): { count: CountReadout; nature: NatureReadout | null } {
  return {
    count: COUNT[draft.basis],
    nature: draft.basis === 'FLAT' ? null : NATURE[draft.bearer],
  };
}
