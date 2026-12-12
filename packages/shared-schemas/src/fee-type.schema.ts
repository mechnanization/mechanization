import { z } from 'zod';
import { FEE_BASIS, FEE_BEARER, FEE_FREQUENCY, type FeeBasis, type FeeBearer, type FeeFrequency } from './fee.schema';

/**
 * «أنواع الرسوم» — the fees a municipality bills, as a managed list (migration
 * 0127; BF-27, BF-28; decision D6 of 2026-12-01, S5 of 2026-12-03;
 * docs/billing-charges-plan.md §2.1 and §6).
 *
 * A type carries what a notice's free title never could: its legal basis, its
 * frequency (one per type, so "once per period" has one meaning), who bears it
 * by default and on what basis, whether art. 109's late penalty applies, and the
 * budget line it reports under. A notice names its type (BF-29); the charges key
 * "once per fee type per period" on it (BF-10).
 *
 * The migration seeds two system types (القيمة التأجيرية, رسم صيانة الأرصفة
 * والمجارير); the manager adds the rest. A type is switched off, never deleted,
 * and one a notice was issued for keeps its frequency (`FEE_TYPE_FREQUENCY_IN_USE`,
 * and the trigger behind it).
 */

export const FEE_TYPE_NAME_MAX = 80;
export const FEE_TYPE_LEGAL_BASIS_MAX = 200;
export const FEE_TYPE_REVENUE_ARTICLE_MAX = 40;

const nameAr = z.string().trim().min(2, 'اكتب اسم الرسم').max(FEE_TYPE_NAME_MAX, 'الاسم طويل جداً');
/** Empty is none: the column refuses a blank, so the server stores NULL for it. */
const optionalText = (max: number) => z.string().trim().max(max, 'النص طويل جداً');
const sortOrder = z.coerce.number().int().min(0).max(10_000);
const frequency = z.enum(FEE_FREQUENCY);
const bearer = z.enum(FEE_BEARER);
const basis = z.enum(FEE_BASIS);

/** `POST fee-types` — a type the manager adds. */
export const createFeeTypeSchema = z.object({
  nameAr,
  /** Empty is none. */
  nameEn: optionalText(FEE_TYPE_NAME_MAX).optional(),
  /** As the law is cited: «القانون 60/1988، المادة 79». Empty is none. */
  legalBasis: optionalText(FEE_TYPE_LEGAL_BASIS_MAX).optional(),
  frequency,
  /** Absent is `OCCUPANT`, as on a notice. */
  defaultBearer: bearer.optional(),
  /** Absent or null: the clerk picks the basis on each notice. */
  defaultBasis: basis.nullable().optional(),
  /** Absent is true: art. 109 covers every fee. Off for a type that is not a fee under it. */
  lateFeeApplies: z.boolean().optional(),
  /** باب وبند الموازنة. Empty is none. */
  revenueArticle: optionalText(FEE_TYPE_REVENUE_ARTICLE_MAX).optional(),
  sortOrder: sortOrder.optional(),
});
export type CreateFeeTypeInput = z.infer<typeof createFeeTypeSchema>;

/**
 * `PATCH fee-types/:id` — only what is sent changes; `null` or empty clears an
 * optional text, `null` clears the default basis. The frequency of a type a
 * notice was issued for never changes (`FEE_TYPE_FREQUENCY_IN_USE`, S5).
 */
export const updateFeeTypeSchema = z
  .object({
    nameAr: nameAr.optional(),
    nameEn: optionalText(FEE_TYPE_NAME_MAX).nullable().optional(),
    legalBasis: optionalText(FEE_TYPE_LEGAL_BASIS_MAX).nullable().optional(),
    frequency: frequency.optional(),
    defaultBearer: bearer.optional(),
    defaultBasis: basis.nullable().optional(),
    lateFeeApplies: z.boolean().optional(),
    revenueArticle: optionalText(FEE_TYPE_REVENUE_ARTICLE_MAX).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: sortOrder.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), 'لا تغيير');
export type UpdateFeeTypeInput = z.infer<typeof updateFeeTypeSchema>;

/** `GET fee-types?includeInactive=true` — the screen that edits the list reads them all; a notice is offered the active ones. */
export const listFeeTypesQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type ListFeeTypesQuery = z.infer<typeof listFeeTypesQuerySchema>;

/** A fee type as every screen reads it. Ordered: system types first, then by `sortOrder` and name. */
export interface FeeTypeView {
  id: string;
  nameAr: string;
  nameEn: string | null;
  legalBasis: string | null;
  frequency: FeeFrequency;
  defaultBearer: FeeBearer;
  /** Null: the clerk picks it on the notice. */
  defaultBasis: FeeBasis | null;
  lateFeeApplies: boolean;
  revenueArticle: string | null;
  isSystem: boolean;
  isActive: boolean;
  sortOrder: number;
  /** How many notices were issued for it. Above 0, its frequency is fixed. */
  noticeCount: number;
}

/**
 * What one fee type brought in, from its charges (BF-78): every live charge of the type, whatever notice, fine
 * or penalty raised it. `charged` is what the charges asked; it is `collected` (their allocations, reversals
 * netted) plus `writtenOff` (what «شطب» forgave) plus `owed` (what the open ones still ask). A cancelled charge
 * was withdrawn and is left out. `feeTypeId` null: charges raised before their notice had a type.
 */
export interface FeeTypeRevenueRow {
  feeTypeId: string | null;
  nameAr: string | null;
  nameEn: string | null;
  revenueArticle: string | null;
  charges: number;
  charged: number;
  collected: number;
  writtenOff: number;
  owed: number;
}

/**
 * `GET fee-types/revenue`: the fees by type, then the bills that carry no charge (raised before 0129, an «ARR-»
 * old debt, a request's fee), read by their own columns, so the two together are the town's figures.
 */
export interface FeeTypeRevenue {
  byType: FeeTypeRevenueRow[];
  withoutCharges: { bills: number; charged: number; collected: number; writtenOff: number; owed: number };
}

/** A type's name in the page's language, the Arabic one when it has no English name. */
export function feeTypeName(type: Pick<FeeTypeView, 'nameAr' | 'nameEn'>, locale: string): string {
  return locale === 'en' && type.nameEn ? type.nameEn : type.nameAr;
}

/** The order every list of fee types is read in: system types first, then `sortOrder`, then the Arabic name. */
export function compareFeeTypes(
  a: Pick<FeeTypeView, 'isSystem' | 'sortOrder' | 'nameAr'>,
  b: Pick<FeeTypeView, 'isSystem' | 'sortOrder' | 'nameAr'>,
): number {
  if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  return a.nameAr.localeCompare(b.nameAr, 'ar');
}
