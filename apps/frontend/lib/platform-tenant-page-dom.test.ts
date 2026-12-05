// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { FEATURE_KEYS, type PlatformTenantView } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TenantPage from '@/app/platform/[locale]/(protected)/tenants/[tenantId]/page';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ApiRequestError } from '@/lib/api/core';
import en from '../messages/en.json';

/**
 * A municipality's page, mounted (D3-200): the open tab is the address's, only that tab asks the server for its own
 * data, and a municipality that is not found or cannot be read is said as that.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  use: (settled: { __value: unknown }) => settled.__value,
}));
const nav = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push() {}, replace() {}, back() {}, prefetch() {} }),
  usePathname: () => '/platform/en/tenants/x',
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const api = vi.hoisted(() => ({ getPlatformTenant: vi.fn(), getPlatformFeatures: vi.fn(), listPlatformAudit: vi.fn(), getPlatformSubscription: vi.fn() }));
vi.mock('@/lib/platform-api', () => api);

const ID = '5f0b8d1e-0000-4000-8000-000000000001';
const TENANT: PlatformTenantView = {
  id: ID,
  slug: 'acme',
  name: 'Acme',
  nameAr: 'أكمي',
  isActive: true,
  provisioningStatus: 'READY',
  tier: null,
  updatedAt: '2026-12-05T08:00:00.000Z',
  referencePrefix: 'ACM',
  referencePrefixFrozen: false,
  branding: {},
  supportPhone: null,
  deactivation: null,
  provisioning: { status: 'READY', error: null, attemptedAt: null, provisionedAt: '2026-12-05T07:00:00.000Z' },
  features: FEATURE_KEYS.map((key) => ({ key, enabled: true, changedAt: null, changedBy: null })),
};

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  nav.search = '';
  api.getPlatformTenant.mockResolvedValue(TENANT);
  api.getPlatformFeatures.mockResolvedValue({ tier: null, updatedAt: TENANT.updatedAt, features: TENANT.features });
  api.listPlatformAudit.mockResolvedValue({ items: [], total: 0 });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  client.clear();
});

const sleep = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
async function mount() {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(TooltipProvider, null, createElement(ToastProvider, null, createElement(TenantPage, { params: { __value: { locale: 'en', tenantId: ID } } as never }))),
        ),
      }),
    );
  });
  await sleep(40);
}
const text = () => container.textContent ?? '';

describe('a municipality’s page', () => {
  it('opens on the overview, which asks for the municipality’s latest changes and not for its features', async () => {
    await mount();
    expect(api.getPlatformTenant.mock.calls[0]![0]).toBe(ID);
    expect(text()).toContain('Identity');
    expect(api.listPlatformAudit).toHaveBeenCalledTimes(1);
    expect(api.getPlatformFeatures).not.toHaveBeenCalled();
    expect(document.getElementById('feature-fees')).toBeNull();
  });

  it('opens on the features when the address names them, and then asks for those and not for the log', async () => {
    nav.search = '?tab=features';
    await mount();
    // The tab reads after the municipality has been read.
    await sleep(60);
    expect(document.getElementById('feature-fees')).toBeTruthy();
    expect(api.getPlatformFeatures).toHaveBeenCalledTimes(1);
    expect(api.listPlatformAudit).not.toHaveBeenCalled();
  });

  it('opens on the subscription when the address names it, and asks for that alone', async () => {
    nav.search = '?tab=subscription';
    api.getPlatformSubscription.mockResolvedValue({ asOf: '2026-12-05', plans: [], entries: [], balances: [], paidThrough: null, overdueDays: null });
    await mount();
    await sleep(60);
    expect(api.getPlatformSubscription).toHaveBeenCalledTimes(1);
    expect(api.getPlatformSubscription.mock.calls[0]![0]).toBe(ID);
    expect(text()).toContain('Statement');
    expect(api.getPlatformFeatures).not.toHaveBeenCalled();
    expect(api.listPlatformAudit).not.toHaveBeenCalled();
  });

  it('falls back to the overview for a tab it does not have', async () => {
    nav.search = '?tab=nope';
    await mount();
    expect(text()).toContain('Identity');
  });

  it('offers the three tabs, named for what they hold, as tabs', async () => {
    await mount();
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent);
    expect(tabs).toEqual(['Overview', 'Features', 'Subscription']);
  });

  it('says a municipality that is not found in the server’s words, with no tabs', async () => {
    const missing = new ApiRequestError(404, { code: 'PLATFORM_TENANT_NOT_FOUND', kind: 'NOT_FOUND', message: 'raw' } as never);
    api.getPlatformTenant.mockReset();
    api.getPlatformTenant.mockRejectedValue(missing);
    await mount();
    expect(text()).toContain(missing.message);
    expect(container.querySelector('[role="tab"]')).toBeNull();
  });
});
