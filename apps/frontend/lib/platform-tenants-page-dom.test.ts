// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { PlatformTenantListItem } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TenantsPage from '@/app/platform/[locale]/(protected)/tenants/page';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ApiRequestError } from '@/lib/api/core';
import en from '../messages/en.json';

/**
 * The municipalities list, mounted (D3-199): the page and size it asks the server for, the filter in the
 * address, the rows and their words, the re-read while one is being set up, and what a failed read does to rows
 * already on screen.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
vi.setConfig({ testTimeout: 30_000 });

// React 18.3 has no `use` (Next's runtime supplies it for a client page): read the settled params directly.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  use: (settled: { __value: unknown }) => settled.__value,
}));

const nav = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => '/platform/en/tenants',
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const api = vi.hoisted(() => ({ listPlatformTenants: vi.fn() }));
vi.mock('@/lib/platform-api', () => api);
// Re-read every few milliseconds, not every five seconds.
vi.mock('@/lib/platform-tenants', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/platform-tenants')>()), SETTING_UP_LIST_POLL_MS: 20 }));

const item = (patch: Partial<PlatformTenantListItem> & Pick<PlatformTenantListItem, 'id' | 'slug' | 'name' | 'nameAr'>): PlatformTenantListItem => ({
  isActive: true,
  provisioningStatus: 'READY',
  tier: null,
  updatedAt: '2026-12-05T08:00:00.000Z',
  ...patch,
});
const ROWS = [
  item({ id: 't1', slug: 'acme', name: 'Acme', nameAr: 'أكمي', tier: 'basic' }),
  item({ id: 't2', slug: 'beta', name: 'Beta', nameAr: 'بيتا', isActive: false, provisioningStatus: 'FAILED' }),
  item({ id: 't3', slug: 'gamma', name: 'Gamma', nameAr: 'غاما', isActive: false, provisioningStatus: 'PENDING' }),
  item({ id: 't4', slug: 'delta', name: 'Delta', nameAr: 'دلتا', isActive: false }),
];
const SETTLED = ROWS.map((row) => (row.provisioningStatus === 'PENDING' ? { ...row, provisioningStatus: 'READY' as const, isActive: true } : row));

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

beforeEach(() => {
  api.listPlatformTenants.mockReset();
  nav.search = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
  sessionStorage.clear();
});

async function render() {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(TooltipProvider, null, createElement(ToastProvider, null, createElement(TenantsPage, { params: { __value: { locale: 'en' } } as never }))),
        ),
      }),
    );
  });
}
async function mount() {
  await render();
  // The read answers on the next turns of the loop, not inside the first `act`.
  await sleep(30);
}
const sleep = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
const text = () => container.textContent ?? '';

describe('the municipalities list', () => {
  it('asks the server for the first page of 25, with no filter and no search', async () => {
    api.listPlatformTenants.mockResolvedValue({ items: SETTLED, total: 4 });
    await mount();
    expect(api.listPlatformTenants).toHaveBeenCalledTimes(1);
    expect(api.listPlatformTenants.mock.calls[0]![0]).toEqual({ search: undefined, status: undefined, limit: 25, offset: 0 });
  });

  it('asks for the status, the page and the size the address names', async () => {
    nav.search = '?status=FAILED&page=3&limit=50';
    api.listPlatformTenants.mockResolvedValue({ items: [ROWS[1]], total: 120 });
    await mount();
    expect(api.listPlatformTenants.mock.calls[0]![0]).toEqual({ search: undefined, status: 'FAILED', limit: 50, offset: 100 });
  });

  it('ignores a status the server does not have, rather than sending it', async () => {
    nav.search = '?status=NOPE';
    api.listPlatformTenants.mockResolvedValue({ items: ROWS, total: 4 });
    await mount();
    expect(api.listPlatformTenants.mock.calls[0]![0].status).toBeUndefined();
  });

  it('shows each municipality by name with a link to it, its state in words, and its tier or «Custom»', async () => {
    api.listPlatformTenants.mockResolvedValue({ items: ROWS, total: 4 });
    await mount();
    for (const row of ROWS) {
      const link = [...container.querySelectorAll('a')].find((anchor) => anchor.getAttribute('href') === `/platform/en/tenants/${row.id}`);
      expect(link, row.slug).toBeTruthy();
      expect(link!.textContent).toContain(row.name);
    }
    for (const word of ['Active', 'Set-up failed', 'Being set up', 'Deactivated', 'Basic', 'Custom']) expect(text()).toContain(word);
    expect(text()).toContain('acme');
  });

  it('keeps the rows on screen while the next page is read', async () => {
    api.listPlatformTenants.mockResolvedValueOnce({ items: SETTLED, total: 60 }).mockReturnValue(new Promise(() => {}));
    await mount();
    nav.search = '?page=2';
    await render();
    expect(api.listPlatformTenants.mock.calls[1]![0].offset).toBe(25);
    expect(text()).toContain('Acme');
  });

  it('says so when no municipality matches', async () => {
    api.listPlatformTenants.mockResolvedValue({ items: [], total: 0 });
    await mount();
    expect(text()).toContain(en.platform.tenants.empty);
  });

  it('opens «New municipality» from the header', async () => {
    api.listPlatformTenants.mockResolvedValue({ items: ROWS, total: 4 });
    await mount();
    const open = [...container.querySelectorAll('button')].find((candidate) => candidate.textContent === 'New municipality')!;
    await act(async () => open.click());
    expect(document.body.textContent).toContain(en.platform.tenants.create.description);
  });

  it('keeps reading while one is being set up, and stops when none is', async () => {
    api.listPlatformTenants.mockResolvedValueOnce({ items: ROWS, total: 4 }).mockResolvedValue({ items: SETTLED, total: 4 });
    await mount();
    await sleep(120);
    const reads = api.listPlatformTenants.mock.calls.length;
    expect(reads).toBeGreaterThanOrEqual(2);
    expect(text()).not.toContain('Being set up');
    await sleep(100);
    expect(api.listPlatformTenants.mock.calls.length).toBe(reads);
  });

  it('says a failed first read, and does not draw an empty list', async () => {
    api.listPlatformTenants.mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never));
    await mount();
    expect(text()).toContain(en.platform.tenants.loadError);
    expect(text()).not.toContain(en.platform.tenants.empty);
  });

  it('keeps the rows on screen when a later read fails, and says the refresh failed', async () => {
    api.listPlatformTenants.mockResolvedValueOnce({ items: ROWS, total: 4 }).mockRejectedValue(new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'offline' } as never));
    await mount();
    await sleep(120);
    expect(text()).toContain('Acme');
    expect(container.querySelector('[role="alert"], [role="status"]')?.textContent ?? '').toContain(en.platform.tenants.loadError);
  });
});
