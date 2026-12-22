import { describe, expect, it } from 'vitest';
import { FEE_READ_ROLES, STAFF_ROLE } from '@mechanization/shared-schemas';
import {
  activeNavItem,
  canAccessPath,
  defaultPathFor,
  localizedGroupLabel,
  localizedLabel,
  NAV_GROUPS,
  pageNavItem,
  visibleGroups,
} from '@/components/admin/nav';

/*
  The sidebar's rules, without rendering it.

  Here rather than beside `components/admin/nav.ts` because the runner only
  collects `lib/**` (vitest.config.mts), as `residence-move.test.ts` does for
  the citizen form's types. `nav.ts` is plain data and pure functions; nothing
  here needs a DOM.
*/

const BASE = '/albazourieh/ar/admin';
const rows = NAV_GROUPS.flatMap((group) => group.items);

describe('the sidebar’s shape', () => {
  it('lists every path once', () => {
    const paths = rows.map((row) => row.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  // An older address two rows claimed would light whichever was declared first.
  it('lets no older address belong to two rows, or shadow a row of its own', () => {
    const owned = rows.flatMap((row) => [row.path, ...(row.also ?? [])]);
    expect(new Set(owned).size).toBe(owned.length);
  });

  // Past five, a heading stops helping the eye find a row (NAV_GROUPS header).
  it('holds no group of more than five rows', () => {
    for (const group of NAV_GROUPS) expect(group.items.length).toBeLessThanOrEqual(5);
  });

  // A folded rail shows icons only; two rows with one icon cannot be told apart there.
  it('gives every row an icon of its own', () => {
    const icons = rows.map((row) => row.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('names every row and every labelled group in both languages', () => {
    for (const row of rows) {
      expect(localizedLabel(row, 'ar')).toBeTruthy();
      expect(localizedLabel(row, 'en')).toBeTruthy();
    }
    for (const group of NAV_GROUPS.filter((candidate) => candidate.key !== undefined)) {
      expect(localizedGroupLabel(group, 'ar')).toBeTruthy();
      expect(localizedGroupLabel(group, 'en')).toBeTruthy();
    }
  });

  it('keeps the landing group unlabelled and first', () => {
    expect(NAV_GROUPS[0].key).toBeUndefined();
    expect(localizedGroupLabel(NAV_GROUPS[0])).toBe('');
  });

  // NAV-05 (decided 2026-11-25): «الأخبار» is one row under its own name, with no heading above it;
  // «الشكاوى» follows it on the same pattern (2026-12-01), and «واجهة التطبيق» joins «الأخبار» (MECH Sprint 6).
  it('lets two other groups go without a heading: «الشكاوى», and «الأخبار» with «واجهة التطبيق»', () => {
    const unlabelled = NAV_GROUPS.filter((group) => group.key === undefined);
    expect(unlabelled).toHaveLength(3);
    expect(unlabelled[0]).toBe(NAV_GROUPS[0]);
    expect(unlabelled.slice(1).map((group) => group.items.map((item) => item.path))).toEqual([
      ['/complaints'],
      ['/news/articles', '/home-content'],
    ]);
    expect(unlabelled.slice(1).map((group) => localizedLabel(group.items[0]!, 'ar'))).toEqual(['الشكاوى', 'الأخبار']);
    for (const group of unlabelled) expect(localizedGroupLabel(group)).toBe('');
  });
});

describe('«الشكاوى» in the navigation', () => {
  const complaintPaths = (groups: ReturnType<typeof visibleGroups>) =>
    groups.flatMap((group) => group.items.map((item) => item.path)).filter((path) => path.startsWith('/complaints'));

  it('opens to every role that can be switched on to handle complaints, never «مشاهد فقط»', () => {
    for (const role of STAFF_ROLE) {
      const allowed = role !== 'VIEWER';
      expect(canAccessPath(`${BASE}/complaints`, BASE, role)).toBe(allowed);
      expect(canAccessPath(`${BASE}/complaints/settings`, BASE, role)).toBe(allowed);
      expect(canAccessPath(`${BASE}/complaints/stats`, BASE, role)).toBe(allowed);
    }
  });

  it('hides the row until the shell says this account handles complaints here', () => {
    expect(complaintPaths(visibleGroups('FIELD_INSPECTOR', { complaintsEnabled: false }))).toEqual([]);
    expect(complaintPaths(visibleGroups('FIELD_INSPECTOR', { complaintsEnabled: true }))).toEqual(['/complaints']);
    // Absent is how the access check asks: the role alone decides.
    expect(complaintPaths(visibleGroups('FIELD_INSPECTOR'))).toEqual(['/complaints']);
  });

  it('leaves the News rows to News, and moves nobody’s front door', () => {
    const paths = visibleGroups('SUPER_ADMIN', { complaintsEnabled: false }).flatMap((group) =>
      group.items.map((item) => item.path),
    );
    expect(paths).toContain('/news/articles');
    for (const role of STAFF_ROLE) expect(defaultPathFor(role)).not.toBe('/complaints');
  });

  it('names its statistics and setup pages in the header’s crumb', () => {
    expect(pageNavItem(`${BASE}/complaints/stats`, BASE, 'SUPER_ADMIN')?.key).toBe('complaintStats');
    expect(pageNavItem(`${BASE}/complaints/settings`, BASE, 'SUPER_ADMIN')?.key).toBe('complaintSettings');
    expect(pageNavItem(`${BASE}/complaints/0b5c1f9e-0000-4000-8000-000000000000`, BASE, 'SUPER_ADMIN')?.key).toBe(
      'complaints',
    );
  });
});

describe('where each role lands', () => {
  /*
    Pinned on the 2026-10-09 reorganisation: moving groups must not move anyone's
    front door. The three roles that may not open the dashboard land on their
    own page, as they did before.
  */
  it.each([
    ['SUPER_ADMIN', '/dashboard'],
    ['AUDITOR', '/dashboard'],
    ['VIEWER', '/dashboard'],
    ['FIELD_INSPECTOR', '/inspector/profile'],
    ['COLLECTOR', '/inspector/profile'],
    ['ACCOUNTANT', '/inspector/profile'],
    ['ADMINISTRATIVE_OFFICER', '/inspector/profile'],
  ])('%s lands on %s', (role, path) => {
    expect(defaultPathFor(role)).toBe(path);
  });

  it('every role can open the page it lands on', () => {
    for (const role of STAFF_ROLE) {
      expect(canAccessPath(`${BASE}${defaultPathFor(role)}`, BASE, role)).toBe(true);
    }
  });
});

describe('visibleGroups', () => {
  it('shows nothing while the role is unknown', () => {
    expect(visibleGroups(undefined)).toEqual([]);
  });

  it('never shows an empty group', () => {
    for (const role of STAFF_ROLE) {
      for (const group of visibleGroups(role)) expect(group.items.length).toBeGreaterThan(0);
    }
  });

  /*
    The reason money is two groups: the collector works billing and never the
    books, so he sees a «الرسوم والجباية» heading and no «الخزينة» at all,
    rather than a «المالية» of which he could open three rows out of seven.
  */
  it('shows the collector the fees and none of the treasury', () => {
    const labels = visibleGroups('COLLECTOR').map((group) => localizedGroupLabel(group, 'ar'));
    expect(labels).toContain('الرسوم والجباية');
    expect(labels).not.toContain('الخزينة');
  });

  it('shows the accountant the treasury and no map', () => {
    const paths = visibleGroups('ACCOUNTANT').flatMap((group) => group.items.map((item) => item.path));
    expect(paths).toEqual(expect.arrayContaining(['/finance', '/finance/movements', '/finance/transactions']));
    // One register for money in and out (2026-10-12): the two old rows are gone from the sidebar.
    expect(paths).not.toContain('/finance/income');
    expect(paths).not.toContain('/finance/expenses');
    expect(paths).not.toContain('/map');
  });

  // Recording is the accountant's and the manager's; the auditor reads the register.
  it('shows the auditor the register and not the recording page', () => {
    const paths = visibleGroups('AUDITOR').flatMap((group) => group.items.map((item) => item.path));
    expect(paths).toContain('/finance/transactions');
    expect(paths).not.toContain('/finance/movements');
  });
});

describe('canAccessPath', () => {
  it('lets every role open the admin base, so the index page can redirect', () => {
    expect(canAccessPath(BASE, BASE, 'COLLECTOR')).toBe(true);
    expect(canAccessPath(`${BASE}/`, BASE, 'VIEWER')).toBe(true);
  });

  // A URL under no row is a 404, not a permission question; refusing it would hide the typo.
  it('lets an unknown path through to the not-found page', () => {
    expect(canAccessPath(`${BASE}/no-such-page`, BASE, 'COLLECTOR')).toBe(true);
  });

  /*
    Only sections with no visible row above them. A row the role cannot see
    under one it can — `/citizens/new` under `/citizens` for «مشاهد فقط» — is
    reachable by address, because the longest *visible* row matches; that page
    turns the role away itself (`CitizenEditor`), and the server refuses the
    save. Not pinned here either way.
  */
  it('refuses a section the role cannot see', () => {
    expect(canAccessPath(`${BASE}/finance`, BASE, 'COLLECTOR')).toBe(false);
    expect(canAccessPath(`${BASE}/staff`, BASE, 'VIEWER')).toBe(false);
    expect(canAccessPath(`${BASE}/settings`, BASE, 'ACCOUNTANT')).toBe(false);
  });

  // NAV-09: the user menu's «أرباح المسح الميداني» item is drawn under this very question.
  it('admits «أرباح المسح الميداني» to every working role and not to «مشاهد فقط»', () => {
    const earnings = `${BASE}/inspector/profile`;
    expect(canAccessPath(earnings, BASE, 'VIEWER')).toBe(false);
    expect(canAccessPath(earnings, BASE, undefined)).toBe(false);
    for (const role of ['SUPER_ADMIN', 'COLLECTOR', 'ACCOUNTANT', 'AUDITOR']) {
      expect(canAccessPath(earnings, BASE, role)).toBe(true);
    }
  });

  it('opens a page under a row by that row’s roles', () => {
    expect(canAccessPath(`${BASE}/finance/income/categories`, BASE, 'AUDITOR')).toBe(true);
    expect(canAccessPath(`${BASE}/finance/income/categories`, BASE, 'COLLECTOR')).toBe(false);
  });

  // The printed vouchers kept their addresses when the registers merged; the register's row guards them.
  it('guards a page under an older address by the row that owns it', () => {
    expect(canAccessPath(`${BASE}/finance/expenses/abc/print`, BASE, 'VIEWER')).toBe(true);
    expect(canAccessPath(`${BASE}/finance/expenses/abc/print`, BASE, 'COLLECTOR')).toBe(false);
    expect(canAccessPath(`${BASE}/finance/transactions`, BASE, 'FIELD_INSPECTOR')).toBe(false);
    expect(canAccessPath(`${BASE}/finance/movements`, BASE, 'FIELD_INSPECTOR')).toBe(false);
  });

  // The papers on a request are identity copies: «مشاهد فقط» and the collector do not reach the queue.
  it('opens the municipal requests to their readers only', () => {
    expect(canAccessPath(`${BASE}/requests`, BASE, 'ADMINISTRATIVE_OFFICER')).toBe(true);
    expect(canAccessPath(`${BASE}/requests/abc/print`, BASE, 'AUDITOR')).toBe(true);
    expect(canAccessPath(`${BASE}/requests`, BASE, 'VIEWER')).toBe(false);
    expect(canAccessPath(`${BASE}/requests/new`, BASE, 'COLLECTOR')).toBe(false);
    expect(activeNavItem(`${BASE}/requests/abc/print`, BASE, 'SUPER_ADMIN')?.path).toBe('/requests');
  });

  it('refuses a known section while the role is still unknown', () => {
    expect(canAccessPath(`${BASE}/citizens`, BASE, undefined)).toBe(false);
  });
});

describe('activeNavItem', () => {
  // The longest match wins, so a detail page lights its own row and not a prefix of it.
  it('attributes a page to the most specific row', () => {
    expect(activeNavItem(`${BASE}/finance`, BASE, 'SUPER_ADMIN')?.path).toBe('/finance');
    expect(activeNavItem(`${BASE}/finance/movements`, BASE, 'SUPER_ADMIN')?.path).toBe('/finance/movements');
    expect(activeNavItem(`${BASE}/finance/transactions`, BASE, 'SUPER_ADMIN')?.path).toBe('/finance/transactions');
    expect(activeNavItem(`${BASE}/finance/collectors/abc`, BASE, 'SUPER_ADMIN')?.path).toBe('/finance/collectors');
    expect(activeNavItem(`${BASE}/citizens/review`, BASE, 'SUPER_ADMIN')?.path).toBe('/citizens/review');
  });

  // An older address counts as the row's own, and beats the shorter `/finance`.
  it('attributes a page under an older address to the row that owns it', () => {
    expect(activeNavItem(`${BASE}/finance/income/abc/print`, BASE, 'ACCOUNTANT')?.path).toBe('/finance/transactions');
    expect(activeNavItem(`${BASE}/finance/expenses/new`, BASE, 'ACCOUNTANT')?.path).toBe('/finance/transactions');
    expect(activeNavItem(`${BASE}/finance/income/categories`, BASE, 'AUDITOR')?.path).toBe('/finance/transactions');
  });

  it('does not match a path that only shares a prefix of letters', () => {
    expect(activeNavItem(`${BASE}/financed`, BASE, 'SUPER_ADMIN')).toBeUndefined();
    expect(activeNavItem(`${BASE}/finance/incomes`, BASE, 'SUPER_ADMIN')?.path).toBe('/finance');
  });
});

describe('«واجهة التطبيق» in the navigation', () => {
  const shows = (role: string, homeContentEnabled?: boolean) =>
    visibleGroups(role, { newsEnabled: false, homeContentEnabled }).some((group) =>
      group.items.some((item) => item.path === '/home-content'),
    );

  it('shows on its own answer from Day3ati, whether or not the account manages News', () => {
    expect(shows('FIELD_INSPECTOR', true)).toBe(true);
    expect(shows('FIELD_INSPECTOR', false)).toBe(false);
    expect(shows('VIEWER', true)).toBe(false);
  });

  it('opens by address to the working roles, never «مشاهد فقط»', () => {
    for (const role of STAFF_ROLE) expect(canAccessPath(`${BASE}/home-content`, BASE, role)).toBe(role !== 'VIEWER');
  });
});

describe('News and the village that may not have it', () => {
  const newsPaths = (groups: ReturnType<typeof visibleGroups>) =>
    groups.flatMap((group) => group.items).filter((item) => item.path.startsWith('/news')).map((item) => item.path);

  /*
    NAV-05: the categories and publishers open from the articles page's header, and are the row's `also`.
    Since 2026-12-02 any working role may manage News: whether this account does is its Day3ati role's
    (`news.write`), which `GET news/availability` answers and the shell passes as `newsEnabled`.
  */
  const WORKING = ['SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER', 'AUDITOR', 'FIELD_INSPECTOR', 'COLLECTOR', 'ACCOUNTANT'];

  it('shows the one News row to any working role whose account manages News', () => {
    for (const role of WORKING) {
      expect(newsPaths(visibleGroups(role, { newsEnabled: true }))).toEqual(['/news/articles']);
    }
  });

  it('keeps the categories and publishers under that row, guarded by its roles', () => {
    const row = rows.find((candidate) => candidate.path === '/news/articles');
    expect(row?.also).toEqual(['/news/categories', '/news/publishers']);
    for (const path of ['/news/categories', '/news/publishers']) {
      for (const role of STAFF_ROLE) {
        expect(canAccessPath(`${BASE}${path}`, BASE, role)).toBe(WORKING.includes(role));
      }
    }
  });

  it('never shows them to «مشاهد فقط», nor to an account Day3ati says does not manage News', () => {
    expect(newsPaths(visibleGroups('VIEWER', { newsEnabled: true }))).toEqual([]);
    for (const role of WORKING) {
      expect(newsPaths(visibleGroups(role, { newsEnabled: false }))).toEqual([]);
    }
  });

  it('hides them, and the group with them, only when Day3ati says News is off', () => {
    const off = visibleGroups('SUPER_ADMIN', { newsEnabled: false });
    expect(newsPaths(off)).toEqual([]);
    // The group goes with its row: no empty group is left behind.
    expect(off.flatMap((group) => group.items).some((item) => item.path.startsWith('/news'))).toBe(false);
    expect(off.every((group) => group.items.length > 0)).toBe(true);
  });

  /*
    `visibleGroups` hides on `false` alone: absent is how `canAccessPath` calls it, where the role decides. The
    sidebar and the palette never pass `undefined` — the shell passes `newsRowsShown`, false until Day3ati says
    yes (lib/news.test.ts) — so a municipality that is not connected sees no row (decision of 2026-11-30).
  */
  it('keeps them when the caller says News is on, or does not ask (the access check)', () => {
    expect(newsPaths(visibleGroups('SUPER_ADMIN', { newsEnabled: true }))).toHaveLength(1);
    expect(newsPaths(visibleGroups('SUPER_ADMIN', { newsEnabled: undefined }))).toHaveLength(1);
  });

  it('leaves every other row alone when News is off', () => {
    const all = visibleGroups('SUPER_ADMIN').flatMap((group) => group.items).length;
    const without = visibleGroups('SUPER_ADMIN', { newsEnabled: false }).flatMap((group) => group.items).length;
    expect(all - without).toBe(1);
  });
});

/*
  NAV-08 (decided 2026-11-25, docs/open-decisions.md §25): «المستحق على عقار»
  keeps a row of its own. A clerk asks it whenever a citizen asks for a براءة
  ذمّة, so it is one click away, and the page has no role check of its own:
  its row is what gates it. Moving it into the fees page's header would leave
  `/fees/parcel` under `/fees`, the same `FEE_READ_ROLES`, but this pins the
  decision until someone makes another.
*/
describe('«المستحق على عقار» (NAV-08)', () => {
  it('keeps its own row under «الرسوم والجباية», read by the roles that read the ledger', () => {
    const group = NAV_GROUPS.find((candidate) => candidate.items.some((item) => item.path === '/fees/parcel'));
    expect(group && localizedGroupLabel(group, 'ar')).toBe('الرسوم والجباية');
    expect(group?.items.find((item) => item.path === '/fees/parcel')?.roles).toEqual([...FEE_READ_ROLES]);
  });

  it('opens to every role in FEE_READ_ROLES and to no other', () => {
    for (const role of STAFF_ROLE) {
      expect({ role, open: canAccessPath(`${BASE}/fees/parcel`, BASE, role) }).toEqual({
        role,
        open: (FEE_READ_ROLES as readonly string[]).includes(role),
      });
    }
  });
});
