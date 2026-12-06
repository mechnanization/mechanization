// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FEATURE_KEYS, type FeatureKey } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminIndexPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/page';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';

/**
 * Where a role lands (D3-201): the admin index waits for the municipality's enabled features and then goes to the first
 * row of one that is on — a super admin lands on the dashboard, and elsewhere when Reporting is off, never on a 404.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), use: (resolved: { __value: unknown }) => resolved.__value }));
const nav = vi.hoisted(() => ({ replace: vi.fn(), router: { push() {}, back() {}, prefetch() {}, replace: (url: string) => nav.replace(url) }, role: 'SUPER_ADMIN' }));
vi.mock('next/navigation', () => ({ useRouter: () => nav.router, usePathname: () => '/t/en/a', useSearchParams: () => new URLSearchParams() }));
const SESSION = vi.hoisted(() => ({ token: 'tok', user: { id: 'u1', role: 'SUPER_ADMIN', name: 'Rima' } }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => ({ token: SESSION.token, user: { ...SESSION.user, role: nav.role } }) }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  nav.replace.mockReset();
  nav.role = 'SUPER_ADMIN';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function open(features: TenantFeatureState) {
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale: 'en', adminPath: 'a' } });
  await act(async () => {
    root.render(createElement(TenantFeaturesProvider, { value: features, children: createElement(AdminIndexPage, { params: params as never }) }));
  });
}
const known = (...off: FeatureKey[]): TenantFeatureState => ({ state: 'known', enabled: FEATURE_KEYS.filter((key) => !off.includes(key)) });

describe('the admin index', () => {
  it('goes nowhere while the enabled features are being read, so it never chooses a landing page it will have to leave', async () => {
    await open({ state: 'loading' });
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('lands a super admin on the dashboard when Reporting is on', async () => {
    await open(known());
    expect(nav.replace).toHaveBeenCalledWith('/t/en/a/dashboard');
  });

  it('lands elsewhere, on a row that exists, when Reporting is off', async () => {
    await open(known('reporting'));
    expect(nav.replace).toHaveBeenCalledTimes(1);
    const target = nav.replace.mock.calls[0]![0] as string;
    expect(target).not.toBe('/t/en/a/dashboard');
    expect(target.startsWith('/t/en/a/')).toBe(true);
  });

  it('lands where it always did when the set could not be learned', async () => {
    await open({ state: 'unknown' });
    expect(nav.replace).toHaveBeenCalledWith('/t/en/a/dashboard');
  });

  it('lands a field inspector on their own profile whatever is off', async () => {
    nav.role = 'FIELD_INSPECTOR';
    await open(known('reporting', 'quality'));
    expect(nav.replace).toHaveBeenCalledWith('/t/en/a/inspector/profile');
  });
});
