import { z } from 'zod';
import {
  complaintPrioritySchema,
  complaintStageSchema,
  complaintToneSchema,
  type ComplaintEventType,
  type ComplaintPhotoStatus,
  type ComplaintPriority,
  type ComplaintSource,
  type ComplaintStage,
  type ComplaintTone,
  type StaffRole,
} from './enums';
import { hasAtMostTwoDecimals } from './money-amount';
import type { NewsLocalizedName } from './news.schema';
import { uuid } from './primitives';

/**
 * Complaints on Day3ati («الشكاوى»): what residents report from the app and the
 * municipality handles from here, as the signed-in officer. Day3ati keeps every
 * report, category, status, team and setting; these are the shapes that cross our
 * API, naming Day3ati's own fields (its OpenAPI, 2026-11-30).
 *
 * The limits Day3ati states in its OpenAPI are noted as its own; the others are
 * ours, and Day3ati's refusal is the authority on any of them.
 */

/** The key of Complaints among a village's modules on Day3ati. */
export const COMPLAINTS_MODULE_KEY = 'complaints';

/** Why Complaints is not available for a municipality, when it is not. */
type ComplaintsUnavailableReason = 'NOT_CONFIGURED' | 'NOT_LINKED' | 'MODULE_OFF';

/**
 * Whether Complaints is on for the municipality and for the signed-in account.
 * The screens are offered only when all three are true: the village lists the
 * module (`enabled`), the account's Day3ati role manages complaints
 * (`officer`, `isComplaintsOfficer`), and Day3ati has accepted the account
 * (`provisioned`).
 */
export interface ComplaintsAvailability {
  enabled: boolean;
  reason: ComplaintsUnavailableReason | null;
  officer: boolean;
  provisioned: boolean;
}

/** A name's longest, per language: ours. */
export const COMPLAINT_NAME_MAX = 200;
/** A hint's longest («examples that help residents pick it»), per language: ours. */
export const COMPLAINT_HINT_MAX = 300;
/** A category's or a status's key: ours, the same rule as a News category's. */
export const COMPLAINT_KEY_MAX = 64;
const COMPLAINT_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** An icon key («a Lucide icon name»); Day3ati's `complaints.invalid_icon` is the authority. */
export const COMPLAINT_ICON_MAX = 64;
/** Day3ati's: «1 to 8760; null for none». */
export const COMPLAINT_TARGET_HOURS_MAX = 8_760;
/** Day3ati's: a report's title. */
export const COMPLAINT_TITLE_MAX = 200;
/** Day3ati's: a public reply or an internal note. */
export const COMPLAINT_REPLY_MAX = 2_000;
/** A search («C-0042», «42» or words): ours. */
export const COMPLAINT_SEARCH_MAX = 200;
/** A page of reports: the default and the most one request asks for. Ours. */
export const COMPLAINT_REPORTS_PAGE_DEFAULT = 20;
export const COMPLAINT_REPORTS_PAGE_MAX = 50;
/** A page cursor is Day3ati's and opaque to us; this only bounds what a client may send back. */
export const COMPLAINT_CURSOR_MAX = 512;
/** Day3ati's: «free reports per resident in any 24 hours (0 to 1000)». */
export const COMPLAINT_FREE_REPORTS_MAX = 1_000;
/** The largest price of an extra report: ours, so a paste of digits is refused before it travels. */
export const COMPLAINT_PRICE_MAX = 1_000_000_000;
export const COMPLAINT_CURRENCY = ['USD', 'LBP'] as const;
export type ComplaintCurrency = (typeof COMPLAINT_CURRENCY)[number];
/** The longest statistics period Day3ati answers: one year. */
export const COMPLAINT_STATS_MAX_DAYS = 366;

/** A resolution photo's limit (the task's 10 MB, counted in binary megabytes so Day3ati is the authority). */
export const COMPLAINT_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Day3ati's: «at most 5» resolution photos per report. */
export const COMPLAINT_PHOTOS_MAX = 5;
/** What the file dialog offers. The server reads the bytes regardless. */
export const COMPLAINT_PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

const PHOTO_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
const PHOTO_EXTENSIONS: readonly string[] = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];

/**
 * What can be told about a photo before it is sent, from what the browser knows:
 * a first check to spare the upload. A HEIC often declares no type, so the name's
 * extension counts too. The server reads the bytes and decides again.
 */
export function complaintPhotoProblem(file: { name: string; type: string; size: number }): 'unsupported' | 'tooLarge' | null {
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  const isPhoto = PHOTO_TYPES.includes(file.type) || (file.type === '' && PHOTO_EXTENSIONS.includes(extension));
  if (!isPhoto || file.size <= 0) return 'unsupported';
  return file.size > COMPLAINT_PHOTO_MAX_BYTES ? 'tooLarge' : null;
}

