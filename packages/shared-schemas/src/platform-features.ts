import { z } from 'zod';

/**
 * The features the platform operator can switch on and off for a municipality, and
 * the tiers that group them. One vocabulary for both apps: the backend gates routes,
 * jobs and cross-feature reads by these keys (`@Feature`, `FeatureGuard`), the
 * frontend hides navigation, tabs and links by them, and the registry migration
 * `0002_platform_admin` writes the same ten keys into `tenant_features`.
 *
 * A key is a stable machine identifier, stored in `tenant_features.featureKey`
 * under the CHECK `^[a-z][a-z0-9_]{0,47}$`. Never rename or reuse one. A new feature
 * is a new key here, a label in `labels.ts`, and a row for every municipality that
 * should have it: a missing row means off, so it stays dark until it is switched on.
 *
 * What is NOT here: the citizen register, staff, identity, audit, documents and the
 * municipality's own settings are core and have no key; their routes carry
 * `@CoreFeature()`.
 */

/**
 * The ten features, decided on 2026-12-04. Request forms is part of `requests`:
 * every request is filed on a form since F1, so the two cannot run apart.
 */
export const FEATURE_KEYS = [
  'buildings',
  'cadastre',
  'cases',
  'fees',
  'arrears',
  'treasury',
  'requests',
  'quality',
  'reporting',
  'news_complaints',
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

export const featureKeySchema = z.enum(FEATURE_KEYS, { error: 'ميزة غير معروفة' });

/**
 * What each feature needs in order to run: a feature is switched on only while every
 * feature it `requires` is on, and a feature is switched off only after those that
 * require it are. The graph has no cycle (`platform-features.test.ts` fails on one).
 *
 *   `cadastre`, `cases` and `fees` read the census at run time, so they require
 *   `buildings`; `arrears` and `requests` raise bills, so they require `fees`;
 *   `treasury` requires nothing (the settings route it shares with fees is core).
 */
export const FEATURE_CATALOGUE = {
  buildings: { requires: [] },
  cadastre: { requires: ['buildings'] },
  cases: { requires: ['buildings'] },
  fees: { requires: ['buildings'] },
  arrears: { requires: ['fees'] },
  treasury: { requires: [] },
  requests: { requires: ['fees'] },
  quality: { requires: [] },
  reporting: { requires: [] },
  news_complaints: { requires: [] },
} as const satisfies Record<FeatureKey, { readonly requires: readonly FeatureKey[] }>;

/** One enabled feature whose requirement is not enabled. */
export interface FeatureSetProblem {
  feature: FeatureKey;
  requires: FeatureKey;
}

/**
 * Why a set of enabled features is not allowed, or an empty list. Run on the set a
 * change would leave, so one function answers both «switching this on needs that»
 * and «switching this off first needs those off»: in each case an enabled feature
 * is left without what it requires. Unknown keys are not judged here; the schemas
 * refuse them.
 */
export function featureSetProblems(enabled: Iterable<string>): FeatureSetProblem[] {
  const on = new Set(enabled);
  const problems: FeatureSetProblem[] = [];
  for (const feature of FEATURE_KEYS) {
    if (!on.has(feature)) continue;
    for (const requires of FEATURE_CATALOGUE[feature].requires) {
      if (!on.has(requires)) problems.push({ feature, requires });
    }
  }
  return problems;
}

/**
 * The tiers: named presets over the stored set. The stored truth is always the
 * municipality's own switches; a tier is what was last applied, and a change by hand
 * clears it («مخصّص»). Decided on 2026-12-04: Basic, Standard and Full.
 */
export const TIER_KEYS = ['basic', 'standard', 'full'] as const;

export type TierKey = (typeof TIER_KEYS)[number];

export const tierKeySchema = z.enum(TIER_KEYS, { error: 'باقة غير معروفة' });

/**
 * What each tier switches on. **Empty on purpose**: what a tier contains is for the
 * municipalities and the product owner to decide (open-decisions §33, P7), and
 * nothing is written until it is known. A tier with no preset here cannot be
 * applied, and the console says so rather than apply an empty set.
 */
export const TIER_PRESETS: Readonly<Partial<Record<TierKey, readonly FeatureKey[]>>> = {};

/**
 * The only features that change what the citizen portal shows. The public
 * `GET tenant/config` carries these and no others: it is unauthenticated, and the
 * whole set would tell anyone what a municipality has switched off.
 */
export const PORTAL_FEATURE_KEYS = ['fees', 'requests'] as const satisfies readonly FeatureKey[];

export type PortalFeatureKey = (typeof PORTAL_FEATURE_KEYS)[number];

/**
 * Slugs no municipality may take, because the portal serves them as paths of its
 * own: `platform` is the console (decided 2026-12-04), and `api` is already turned
 * away as a first path segment by `middleware.ts`. Three copies must agree, and a
 * backend spec fails if they drift: this one, `domain/value-objects/tenant-schema-name.ts`
 * (which the migrator reaches before anything is built) and
 * `scripts/db/tenant-schema-name.mjs` (the plain-node tools).
 */
export const RESERVED_TENANT_SLUGS = ['platform', 'api'] as const;

export function isReservedTenantSlug(slug: string): boolean {
  return (RESERVED_TENANT_SLUGS as readonly string[]).includes(slug.trim().toLowerCase());
}
