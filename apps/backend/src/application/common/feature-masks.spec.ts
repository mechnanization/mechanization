import { FEATURE_KEYS, QUALITY_FINDING_KIND, STAFF_ROLE, type DashboardManagerStats } from '@mechanization/shared-schemas';
import { maskAnalytics, maskCitizenProfile, maskCitizenRegister, maskFindings } from './feature-masks';

/**
 * What a core reader leaves out for a feature that is off (docs/platform-admin-plan.md §5.4):
 * the section is absent, never `null`; the rest of the answer is untouched; and a cached
 * answer is not changed, since the mask works on a copy.
 */
const ALL = [...FEATURE_KEYS];
const without = (...off: string[]) => ALL.filter((key) => !off.includes(key));

describe('maskCitizenProfile', () => {
  const profile = () => ({
    id: 'c1',
    fullName: 'A',
    payments: [{ id: 'p1', arrears: { year: 2019 } }, { id: 'p2', arrears: null }],
    fees: { feesTotal: 10 },
  });

  it('leaves everything with fees and old debts on', () => {
    expect(maskCitizenProfile(profile(), ALL)).toEqual(profile());
  });

  it('removes the bills and their totals with fees off: absent, not null', () => {
    const masked = maskCitizenProfile(profile(), without('fees', 'arrears', 'requests'));
    expect(masked).toEqual({ id: 'c1', fullName: 'A' });
    expect('payments' in masked).toBe(false);
    expect('fees' in masked).toBe(false);
  });

  it('keeps the bills but not the old-debt lines with only old debts off', () => {
    const masked = maskCitizenProfile(profile(), without('arrears'));
    expect(masked.payments).toEqual([{ id: 'p1', arrears: null }, { id: 'p2', arrears: null }]);
    expect(masked.fees).toEqual({ feesTotal: 10 });
  });

  it('does not change the object it was given, which is the cached one', () => {
    const cached = profile();
    maskCitizenProfile(cached, []);
    maskCitizenProfile(cached, without('arrears'));
    expect(cached).toEqual(profile());
  });
});

describe('maskCitizenRegister', () => {
  const page = () => ({
    items: [{ id: 'c1', fullName: 'A', feesTotal: 1, paidTotal: 1, outstandingTotal: 1, overdueTotal: 1, overdueCount: 1, pendingReviewCount: 1 }],
    total: 1,
    totals: { outstanding: 5, overdue: 2, inArrears: 1, requiringReview: 3, families: 9 },
  });

  it('removes what each person owes and the three money cards, and keeps the rest', () => {
    expect(maskCitizenRegister(page(), without('fees'))).toEqual({
      items: [{ id: 'c1', fullName: 'A' }],
      total: 1,
      totals: { requiringReview: 3, families: 9 },
    });
  });

  it('leaves the page alone with fees on', () => {
    expect(maskCitizenRegister(page(), ALL)).toEqual(page());
  });
});

