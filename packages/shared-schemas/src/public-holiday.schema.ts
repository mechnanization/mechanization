import { z } from 'zod';
import { businessDay } from './primitives';

/**
 * «العطل الرسمية» — the days the municipality's office is closed (migration 0132; BF-80, found in BF-42;
 * docs/billing-charges-plan.md §8).
 *
 * Art. 107 gives two months to pay; a period that ends on a day the office is closed runs to the next working
 * day. Saturday and Sunday are never working days (the product owner's decision of 2026-12-06); this list adds
 * the public holidays, which the manager keeps: a year's list can be entered ahead, and an Eid's day when it is
 * announced. The nightly late-penalty job reads it, so a day added after a month was counted lowers the penalty
 * by the same history rule as a receipt dated earlier.
 */

export const PUBLIC_HOLIDAY_NAME_MAX = 80;

const nameAr = z.string().trim().min(2, 'اكتب اسم العطلة').max(PUBLIC_HOLIDAY_NAME_MAX, 'الاسم طويل جداً');
/** Empty is none: the column refuses a blank, so the server stores NULL for it. */
const nameEn = z.string().trim().max(PUBLIC_HOLIDAY_NAME_MAX, 'الاسم طويل جداً');

/** `POST public-holidays` — a day the manager adds. */
export const createPublicHolidaySchema = z.object({
  /** `YYYY-MM-DD`, listed once (`PUBLIC_HOLIDAY_DAY_TAKEN`). */
  day: businessDay,
  nameAr,
  /** Empty is none. */
  nameEn: nameEn.optional(),
});
export type CreatePublicHolidayInput = z.infer<typeof createPublicHolidaySchema>;

/** `PATCH public-holidays/:id` — only what is sent changes; `null` or empty clears the English name. */
export const updatePublicHolidaySchema = z
  .object({
    day: businessDay.optional(),
    nameAr: nameAr.optional(),
    nameEn: nameEn.nullable().optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), 'لا تغيير');
export type UpdatePublicHolidayInput = z.infer<typeof updatePublicHolidaySchema>;

/** A listed day as the screen reads it, oldest first. */
export interface PublicHolidayView {
  id: string;
  /** `YYYY-MM-DD`. */
  day: string;
  nameAr: string;
  nameEn: string | null;
}

/** A holiday's name in the page's language, the Arabic one when it has no English name. */
export function publicHolidayName(holiday: Pick<PublicHolidayView, 'nameAr' | 'nameEn'>, locale: string): string {
  return locale === 'en' && holiday.nameEn ? holiday.nameEn : holiday.nameAr;
}