const requiredName = z
  .string({ error: 'الاسم بالعربية مطلوب' })
  .trim()
  .min(1, 'الاسم بالعربية مطلوب')
  .max(COMPLAINT_NAME_MAX, 'الاسم طويل جداً');

/** An optional text in another language: empty is none. */
const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .nullish()
    .transform((value) => (value ? value : null));

const optionalName = optionalText(COMPLAINT_NAME_MAX, 'الاسم طويل جداً');
const hint = optionalText(COMPLAINT_HINT_MAX, 'التلميح طويل جداً');
const icon = optionalText(COMPLAINT_ICON_MAX, 'اسم الأيقونة طويل جداً');

const key = z
  .string({ error: 'المفتاح مطلوب' })
  .trim()
  .min(1, 'المفتاح مطلوب')
  .max(COMPLAINT_KEY_MAX, 'المفتاح طويل جداً')
  .regex(COMPLAINT_KEY_PATTERN, 'المفتاح أحرف إنكليزية صغيرة وأرقام تفصل بينها شرطة، مثل street-lights');

const categoryFields = {
  nameAr: requiredName,
  nameEn: optionalName,
  nameFr: optionalName,
  hintAr: hint,
  hintEn: hint,
  hintFr: hint,
  icon,
  defaultPriority: complaintPrioritySchema,
  /** Sets the due date of new reports; null for none. */
  targetResolutionHours: z
    .number({ error: 'المدة بالساعات رقم' })
    .int('المدة عدد صحيح من الساعات')
    .min(1, 'ساعة واحدة على الأقل')
    .max(COMPLAINT_TARGET_HOURS_MAX, 'المدة أطول من سنة')
    .nullable(),
  requiresPhoto: z.boolean({ error: 'حدّد إن كانت الصورة مطلوبة' }),
  requiresLocation: z.boolean({ error: 'حدّد إن كان الموقع مطلوباً' }),
  /** The team new reports go to; null for none. */
  defaultTeamId: uuid.nullable(),
};

/** Day3ati keeps a hint «Arabic first»: a translation of nothing is refused here. */
function hintNeedsArabic(
  value: { hintAr: string | null; hintEn: string | null; hintFr: string | null },
  context: z.RefinementCtx,
): void {
  if (!value.hintAr && (value.hintEn || value.hintFr)) {
    context.addIssue({ code: 'custom', path: ['hintAr'], message: 'اكتب التلميح بالعربية قبل ترجمته' });
  }
}

/** A new problem type. The key is chosen here and never changes; it is placed after the others. */
export const createComplaintCategorySchema = z.object({ key, ...categoryFields }).superRefine(hintNeedsArabic);
export type CreateComplaintCategoryInput = z.infer<typeof createComplaintCategorySchema>;

/** An edit, which replaces the whole category (Day3ati's `PUT`): every field is sent. The key is fixed. */
export const updateComplaintCategorySchema = z
  .object({
    ...categoryFields,
    /** False hides it from the residents' report form. */
    isActive: z.boolean({ error: 'الحالة مطلوبة' }),
  })
  .superRefine(hintNeedsArabic);
export type UpdateComplaintCategoryInput = z.infer<typeof updateComplaintCategorySchema>;

/** A new order: every item of the list once (Day3ati refuses a missing one, `complaints.order_mismatch`). */
export const complaintReorderSchema = z.object({
  ids: z
    .array(uuid)
    .min(1, 'القائمة فارغة')
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'عنصر مكرر في الترتيب'),
});
export type ComplaintReorderInput = z.infer<typeof complaintReorderSchema>;

const statusFields = {
  nameAr: requiredName,
  nameEn: optionalName,
  nameFr: optionalName,
  tone: complaintToneSchema,
  icon,
};

/** A new status, placed last of its stage. Its key and stage never change. */
export const createComplaintStatusSchema = z.object({ key, stage: complaintStageSchema, ...statusFields });
export type CreateComplaintStatusInput = z.infer<typeof createComplaintStatusSchema>;

export const updateComplaintStatusSchema = z.object({
  ...statusFields,
  /** True makes new reports start here (stage `new` only); the initial status cannot be unset. */
  isInitial: z.boolean({ error: 'حدّد إن كانت الحالة الأولى' }),
});
export type UpdateComplaintStatusInput = z.infer<typeof updateComplaintStatusSchema>;

/** A team, new or renamed. `isActive` false means new reports can no longer be given to it. */
export const complaintTeamSchema = z.object({
  nameAr: requiredName,
  nameEn: optionalName,
  nameFr: optionalName,
  isActive: z.boolean({ error: 'الحالة مطلوبة' }),
});
export type ComplaintTeamInput = z.infer<typeof complaintTeamSchema>;

