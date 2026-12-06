import { z } from 'zod';
import { ADJUSTMENT_REASON_MIN, municipalToday } from './cash-policy';
import { positiveMoneyAmount } from './money-amount';
import { businessDay, uuid } from './primitives';
import { propertyNumberField } from './property.schema';
import { typeError } from './type-error';

/**
 * «غرامة مخالفة» — a fine decided, not computed (migration 0130; BF-40, BF-41; decisions D9–D11 of 2026-12-01, S4 of
 * 2026-12-03; docs/billing-charges-plan.md §7). It comes from a municipal-police «محضر ضبط» (decree-law 118/1977 art. 74) or
 * from a council or court decision, and is handled apart from a fee:
 *
 *  1. A clerk **records** it: the person, the type, the amount, the reference (required), the date of the violation, an
 *     optional property. It is `PENDING_APPROVAL` and owes nothing.
 *  2. The manager **approves** it: it takes its «FIN-YYMM-NNNN» number and raises one bill and one `FINE` charge, under its
 *     own revenue line, never penalised.
 *  3. It is **cancelled** only with a reason, before or after approval, and then owes nothing but keeps its record. Once money
 *     is on its bill the receipts are reversed first, as for any bill.
 *
 * «أنواع المخالفات» is the manager's list of what a fine may be for, beside «أنواع الرسوم»: a name, its legal basis, an
 * optional default amount and the revenue line it reports under; switched off, never deleted.
 */

export const VIOLATION_TYPE_NAME_MAX = 80;
export const VIOLATION_TYPE_TEXT_MAX = 200;
export const VIOLATION_FINE_REFERENCE_MAX = 80;
export const VIOLATION_FINE_REASON_MAX = 500;
/** The largest fine: the column holds `DECIMAL(14,2)`. */
export const VIOLATION_FINE_AMOUNT_MAX = 999_999_999_999;
export const VIOLATION_FINES_PAGE_DEFAULT = 25;
export const VIOLATION_FINES_PAGE_MAX = 100;

export const VIOLATION_FINE_STATUS = ['PENDING_APPROVAL', 'APPROVED', 'CANCELLED'] as const;
export type ViolationFineStatus = (typeof VIOLATION_FINE_STATUS)[number];

// ───────────────────────────────  the types  ───────────────────────────────

const typeName = z.string().trim().min(2, 'اكتب اسم المخالفة').max(VIOLATION_TYPE_NAME_MAX, 'الاسم طويل جداً');
/** Empty is none: the column refuses a blank, so the server stores NULL for it. */
const optionalText = (max: number) => z.string().trim().max(max, 'النص طويل جداً');
const sortOrder = z.coerce.number().int().min(0).max(10_000);

/** `POST violation-types` — a kind of violation the manager adds. */
export const createViolationTypeSchema = z.object({
  nameAr: typeName,
  nameEn: optionalText(VIOLATION_TYPE_NAME_MAX).optional(),
  /** The text the fine rests on: «مرسوم اشتراعي 118/1977، المادة 74». Empty is none. */
  legalBasis: optionalText(VIOLATION_TYPE_TEXT_MAX).optional(),
  /** What the form starts the amount at; a clerk may change it. Absent is none. */
  defaultAmount: positiveMoneyAmount(VIOLATION_FINE_AMOUNT_MAX).nullable().optional(),
  /** باب وبند الموازنة the fine reports under. Empty is none. */
  revenueArticle: optionalText(VIOLATION_TYPE_TEXT_MAX).optional(),
  sortOrder: sortOrder.optional(),
});
export type CreateViolationTypeInput = z.infer<typeof createViolationTypeSchema>;

/** `PATCH violation-types/:id` — only what is sent changes; `null` or empty clears an optional field. */
export const updateViolationTypeSchema = z
  .object({
    nameAr: typeName.optional(),
    nameEn: optionalText(VIOLATION_TYPE_NAME_MAX).nullable().optional(),
    legalBasis: optionalText(VIOLATION_TYPE_TEXT_MAX).nullable().optional(),
    defaultAmount: positiveMoneyAmount(VIOLATION_FINE_AMOUNT_MAX).nullable().optional(),
    revenueArticle: optionalText(VIOLATION_TYPE_TEXT_MAX).nullable().optional(),
    isActive: z.boolean().optional(),
    sortOrder: sortOrder.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), 'لا تغيير');
export type UpdateViolationTypeInput = z.infer<typeof updateViolationTypeSchema>;

/** `GET violation-types?includeInactive=true` — the screen that edits the list reads them all; a fine is offered the active ones. */
export const listViolationTypesQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => value === 'true'),
});
export type ListViolationTypesQuery = z.infer<typeof listViolationTypesQuerySchema>;

export interface ViolationTypeView {
  id: string;
  nameAr: string;
  nameEn: string | null;
  legalBasis: string | null;
  defaultAmount: number | null;
  revenueArticle: string | null;
  isActive: boolean;
  sortOrder: number;
  /** How many fines were recorded under it. */
  fineCount: number;
}

/** A type's name in the page's language, the Arabic one when it has no English name. */
export function violationTypeName(type: Pick<ViolationTypeView, 'nameAr' | 'nameEn'>, locale: string): string {
  return locale === 'en' && type.nameEn ? type.nameEn : type.nameAr;
}

