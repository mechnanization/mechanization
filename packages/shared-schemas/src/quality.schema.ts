import { z } from 'zod';
import { typeError } from './type-error';
import { uuid } from './primitives';

/**
 * «مراجعة الجودة» — the second pair of eyes on field records.
 *
 * Three things a supervisor does and one thing an officer does, each a small
 * input. The findings themselves are derived on the server and have no input.
 */

/**
 * What a supervisor can say was wrong when returning a record.
 *
 * Coded rather than free text so the officer's screen can point at the part of
 * the form, and so «how often is the area wrong» is a count rather than a
 * reading of sentences. The reason sentence is still required beside them.
 */
export const REVIEW_FIELD = [
  'NAME',
  'MOTHER_NAME',
  'PHONE',
  'HOUSEHOLD',
  'RESIDENCE',
  'PROPERTY',
  'OCCUPANCY_ROLE',
  'UNIT_LINK',
  'AREA',
  'UNIT_STATUS',
  'LANDLORD',
  'DUPLICATE',
  'OTHER',
] as const;
export type ReviewField = (typeof REVIEW_FIELD)[number];

/** What a re-check on the ground can find different. */
export const CHECK_DIFFERENCE = [
  'PERSON_NOT_THERE',
  'NAME',
  'PHONE',
  'HOUSEHOLD',
  'OCCUPANCY_ROLE',
  'UNIT_STATUS',
  'AREA',
  'UNIT_OR_BUILDING',
  'LANDLORD',
  'OTHER',
] as const;
export type CheckDifference = (typeof CHECK_DIFFERENCE)[number];

const reason = (message: string) =>
  z.string(typeError({ required: message })).trim().min(4, message).max(500, 'النص طويل جداً');

export const returnRecordSchema = z.object({
  reason: reason('يرجى كتابة ما يجب على الموظف تصحيحه'),
  fields: z.array(z.enum(REVIEW_FIELD)).min(1, 'اختر ما يحتاج إلى تصحيح').max(REVIEW_FIELD.length),
});
export type ReturnRecordInput = z.infer<typeof returnRecordSchema>;

export const drawSampleSchema = z
  .object({
    from: z.coerce.date(typeError({ invalid: 'تاريخ البداية غير صالح' })),
    to: z.coerce.date(typeError({ invalid: 'تاريخ النهاية غير صالح' })),
    /** Share of each officer's records in the period, never fewer than one where they filed any. */
    percent: z.coerce.number().int().min(1, 'النسبة ١٪ على الأقل').max(50, 'النسبة ٥٠٪ على الأكثر').default(5),
  })
  .refine((value) => value.from <= value.to, { message: 'تاريخ البداية بعد النهاية', path: ['from'] });
export type DrawSampleInput = z.infer<typeof drawSampleSchema>;

/**
 * Who may carry out a field re-check: the officers who register households,
 * and the reviewers. One list, because four places ask — the endpoint that
 * records the result, the task list that offers checks, the assignment that
 * hands one to a named person, and that assignment's select. When they
 * disagreed, a collector was offered checks the endpoint then refused.
 */
export const QUALITY_CHECK_ROLES = [
  'SUPER_ADMIN',
  'AUDITOR',
  'FIELD_INSPECTOR',
  'ADMINISTRATIVE_OFFICER',
] as const;

export const assignCheckSchema = z.object({ assignedToId: uuid.nullable() });
export type AssignCheckInput = z.infer<typeof assignCheckSchema>;

export const completeCheckSchema = z
  .object({
    result: z.enum(['MATCHES', 'DIFFERS']),
    differences: z.array(z.enum(CHECK_DIFFERENCE)).max(CHECK_DIFFERENCE.length).default([]),
    notes: z.string().trim().max(1000, 'الملاحظات طويلة جداً').optional(),
  })
  .superRefine((value, ctx) => {
    if (value.result === 'DIFFERS' && value.differences.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['differences'], message: 'اختر ما وجدته مختلفاً' });
    }
    if (value.result === 'DIFFERS' && !value.notes) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['notes'], message: 'اكتب ما وجدته على الأرض' });
    }
  });
export type CompleteCheckInput = z.infer<typeof completeCheckSchema>;

