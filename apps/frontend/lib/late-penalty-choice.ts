import { normalizeDigits } from '@mechanization/shared-schemas';

/*
  Art. 109's late penalty, chosen per billing (0134, BF-89/BF-90): whether this notice's or this charge's bills take
  one, and at what rate a month. The server fixes both on every bill at issue; a bill keeps them whatever happens to
  the setting after. Pure, so the form, the review and the tests read the same rules.
*/

/** The choice as the form holds it: the box, and the rate as typed («2», «2.5», «٣»). */
export interface LatePenaltyChoice {
  lateFeeApplies: boolean;
  /** As typed; '' until the municipality's rate is read and seeded into it (`seedRate`). */
  latePenaltyPercent: string;
}

/** A choice before anything is typed: the box ticked, the rate waiting for the setting. */
export const LATE_PENALTY_DEFAULT: LatePenaltyChoice = { lateFeeApplies: true, latePenaltyPercent: '' };

/** The typed rate as a number: '' is none (the server takes the setting), anything unreadable is NaN, which the schema refuses. */
export function typedRate(text: string): number | undefined {
  const trimmed = normalizeDigits(text.trim()).replace('٫', '.');
  return trimmed === '' ? undefined : Number(trimmed);
}

/**
 * What goes on the wire: the box always (so the server never guesses), and the rate only while the penalty applies
 * and a rate is typed. With the box unticked no rate is sent; the server keeps its setting on the bill, unused.
 */
export function latePenaltyPayload(choice: LatePenaltyChoice): { lateFeeApplies: boolean; latePenaltyPercent?: number } {
  if (!choice.lateFeeApplies) return { lateFeeApplies: false };
  const rate = typedRate(choice.latePenaltyPercent);
  return rate === undefined ? { lateFeeApplies: true } : { lateFeeApplies: true, latePenaltyPercent: rate };
}

/** The municipality's rate as the field shows it once read: «2», «2.5». */
export function rateText(rate: number): string {
  return String(Number(rate.toFixed(2)));
}

/**
 * The rate field starts at the setting: a draft whose rate is still empty takes it. Null when there is nothing to
 * seed (no setting read, or the clerk has typed one), so a later read never overwrites what was typed.
 */
export function seedRate(choice: LatePenaltyChoice, setting: number | null | undefined): string | null {
  if (setting === null || setting === undefined || choice.latePenaltyPercent !== '') return null;
  return rateText(setting);
}

/** How the review reads the choice back: «بلا غرامة تأخير», «غرامة تأخير 3% شهرياً», or the municipality's rate when none was typed. */
export type LatePenaltyReadout = { kind: 'none' } | { kind: 'rate'; rate: string } | { kind: 'municipal' };

export function latePenaltyReadout(choice: LatePenaltyChoice): LatePenaltyReadout {
  if (!choice.lateFeeApplies) return { kind: 'none' };
  const rate = typedRate(choice.latePenaltyPercent);
  return rate === undefined || !Number.isFinite(rate) ? { kind: 'municipal' } : { kind: 'rate', rate: rateText(rate) };
}

/**
 * What «إشعارات الرسوم» marks on a notice: none taken, or a rate other than the municipality's today. Null for a notice
 * that follows the setting, or from a server that sends neither field (read as on, at the setting).
 */
export function noticePenaltyMark(
  notice: { lateFeeApplies?: boolean; latePenaltyPercent?: number },
  setting: number | null | undefined,
): LatePenaltyReadout | null {
  if (notice.lateFeeApplies === false) return { kind: 'none' };
  if (notice.latePenaltyPercent === undefined || setting === null || setting === undefined) return null;
  return Math.round(notice.latePenaltyPercent * 100) === Math.round(setting * 100) ? null : { kind: 'rate', rate: rateText(notice.latePenaltyPercent) };
}
