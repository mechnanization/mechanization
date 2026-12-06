import { z } from 'zod';
import type { TenantProvisioningStatus } from './enums';
import {
  FEATURE_KEYS,
  featureKeySchema,
  featureSetProblems,
  isReservedTenantSlug,
  tierKeySchema,
  type FeatureKey,
  type FeatureSetProblem,
  type TierKey,
} from './platform-features';
import { tenantSlug } from './primitives';
import { tenantConfigSchema } from './tenant.schema';
import { typeError } from './type-error';

/**
 * The console's municipalities and their features: what its routes take and answer
 * (docs/platform-admin-plan.md §8.3, §8.4). Every write to a municipality carries
 * `expectedUpdatedAt`, the `updatedAt` the screen loaded, so two operators never
 * overwrite each other unseen.
 */

/** A page of the municipalities list: the default and the most one request may ask for (PAG-07). */
export const PLATFORM_TENANTS_PAGE_DEFAULT = 25;
export const PLATFORM_TENANTS_PAGE_MAX = 100;

/** What the list can be narrowed to. PROVISIONING covers PENDING too: neither is servable yet. */
export const PLATFORM_TENANT_STATUS = ['ACTIVE', 'INACTIVE', 'PROVISIONING', 'FAILED'] as const;
export type PlatformTenantStatus = (typeof PLATFORM_TENANT_STATUS)[number];

export const platformTenantListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(PLATFORM_TENANT_STATUS).optional(),
  limit: z.coerce.number().int().min(1).max(PLATFORM_TENANTS_PAGE_MAX).default(PLATFORM_TENANTS_PAGE_DEFAULT),
  offset: z.coerce.number().int().min(0).default(0),
});
export type PlatformTenantListQuery = z.infer<typeof platformTenantListQuerySchema>;

const expectedUpdatedAt = z
  .string(typeError({ required: 'تعذّر تحديد نسخة البيانات' }))
  .datetime({ message: 'نسخة البيانات غير صالحة' });

/** The three letters in front of a municipality's رقم مرجعي, as `provisionTenant` makes them. */
const referencePrefix = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'رمز الرقم المرجعي ثلاثة أحرف لاتينية');

const municipalityName = (message: string) =>
  z.string(typeError({ required: message })).trim().min(2, message).max(100, 'الاسم طويل جداً');

/** A confirmation typed by the operator: the municipality's slug, compared on the server. */
const confirmSlug = z
  .string(typeError({ required: 'اكتب معرّف البلدية للتأكيد' }))
  .trim()
  .toLowerCase()
  .min(1, 'اكتب معرّف البلدية للتأكيد');

// ─────────────────────────  Create, edit, deactivate  ─────────────────────────

/**
 * A new municipality. Its features are given explicitly or by a tier, not both and
 * not neither: a municipality with every feature off is a choice the operator makes
 * by sending an empty list, never a default. (No tier can be applied yet while
 * `TIER_PRESETS` is empty, so for now the features are explicit.)
 */
export const createPlatformTenantSchema = z
  .object({
    slug: tenantSlug.refine((slug) => !isReservedTenantSlug(slug), 'هذا المعرّف محجوز للنظام'),
    name: municipalityName('اكتب اسم البلدية بالإنجليزية'),
    nameAr: municipalityName('اكتب اسم البلدية بالعربية'),
    referencePrefix: referencePrefix.optional(),
    tier: tierKeySchema.optional(),
    features: z.array(featureKeySchema).max(FEATURE_KEYS.length).optional(),
  })
  .superRefine((value, context) => {
    if ((value.tier === undefined) === (value.features === undefined)) {
      context.addIssue({ code: 'custom', path: ['features'], message: 'اختر باقة أو حدّد الميزات، لا كلاهما' });
      return;
    }
    if (value.features && featureSetProblems(value.features).length > 0) {
      context.addIssue({ code: 'custom', path: ['features'], message: 'ميزة مفعّلة تتطلب ميزة غير مفعّلة' });
    }
  });
export type CreatePlatformTenantInput = z.infer<typeof createPlatformTenantSchema>;

/**
 * What an edit may change (P4): names, branding and phone always, the prefix until a
 * reference has been issued. `slug`, `schemaName` and `adminPathSegment` are not here.
 */
export const updatePlatformTenantSchema = z
  .object({
    expectedUpdatedAt,
    name: municipalityName('اكتب اسم البلدية بالإنجليزية').optional(),
    nameAr: municipalityName('اكتب اسم البلدية بالعربية').optional(),
    branding: tenantConfigSchema.shape.branding,
    supportPhone: tenantConfigSchema.shape.supportPhone,
    referencePrefix: referencePrefix.optional(),
  })
  .refine(
    ({ expectedUpdatedAt: _version, ...changes }) => Object.values(changes).some((value) => value !== undefined),
    { message: 'لا يوجد تغيير لحفظه' },
  );
export type UpdatePlatformTenantInput = z.infer<typeof updatePlatformTenantSchema>;