/** The kinds of finding the server derives. */
export const QUALITY_FINDING_KIND = [
  'DUPLICATE_CITIZEN',
  'HELD_AS_POSSIBLE_DUPLICATE',
  'OCCUPANT_HAS_LANDLORD_PHONE',
  'NEAR_DUPLICATE_BUILDINGS',
  'UNIT_STATUS_CONTRADICTION',
  /**
   * A flat the status rule has something to say about. HIGH: its records
   * disagree in a way that decides who pays (`settleUnitStatus` found a
   * conflict), and billing holds its occupancy fee. LOW: its stored status lags
   * what the rule decides; billing already uses the rule's. Not dismissable:
   * dismissing it would not change the bill, only hide why.
   */
  'UNIT_UNDER_REVIEW',
  /**
   * A co-owned flat whose saved «توزيع الرسم على المالكين» billing cannot
   * carry out (migration 0075). HIGH: «حسب الأسهم» with an owner's أسهم
   * missing, so every co-owner's bill is refused. MEDIUM: «مالك مسؤول» naming
   * someone who no longer owns it with an open file, so the flat is split
   * equally instead. Not dismissable, for `UNIT_UNDER_REVIEW`'s reason: it
   * closes when the أسهم are recorded or another method is chosen.
   */
  'OWNER_BILLING_BLOCKED',
  /**
   * A flat billed «حسب الأسهم» whose owners' recorded أسهم do not add up to
   * the register's 2400. Billing goes ahead — each owner pays their أسهم over
   * the sum (the decision of 2026-10-07, kept on 2026-10-12) — so a co-owner
   * missing from the census has their part billed to the others, and this is
   * how the office hears of it. MEDIUM, and dismissable: on a building nobody
   * has partitioned the 2400 cover the whole building, and a flat's owners can
   * legitimately hold less of it.
   */
  'OWNER_SHARES_INCOMPLETE',
  'BUILDING_WITHOUT_PIN',
  'UNITS_WITHOUT_AREA',
  'UNLINKED_LANDLORDS',
  /**
   * A building labelled «متضررة من الحرب وغير مسكونة» or «مهدوم» whose units
   * are still billed, because no damage reading says «غير صالحة للسكن». The
   * label exempts nothing; the reading does (decision of 2026-10-07). HIGH:
   * someone is billed for a home the register itself calls uninhabitable.
   */
  'UNINHABITED_WITHOUT_READING',
  /**
   * A «منزل» card on a structure that now holds more than one unit (decision
   * D28). The card names no unit; it claims the one unit of a one-unit
   * structure, so once there are two it claims nothing the census can see —
   * the household's occupancy is not released (`CensusSyncService` holds it as
   * unresolved), but it is not backed either, and recording them on another
   * unit would open a second card. HIGH, not dismissable: the house-growth
   * question converts such cards as they arise, so one here came from an older
   * client or from before the question existed, and the fix is to make it a
   * «مبنى» card naming its flat.
   */
  'HOUSE_CARD_ON_MULTI_UNIT_BUILDING',
  /**
   * A home whose «عدد طوابق المسكن» looks wrong (decision D28): one
   * owner-occupier recorded in two flats stacked on each other (a duplex
   * recorded as two flats — «دمج كدوبلكس» corrects it), a «دوبلكس» note on a
   * one-level unit, or a house with more storeys than its unit's levels. Each
   * changes a per-roof bill. MEDIUM (LOW for a note), and dismissable: a family
   * can own and live in two separate flats, and an upper storey can be unbuilt.
   */
  'UNIT_LEVELS_TO_CONFIRM',
  /**
   * A unit whose fee exemption ran past its last day and was never lifted
   * (migration 0104; decision 1 of 2026-11-16). Billing already charges it
   * again (`isFeeExemptOn`); the whitelist still lists it until someone lifts
   * it or sets a new last day. MEDIUM, not dismissable: it closes when the
   * exemption is lifted or renewed. No job lifts it.
   */
  'FEE_EXEMPTION_ENDED',
  /**
   * An active recurring notice for one named citizen whose file is archived or
   * merged into another (BF-61, audit finding 17). The run bills nobody for it —
   * an archived file takes no new fees — and records the period SKIPPED, never
   * FAILED, so a real failure is not lost among nightly false alarms; this is
   * where the office hears of it, once, not once a night. LOW, and dismissable:
   * keeping the notice for a file that may be restored is a choice. It closes
   * when the notice is stopped («إيقاف الإشعار») or the file restored.
   */
  'RECURRING_NOTICE_ON_CLOSED_FILE',
  /**
   * A building with flats that read «شاغرة» or «قيد الإنجاز» and no «تأكيد
   * الشغور» this calendar year (BF-2A, D8): their occupancy fee is held until an
   * officer confirms them. One per building and year, counting its flats, so a
   * town of empty flats is a list of buildings to walk, not hundreds of rows;
   * the flats themselves are on «قوائم العمل الميداني» › «شغور بحاجة إلى تأكيد».
   * MEDIUM, not dismissable: it closes when the last of them is confirmed, or
   * found occupied.
   */
  'VACANCIES_TO_CONFIRM',
] as const;
export type QualityFindingKind = (typeof QUALITY_FINDING_KIND)[number];

export const dismissFindingSchema = z.object({
  kind: z.enum(QUALITY_FINDING_KIND),
  subjectKey: z.string().trim().min(1).max(500),
  reason: reason('يرجى ذكر سبب اعتبارها ليست مشكلة'),
});
export type DismissFindingInput = z.infer<typeof dismissFindingSchema>;

