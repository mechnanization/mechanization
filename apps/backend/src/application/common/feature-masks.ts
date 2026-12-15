import {
  DASHBOARD_STATS_ROLES,
  type DashboardManagerStats,
  type FeatureKey,
  type QualityFindingKind,
} from '@mechanization/shared-schemas';

/**
 * What a core reader leaves out of its answer for a feature the platform has switched
 * off (docs/platform-admin-plan.md §5.4). Each reads the cached answer and removes the
 * section **after** the cache, never before it: the profile and the dashboard are
 * cached per municipality, so a switch needs no eviction of those caches and cannot
 * leave a stale copy on another process.
 *
 * A removed section is **absent**, not `null` with a reason: a screen that does not
 * know about the switch renders nothing for it, and an answer cannot be read as "the
 * municipality owes nothing" when it was never asked. Pure: no I/O, so each rule is
 * tested on its own (`feature-masks.spec.ts`).
 *
 * What is never masked is integrity work: «دمج ملفين» moving bills, ownership and
 * tenancy writing occupancy and cases, the census sync, and the audit listeners all run
 * whatever is off, so re-enabling a feature shows its data exactly as it was (P8).
 */

const on = (enabled: readonly string[], key: FeatureKey) => enabled.includes(key);

/** Removes keys from a copy; the type says they may be absent. */
function without<T extends object, K extends keyof T>(value: T, keys: readonly K[]): Omit<T, K> & Partial<Pick<T, K>> {
  const copy = { ...value } as Record<string, unknown>;
  for (const key of keys) delete copy[key as string];
  return copy as Omit<T, K> & Partial<Pick<T, K>>;
}

/**
 * A citizen's file («ملفّي» included). No fees: no bills and no totals. Fees but no old
 * debts: each bill's old-debt line is `null`, the shape an ordinary bill already has.
 */
export function maskCitizenProfile<T extends { payments: { arrears: unknown }[]; fees: unknown }>(
  profile: T,
  enabled: readonly string[],
): Omit<T, 'payments' | 'fees'> & Partial<Pick<T, 'payments' | 'fees'>> {
  if (!on(enabled, 'fees')) return without(profile, ['payments', 'fees']);
  if (!on(enabled, 'arrears')) {
    return { ...profile, payments: profile.payments.map((payment) => ({ ...payment, arrears: null })) };
  }
  return profile;
}

/** The register's money columns and the three cards above it: figures about fees. */
const REGISTER_FEE_FIELDS = ['feesTotal', 'paidTotal', 'outstandingTotal', 'overdueTotal', 'overdueCount', 'pendingReviewCount'] as const;
const REGISTER_FEE_TOTALS = ['outstanding', 'overdue', 'inArrears'] as const;

type RegisterItem = Record<(typeof REGISTER_FEE_FIELDS)[number], unknown>;
type RegisterTotals = Record<(typeof REGISTER_FEE_TOTALS)[number], unknown>;

/** The citizen register: with fees off, what each person owes is neither shown nor summed. */
export function maskCitizenRegister<T extends { items: RegisterItem[]; totals: RegisterTotals }>(
  page: T,
  enabled: readonly string[],
): T {
  if (on(enabled, 'fees')) return page;
  return {
    ...page,
    items: page.items.map((item) => without(item, REGISTER_FEE_FIELDS)),
    totals: without(page.totals, REGISTER_FEE_TOTALS),
  };
}

const ANALYTICS_FEE_FIELDS = ['billedTotal', 'collectedTotal', 'outstandingTotal', 'overdueTotal', 'overdueCount', 'pendingReviewCount', 'monthly'] as const;

/** Whose each part of `manager` is, or `core`. Typed over every part, so a new one does not compile until someone says. */
const MANAGER_STATS_FEATURE: Record<keyof DashboardManagerStats, FeatureKey | 'core'> = {
  units: 'buildings',
  collection: 'fees',
  requests: 'requests',
  damage: 'buildings',
  survey: 'buildings',
  visits: 'buildings',
  nonResidents: 'core',
  arrears: 'arrears',
  treasury: 'treasury',
};

type AnalyticsMasked = (typeof ANALYTICS_FEE_FIELDS)[number] | 'census' | 'manager';

/**
 * The dashboard: the collection widgets go with fees, the census stock with the building
 * census. `manager` is for `DASHBOARD_STATS_ROLES` only, each part with its own feature.
 */
export function maskAnalytics<T extends Record<Exclude<AnalyticsMasked, 'manager'>, unknown> & { manager: DashboardManagerStats }>(
  analytics: T,
  enabled: readonly string[],
  role: string,
) {
  let masked: object = analytics;
  if (!on(enabled, 'fees')) masked = without(masked as T, ANALYTICS_FEE_FIELDS);
  if (!on(enabled, 'buildings')) masked = without(masked as T, ['census']);

  const parts = Object.keys(MANAGER_STATS_FEATURE) as Array<keyof DashboardManagerStats>;
  const hidden = parts.filter((part) => {
    const feature = MANAGER_STATS_FEATURE[part];
    return feature !== 'core' && !on(enabled, feature);
  });
  const mayRead = (DASHBOARD_STATS_ROLES as readonly string[]).includes(role);
  if (!mayRead) masked = without(masked as T, ['manager']);
  else if (hidden.length > 0) masked = { ...masked, manager: without(analytics.manager, hidden) };

  return masked as Omit<T, AnalyticsMasked> &
    Partial<Pick<T, Exclude<AnalyticsMasked, 'manager'>>> & { manager?: Partial<DashboardManagerStats> };
}

/**
 * The feature each finding is about. Typed over every kind, so a new kind does not
 * compile until someone says whose it is: a finding about billing is no use to a
 * municipality that has no billing, and one about a building none.
 */
const FINDING_FEATURE: Record<QualityFindingKind, FeatureKey | 'core'> = {
  DUPLICATE_CITIZEN: 'core',
  HELD_AS_POSSIBLE_DUPLICATE: 'core',
  OCCUPANT_HAS_LANDLORD_PHONE: 'core',
  NEAR_DUPLICATE_BUILDINGS: 'buildings',
  UNIT_STATUS_CONTRADICTION: 'buildings',
  UNIT_UNDER_REVIEW: 'buildings',
  OWNER_BILLING_BLOCKED: 'fees',
  OWNER_SHARES_INCOMPLETE: 'fees',
  BUILDING_WITHOUT_PIN: 'buildings',
  UNITS_WITHOUT_AREA: 'buildings',
  UNLINKED_LANDLORDS: 'buildings',
  UNINHABITED_WITHOUT_READING: 'fees',
  HOUSE_CARD_ON_MULTI_UNIT_BUILDING: 'buildings',
  UNIT_LEVELS_TO_CONFIRM: 'buildings',
  FEE_EXEMPTION_ENDED: 'fees',
  RECURRING_NOTICE_ON_CLOSED_FILE: 'fees',
  VACANCIES_TO_CONFIRM: 'buildings',
};

/** «ملاحظات الجودة»: findings of a feature that is off are not listed, nor counted. */
export function maskFindings<T extends { items: { kind: string }[]; counts: Record<string, unknown> }>(
  result: T,
  enabled: readonly string[],
): T {
  const listed = (kind: string) => {
    const feature = FINDING_FEATURE[kind as QualityFindingKind];
    // A kind this build does not know is left alone: masking it would hide what no one has judged.
    return feature === undefined || feature === 'core' || on(enabled, feature);
  };
  return {
    ...result,
    items: result.items.filter((finding) => listed(finding.kind)),
    counts: Object.fromEntries(Object.entries(result.counts).filter(([kind]) => listed(kind))),
  };
}
