'use client';

import { createContext, useContext } from 'react';
import { notFound } from 'next/navigation';
import type { FeatureKey } from '@mechanization/shared-schemas';
import { featureAllows } from '@/lib/feature-gate';

/** The two features that change what the citizen portal shows (`PORTAL_FEATURE_KEYS`). */
export type PortalFeature = Extract<FeatureKey, 'fees' | 'requests'>;

/**
 * The features the citizen portal shows, from the public config the layout already fetches (D3-201): `null` when the
 * API predates the field, which shows everything — the API's own 404 stays the authority. The public answer carries
 * only these keys, never the whole set: it is unauthenticated, and the full list would tell anyone what a municipality
 * has switched off.
 */
const PortalFeaturesContext = createContext<readonly FeatureKey[] | null>(null);

export function PortalFeaturesProvider({ features, children }: { features: readonly FeatureKey[] | null; children: React.ReactNode }) {
  return <PortalFeaturesContext.Provider value={features}>{children}</PortalFeaturesContext.Provider>;
}

/** Whether the portal shows `feature`: the one answer every entry, section and page asks. */
export function usePortalFeatureShown(feature: PortalFeature): boolean {
  return featureAllows(feature, useContext(PortalFeaturesContext));
}

/**
 * A portal page of a feature the platform has switched off is the app's own not-found — the page an address nobody
 * claimed gets — and nothing of it is drawn or read first.
 */
export function PortalFeatureGuard({ feature, children }: { feature: PortalFeature; children: React.ReactNode }) {
  if (!usePortalFeatureShown(feature)) notFound();
  return <>{children}</>;
}
