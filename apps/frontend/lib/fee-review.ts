import type { FeeFrequency, FeeNoticePreviewResult, FeePreviewPayerRow, FeePayerRoleKind } from '@mechanization/shared-schemas';
import { buildCsv } from '@/lib/csv';
import type { NoticeDraft } from '@/lib/fee-notice-draft';

/*
  «المراجعة» (BF-34, D3-479): the notice read back before «إصدار». Everything on it that is a number comes from the
  preview (acceptance 2: no client arithmetic beyond formatting), so what is here is the little that is not a number:
  which sentence to say, and how a list of payers becomes a file. Pure, so each is tested without a screen.
*/

/**
 * The units the notice charges, each once: the sum of one grouping of the preview's breakdowns, since every unit sits
 * under exactly one key of each. Null under FLAT, whose charge is a person's and has no unit to count.
 */
export function chargedUnitsOf(result: Pick<FeeNoticePreviewResult, 'breakdowns'>): number | null {
  const rows = result.breakdowns.byUnitType;
  return rows.length === 0 ? null : rows.reduce((sum, row) => sum + row.units, 0);
}

type ReviewSentenceVariant = 'units' | 'flat' | 'none';

export interface ReviewSentence {
  /** Which sentence: with the units when the notice has them, without under FLAT, and the one a notice that bills nobody gets. */
  variant: ReviewSentenceVariant;
  title: string;
  people: number;
  units: number;
  total: number;
  dueDate: string;
  /** Set for a notice that recurs: the sentence ends by saying how often. */
  repeats: FeeFrequency | null;
}

/**
 * The one sentence that opens the review: what is issued, to how many people, for how many units, for how much, due
 * when, and whether it repeats. Written from the draft (the name, the due date, the frequency) and the preview (every
 * figure), as «سيُصدَر رسم «النظافة» السنوي على 1,240 شخصاً عن 1,612 وحدة، بمجموع 412,000,000 ل.ل…».
 */
export function reviewSentence(draft: NoticeDraft, result: FeeNoticePreviewResult): ReviewSentence {
  const units = chargedUnitsOf(result);
  const people = result.people.charged;
  return {
    variant: people === 0 ? 'none' : units === null ? 'flat' : 'units',
    title: draft.title.trim(),
    people,
    units: units ?? 0,
    total: result.expectedRevenue,
    dueDate: draft.dueDate,
    repeats: draft.frequency === 'ONCE' ? null : draft.frequency,
  };
}

/** A part of a unit as «1/3», or null for a whole one: nothing to say when a person pays the unit alone. */
export function partText(part: { numerator: number; denominator: number }): string | null {
  return part.numerator === part.denominator ? null : `${part.numerator}/${part.denominator}`;
}

/**
 * The payer list as a file for the council (BF-34): the name, the units, the amount and the roles, every cell through
 * `csvCell`, which holds back a formula (a name is typed by whoever filed the citizen, and a spreadsheet runs one).
 * No رقم مرجعي: the row does not carry it.
 */
export function payersCsv(
  rows: readonly FeePreviewPayerRow[],
  words: { name: string; units: string; amount: string; roles: string; role: Record<FeePayerRoleKind, string>; separator: string },
): string {
  return buildCsv(
    [words.name, words.units, words.amount, words.roles],
    rows.map((row) => [row.name, row.units, row.amount, row.roles.map((role) => words.role[role]).join(words.separator)]),
  );
}
