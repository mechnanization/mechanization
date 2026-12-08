import { FEATURE_KEYS, TIER_PRESETS, featureSetProblems, type FeatureKey, type PlatformFeaturesView } from '@mechanization/shared-schemas';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FEATURE_GROUPS,
  anyTierDefined,
  applyBody,
  changeOf,
  dependentsOf,
  diffOf,
  enabledOf,
  flip,
  hasChange,
  missingFor,
  openWorkTotal,
  presetOf,
  tierMatching,
  toggleState,
} from './platform-features-ui';

/**
 * The Features tab's rules against the shared catalogue (D3-200): what a toggle may do, named from the same
 * `requires` data the server judges a change by, and what is sent.
 */
const ALL = [...FEATURE_KEYS];

describe('the groups', () => {
  it('hold every feature of the catalogue exactly once, so none is left off the tab', () => {
    const grouped = FEATURE_GROUPS.flatMap((group) => [...group.features]);
    expect([...grouped].sort()).toEqual([...FEATURE_KEYS].sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });
});

describe('what a toggle may do', () => {
  it('names who needs a feature that is on, and what a feature that is off needs', () => {
    // `requires` is direct: what needs Fees needs it, and Fees needs the census.
    expect(dependentsOf(ALL, 'buildings').sort()).toEqual(['cadastre', 'cases', 'fees']);
    expect(dependentsOf(ALL, 'fees').sort()).toEqual(['arrears', 'requests']);
    expect(dependentsOf(['fees', 'buildings'], 'fees')).toEqual([]);
    expect(missingFor([], 'arrears')).toEqual(['fees']);
    expect(missingFor(['buildings'], 'arrears')).toEqual(['fees']);
    expect(missingFor(['buildings', 'fees'], 'arrears')).toEqual([]);
  });

  it('holds a feature on while another that is on needs it, and a feature off while what it needs is off', () => {
    expect(toggleState(ALL, 'fees')).toEqual({ kind: 'needed', by: ['arrears', 'requests'] });
    expect(toggleState(['buildings', 'fees'], 'fees')).toEqual({ kind: 'free' });
    expect(toggleState(['buildings'], 'arrears')).toEqual({ kind: 'blocked', needs: ['fees'] });
    expect(toggleState([], 'treasury')).toEqual({ kind: 'free' });
  });

  it('only ever offers a flip that leaves a set the server accepts, from every valid set', () => {
    let checked = 0;
    for (let mask = 0; mask < 1 << FEATURE_KEYS.length; mask += 1) {
      const set = FEATURE_KEYS.filter((_, index) => mask & (1 << index));
      if (featureSetProblems(set).length > 0) continue;
      for (const key of FEATURE_KEYS) {
        const state = toggleState(set, key);
        const flipped = flip(set, key);
        // Offered: the result is valid. Withheld: it would not have been.
        expect(featureSetProblems(flipped).length === 0, `${set.join(',')} ⊕ ${key}`).toBe(state.kind === 'free');
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('flips in catalogue order', () => {
    expect(flip(['fees', 'buildings'], 'cases')).toEqual(['buildings', 'cases', 'fees']);
    expect(flip(['buildings', 'cases'], 'cases')).toEqual(['buildings']);
  });
});

describe('what is read and what is sent', () => {
  const view = (enabled: FeatureKey[]): Pick<PlatformFeaturesView, 'features'> => ({
    features: FEATURE_KEYS.map((key) => ({ key, enabled: enabled.includes(key), changedAt: null, changedBy: null })),
  });

  it('reads the enabled keys of a view, a missing row being off', () => {
    expect(enabledOf(view(['fees', 'buildings']))).toEqual(['buildings', 'fees']);
    expect(enabledOf({ features: [] })).toEqual([]);
  });

  it('turns the saved set into the draft as two lists, and sends nothing when they are the same', () => {
    const diff = diffOf(['buildings', 'fees', 'treasury'], ['buildings', 'cases', 'treasury']);
    expect(diff).toEqual({ enable: ['cases'], disable: ['fees'] });
    expect(hasChange(diff)).toBe(true);
    expect(hasChange(diffOf(['buildings'], ['buildings']))).toBe(false);
  });

  it('sends a tier alone, or the lists that are not empty — one change for the whole edit', () => {
    expect(changeOf({ enable: ['cases'], disable: ['fees'] }, null)).toEqual({ enable: ['cases'], disable: ['fees'] });
    expect(changeOf({ enable: [], disable: ['fees'] }, null)).toEqual({ disable: ['fees'] });
    expect(changeOf({ enable: ['cases'], disable: ['fees'] }, 'basic')).toEqual({ tier: 'basic' });
  });

  it('carries the version it loaded and the open work it showed', () => {
    const shown = [{ feature: 'fees' as const, kind: 'OPEN_BILLS', count: 12 }];
    expect(applyBody({ disable: ['fees'] }, '2026-12-05T08:00:00.000Z', shown)).toEqual({
      disable: ['fees'],
      expectedUpdatedAt: '2026-12-05T08:00:00.000Z',
      confirmedOpenWork: shown,
    });
    expect(openWorkTotal(shown)).toBe(12);
    expect(openWorkTotal([])).toBe(0);
  });
});

describe('tiers', () => {
  const original = { ...TIER_PRESETS };
  afterEach(() => {
    for (const key of Object.keys(TIER_PRESETS)) delete (TIER_PRESETS as Record<string, unknown>)[key];
    Object.assign(TIER_PRESETS, original);
  });

  it('are not offered while no preset is decided, and say so by being null', () => {
    expect(anyTierDefined()).toBe(false);
    expect(presetOf('basic')).toBeNull();
    expect(tierMatching(['buildings'])).toBeNull();
  });

  it('match a set exactly once a preset exists, whatever the order', () => {
    (TIER_PRESETS as Record<string, readonly FeatureKey[]>).basic = ['buildings', 'fees'];
    expect(anyTierDefined()).toBe(true);
    expect(presetOf('basic')).toEqual(['buildings', 'fees']);
    expect(tierMatching(['fees', 'buildings'])).toBe('basic');
    expect(tierMatching(['buildings'])).toBeNull();
    expect(tierMatching(['buildings', 'fees', 'cases'])).toBeNull();
  });
});