export const deactivatePlatformTenantSchema = z.object({
  expectedUpdatedAt,
  reason: z
    .string(typeError({ required: 'اكتب سبب الإيقاف' }))
    .trim()
    .min(1, 'اكتب سبب الإيقاف')
    .max(500, 'سبب الإيقاف طويل جداً'),
  confirmSlug,
});
export type DeactivatePlatformTenantInput = z.infer<typeof deactivatePlatformTenantSchema>;

export const reactivatePlatformTenantSchema = z.object({ expectedUpdatedAt, confirmSlug });
export type ReactivatePlatformTenantInput = z.infer<typeof reactivatePlatformTenantSchema>;

/** Retrying a provisioning that failed. */
export const retryPlatformProvisioningSchema = z.object({ expectedUpdatedAt });
export type RetryPlatformProvisioningInput = z.infer<typeof retryPlatformProvisioningSchema>;

// ─────────────────────────────  Features  ─────────────────────────────

/** Open work in a feature that a disable would hide (P8): a count, never a row. */
export const openWorkCountSchema = z.object({
  feature: featureKeySchema,
  /** What is open, as a code (for example `OPEN_BILLS`); the screen words it. */
  kind: z.string().regex(/^[A-Z][A-Z_]{1,47}$/),
  count: z.number().int().min(0),
});
export type OpenWorkCount = z.infer<typeof openWorkCountSchema>;

const featureChangeShape = {
  tier: tierKeySchema.optional(),
  enable: z.array(featureKeySchema).max(FEATURE_KEYS.length).optional(),
  disable: z.array(featureKeySchema).max(FEATURE_KEYS.length).optional(),
};

/** A tier, or a change by hand: one of the two, and no feature in both lists. */
function checkFeatureChange(
  value: { tier?: TierKey; enable?: FeatureKey[]; disable?: FeatureKey[] },
  context: z.RefinementCtx,
): void {
  const byHand = (value.enable?.length ?? 0) + (value.disable?.length ?? 0) > 0;
  if (value.tier !== undefined && byHand) {
    context.addIssue({ code: 'custom', path: ['tier'], message: 'اختر باقة أو غيّر الميزات بنفسك، لا كلاهما' });
  } else if (value.tier === undefined && !byHand) {
    context.addIssue({ code: 'custom', path: ['tier'], message: 'لا يوجد تغيير' });
  }
  const both = (value.enable ?? []).filter((key) => (value.disable ?? []).includes(key));
  if (both.length > 0) {
    context.addIssue({ code: 'custom', path: ['disable'], message: 'ميزة في قائمتي التفعيل والتعطيل معاً' });
  }
}

/** A change to preview: writes nothing. */
export const featureChangeSchema = z.object(featureChangeShape).superRefine(checkFeatureChange);
export type FeatureChangeInput = z.infer<typeof featureChangeSchema>;

/**
 * A change to apply. `confirmedOpenWork` is the counts the operator was shown; if the
 * open work has changed since, or none was confirmed while some is open, the write is
 * refused (`PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED`).
 */
export const applyFeatureChangeSchema = z
  .object({
    ...featureChangeShape,
    expectedUpdatedAt,
    confirmedOpenWork: z.array(openWorkCountSchema).max(100).optional(),
  })
  .superRefine(checkFeatureChange);
export type ApplyFeatureChangeInput = z.infer<typeof applyFeatureChangeSchema>;

// ─────────────────────────────  Views  ─────────────────────────────

/** One feature of one municipality. A key with no row yet is shown as off, with no change recorded. */
export interface PlatformFeatureSwitchView {
  key: FeatureKey;
  enabled: boolean;
  changedAt: string | null;
  changedBy: { id: string; displayName: string } | null;
}

export interface PlatformFeaturesView {
  /** The tier last applied; null when none was, or the set was changed by hand («مخصّص»). */
  tier: TierKey | null;
  updatedAt: string;
  features: PlatformFeatureSwitchView[];
}

/** What a change would leave, and what it would hide. Writes nothing. */
export interface FeatureChangePreview {
  /** The enabled set after the change. */
  resulting: FeatureKey[];
  problems: FeatureSetProblem[];
  openWork: OpenWorkCount[];
}

export interface PlatformTenantListItem {
  id: string;
  slug: string;
  name: string;
  nameAr: string;
  isActive: boolean;
  provisioningStatus: TenantProvisioningStatus;
  tier: TierKey | null;
  updatedAt: string;
}

/** A municipality as the console shows it. Never `adminPathSegment` or `schemaName`. */
export interface PlatformTenantView extends PlatformTenantListItem {
  referencePrefix: string;
  /** True once a رقم مرجعي was issued: the prefix can no longer change (P4). */
  referencePrefixFrozen: boolean;
  branding: { logoUrl?: string; primaryColor?: string; accentColor?: string };
  supportPhone: string | null;
  deactivation: { at: string; by: { id: string; displayName: string } | null; reason: string } | null;
  provisioning: {
    status: TenantProvisioningStatus;
    /** A code and a short message, never a raw database error. */
    error: string | null;
    attemptedAt: string | null;
    provisionedAt: string | null;
  };
  features: PlatformFeatureSwitchView[];
}
