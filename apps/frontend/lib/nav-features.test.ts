import { FEATURE_KEYS, STAFF_ROLE, type FeatureKey } from '@mechanization/shared-schemas';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  FEATURE_PAGES,
  NAV_GROUPS,
  OFF_SIDEBAR_PAGES,
  canAccessPath,
  defaultPathFor,
  featureOfPath,
  featureOffForPath,
  pageNavItem,
  paletteOnlyItems,
  visibleGroups,
} from '@/components/admin/nav';
import { enabledFeaturesOf, featureShown, type TenantFeatureState } from '@/lib/tenant-features';

/**
 * Hiding what a municipality does not have (D3-201, docs/platform-admin-plan.md §5.5): every row says which feature it
 * belongs to, and a feature switched off leaves no row, no palette entry, no crumb and no page — the page is the
 * admin's own not-found. Without rendering: `nav.ts` is data and pure functions.
 */
const BASE = '/albazourieh/ar/admin';
const ALL: readonly FeatureKey[] = FEATURE_KEYS;
const without = (key: FeatureKey): FeatureKey[] => FEATURE_KEYS.filter((other) => other !== key);
const sidebarRows = NAV_GROUPS.flatMap((group) => group.items);
const everyRow = [...sidebarRows, ...OFF_SIDEBAR_PAGES];
const SUPER = 'SUPER_ADMIN';

describe('every row says which feature it belongs to', () => {
  it('a key of the catalogue or core, on the sidebar’s rows and the off-sidebar pages alike', () => {
    for (const row of everyRow) expect([...FEATURE_KEYS, 'core'], row.path).toContain(row.feature);
  });

  it('has a page for every feature of the catalogue, so a switch hides something and nothing is left unreachable by one', () => {
    const covered = new Set<string>([...everyRow.map((row) => row.feature), ...FEATURE_PAGES.map((page) => page.feature)]);
    for (const key of FEATURE_KEYS) expect(covered.has(key), key).toBe(true);
  });

  it('keeps the sidebar’s core rows to what no switch hides', () => {
    const core = everyRow.filter((row) => row.feature === 'core').map((row) => row.path);
    expect(core.sort()).toEqual(['/account', '/audit', '/citizens', '/citizens/new', '/citizens/review', '/inspector/profile', '/settings', '/staff'].sort());
  });
});

describe('what the sidebar shows', () => {
  const pathsOf = (features: readonly FeatureKey[] | null) => visibleGroups(SUPER, { features, newsEnabled: true, complaintsEnabled: true }).flatMap((group) => group.items.map((item) => item.path));

  it('shows every row it ever did when every feature is on, and when the set is not known', () => {
    const before = visibleGroups(SUPER, { newsEnabled: true, complaintsEnabled: true }).flatMap((group) => group.items.map((item) => item.path));
    expect(pathsOf(ALL)).toEqual(before);
    expect(pathsOf(null)).toEqual(before);
  });

  it.each(FEATURE_KEYS)('shows no row of %s when it is off, and every other row as before', (off) => {
    const baseline = visibleGroups(SUPER, { newsEnabled: true, complaintsEnabled: true }).flatMap((group) => group.items);
    const shown = visibleGroups(SUPER, { features: without(off), newsEnabled: true, complaintsEnabled: true }).flatMap((group) => group.items);
    expect(shown.filter((item) => item.feature === off)).toEqual([]);
    expect(shown.map((item) => item.path)).toEqual(baseline.filter((item) => item.feature !== off).map((item) => item.path));
  });

  it('shows only core rows while the set is being read, so no row is drawn and taken away', () => {
    const shown = visibleGroups(SUPER, { features: [], newsEnabled: true, complaintsEnabled: true }).flatMap((group) => group.items);
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((item) => item.feature === 'core')).toBe(true);
  });

  it('drops a group whose every row is off', () => {
    const titles = (features: readonly FeatureKey[]) => visibleGroups(SUPER, { features, newsEnabled: true, complaintsEnabled: true }).map((group) => group.key);
    const noMoney = titles(ALL.filter((key) => !['fees', 'arrears', 'treasury'].includes(key)));
    expect(noMoney.length).toBeLessThan(titles(ALL).length);
  });

  it('still lets the News and complaints switches of Day3ati hide their rows, on top of the platform’s', () => {
    const paths = visibleGroups(SUPER, { features: ALL, newsEnabled: false, complaintsEnabled: false }).flatMap((group) => group.items.map((item) => item.path));
    expect(paths.some((path) => path.startsWith('/news') || path.startsWith('/complaints'))).toBe(false);
  });
});

