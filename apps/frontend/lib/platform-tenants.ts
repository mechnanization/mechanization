import {
  FEATURE_KEYS,
  createPlatformTenantSchema,
  featureSetProblems,
  isReservedTenantSlug,
  tenantSlug,
  updatePlatformTenantSchema,
  type CreatePlatformTenantInput,
  type FeatureKey,
  type PlatformTenantListItem,
  type PlatformTenantStatus,
  type PlatformTenantView,
  type TenantProvisioningStatus,
  type UpdatePlatformTenantInput,
} from '@mechanization/shared-schemas';

/**
 * What the console's municipality screens decide, as plain functions (docs/platform-admin-plan.md §8.3).
 *
 * The shared schemas stay the authority on what is valid: these run them over what a form holds and say
 * which **field** and which **code** failed. The schemas' own messages are Arabic text and are never shown
 * (a message is display text, not a contract), so a refusal is a field and a code the screen words in the
 * page's language.
 */

/**
 * What the list calls a municipality: PENDING and PROVISIONING are one state («being set up»), a ready
 * one is active or deactivated, and a failed one is failed whatever `isActive` says, since it cannot be
 * served either way.
 */
export function tenantStatusOf(tenant: Pick<PlatformTenantListItem, 'isActive' | 'provisioningStatus'>): PlatformTenantStatus {
  if (tenant.provisioningStatus === 'FAILED') return 'FAILED';
  if (tenant.provisioningStatus !== 'READY') return 'PROVISIONING';
  return tenant.isActive ? 'ACTIVE' : 'INACTIVE';
}

/** Provisioning has nothing more to do on its own: the screen stops polling. */
export const provisioningSettled = (status: TenantProvisioningStatus): boolean => status === 'READY' || status === 'FAILED';

/** How often a screen that waits for provisioning reads the municipality again. */
export const PROVISIONING_POLL_MS = 2_000;

/** How often the list re-reads while a municipality in it is still being set up. */
export const SETTING_UP_LIST_POLL_MS = 5_000;

// ─────────────────────────────  The create form  ─────────────────────────────

const SLUG_LENGTH = { min: 2, max: 50 } as const;

export type SlugProblem = { code: 'TENANT_SLUG_LENGTH'; params: typeof SLUG_LENGTH } | { code: 'TENANT_SLUG_CHARACTERS' } | { code: 'TENANT_SLUG_RESERVED' };

/**
 * Why a typed identifier cannot be used, live as it is typed, or null. An empty box is not a problem yet
 * (the field is required, said at submit). Judged by the shared `tenantSlug` and the reserved list the
 * server judges by; whether the identifier is **taken** only the server knows (`TENANT_SLUG_TAKEN`).
 */
export function slugProblem(raw: string): SlugProblem | null {
  if (raw.trim() === '') return null;
  const parsed = tenantSlug.safeParse(raw);
  if (!parsed.success) {
    const tooShortOrLong = parsed.error.issues.some((issue) => issue.code === 'too_small' || issue.code === 'too_big');
    return tooShortOrLong ? { code: 'TENANT_SLUG_LENGTH', params: SLUG_LENGTH } : { code: 'TENANT_SLUG_CHARACTERS' };
  }
  return isReservedTenantSlug(parsed.data) ? { code: 'TENANT_SLUG_RESERVED' } : null;
}

export interface CreateDraft {
  nameAr: string;
  name: string;
  slug: string;
  /** Optional: blank leaves it to the server, which derives it from the name. */
  referencePrefix: string;
  features: FeatureKey[];
}

/** A new municipality starts with every feature on, as `tenant:provision` does; the operator turns off what it should not have. */
export const emptyCreateDraft = (): CreateDraft => ({ nameAr: '', name: '', slug: '', referencePrefix: '', features: [...FEATURE_KEYS] });

export type CreateField = 'nameAr' | 'name' | 'slug' | 'referencePrefix' | 'features';

export function createPayload(draft: CreateDraft): CreatePlatformTenantInput {
  const prefix = draft.referencePrefix.trim();
  return {
    slug: draft.slug.trim(),
    name: draft.name.trim(),
    nameAr: draft.nameAr.trim(),
    ...(prefix ? { referencePrefix: prefix } : {}),
    features: FEATURE_KEYS.filter((key) => draft.features.includes(key)),
  };
}

/** The field each failed rule belongs to, from the shared schema's own verdict. */
function fieldOf(path: readonly PropertyKey[]): string {
  return path[0] === 'branding' && path.length > 1 ? String(path[1]) : String(path[0] ?? '');
}

/** The fields the create schema refuses, each once: what a form shows next to them. */
export function createProblems(draft: CreateDraft): Partial<Record<CreateField, true>> {
  const problems: Partial<Record<CreateField, true>> = {};
  const parsed = createPlatformTenantSchema.safeParse(createPayload(draft));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) problems[fieldOf(issue.path) as CreateField] = true;
  }
  if (slugProblem(draft.slug)) problems.slug = true;
  return problems;
}

