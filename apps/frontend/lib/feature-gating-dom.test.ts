// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { FEATURE_KEYS, STAFF_ROLE, type FeatureKey } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SidebarNav } from '@/components/admin/admin-sidebar';
import { canAccessPath, defaultPathFor } from '@/components/admin/nav';
import { StaffRouteGuard } from '@/components/admin/staff-route-guard';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ApiRequestError } from '@/lib/api/core';
import { TenantFeaturesProvider, useTenantFeatureState, type TenantFeatureState } from '@/lib/tenant-features';
import en from '../messages/en.json';

/**
 * The staff shell hiding what the platform has not enabled (D3-201), with the real guard, sidebar and hook: a page
 * of a disabled feature is the admin's own not-found (never a redirect), it waits behind the skeleton while the set
 * is read, a set that could not be learned hides nothing, and the sidebar draws no row of a feature that is off.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ pathname: '/t/en/admin/fees', replace: vi.fn(), role: 'SUPER_ADMIN' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace: nav.replace, back() {}, prefetch() {} }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  loadSession: () => ({ accessToken: 'tok', user: { id: 'u1', kind: 'STAFF', role: nav.role, name: 'Rima' } }),
  clearSession: vi.fn(),
}));
const api = vi.hoisted(() => ({ getAdminConfig: vi.fn() }));
vi.mock('@/lib/api-client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api-client')>()), getAdminConfig: api.getAdminConfig }));

const BASE = '/t/en/admin';
const known = (...enabled: FeatureKey[]): TenantFeatureState => ({ state: 'known', enabled });
const ALL = known(...FEATURE_KEYS);
const without = (key: FeatureKey) => known(...FEATURE_KEYS.filter((other) => other !== key));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  nav.pathname = `${BASE}/fees`;
  nav.role = 'SUPER_ADMIN';
  nav.replace.mockReset();
  api.getAdminConfig.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const sleep = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
async function mount(element: ReactElement, state: TenantFeatureState) {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: createElement(TooltipProvider, null, createElement(ToastProvider, null, createElement(TenantFeaturesProvider, { value: state, children: element }))),
      }),
    );
  });
  await sleep(20);
}
const guard = () => createElement(StaffRouteGuard, { tenant: 't', base: BASE, children: createElement('p', { 'data-testid': 'page' }, 'the page') });
const text = () => container.textContent ?? '';
const page = () => container.querySelector('[data-testid="page"]');

describe('the page guard', () => {
  it('shows a page whose feature is on', async () => {
    await mount(guard(), ALL);
    expect(page()).toBeTruthy();
  });

  it('shows the admin’s own not-found for a page whose feature is off, and redirects nowhere', async () => {
    await mount(guard(), without('fees'));
    expect(page()).toBeNull();
    expect(text()).toContain('Page Not Found');
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it('shows the same page as an address nobody claimed, so a disabled feature leaves no trace', async () => {
    nav.pathname = `${BASE}/nothing/here`;
    await mount(guard(), ALL);
    // An unclaimed address is the catch-all's page (not this guard's): the guard lets it through.
    expect(page()).toBeTruthy();
    act(() => root.unmount());
    root = createRoot(container);
    nav.pathname = `${BASE}/fees`;
    await mount(guard(), without('fees'));
    expect(text()).toContain('This link does not match any page in the admin portal.');
    expect(text()).toContain(`${BASE}/fees`);
  });

  it('keeps a page of a feature behind the skeleton while the set is being read, and shows a core page at once', async () => {
    await mount(guard(), { state: 'loading' });
    expect(page()).toBeNull();
    expect(text()).not.toContain('Page Not Found');
    act(() => root.unmount());
    root = createRoot(container);
    nav.pathname = `${BASE}/citizens`;
    await mount(guard(), { state: 'loading' });
    expect(page()).toBeTruthy();
  });

  it('hides nothing when the set could not be learned: the API’s own 404 stays the authority', async () => {
    await mount(guard(), { state: 'unknown' });
    expect(page()).toBeTruthy();
  });

  it('judges a page that sits under one row and belongs to another feature by its own', async () => {
    nav.pathname = `${BASE}/fees/arrears/review`;
    await mount(guard(), without('arrears'));
    expect(text()).toContain('Page Not Found');
    act(() => root.unmount());
    root = createRoot(container);
    await mount(guard(), ALL);
    expect(page()).toBeTruthy();
  });

  it('follows a legacy address under a row’s `also`', async () => {
    nav.pathname = `${BASE}/finance/income/abc/print`;
    await mount(guard(), without('treasury'));
    expect(text()).toContain('Page Not Found');
  });

  it('still sends a role the row refuses to its own landing page, a landing page of a feature that is on', async () => {
    nav.role = 'COLLECTOR';
    nav.pathname = `${BASE}/dashboard`;
    await mount(guard(), without('reporting'));
    expect(nav.replace).toHaveBeenCalledTimes(1);
    const target = nav.replace.mock.calls[0]![0] as string;
    expect(target.startsWith(BASE)).toBe(true);
    expect(target).not.toBe(`${BASE}/dashboard`);
  });
});

describe('a role sent to its landing page', () => {
  it('is sent to the first row of a feature that is on, which is not the one it would have had with everything on', async () => {
    // A role and a feature whose landing page moves when that feature is off, and a page that role is refused.
    const found = STAFF_ROLE.flatMap((role) => FEATURE_KEYS.map((key) => ({ role, key }))).find(({ role, key }) => {
      const without = FEATURE_KEYS.filter((other) => other !== key);
      return role !== 'FIELD_INSPECTOR' && defaultPathFor(role) !== defaultPathFor(role, without) && !canAccessPath(`${BASE}/staff`, BASE, role);
    });
    expect(found, 'some role lands on a row that a feature switch moves').toBeTruthy();
    nav.role = found!.role;
    nav.pathname = `${BASE}/staff`;
    const enabled = FEATURE_KEYS.filter((other) => other !== found!.key);
    await mount(guard(), known(...enabled));
    expect(nav.replace).toHaveBeenCalledWith(`${BASE}${defaultPathFor(found!.role, enabled)}`);
    expect(nav.replace).not.toHaveBeenCalledWith(`${BASE}${defaultPathFor(found!.role)}`);
  });
});

describe('the sidebar', () => {
  const rows = () => [...container.querySelectorAll('a')].map((anchor) => anchor.getAttribute('href'));
  const sidebar = () => createElement(SidebarNav, { base: BASE, role: 'SUPER_ADMIN', locale: 'en', newsEnabled: true, complaintsEnabled: true });

  it('draws every row when every feature is on', async () => {
    await mount(sidebar(), ALL);
    expect(rows()).toContain(`${BASE}/fees`);
    expect(rows()).toContain(`${BASE}/finance`);
    expect(rows()).toContain(`${BASE}/citizens`);
  });

  it.each([
    ['fees', ['/fees', '/payments', '/fees/parcel']],
    ['treasury', ['/finance', '/finance/movements', '/finance/transfers', '/finance/daily', '/finance/collectors']],
    ['cadastre', ['/map', '/zones']],
    ['reporting', ['/dashboard']],
    ['quality', ['/quality']],
    ['cases', ['/cases']],
    ['requests', ['/requests']],
    ['buildings', ['/buildings', '/buildings/worklists', '/citizens/landlord-links']],
  ] as const)('draws no row of %s when it is off, and keeps the register', async (off, paths) => {
    await mount(sidebar(), without(off));
    for (const path of paths) expect(rows(), path).not.toContain(`${BASE}${path}`);
    expect(rows()).toContain(`${BASE}/citizens`);
    expect(rows()).toContain(`${BASE}/settings`);
  });

  it('draws only the core rows while the set is being read, and every row when it could not be learned', async () => {
    await mount(sidebar(), { state: 'loading' });
    expect(rows()).toContain(`${BASE}/citizens`);
    expect(rows()).not.toContain(`${BASE}/fees`);
    act(() => root.unmount());
    root = createRoot(container);
    await mount(sidebar(), { state: 'unknown' });
    expect(rows()).toContain(`${BASE}/fees`);
  });
});

describe('reading the set from the API', () => {
  function Probe() {
    const state = useTenantFeatureState('t', BASE, 'tok');
    return createElement('p', { 'data-testid': 'state' }, state.state === 'known' ? `known:${state.enabled.join(',')}` : state.state);
  }
  const probe = async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await mount(createElement(QueryClientProvider, { client }, createElement(Probe)), { state: 'unknown' });
    return () => container.querySelector('[data-testid="state"]')!.textContent;
  };

  it('is loading until the answer arrives, then the set the municipality has', async () => {
    let answer!: (value: unknown) => void;
    api.getAdminConfig.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const state = await probe();
    expect(state()).toBe('loading');
    await act(async () => answer({ features: ['buildings', 'fees'] }));
    await sleep(20);
    expect(state()).toBe('known:buildings,fees');
    expect(api.getAdminConfig.mock.calls[0]![0]).toBe('t');
    expect(api.getAdminConfig.mock.calls[0]![1]).toBe('tok');
  });

  it('is unknown, not empty, when the API answers without `features`: an API one deploy behind must not blank the sidebar', async () => {
    api.getAdminConfig.mockResolvedValue({ slug: 't', name: 'T' });
    const state = await probe();
    await sleep(20);
    expect(state()).toBe('unknown');
  });

  it('is unknown when the read fails', async () => {
    api.getAdminConfig.mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never));
    const state = await probe();
    await sleep(20);
    expect(state()).toBe('unknown');
  });

  it('is a known empty set for a municipality with nothing enabled, which hides every gated row', async () => {
    api.getAdminConfig.mockResolvedValue({ features: [] });
    const state = await probe();
    await sleep(20);
    expect(state()).toBe('known:');
  });
});