describe('what the palette and the crumb offer', () => {
  it('offers no off-sidebar page of a feature that is off', () => {
    expect(paletteOnlyItems(SUPER, ALL).length).toBeGreaterThanOrEqual(paletteOnlyItems(SUPER, without('news_complaints')).length);
    for (const key of FEATURE_KEYS) expect(paletteOnlyItems(SUPER, without(key)).filter((item) => item.feature === key)).toEqual([]);
  });

  it('names no off-sidebar page of a feature that is off either: the crumb of «فواتير تأثّرت بتصحيحات» is Fees’s', () => {
    expect(pageNavItem(`${BASE}/fees/corrections`, BASE, SUPER, ALL)?.key).toBe('feeCorrections');
    expect(pageNavItem(`${BASE}/fees/corrections`, BASE, SUPER, without('fees'))?.key).not.toBe('feeCorrections');
    expect(pageNavItem(`${BASE}/fees/corrections`, BASE, SUPER, null)?.key).toBe('feeCorrections');
  });

  it('names no row of a feature that is off', () => {
    expect(pageNavItem(`${BASE}/fees`, BASE, SUPER, ALL)?.path).toBe('/fees');
    expect(pageNavItem(`${BASE}/fees`, BASE, SUPER, without('fees'))?.path).not.toBe('/fees');
  });
});

describe('the page guard’s question', () => {
  it('says a path is off when the row that claims it belongs to a feature that is not enabled', () => {
    expect(featureOffForPath(`${BASE}/fees`, BASE, without('fees'))).toBe(true);
    expect(featureOffForPath(`${BASE}/fees`, BASE, ALL)).toBe(false);
    expect(featureOffForPath(`${BASE}/fees`, BASE, null)).toBe(false);
  });

  it('follows a page under its row, and a legacy address in the row’s `also`', () => {
    expect(featureOffForPath(`${BASE}/finance/transfers/new`, BASE, without('treasury'))).toBe(true);
    // The printed vouchers kept their old addresses under the transactions row.
    expect(featureOffForPath(`${BASE}/finance/income/abc/print`, BASE, without('treasury'))).toBe(true);
    expect(featureOffForPath(`${BASE}/finance/expenses/abc/print`, BASE, ALL)).toBe(false);
  });

  it('gives a page that sits under one row and belongs to another feature its own', () => {
    expect(featureOffForPath(`${BASE}/fees/arrears`, BASE, without('arrears'))).toBe(true);
    expect(featureOffForPath(`${BASE}/fees/arrears/review`, BASE, without('arrears'))).toBe(true);
    // Fees on, Arrears off: the fees page is there, old debts are not.
    expect(featureOffForPath(`${BASE}/fees`, BASE, without('arrears'))).toBe(false);
    // Arrears on, Fees off: the fees page is off (Fees is required by Arrears, so the server never allows it).
    expect(featureOffForPath(`${BASE}/fees/corrections`, BASE, without('fees'))).toBe(true);
  });

  it('never says a core page, or an address no row claims, is off', () => {
    for (const path of ['/citizens', '/citizens/abc', '/staff', '/settings', '/audit', '/account', '/nothing/here', '/']) {
      expect(featureOffForPath(`${BASE}${path}`, BASE, [])).toBe(false);
    }
  });

  it('is off for every gated row whatever the role, so a role the row refuses is not told about the feature', () => {
    for (const row of sidebarRows.filter((candidate) => candidate.feature !== 'core')) {
      expect(featureOffForPath(`${BASE}${row.path}`, BASE, []), row.path).toBe(true);
      expect(featureOfPath(`${BASE}${row.path}`, BASE), row.path).toBe(row.feature);
    }
  });

  it('answers the same for every feature switched off in turn', () => {
    for (const key of FEATURE_KEYS) {
      const rest = without(key);
      for (const row of everyRow) {
        const expectedOff = row.feature === key;
        // A page under a row that a `FEATURE_PAGES` entry re-assigns is judged by that entry, not the row.
        const reassigned = FEATURE_PAGES.some((page) => `${BASE}${row.path}`.startsWith(`${BASE}${page.path}`));
        if (!reassigned) expect(featureOffForPath(`${BASE}${row.path}`, BASE, rest), `${key} / ${row.path}`).toBe(expectedOff);
      }
    }
  });
});