/** A status change, optionally with a message the resident reads. */
export const changeComplaintStatusSchema = z.object({
  statusId: uuid,
  publicReply: optionalText(COMPLAINT_REPLY_MAX, 'الرد طويل جداً'),
});
export type ChangeComplaintStatusInput = z.infer<typeof changeComplaintStatusSchema>;

/** A team, and optionally one of its members; both null takes the report off every team. */
export const assignComplaintSchema = z
  .object({ teamId: uuid.nullable(), userId: uuid.nullable() })
  .refine((value) => value.userId === null || value.teamId !== null, {
    path: ['userId'],
    message: 'اختر الفريق أولاً',
  });
export type AssignComplaintInput = z.infer<typeof assignComplaintSchema>;

export const editComplaintSchema = z.object({
  title: z.string({ error: 'العنوان مطلوب' }).trim().min(1, 'العنوان مطلوب').max(COMPLAINT_TITLE_MAX, 'العنوان طويل جداً'),
  categoryId: uuid,
  priority: complaintPrioritySchema,
});
export type EditComplaintInput = z.infer<typeof editComplaintSchema>;

/** A message to the resident (`isPublic` true) or an internal note the resident never sees. */
export const complaintReplySchema = z.object({
  body: z.string({ error: 'اكتب النص' }).trim().min(1, 'اكتب النص').max(COMPLAINT_REPLY_MAX, 'النص طويل جداً'),
  isPublic: z.boolean({ error: 'حدّد من يقرأ النص' }),
});
export type ComplaintReplyInput = z.infer<typeof complaintReplySchema>;

/** Closes a report as a duplicate of `intoId`, which carries on. */
export const mergeComplaintSchema = z.object({ intoId: uuid });
export type MergeComplaintInput = z.infer<typeof mergeComplaintSchema>;

export const complaintSettingsSchema = z.object({
  /** Null is no limit. */
  freeReportsPerDay: z
    .number({ error: 'عدد الشكاوى المجانية رقم' })
    .int('عدد صحيح')
    .min(0, 'صفر أو أكثر')
    .max(COMPLAINT_FREE_REPORTS_MAX, 'العدد كبير جداً')
    .nullable(),
  /** The price of each report beyond the free ones; 0 means none are accepted beyond them. */
  extraReportPrice: z
    .number({ error: 'السعر رقم' })
    .min(0, 'صفر أو أكثر')
    .max(COMPLAINT_PRICE_MAX, 'السعر كبير جداً')
    .refine(hasAtMostTwoDecimals, 'خانتان عشريتان على الأكثر'),
  currency: z.enum(COMPLAINT_CURRENCY, { error: 'العملة دولار أو ليرة' }),
});
export type ComplaintSettingsInput = z.infer<typeof complaintSettingsSchema>;

/* ── What the screens read ──────────────────────────────────────────────── */

/** A name or a hint in the three languages; Arabic always, the others when someone wrote them. */
export type ComplaintText = NewsLocalizedName;

export interface ComplaintCategoryView {
  id: string;
  key: string;
  name: ComplaintText;
  hint: ComplaintText | null;
  icon: string | null;
  sortOrder: number;
  defaultPriority: ComplaintPriority;
  targetResolutionHours: number | null;
  requiresPhoto: boolean;
  requiresLocation: boolean;
  defaultTeamId: string | null;
  isActive: boolean;
}

export interface ComplaintStatusView {
  id: string;
  key: string;
  name: ComplaintText;
  stage: ComplaintStage;
  tone: ComplaintTone;
  icon: string | null;
  sortOrder: number;
  isInitial: boolean;
  /** A removed status that reports once had: readable on them, no longer chosen. */
  retiredAt: string | null;
  replacedById: string | null;
}

/** A status as a report names it. */
export interface ComplaintStatusSummary {
  id: string;
  key: string;
  name: ComplaintText;
  stage: ComplaintStage;
  tone: ComplaintTone;
  icon: string | null;
}

export interface ComplaintCategorySummary {
  id: string;
  key: string;
  name: ComplaintText;
  icon: string | null;
}

/** A member of a team, by their Day3ati id. */
export interface ComplaintTeamMember {
  userId: string;
  displayName: string | null;
  addedAt: string;
}

export interface ComplaintTeamView {
  id: string;
  name: ComplaintText;
  isActive: boolean;
  members: ComplaintTeamMember[];
}

export interface ComplaintTeamRef {
  id: string;
  name: ComplaintText;
}

/** A person on Day3ati: an officer, or the resident who reported. */
export interface ComplaintPersonRef {
  id: string;
  name: string | null;
}

