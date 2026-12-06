import type { FeatureKey } from '@mechanization/shared-schemas';

/**
 * The feature a page or row belongs to (D3-201): a key of the platform's catalogue, or `'core'` for what no switch
 * hides — the citizen register, staff, settings, the audit log, a person's own account. Taken from the controller
 * each page reads (`@Feature(…)` / `@CoreFeature()` in `apps/backend/src/presentation/controllers/`).
 */
export type PageFeature = FeatureKey | 'core';

/**
 * What the shell knows of a municipality's enabled features: `null` while it does not know and must not hide
 * anything (the API predates the field, or the read failed: the API's own 404 stays the authority), an array once
 * it does. `[]` is a known set with nothing enabled, which is what the shell passes **while the read is in
 * flight**, so a row that may not be there is never shown first and taken away after.
 */
export type EnabledFeatures = readonly FeatureKey[] | null;

/** Whether `feature` may be shown given what is known: core always, anything else only when enabled (or unknown). */
export function featureAllows(feature: PageFeature, enabled: EnabledFeatures | undefined): boolean {
  return feature === 'core' || !enabled || enabled.includes(feature);
}
