import { z } from 'zod';
import { normalizeDigits } from './primitives';

/**
 * What a municipality writes on the Home screen of Day3ati's residents' app:
 * urgent notices, useful numbers and polls (MECH Sprint 6, D3-496, D3-503,
 * D3-509). Day3ati keeps the data; these are the shapes that cross our API, and
 * they carry Day3ati's own field names and limits (its OpenAPI, and its refusals
 * as staging answered them on 2026-12-21), so a body is passed on as it is.
 *
 * A rule that depends on the clock (a poll ends in the future) is the screen's
 * and Day3ati's, not a schema's.
 */

/** Why the screens are not offered to the signed-in account. `NOT_AN_EDITOR` is the account's, the others the municipality's. */
export interface HomeContentAvailability {
  enabled: boolean;
  reason: 'NOT_CONFIGURED' | 'NOT_LINKED' | 'NOT_AN_EDITOR' | null;
}

export const HOME_NOTICE_KIND = ['water', 'electricity', 'road', 'other'] as const;
export type HomeNoticeKind = (typeof HOME_NOTICE_KIND)[number];

export const HOME_NOTICE_TITLE_MAX = 100;
export const HOME_NOTICE_DETAIL_MAX = 140;
export const USEFUL_NUMBER_LABEL_MAX = 40;
export const USEFUL_NUMBER_MAX = 20;
/** Day3ati keeps the order as an int32 and takes any of them, negatives too (staging, 2026-12-22). */
export const USEFUL_NUMBER_ORDER_MIN = -2_147_483_648;
export const USEFUL_NUMBER_ORDER_MAX = 2_147_483_647;
export const HOME_POLL_QUESTION_MAX = 160;
export const HOME_POLL_OPTION_MAX = 60;
export const HOME_POLL_OPTIONS_MIN = 2;
export const HOME_POLL_OPTIONS_MAX = 4;

/** A text in the three languages; Arabic always, the others when someone wrote them. */
export interface HomeText {
  ar: string;
  en: string | null;
  fr: string | null;
}

const TOO_LONG = 'النص طويل جداً';

const translation = (max: number) =>
  z
    .string()
    .trim()
    .max(max, TOO_LONG)
    .nullish()
    .transform((value) => value || null);

const text = (max: number) =>
  z.object({
    ar: z.string({ error: 'النص بالعربية مطلوب' }).trim().min(1, 'النص بالعربية مطلوب').max(max, TOO_LONG),
    en: translation(max),
    fr: translation(max),
  });

const instant = z.iso.datetime({ offset: true, error: 'الموعد غير صالح' });

export const homeNoticeSchema = z
  .object({
    kind: z.enum(HOME_NOTICE_KIND, { error: 'نوع التنبيه غير صالح' }),
    title: text(HOME_NOTICE_TITLE_MAX),
    /** `null` for none. Written in any language, it needs its Arabic. */
    detail: text(HOME_NOTICE_DETAIL_MAX).nullable(),
    startsAt: instant,
    endsAt: instant,
  })
  .refine((notice) => Date.parse(notice.endsAt) > Date.parse(notice.startsAt), {
    path: ['endsAt'],
    message: 'يجب أن ينتهي التنبيه بعد أن يبدأ',
  });
export type HomeNoticeInput = z.infer<typeof homeNoticeSchema>;

export interface HomeNoticeView extends HomeNoticeInput {
  id: string;
  /** Day3ati's answer: it shows one notice at a time, the latest to start of those inside their window. */
  isShownNow: boolean;
}

/** Digits, a leading + and single spaces, at least three digits: a short code (125) or a full number. */
const PHONE = /^\+?\d(?: ?\d){2,}$/;

export const usefulNumberSchema = z.object({
  label: text(USEFUL_NUMBER_LABEL_MAX),
  /** Day3ati takes digits and spaces only, so «٠٣/١٢٣٤٥٦» is sent as `03 123456`. */
  number: z
    .string({ error: 'الرقم مطلوب' })
    .transform((value) => normalizeDigits(value).replace(/[\s\-/.()]+/g, ' ').trim())
    .pipe(z.string().max(USEFUL_NUMBER_MAX, TOO_LONG).regex(PHONE, 'رقم الهاتف غير صالح')),
  sortOrder: z
    .number({ error: 'الترتيب مطلوب' })
    .int('الترتيب عدد صحيح')
    .min(USEFUL_NUMBER_ORDER_MIN, 'الترتيب أصغر من المسموح')
    .max(USEFUL_NUMBER_ORDER_MAX, 'الترتيب أكبر من المسموح'),
  isActive: z.boolean({ error: 'الحالة مطلوبة' }),
});
export type UsefulNumberInput = z.infer<typeof usefulNumberSchema>;

export interface UsefulNumberView extends UsefulNumberInput {
  id: string;
}

export const homePollSchema = z.object({
  question: text(HOME_POLL_QUESTION_MAX),
  endsAt: instant,
  options: z
    .array(text(HOME_POLL_OPTION_MAX))
    .min(HOME_POLL_OPTIONS_MIN, 'للاستطلاع جوابان على الأقل')
    .max(HOME_POLL_OPTIONS_MAX, 'للاستطلاع أربعة أجوبة على الأكثر'),
});
export type HomePollInput = z.infer<typeof homePollSchema>;

export interface HomePollView {
  id: string;
  question: HomeText;
  endsAt: string;
  isOpen: boolean;
  totalVotes: number;
  /** In display order. */
  options: Array<{ id: string; label: HomeText; votes: number }>;
}

/** Day3ati's reasons for refusing a field, as the form words them (`homeContent.problems`). */
export const HOME_CONTENT_FIELD_PROBLEMS = {
  'community.arabic_text_required': 'required',
  'community.text_too_long': 'tooLong',
  'community.invalid_time_window': 'endBeforeStart',
  'community.invalid_phone_number': 'invalidNumber',
  'community.poll_ends_in_past': 'endInPast',
  'community.invalid_option_count': 'optionCount',
} as const;
export type HomeContentFieldProblem = (typeof HOME_CONTENT_FIELD_PROBLEMS)[keyof typeof HOME_CONTENT_FIELD_PROBLEMS];

/** One entry of a refused form's `details`; `code` is Day3ati's reason when it gave one. */
export interface HomeContentFieldError {
  path: string;
  message: string;
  code?: string;
}
