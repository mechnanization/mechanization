import type { ErrorParams } from '@mechanization/shared-schemas';
import {
  planMerge,
  type FormOrder,
  type MergePlan,
  type PlanCard,
  type PlanPerson,
  type PlanRegistration,
} from './citizen-merge.plan';

/**
 * A second filing attached to a file carries the earlier filings' open cards
 * forward (BF-62; S8, the user's decision of 2026-12-03;
 * docs/billing-charges-plan.md §3.7).
 *
 * The whole system reads a person's file as their newest filing — billing
 * (`holdingsOf`), the citizen file, the edit form, and the census sync, which
 * on the next edit ends every spell the newest filing does not claim. A filing
 * attached to an existing file (`ATTACHED`, the same document number and name)
 * used to leave the earlier filing's cards behind it: unbilled, unseen, and
 * ended by the next save. Now they move onto the new filing, by the rules
 * «دمج ملفين» moves a merged file's cards with — **the same planner**
 * (`planMerge`), the earlier filings standing as the absorbed side and the new
 * one as the file that stays:
 *
 *  - a card the new filing does not restate moves onto it, and keeps crediting
 *    the officer who filed it (`filedRegistrationId`);
 *  - a flat restated on both, in the same role, keeps the new filing's copy, and
 *    the earlier copy ends «سُجِّل خطأً» (a row, or a منزل card; a card left with
 *    no current row ends with it);
 *  - an owner on one and a tenant on the other refuses the filing, naming the
 *    flat; so does an earlier copy a tenant's link wrote (ending it would leave
 *    «إلغاء الربط» reverting a row that is no longer what it wrote), and a file
 *    that would hold more cards than the edit form shows;
 *  - the «غير مؤكَّد» flags follow their cards to their new positions.
 *
 * The person's row is not touched: an attach changes nothing on the file but
 * what it adds (the repository's rule), so no field is filled or compared, and
 * no census spell moves — they are already this person's.
 */

/** The id the earlier filings are planned under, so `planMerge` reads them as the other side. */
const EARLIER_SIDE = '00000000-0000-4000-8000-0000000000e1';

/** The blocks that refuse an attach; the rest are a merge's own (two people) and cannot arise here. */
const REFUSING = new Set(['ROLE_CONFLICT', 'LINKED_DUPLICATE', 'TOO_MANY_CARDS']);

export interface CarryForwardInput {
  person: PlanPerson;
  /** The filing just attached — the file from now on. */
  newRegistrationId: string;
  /** Every registration of the person, the new one included. */
  registrations: readonly PlanRegistration[];
  /** Every card on those registrations, current and ended. */
  cards: readonly PlanCard[];
  formOrder: ReadonlyMap<string, FormOrder>;
  /** Cards a tenant's link wrote (a row it added, or a card it minted). */
  linkWrittenCardIds: ReadonlySet<string>;
  unitCode: (unitId: string) => string | null;
  buildingCode: (buildingId: string) => string | null;
  singleUnitOf: (buildingId: string) => string | null;
}

/** Why an attach is refused: the first block, with what its message names. */
export interface CarryForwardRefusal {
  reason: 'ROLE' | 'LINK' | 'TOO_MANY';
  params: ErrorParams;
}

export interface CarryForwardPlan {
  refusal: CarryForwardRefusal | null;
  /** Nothing to do: no earlier filing holds a current card. */
  empty: boolean;
  cardMoves: MergePlan['cardMoves'];
  rowEnds: MergePlan['rowEnds'];
  cardEnds: MergePlan['cardEnds'];
  /** A filing's flags afterwards, against the order its cards and rows actually have; null where untouched. */
  flagsFor: MergePlan['flagsFor'];
}

export function planCarryForward(input: CarryForwardInput): CarryForwardPlan {
  const earlier = (registrationId: string) => registrationId !== input.newRegistrationId;
  const empty = !input.cards.some((card) => !card.endedAt && earlier(card.registrationId));

  const plan = planMerge({
    keep: input.person,
    // The same person under the other side's id. No reference: a «سجل مشابه» is never answered by one's own file.
    absorb: { ...input.person, id: EARLIER_SIDE, referenceNumber: null },
    keepMerged: false,
    absorbMerged: false,
    registrations: input.registrations.map((registration) =>
      earlier(registration.id) ? { ...registration, citizenId: EARLIER_SIDE } : registration,
    ),
    cards: input.cards,
    spells: [],
    formOrder: input.formOrder,
    linkWritten: { cardIds: input.linkWrittenCardIds, spellIds: new Set() },
    unitCode: input.unitCode,
    buildingCode: input.buildingCode,
    singleUnitOf: input.singleUnitOf,
  });

  const block = plan.blocks.find((entry) => REFUSING.has(entry.code));
  const refusal: CarryForwardRefusal | null = block
    ? {
        reason: block.code === 'ROLE_CONFLICT' ? 'ROLE' : block.code === 'LINKED_DUPLICATE' ? 'LINK' : 'TOO_MANY',
        params: {
          hasLabel: block.refusal.params?.hasLabel ?? 'no',
          label: block.refusal.params?.label ?? '',
          count: block.refusal.params?.count ?? 0,
          max: block.refusal.params?.max ?? 0,
        },
      }
    : null;

  return {
    refusal,
    empty,
    cardMoves: plan.cardMoves,
    rowEnds: plan.rowEnds,
    cardEnds: plan.cardEnds,
    flagsFor: plan.flagsFor,
  };
}
