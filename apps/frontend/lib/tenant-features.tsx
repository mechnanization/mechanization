'use client';

import { createContext, useContext, useMemo } from 'react';
import type { FeatureKey } from '@mechanization/shared-schemas';
import { featureAllows, type EnabledFeatures, type PageFeature } from '@/lib/feature-gate';
import { getAdminConfig } from '@/lib/api-client';
import { useStaffQuery } from '@/lib/use-staff-query';

/**
 * What the staff shell knows of the municipality's enabled features (D3-201, docs/platform-admin-plan.md §5.5).
 *
 * - `loading`: the read is in flight. Gated rows and pages are **not shown yet**: a row that may not be there is
 *   never drawn first and taken away after.
 * - `unknown`: the read failed, or the API predates `features`. Nothing is hidden: the API answers a disabled
 *   route with its own 404, which stays the authority, and an API one deploy behind must not blank the sidebar.
 * - `known`: the enabled set.
 */
export type TenantFeatureState = { state: 'loading' } | { state: 'unknown' } | { state: 'known'; enabled: readonly FeatureKey[] };

/** The set the nav helpers take: nothing enabled while loading, everything allowed while unknown, the set once known. */
export function enabledFeaturesOf(state: TenantFeatureState): EnabledFeatures {
  if (state.state === 'loading') return [];
  return state.state === 'known' ? state.enabled : null;
}

/** Whether a feature (or core) may be shown given what is known. The one answer every screen asks, never an ad-hoc read. */
export function featureShown(state: TenantFeatureState, feature: PageFeature): boolean {
  return featureAllows(feature, enabledFeaturesOf(state));
}

const TenantFeaturesContext = createContext<TenantFeatureState>({ state: 'unknown' });

export function TenantFeaturesProvider({ value, children }: { value: TenantFeatureState; children: React.ReactNode }) {
  return <TenantFeaturesContext.Provider value={value}>{children}</TenantFeaturesContext.Provider>;
}

/** The shell's knowledge of the enabled features, for a screen that shows something only when a feature is on. */
export function useTenantFeatures(): TenantFeatureState {
  return useContext(TenantFeaturesContext);
}

/** Whether `feature` may be shown here and now. Core is always shown; anything else waits for the answer. */
export function useFeatureShown(feature: PageFeature): boolean {
  return featureShown(useTenantFeatures(), feature);
}

/**
 * Reads `GET tenant/admin-config` once for the shell and turns it into a `TenantFeatureState`. Under
 * `['admin-config', tenant]` with the staff cache's ordinary freshness, so a switch the platform operator flips
 * reaches an open portal on its next focus and not only on a new sign-in.
 */
export function useTenantFeatureState(tenant: string, base: string, token: string | null): TenantFeatureState {
  const query = useStaffQuery({
    queryKey: ['admin-config', tenant],
    queryFn: (accessToken, signal) => getAdminConfig(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: '',
  });
  const features = query.data?.features;
  const failed = query.error !== null || query.offline;
  return useMemo<TenantFeatureState>(() => {
    if (features) return { state: 'known', enabled: features };
    if (query.data || failed) return { state: 'unknown' };
    return { state: 'loading' };
  }, [features, query.data, failed]);
}
