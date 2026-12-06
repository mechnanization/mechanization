import { FEATURE_CATALOGUE, FEATURE_KEYS, TIER_PRESETS } from '@mechanization/shared-schemas';
import { planFeatureChange } from './feature-change.plan';

/**
 * A change to a municipality's features (docs/platform-admin-plan.md §8.4, P6, P7): the set
 * after, what is wrong with it, which switches to write, and what happens to the tier.
 */
describe('planFeatureChange', () => {
  const ALL = [...FEATURE_KEYS];

  it('adds and removes from the set held, in catalogue order, and clears the tier', () => {
    const plan = planFeatureChange(['buildings'], 'standard', { enable: ['fees', 'treasury'] });
    expect(plan.resulting).toEqual(['buildings', 'fees', 'treasury']);
    expect(plan.tier).toBeNull();
    expect(plan.problems).toEqual([]);
    expect(plan.writes).toEqual([
      { key: 'fees', enabled: true },
      { key: 'treasury', enabled: true },
    ]);
  });

  it('writes only the keys whose state changes: a key already on, or already off with no row, is left alone', () => {
    const plan = planFeatureChange(['buildings', 'fees'], null, { enable: ['fees'], disable: ['treasury'] });
    expect(plan.writes).toEqual([]);
    expect(plan.unchanged).toBe(true);
  });

  it('names a feature switched on without what it requires, and one switched off under what needs it', () => {
    expect(planFeatureChange([], null, { enable: ['fees'] }).problems).toEqual([{ feature: 'fees', requires: 'buildings' }]);
    // Each problem is one dangling edge: only the features that name buildings directly (the others still have fees).
    expect(planFeatureChange(ALL, null, { disable: ['buildings'] }).problems.map((problem) => problem.feature).sort()).toEqual(['cadastre', 'cases', 'fees']);
    // Taking the whole chain off at once leaves none.
    expect(planFeatureChange(ALL, null, { disable: ['buildings', 'cadastre', 'cases', 'fees', 'arrears', 'requests'] }).problems).toEqual([]);
    expect(planFeatureChange(ALL, null, { disable: ['fees', 'arrears', 'requests'] }).problems).toEqual([]);
  });

  it('answers a change that turns nothing on or off and moves no tier as unchanged', () => {
    expect(planFeatureChange(['buildings'], null, { enable: ['buildings'] }).unchanged).toBe(true);
    // The tier label alone is a change: a hand change clears it.
    expect(planFeatureChange(['buildings'], 'basic', { enable: ['buildings'] }).unchanged).toBe(false);
  });

  it('refuses a tier whose features are not decided yet, naming it', () => {
    expect(Object.keys(TIER_PRESETS)).toEqual([]);
    expect(() => planFeatureChange([], null, { tier: 'basic' })).toThrow(
      expect.objectContaining({ code: 'PLATFORM_TIER_NOT_DEFINED', params: { tier: 'basic' } }),
    );
  });

  describe('with a tier defined', () => {
    const original = { ...TIER_PRESETS };
    beforeAll(() => {
      (TIER_PRESETS as Record<string, readonly string[]>).standard = ['buildings', 'fees'];
    });
    afterAll(() => {
      for (const key of Object.keys(TIER_PRESETS)) delete (TIER_PRESETS as Record<string, unknown>)[key];
      Object.assign(TIER_PRESETS, original);
    });

    it('writes the preset as the whole set and records the tier, switching off what it leaves out', () => {
      const plan = planFeatureChange(['buildings', 'treasury'], null, { tier: 'standard' });
      expect(plan.tier).toBe('standard');
      expect(plan.resulting).toEqual(['buildings', 'fees']);
      expect(plan.writes).toEqual([
        { key: 'fees', enabled: true },
        { key: 'treasury', enabled: false },
      ]);
    });

    it('is unchanged when the municipality already has exactly that set under that tier', () => {
      expect(planFeatureChange(['buildings', 'fees'], 'standard', { tier: 'standard' }).unchanged).toBe(true);
      expect(planFeatureChange(['buildings', 'fees'], null, { tier: 'standard' }).unchanged).toBe(false);
    });
  });

  it('judges the catalogue it was given: every key has an entry, so no switch is ever unknown', () => {
    expect(Object.keys(FEATURE_CATALOGUE).sort()).toEqual([...FEATURE_KEYS].sort());
  });
});