describe('maskAnalytics', () => {
  const manager = (): DashboardManagerStats => ({
    units: { byStatus: { VACANT: 1 }, vacancy: { confirmed: 1, awaiting: 0, neither: 0 }, feeExempt: 0, withoutArea: 0 },
    collection: { byYear: [], byMethod: [] },
    requests: { byStatus: {}, averageTurnaroundDays: null, averageProcessingDays: null, open: 0, oldestOpenDays: null },
    damage: { byLevel: {}, neverAssessed: 2, uninhabitableUnits: 0 },
    survey: { byZone: [], noZone: { units: 1, surveyed: 0 } },
    visits: { weeks: [], visits: 0, noAnswer: 0, registrations: 0, averagePerInspectorWeek: null },
    nonResidents: { abroad: 1, elsewhereInLebanon: 0, notAsked: 0 },
    arrears: { byYear: [] },
    treasury: { active: false },
  });
  const analytics = () => ({
    citizenRecords: 4,
    census: { buildings: 2 },
    billedTotal: 1,
    collectedTotal: 1,
    outstandingTotal: 1,
    overdueTotal: 1,
    overdueCount: 1,
    pendingReviewCount: 1,
    monthly: [],
    manager: manager(),
  });

  it('removes the collection widgets with fees off and the census with buildings off, independently', () => {
    expect(maskAnalytics(analytics(), without('fees'), 'AUDITOR')).toEqual({ citizenRecords: 4, census: { buildings: 2 } });
    expect(maskAnalytics(analytics(), without('buildings'), 'AUDITOR').census).toBeUndefined();
    expect(maskAnalytics(analytics(), without('buildings'), 'AUDITOR')).toHaveProperty('billedTotal', 1);
    expect(maskAnalytics(analytics(), [], 'AUDITOR')).toEqual({ citizenRecords: 4 });
  });

  it.each(STAFF_ROLE)('gives the manager section to %s only if the role is one of DASHBOARD_STATS_ROLES', (role) => {
    const { manager: section, ...rest } = analytics();
    const allowed = role === 'SUPER_ADMIN' || role === 'VIEWER';
    expect(maskAnalytics(analytics(), ALL, role)).toEqual(allowed ? { ...rest, manager: section } : rest);
    expect('manager' in maskAnalytics(analytics(), ALL, role)).toBe(allowed);
  });

  it.each([
    ['buildings', ['units', 'damage', 'survey', 'visits']],
    ['fees', ['collection']],
    ['requests', ['requests']],
    ['arrears', ['arrears']],
    ['treasury', ['treasury']],
  ] as const)('with %s off, only its parts of manager go: %j', (feature, parts) => {
    const kept = Object.fromEntries(Object.entries(manager()).filter(([part]) => !(parts as readonly string[]).includes(part)));
    expect(maskAnalytics(analytics(), without(feature), 'SUPER_ADMIN').manager).toEqual(kept);
  });

  it('keeps what belongs to the register with every feature off', () => {
    expect(maskAnalytics(analytics(), [], 'SUPER_ADMIN').manager).toEqual({ nonResidents: manager().nonResidents });
    expect('manager' in maskAnalytics(analytics(), [], 'AUDITOR')).toBe(false);
  });

  it('does not change the object it was given, which is the cached one', () => {
    const cached = analytics();
    maskAnalytics(cached, [], 'AUDITOR');
    maskAnalytics(cached, without('fees'), 'SUPER_ADMIN');
    expect(cached).toEqual(analytics());
  });
});

describe('maskFindings', () => {
  const result = () => ({
    items: [{ kind: 'DUPLICATE_CITIZEN' }, { kind: 'OWNER_BILLING_BLOCKED' }, { kind: 'BUILDING_WITHOUT_PIN' }, { kind: 'FEE_EXEMPTION_ENDED' }],
    counts: { DUPLICATE_CITIZEN: { open: 1 }, OWNER_BILLING_BLOCKED: { open: 1 }, BUILDING_WITHOUT_PIN: { open: 1 }, FEE_EXEMPTION_ENDED: { open: 1 } },
  });

  it('drops findings about billing with fees off, and about buildings with the census off, from the list and the counts', () => {
    const noFees = maskFindings(result(), without('fees'));
    expect(noFees.items.map((finding) => finding.kind)).toEqual(['DUPLICATE_CITIZEN', 'BUILDING_WITHOUT_PIN']);
    expect(Object.keys(noFees.counts)).toEqual(['DUPLICATE_CITIZEN', 'BUILDING_WITHOUT_PIN']);

    const noCensus = maskFindings(result(), without('buildings'));
    expect(noCensus.items.map((finding) => finding.kind)).toEqual(['DUPLICATE_CITIZEN', 'OWNER_BILLING_BLOCKED', 'FEE_EXEMPTION_ENDED']);
  });

  it('always keeps the findings about the register itself', () => {
    expect(maskFindings(result(), []).items.map((finding) => finding.kind)).toEqual(['DUPLICATE_CITIZEN']);
  });

  it('judges every kind there is, so a new one cannot slip in unjudged', () => {
    // FINDING_FEATURE is `Record<QualityFindingKind, …>`: the compiler holds this; the run holds that none is lost.
    const everyKind = { items: QUALITY_FINDING_KIND.map((kind) => ({ kind })), counts: {} };
    expect(maskFindings(everyKind, ALL).items).toHaveLength(QUALITY_FINDING_KIND.length);
    const kept = maskFindings(everyKind, []).items.length;
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThan(QUALITY_FINDING_KIND.length);
  });
});