/** The order the list is read in: by `sortOrder`, then the Arabic name. */
export function compareViolationTypes(
  a: Pick<ViolationTypeView, 'sortOrder' | 'nameAr'>,
  b: Pick<ViolationTypeView, 'sortOrder' | 'nameAr'>,
): number {
  return a.sortOrder - b.sortOrder || a.nameAr.localeCompare(b.nameAr, 'ar');
}

// ───────────────────────────────  the fines  ────────────────────────────────

const reference = z
  .string(typeError({ required: 'اكتب رقم المحضر أو القرار' }))
  .trim()
  .min(1, 'اكتب رقم المحضر أو القرار')
  .max(VIOLATION_FINE_REFERENCE_MAX, 'الرقم طويل جداً');

/** A day that has come: a violation or a decision is not dated ahead (read on the municipality's calendar). */
const pastDay = (message: string) => businessDay.refine((day) => day <= municipalToday(), message);

/**
 * `POST violation-fines` — a clerk records a fine. It owes nothing until the manager approves it. The property is optional
 * and either one of the person's units (`unitId`, from `GET fees/citizens/:id/units`: a census unit's id, else the card's
 * line or card) or a رقم العقار one of his cards is on, never both; a fine tied to a property blocks that property's
 * «براءة ذمة» while it is unpaid. The retry key is required: a lost answer pressed again is answered with the first fine.
 */
export const recordViolationFineSchema = z
  .object({
    citizenId: uuid,
    violationTypeId: uuid,
    amount: positiveMoneyAmount(VIOLATION_FINE_AMOUNT_MAX),
    /** رقم محضر الضبط or the decision's number: no fine without one. */
    referenceNumber: reference,
    referenceDate: pastDay('تاريخ المحضر أو القرار لم يأتِ بعد').optional(),
    violationDate: pastDay('تاريخ المخالفة لم يأتِ بعد'),
    reason: optionalText(VIOLATION_FINE_REASON_MAX).optional(),
    unitId: uuid.optional(),
    propertyNumber: propertyNumberField.optional(),
    clientRequestId: uuid,
  })
  .superRefine((data, ctx) => {
    if (data.unitId && data.propertyNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['propertyNumber'],
        message: 'اختر وحدة أو رقم عقار، لا الاثنين',
      });
    }
  });
export type RecordViolationFineInput = z.infer<typeof recordViolationFineSchema>;

/** `POST violation-fines/:id/cancel` — a fine is cancelled only with a reason (a court ruling, a record made in error). */
export const cancelViolationFineSchema = z.object({
  reason: z
    .string(typeError({ required: 'اكتب سبب الإلغاء' }))
    .trim()
    .min(ADJUSTMENT_REASON_MIN, 'اكتب سبب الإلغاء')
    .max(VIOLATION_FINE_REASON_MAX, 'السبب طويل جداً'),
});
export type CancelViolationFineInput = z.infer<typeof cancelViolationFineSchema>;

/** `GET violation-fines` — the queue and the register: by status, one person, a reference or a number, paged. */
export const listViolationFinesQuerySchema = z.object({
  status: z.enum(VIOLATION_FINE_STATUS).optional(),
  citizenId: uuid.optional(),
  /** Part of the reference number or the «FIN-» number. */
  search: z.string().trim().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(VIOLATION_FINES_PAGE_MAX).default(VIOLATION_FINES_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
export type ListViolationFinesQuery = z.infer<typeof listViolationFinesQuerySchema>;

/** A fine as the staff screens read it. Names the person: staff only, never the portal. */
export interface ViolationFineView {
  id: string;
  /** «FIN-YYMM-NNNN», from approval; null before. */
  number: string | null;
  status: ViolationFineStatus;
  citizen: { id: string; name: string };
  type: { id: string; nameAr: string; nameEn: string | null };
  amount: number;
  currency: string;
  referenceNumber: string;
  referenceDate: string | null;
  violationDate: string;
  reason: string | null;
  /** The property it is tied to, or null. */
  property: { unitId: string | null; unitCode: string | null; propertyNumber: string | null } | null;
  recordedAt: string;
  recordedByName: string | null;
  approvedAt: string | null;
  approvedByName: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  cancellationReason: string | null;
  /** The bill raised on approval. */
  billId: string | null;
  /** What is paid on that bill; null before approval. */
  paidAmount: number | null;
  /** True on the answer to a recording that an earlier press had already made (the retry key). */
  replayed?: boolean;
}

export interface ViolationFinesPage {
  items: ViolationFineView[];
  /** Every match, not the page. */
  total: number;
}

/** Fines apart from fees (D11): what is recorded, approved and cancelled, and what the approved ones have brought in. */
export interface ViolationFineSummary {
  pending: { count: number; amount: number };
  approved: { count: number; amount: number; collected: number; owed: number };
  cancelled: { count: number; amount: number };
}

/**
 * What a bill carries of the fine it is, wherever a bill is read (the citizen file, the portal, the counter, the receipt):
 * the words «غرامة مخالفة», its type and reference, and the property it is tied to. Null on a bill that is not a fine.
 */
export interface BillFineView {
  number: string;
  typeNameAr: string;
  typeNameEn: string | null;
  referenceNumber: string;
  referenceDate: string | null;
  violationDate: string;
  propertyNumber: string | null;
  unitCode: string | null;
}
