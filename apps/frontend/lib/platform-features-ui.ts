import {
  FEATURE_CATALOGUE,
  FEATURE_KEYS,
  TIER_KEYS,
  TIER_PRESETS,
  type ApplyFeatureChangeInput,
  type FeatureChangeInput,
  type FeatureKey,
  type OpenWorkCount,
  type PlatformFeaturesView,
  type TierKey,
} from '@mechanization/shared-schemas';

/**
 * What the Features tab decides, as plain functions (docs/platform-admin-plan.md §8.4). The catalogue and its
 * `requires` closure are the shared package's: the same data the server judges a change by, so a toggle the
 * screen allows is one the server accepts.
 */

/** How the tab groups the catalogue: a presentation choice, held here once and checked to cover every key. */
export const FEATURE_GROUPS = [
  { id: 'census', features: ['buildings', 'cadastre', 'cases'] },
  { id: 'money', features: ['fees', 'arrears', 'treasury'] },
  { id: 'services', features: ['requests', 'news_complaints'] },
  { id: 'oversight', features: ['quality', 'reporting'] },
] as const satisfies ReadonlyArray<{ id: string; features: readonly FeatureKey[] }>;

/** The enabled keys of a view, in catalogue order. */
export const enabledOf = (view: Pick<PlatformFeaturesView, 'features'>): FeatureKey[] =>
  FEATURE_KEYS.filter((key) => view.features.some((feature) => feature.key === key && feature.enabled));

/** The enabled features that need `key` and so keep it from being switched off. */
export function dependentsOf(enabled: readonly FeatureKey[], key: FeatureKey): FeatureKey[] {
  return enabled.filter((other) => other !== key && (FEATURE_CATALOGUE[other].requires as readonly FeatureKey[]).includes(key));
}

/** What `key` needs that is not enabled, so it cannot be switched on yet. */
export function missingFor(enabled: readonly FeatureKey[], key: FeatureKey): FeatureKey[] {
  return (FEATURE_CATALOGUE[key].requires as readonly FeatureKey[]).filter((required) => !enabled.includes(required));
}

/** What the screen offers for one feature in the set being edited. */
export type ToggleState =
  | { kind: 'free' }
  /** On, and others that are on need it. */
  | { kind: 'needed'; by: FeatureKey[] }
  /** Off, and it needs what is off. */
  | { kind: 'blocked'; needs: FeatureKey[] };

export function toggleState(draft: readonly FeatureKey[], key: FeatureKey): ToggleState {
  if (draft.includes(key)) {
    const by = dependentsOf(draft, key);
    return by.length > 0 ? { kind: 'needed', by } : { kind: 'free' };
  }
  const needs = missingFor(draft, key);
  return needs.length > 0 ? { kind: 'blocked', needs } : { kind: 'free' };
}

/** Flips one feature in a set the screen allowed to flip, keeping catalogue order. */
export function flip(draft: readonly FeatureKey[], key: FeatureKey): FeatureKey[] {
  const next = new Set(draft);
  if (!next.delete(key)) next.add(key);
  return FEATURE_KEYS.filter((feature) => next.has(feature));
}

/** The tier whose preset is exactly `enabled`, or null: a set by hand is «مخصّص». */
export function tierMatching(enabled: readonly FeatureKey[]): TierKey | null {
  for (const tier of TIER_KEYS) {
    const preset = TIER_PRESETS[tier];
    if (preset && preset.length === enabled.length && preset.every((key) => enabled.includes(key))) return tier;
  }
  return null;
}

/** The preset of a tier, or null while its contents are undecided (the server answers `PLATFORM_TIER_NOT_DEFINED`). */
export const presetOf = (tier: TierKey): readonly FeatureKey[] | null => TIER_PRESETS[tier] ?? null;

/** Whether any tier can be applied yet. */
export const anyTierDefined = (): boolean => TIER_KEYS.some((tier) => presetOf(tier) !== null);

export interface FeatureDiff {
  enable: FeatureKey[];
  disable: FeatureKey[];
}

/** What editing the saved set into the draft turns on and off. */
export function diffOf(saved: readonly FeatureKey[], draft: readonly FeatureKey[]): FeatureDiff {
  return {
    enable: FEATURE_KEYS.filter((key) => draft.includes(key) && !saved.includes(key)),
    disable: FEATURE_KEYS.filter((key) => saved.includes(key) && !draft.includes(key)),
  };
}

export const hasChange = (diff: FeatureDiff): boolean => diff.enable.length + diff.disable.length > 0;

/**
 * The change to send: the tier when one was picked, else the two lists. One of the two, never both, and one
 * request for the whole edit — one change, one audit row (D3-200).
 */
export function changeOf(diff: FeatureDiff, tier: TierKey | null): FeatureChangeInput {
  if (tier) return { tier };
  return { ...(diff.enable.length > 0 ? { enable: diff.enable } : {}), ...(diff.disable.length > 0 ? { disable: diff.disable } : {}) };
}

/** The apply body: the change, the version the tab loaded, and the open work the operator was shown. */
export function applyBody(change: FeatureChangeInput, expectedUpdatedAt: string, shown: readonly OpenWorkCount[]): ApplyFeatureChangeInput {
  return { ...change, expectedUpdatedAt, confirmedOpenWork: [...shown] };
}

/** The total of open work that a change would hide: what decides whether the dialog asks for an acknowledgement. */
export const openWorkTotal = (openWork: readonly OpenWorkCount[]): number => openWork.reduce((sum, item) => sum + item.count, 0);