export interface ComplaintReportListItem {
  id: string;
  /** «C-0004». */
  reference: string;
  title: string;
  status: ComplaintStatusSummary;
  category: ComplaintCategorySummary;
  priority: ComplaintPriority;
  team: ComplaintTeamRef | null;
  assignee: ComplaintPersonRef | null;
  locationLabel: string | null;
  dueAt: string | null;
  isOverdue: boolean;
  /** A private link that expires: shown, never stored. */
  thumbnailUrl: string | null;
  submittedAt: string;
  updatedAt: string;
}

export interface ComplaintReportPage {
  items: ComplaintReportListItem[];
  /** Day3ati's cursor for the next page; null on the last. */
  nextCursor: string | null;
}

export interface ComplaintCounts {
  new: number;
  inProgress: number;
  resolved: number;
  rejected: number;
  overdue: number;
}

export interface ComplaintPhotoView {
  id: string;
  status: ComplaintPhotoStatus;
  /** Private links that expire: read the report again rather than keep them. */
  url: string | null;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  /** Why a photo failed, in Day3ati's own code. */
  failureCode: string | null;
}

export interface ComplaintTimelineEntry {
  id: string;
  type: ComplaintEventType;
  body: string | null;
  isPublic: boolean;
  fromStatus: ComplaintStatusSummary | null;
  toStatus: ComplaintStatusSummary | null;
  actor: ComplaintPersonRef | null;
  createdAt: string;
}

export interface ComplaintLocation {
  latitude: number;
  longitude: number;
  label: string | null;
}

export interface ComplaintReportDetail {
  id: string;
  reference: string;
  title: string;
  description: string | null;
  status: ComplaintStatusSummary;
  category: ComplaintCategorySummary;
  priority: ComplaintPriority;
  source: ComplaintSource;
  team: ComplaintTeamRef | null;
  assignee: ComplaintPersonRef | null;
  reporter: ComplaintPersonRef;
  location: ComplaintLocation | null;
  photo: ComplaintPhotoView | null;
  resolutionPhotos: ComplaintPhotoView[];
  timeline: ComplaintTimelineEntry[];
  mergedInto: { id: string; reference: string } | null;
  dueAt: string | null;
  isOverdue: boolean;
  submittedAt: string;
  firstResponseAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  /** The resident's 1 to 5, once they rated. */
  rating: number | null;
  ratingComment: string | null;
}

/** An open report within 100 m: likely the same problem. */
export interface ComplaintNearbyReport {
  id: string;
  reference: string;
  title: string;
  status: ComplaintStatusSummary;
  distanceMeters: number;
  submittedAt: string;
}

export interface ComplaintSettingsView {
  freeReportsPerDay: number | null;
  extraReportPrice: number;
  currency: string;
  /** Whether Day3ati can take payment for an extra report. */
  paymentsAvailable: boolean;
}

export interface ComplaintCategoryStats {
  categoryId: string;
  key: string;
  name: ComplaintText;
  submitted: number;
  resolved: number;
  openNow: number;
}

export interface ComplaintStatsView {
  from: string;
  to: string;
  openNew: number;
  openInProgress: number;
  overdue: number;
  submitted: number;
  resolved: number;
  rejected: number;
  averageFirstResponseHours: number | null;
  averageResolutionHours: number | null;
  averageRating: number | null;
  ratings: number;
  byCategory: ComplaintCategoryStats[];
}

/** A staff account whose Day3ati role manages complaints. */
export interface ComplaintOfficer {
  staffId: string;
  fullName: string;
  role: StaffRole;
  isActive: boolean;
  /** Null until Day3ati has accepted the account: it cannot be put in a team before then. */
  day3atiUserId: string | null;
}

/** What «مزامنة مع دعيتي» did for one staff account (`POST staff/:id/day3ati-sync`), whatever its Day3ati role. */
export interface StaffDay3atiSyncResult {
  outcome: 'upserted' | 'removed' | 'skipped' | 'tenant_not_mapped' | 'failed';
  /** Day3ati's own code when it refused (`integration.role_not_allowed`), else null. */
  code: string | null;
}

/**
 * The field a Day3ati refusal belongs to, for a refusal that carries only its
 * code. The server attaches the code to the field and the screen words it there.
 */
export const COMPLAINT_FIELD_ERROR_CODES = {
  'complaints.category_key_taken': 'key',
  'complaints.invalid_key': 'key',
  'complaints.invalid_icon': 'icon',
  'complaints.name_required': 'nameAr',
  'complaints.unsupported_photo': 'photo',
  'complaints.photo_too_large': 'photo',
  'complaints.too_many_photos': 'photo',
  'complaints.invalid_period': 'period',
  'complaints.invalid_settings': 'settings',
} as const;

type ComplaintFieldErrorCode = keyof typeof COMPLAINT_FIELD_ERROR_CODES;

/** One entry of a refused form's `details`. `code` is set for the refusals above. */
export interface ComplaintFieldError {
  path: string;
  message: string;
  code?: ComplaintFieldErrorCode;
}
