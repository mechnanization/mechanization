import { describe, expect, it } from 'vitest';
import { getLabels } from './labels';
import {
  FEATURE_CATALOGUE,
  FEATURE_KEYS,
  PORTAL_FEATURE_KEYS,
  RESERVED_TENANT_SLUGS,
  TIER_KEYS,
  TIER_PRESETS,
  featureSetProblems,
  isReservedTenantSlug,
  type FeatureKey,
} from './platform-features';

/**
 * The catalogue is the one list the migration's backfill, the route annotations and
 * the navigation all read, so these pin its shape: a key the registry's CHECK
 * accepts, a graph with no cycle, and a closure rule that answers both «switching this
 * on needs that» and «switching this off first needs those off».
 */
describe('the feature catalogue', () => {
  it('holds the ten keys decided on 2026-12-04, once each', () => {
    expect([...FEATURE_KEYS].sort()).toEqual(
      ['arrears', 'buildings', 'cadastre', 'cases', 'fees', 'news_complaints', 'quality', 'reporting', 'requests', 'treasury'],
    );
    expect(new Set(FEATURE_KEYS).size).toBe(FEATURE_KEYS.length);
  });

  it('has keys the registry accepts (tenant_features_key_format)', () => {
    for (const key of FEATURE_KEYS) expect(key).toMatch(/^[a-z][a-z0-9_]{0,47}$/);
  });

  it('describes exactly the keys it lists, and requires only keys it lists', () => {
    expect(Object.keys(FEATURE_CATALOGUE).sort()).toEqual([...FEATURE_KEYS].sort());
    for (const key of FEATURE_KEYS) {
      for (const needed of FEATURE_CATALOGUE[key].requires as readonly string[]) {
        expect(FEATURE_KEYS as readonly string[]).toContain(needed);
        expect(needed).not.toBe(key);
      }
    }
  });

  it('has no cycle: every feature can be ordered after what it requires', () => {
    const placed = new Set<FeatureKey>();
    let progress = true;
    while (placed.size < FEATURE_KEYS.length && progress) {
      progress = false;
      for (const key of FEATURE_KEYS) {
        const ready = (FEATURE_CATALOGUE[key].requires as readonly FeatureKey[]).every((needed) => placed.has(needed));
        if (!placed.has(key) && ready) {
          placed.add(key);
          progress = true;
        }
      }
    }
    expect([...placed].sort()).toEqual([...FEATURE_KEYS].sort());
  });

  it('has a label in both languages for every feature and tier', () => {
    for (const locale of ['ar', 'en']) {
      const labels = getLabels(locale);
      expect(Object.keys(labels.featureKey).sort()).toEqual([...FEATURE_KEYS].sort());
      expect(Object.keys(labels.tierKey).sort()).toEqual([...TIER_KEYS].sort());
      for (const text of [...Object.values(labels.featureKey), ...Object.values(labels.tierKey)]) {
        expect(text.trim()).not.toBe('');
      }
    }
  });
});

describe('featureSetProblems', () => {
  it('finds nothing in an empty set, in the whole catalogue, or in a self-contained part', () => {
    expect(featureSetProblems([])).toEqual([]);
    expect(featureSetProblems(FEATURE_KEYS)).toEqual([]);
    expect(featureSetProblems(['buildings', 'fees', 'arrears'])).toEqual([]);
    expect(featureSetProblems(['treasury', 'quality', 'reporting', 'news_complaints'])).toEqual([]);
  });

  it('refuses switching a feature on without what it requires', () => {
    expect(featureSetProblems(['fees'])).toEqual([{ feature: 'fees', requires: 'buildings' }]);
    expect(featureSetProblems(['buildings', 'arrears'])).toEqual([{ feature: 'arrears', requires: 'fees' }]);
  });

  it('refuses switching a feature off while one that requires it stays on', () => {
    const withoutBuildings = FEATURE_KEYS.filter((key) => key !== 'buildings');
    expect(featureSetProblems(withoutBuildings)).toEqual([
      { feature: 'cadastre', requires: 'buildings' },
      { feature: 'cases', requires: 'buildings' },
      { feature: 'fees', requires: 'buildings' },
    ]);
    const withoutFees = FEATURE_KEYS.filter((key) => key !== 'fees');
    expect(featureSetProblems(withoutFees)).toEqual([
      { feature: 'arrears', requires: 'fees' },
      { feature: 'requests', requires: 'fees' },
    ]);
  });

  it('lets treasury stand alone: it requires nothing', () => {
    expect(featureSetProblems(['treasury'])).toEqual([]);
  });

  it('does not judge a key it does not know', () => {
    expect(featureSetProblems(['something_else'])).toEqual([]);
  });
});

describe('tiers, the portal and reserved slugs', () => {
  it('names the three tiers decided on 2026-12-04', () => {
    expect([...TIER_KEYS]).toEqual(['basic', 'standard', 'full']);
  });

  it('holds only valid sets in every preset it has (none yet: the contents are undecided)', () => {
    for (const preset of Object.values(TIER_PRESETS)) expect(featureSetProblems(preset ?? [])).toEqual([]);
    expect(Object.keys(TIER_PRESETS)).toEqual([]);
  });

  it('shows the citizen portal only features of the catalogue', () => {
    for (const key of PORTAL_FEATURE_KEYS) expect(FEATURE_KEYS as readonly string[]).toContain(key);
    expect([...PORTAL_FEATURE_KEYS]).toEqual(['fees', 'requests']);
  });

  it('reserves the console and api, however they are written', () => {
    expect([...RESERVED_TENANT_SLUGS]).toEqual(['platform', 'api']);
    expect(isReservedTenantSlug('platform')).toBe(true);
    expect(isReservedTenantSlug('  API ')).toBe(true);
    expect(isReservedTenantSlug('albazourieh')).toBe(false);
    expect(isReservedTenantSlug('platform-two')).toBe(false);
  });
});