describe('where a role lands', () => {
  it('is the first row of a feature that is on: a super admin lands on the dashboard, and elsewhere when Reporting is off', () => {
    expect(defaultPathFor(SUPER, ALL)).toBe('/dashboard');
    expect(defaultPathFor(SUPER, without('reporting'))).not.toBe('/dashboard');
    expect(canAccessPath(`${BASE}${defaultPathFor(SUPER, without('reporting'))}`, BASE, SUPER)).toBe(true);
  });

  it('never lands on a row of a feature that is off, for any role and any single feature off', () => {
    for (const role of STAFF_ROLE) {
      for (const key of FEATURE_KEYS) {
        const landing = defaultPathFor(role, without(key));
        expect(featureOffForPath(`${BASE}${landing}`, BASE, without(key)), `${role} without ${key}`).toBe(false);
      }
    }
  });

  it('is what it was when the set is not known', () => {
    expect(defaultPathFor(SUPER)).toBe(defaultPathFor(SUPER, null));
  });
});

describe('what the shell knows', () => {
  const states: Record<string, TenantFeatureState> = {
    loading: { state: 'loading' },
    unknown: { state: 'unknown' },
    known: { state: 'known', enabled: ['buildings', 'fees'] },
  };

  it('hides what it may not yet show while it reads, shows everything when it could not learn, and follows the set once it has', () => {
    expect(enabledFeaturesOf(states.loading!)).toEqual([]);
    expect(enabledFeaturesOf(states.unknown!)).toBeNull();
    expect(enabledFeaturesOf(states.known!)).toEqual(['buildings', 'fees']);
    expect(featureShown(states.loading!, 'fees')).toBe(false);
    expect(featureShown(states.loading!, 'core')).toBe(true);
    expect(featureShown(states.unknown!, 'fees')).toBe(true);
    expect(featureShown(states.known!, 'fees')).toBe(true);
    expect(featureShown(states.known!, 'treasury')).toBe(false);
    expect(featureShown(states.known!, 'core')).toBe(true);
  });
});

describe('no link or redirect names the dashboard, which is the Reporting feature’s page', () => {
  // A municipality without Reporting has no dashboard: the crumb’s root link, and the redirect of a role a page refuses,
  // go to the admin index, which sends each role to its own landing page (D3-201).
  const read = (file: string) => readFileSync(join(__dirname, '..', ...file.split('/')), 'utf8');
  const PROTECTED = 'app/[tenant]/[locale]/[adminPath]/(protected)';
  const DASHBOARD_TARGET = /\$\{base\}\/dashboard/;

  it.each(['components/admin/admin-header.tsx', `${PROTECTED}/audit/page.tsx`, `${PROTECTED}/settings/page.tsx`, `${PROTECTED}/staff/page.tsx`])('%s', (file) => {
    expect(read(file)).not.toMatch(DASHBOARD_TARGET);
  });

  it('shows the map’s «back to the dashboard» only with Reporting', () => {
    const source = read(`${PROTECTED}/map/page.tsx`);
    expect(source).toMatch(/reportingShown \? \(\s*<Button[\s\S]{0,120}\$\{base\}\/dashboard/);
  });
});
