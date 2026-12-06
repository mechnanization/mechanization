import {
  FEATURE_KEYS,
  TIER_PRESETS,
  featureSetProblems,
  type FeatureChangeInput,
  type FeatureKey,
  type FeatureSetProblem,
  type TierKey,
} from '@mechanization/shared-schemas';
import { ValidationError } from '../../common/exceptions';

/**
 * What a change to a municipality's features leaves behind (docs/platform-admin-plan.md
 * §8.4, decisions P6 and P7). Pure: no I/O, so each rule is tested on its own
 * (`feature-change.plan.spec.ts`).
 *
 * - **A tier** writes its preset as the whole set and records the tier. **A change by
 *   hand** (`enable` and `disable`) adds and removes from the set held now and clears the
 *   tier: the stored truth is always the switches, and a tier is only what was last applied.
 * - **The set must be closed under `requires`** (`featureSetProblems`): a feature is on only
 *   while everything it requires is. One function answers both «switching this on needs that»
 *   and «switching this off first needs those off».
 * - Only the keys that change are written; a key with no row already reads as off.
 */
export interface FeatureChangePlan {
  /** The tier after the change; null for a change by hand. */
  tier: TierKey | null;
  /** The enabled set after the change, in catalogue order. */
  resulting: FeatureKey[];
  /** What is wrong with it, or nothing. */
  problems: FeatureSetProblem[];
  /** The switches to write: only those whose state changes. */
  writes: { key: FeatureKey; enabled: boolean }[];
  /** True when nothing changes: no switch and no tier. */
  unchanged: boolean;
}

export function planFeatureChange(
  currentEnabled: readonly string[],
  currentTier: string | null,
  change: Pick<FeatureChangeInput, 'tier' | 'enable' | 'disable'>,
): FeatureChangePlan {
  let wanted: ReadonlySet<string>;
  let tier: TierKey | null;

  if (change.tier !== undefined) {
    const preset = TIER_PRESETS[change.tier];
    if (!preset) {
      // The tiers' contents are not decided yet (open-decisions §33, P7): there is no preset to apply.
      throw new ValidationError({
        code: 'PLATFORM_TIER_NOT_DEFINED',
        message: 'This tier has no features defined yet',
        params: { tier: change.tier },
      });
    }
    wanted = new Set(preset);
    tier = change.tier;
  } else {
    const set = new Set(currentEnabled);
    for (const key of change.enable ?? []) set.add(key);
    for (const key of change.disable ?? []) set.delete(key);
    wanted = set;
    tier = null;
  }

  const resulting = FEATURE_KEYS.filter((key) => wanted.has(key));
  const writes = FEATURE_KEYS.filter((key) => wanted.has(key) !== currentEnabled.includes(key)).map((key) => ({
    key,
    enabled: wanted.has(key),
  }));
  return {
    tier,
    resulting,
    problems: featureSetProblems(resulting),
    writes,
    unchanged: writes.length === 0 && tier === currentTier,
  };
}