export function qualityLabels(locale: string) {
  const en = locale === 'en';
  return {
    reviewField: {
      NAME: en ? 'Name' : 'الاسم',
      MOTHER_NAME: en ? "Mother's name" : 'اسم الأم',
      PHONE: en ? 'Phone / WhatsApp' : 'الهاتف / الواتساب',
      HOUSEHOLD: en ? 'Household' : 'أفراد الأسرة',
      RESIDENCE: en ? 'Residence' : 'الإقامة',
      PROPERTY: en ? 'Property details' : 'بيانات العقار',
      OCCUPANCY_ROLE: en ? 'Occupancy role' : 'صفة الإشغال',
      UNIT_LINK: en ? 'Building / unit link' : 'ربط المبنى والوحدة',
      AREA: en ? 'Area' : 'المساحة',
      UNIT_STATUS: en ? 'Unit status' : 'حالة الوحدة',
      LANDLORD: en ? 'Landlord' : 'المالك',
      DUPLICATE: en ? 'Duplicate record' : 'سجل مكرر',
      OTHER: en ? 'Other' : 'أخرى',
    } satisfies Record<ReviewField, string>,
    checkDifference: {
      PERSON_NOT_THERE: en ? 'Person not found there' : 'الشخص غير موجود في المكان',
      NAME: en ? 'Name' : 'الاسم',
      PHONE: en ? 'Phone' : 'الهاتف',
      HOUSEHOLD: en ? 'Household' : 'أفراد الأسرة',
      OCCUPANCY_ROLE: en ? 'Occupancy role' : 'صفة الإشغال',
      UNIT_STATUS: en ? 'Unit status' : 'حالة الوحدة',
      AREA: en ? 'Area' : 'المساحة',
      UNIT_OR_BUILDING: en ? 'Unit or building' : 'الوحدة أو المبنى',
      LANDLORD: en ? 'Landlord' : 'المالك',
      OTHER: en ? 'Other' : 'أخرى',
    } satisfies Record<CheckDifference, string>,
    findingKind: {
      DUPLICATE_CITIZEN: en ? 'Same person filed twice' : 'شخص مسجَّل مرتين',
      HELD_AS_POSSIBLE_DUPLICATE: en ? 'Filed offline, looks registered' : 'سجل وصل دون اتصال ويبدو مسجَّلاً',
      OCCUPANT_HAS_LANDLORD_PHONE: en ? "Occupant carries the owner's number" : 'رقم الشاغل هو رقم المالك',
      NEAR_DUPLICATE_BUILDINGS: en ? 'Buildings metres apart on one parcel' : 'مبانٍ متلاصقة على العقار نفسه',
      UNIT_STATUS_CONTRADICTION: en ? 'Unit and owner card disagree' : 'حالة الوحدة تخالف بطاقة المالك',
      UNIT_UNDER_REVIEW: en ? 'Unit status to review' : 'حالة الوحدة للمراجعة',
      OWNER_BILLING_BLOCKED: en ? 'Co-owner billing not applied' : 'توزيع على المالكين لا يُطبَّق',
      OWNER_SHARES_INCOMPLETE: en ? 'Owners’ shares do not add up to 2400' : 'أسهم المالكين لا تبلغ 2400',
      BUILDING_WITHOUT_PIN: en ? 'Building with no entrance pin' : 'مبنى بلا مدخل مُثبت',
      UNITS_WITHOUT_AREA: en ? 'Occupied units with no area' : 'وحدات مشغولة بلا مساحة',
      UNLINKED_LANDLORDS: en ? 'Owners named but not linked' : 'مالكون مذكورون غير مربوطين',
      UNINHABITED_WITHOUT_READING: en
        ? 'Labelled uninhabited, still billed'
        : 'مبنى مصنَّف غير مسكون وما زال يُفوتر',
      HOUSE_CARD_ON_MULTI_UNIT_BUILDING: en
        ? 'House card on a building with several units'
        : 'بطاقة «منزل» على مبنى من عدّة وحدات',
      UNIT_LEVELS_TO_CONFIRM: en ? 'Levels of a home to confirm' : 'عدد طوابق مسكن للتأكيد',
      FEE_EXEMPTION_ENDED: en ? 'Fee exemption ended, not lifted' : 'إعفاء من الرسوم انتهى ولم يُرفع',
      RECURRING_NOTICE_ON_CLOSED_FILE: en
        ? 'Recurring notice on an archived or merged file'
        : 'إشعار متكرر على ملف مؤرشف أو مدموج',
      VACANCIES_TO_CONFIRM: en ? 'Vacancies to confirm this year' : 'شغور بحاجة إلى تأكيد هذه السنة',
    } satisfies Record<QualityFindingKind, string>,
    /**
     * What the re-check found, as one word.
     *
     * Shared rather than written where it is shown: the check panel and the
     * activity trail must call the same outcome by the same name, or an
     * auditor reading «مختلف» on one screen and something else on the other
     * has to work out whether they are the same thing.
     */
    checkResult: {
      MATCHES: en ? 'Matches' : 'مطابق',
      DIFFERS: en ? 'Differs' : 'مختلف',
    } satisfies Record<'MATCHES' | 'DIFFERS', string>,
  };
}