/** Turning a feature off turns off what requires it; turning one on turns on what it requires, transitively. */
export function toggleFeature(current: readonly FeatureKey[], key: FeatureKey, on: boolean): FeatureKey[] {
  const next = new Set(current);
  if (on) {
    next.add(key);
    // Closure over `requires`: add until no enabled feature lacks what it needs.
    for (;;) {
      const missing = featureSetProblems(next);
      if (missing.length === 0) break;
      for (const problem of missing) next.add(problem.requires);
    }
  } else {
    next.delete(key);
    // Whatever required it can no longer stay on.
    for (;;) {
      const orphans = featureSetProblems(next);
      if (orphans.length === 0) break;
      for (const problem of orphans) next.delete(problem.feature);
    }
  }
  return FEATURE_KEYS.filter((feature) => next.has(feature));
}

// ─────────────────────────────  The edit form  ─────────────────────────────

export interface EditDraft {
  nameAr: string;
  name: string;
  supportPhone: string;
  referencePrefix: string;
  primaryColor: string;
  accentColor: string;
  logoUrl: string;
}

export type EditField = keyof EditDraft;

export function editDraftOf(tenant: PlatformTenantView): EditDraft {
  return {
    nameAr: tenant.nameAr,
    name: tenant.name,
    supportPhone: tenant.supportPhone ?? '',
    referencePrefix: tenant.referencePrefix,
    primaryColor: tenant.branding.primaryColor ?? '',
    accentColor: tenant.branding.accentColor ?? '',
    logoUrl: tenant.branding.logoUrl ?? '',
  };
}

function brandingOf(draft: Pick<EditDraft, 'primaryColor' | 'accentColor' | 'logoUrl'>): NonNullable<UpdatePlatformTenantInput['branding']> {
  const branding: NonNullable<UpdatePlatformTenantInput['branding']> = {};
  if (draft.logoUrl.trim()) branding.logoUrl = draft.logoUrl.trim();
  if (draft.primaryColor.trim()) branding.primaryColor = draft.primaryColor.trim();
  if (draft.accentColor.trim()) branding.accentColor = draft.accentColor.trim();
  return branding;
}

/**
 * What an edit sends: only the fields that changed (the server records a before and an after for each),
 * the prefix only while it is not frozen, and `branding` whole, since the server replaces it. Null when
 * nothing changed, so «حفظ» stays off. `expectedUpdatedAt` is the copy the form was opened on.
 */
export function updatePayload(tenant: PlatformTenantView, draft: EditDraft): UpdatePlatformTenantInput | null {
  const changes: Omit<UpdatePlatformTenantInput, 'expectedUpdatedAt'> = {};
  if (draft.nameAr.trim() !== tenant.nameAr) changes.nameAr = draft.nameAr.trim();
  if (draft.name.trim() !== tenant.name) changes.name = draft.name.trim();
  if (draft.supportPhone.trim() !== (tenant.supportPhone ?? '')) changes.supportPhone = draft.supportPhone.trim();
  if (!tenant.referencePrefixFrozen && draft.referencePrefix.trim().toUpperCase() !== tenant.referencePrefix) {
    changes.referencePrefix = draft.referencePrefix.trim();
  }
  const branding = brandingOf(draft);
  const current = brandingOf(editDraftOf(tenant));
  if (JSON.stringify(branding) !== JSON.stringify(current)) changes.branding = branding;

  if (Object.keys(changes).length === 0) return null;
  return { expectedUpdatedAt: tenant.updatedAt, ...changes };
}

/** The fields of an edit the shared schema refuses, each once. */
export function updateProblems(payload: UpdatePlatformTenantInput): Partial<Record<EditField, true>> {
  const problems: Partial<Record<EditField, true>> = {};
  const parsed = updatePlatformTenantSchema.safeParse(payload);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) problems[fieldOf(issue.path) as EditField] = true;
  }
  return problems;
}

/** Whether a stored refusal means the copy on screen is out of date: the dialogs re-read the municipality. */
export const CHANGED_SINCE_LOADED = 'PLATFORM_TENANT_CHANGED_SINCE_LOADED';

/** The create form's refusals that belong to one field, by the server's code. */
export const CREATE_FIELD_OF_CODE: Readonly<Record<string, CreateField>> = {
  TENANT_SLUG_LENGTH: 'slug',
  TENANT_SLUG_CHARACTERS: 'slug',
  TENANT_SLUG_RESERVED: 'slug',
  TENANT_SLUG_TAKEN: 'slug',
  PLATFORM_FEATURE_SET_INVALID: 'features',
};

/** The edit form's, likewise. */
export const EDIT_FIELD_OF_CODE: Readonly<Record<string, EditField>> = {
  TENANT_REFERENCE_PREFIX_FROZEN: 'referencePrefix',
};
