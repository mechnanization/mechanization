// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { PlatformAuditEntryView } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuditPage from '@/app/platform/[locale]/(protected)/audit/page';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ApiRequestError } from '@/lib/api/core';
import { auditJson, hasAuditDetails, uuidParam } from '@/lib/platform-audit';
import en from '../messages/en.json';

/**
 * The console's audit log, mounted (D3-200): what it asks the server for from the address, the rows in words, a
 * link to the municipality, and the before-and-after of an entry that recorded one.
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
  usePathname: () => '/platform/en/audit',
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const api = vi.hoisted(() => ({ listPlatformAudit: vi.fn(), listPlatformTenants: vi.fn() }));
vi.mock('@/lib/platform-api', () => api);

const TENANT_ID = '5f0b8d1e-0000-4000-8000-000000000001';
const entry = (patch: Partial<PlatformAuditEntryView> & Pick<PlatformAuditEntryView, 'id' | 'action'>): PlatformAuditEntryView => ({
  createdAt: '2026-12-05T08:00:00.000Z',
  operator: { id: 'op', displayName: 'Operator One' },
  tenant: { id: TENANT_ID, slug: 'acme' },
  entityType: 'tenant',
  entityId: TENANT_ID,
  before: null,
  after: null,
  ...patch,
});
const ROWS = [
  entry({ id: 'a1', action: 'tenant.deactivate', before: { isActive: true }, after: { isActive: false, reason: 'Unpaid' } }),
  entry({ id: 'a2', action: 'tenant.provisioned', operator: null }),
  entry({ id: 'a3', action: 'some.future_action', before: null, after: { note: 'added' } }),
  entry({ id: 'a4', action: 'subscription.plan_create', tenant: null, entityType: 'subscription_plan' }),
];

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;
beforeEach(() => {
  api.listPlatformAudit.mockReset();
  api.listPlatformTenants.mockReset();
  api.listPlatformAudit.mockResolvedValue({ items: ROWS, total: 4 });
  api.listPlatformTenants.mockResolvedValue({ items: [], total: 0 });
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
          createElement(TooltipProvider, null, createElement(ToastProvider, null, createElement(AuditPage, { params: { __value: { locale: 'en' } } as never }))),
        ),
      }),
    );
  });
  await sleep(40);
}
const text = () => container.textContent ?? '';

describe('what the log asks the server for', () => {
  it('the first page of fifty, with no filter', async () => {
    await mount();
    expect(api.listPlatformAudit.mock.calls[0]![0]).toEqual({ tenantId: undefined, action: undefined, from: undefined, to: undefined, limit: 50, offset: 0 });
  });

  it('the municipality, the action, the days, the page and the size the address names', async () => {
    nav.search = `?tenantId=${TENANT_ID}&action=tenant.deactivate&from=2026-12-01&to=2026-12-05&page=2&limit=25`;
    await mount();
    expect(api.listPlatformAudit.mock.calls[0]![0]).toEqual({ tenantId: TENANT_ID, action: 'tenant.deactivate', from: '2026-12-01', to: '2026-12-05', limit: 25, offset: 25 });
  });

  it('ignores a municipality that is not an id, an action it does not know and a day that does not exist', async () => {
    nav.search = '?tenantId=not-an-id&action=drop.tables&from=2026-02-30&to=nope';
    await mount();
    expect(api.listPlatformAudit.mock.calls[0]![0]).toMatchObject({ tenantId: undefined, action: undefined, from: undefined, to: undefined });
  });

  it('reads the municipalities its filter offers once, at the most the server gives', async () => {
    await mount();
    expect(api.listPlatformTenants).toHaveBeenCalledTimes(1);
    expect(api.listPlatformTenants.mock.calls[0]![0]).toEqual({ limit: 100, offset: 0 });
  });
});

describe('the rows', () => {
  it('word each action, name who did it or say it was the system, and show a code this build has no words for', async () => {
    await mount();
    expect(text()).toContain('Municipality deactivated');
    expect(text()).toContain('Set-up completed');
    expect(text()).toContain('Operator One');
    expect(text()).toContain('System');
    expect(text()).toContain('some.future_action');
  });

  it('link a municipality’s entry to the municipality, and leave one with none plain', async () => {
    await mount();
    const links = [...container.querySelectorAll('a')].filter((anchor) => anchor.textContent === 'acme');
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]!.getAttribute('href')).toBe(`/platform/en/tenants/${TENANT_ID}`);
  });

  it('say there is nothing, and say a failed read', async () => {
    api.listPlatformAudit.mockResolvedValue({ items: [], total: 0 });
    await mount();
    expect(text()).toContain(en.platform.audit.page.empty);
    act(() => root.unmount());
    root = createRoot(container);
    api.listPlatformAudit.mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never));
    client.clear();
    await mount();
    expect(text()).toContain(en.platform.audit.page.loadError);
    expect(text()).not.toContain(en.platform.audit.page.empty);
  });
});

describe('the before and after of an entry', () => {
  const expanders = () => [...container.querySelectorAll<HTMLButtonElement>('button[aria-label="Show details"]')];

  it('opens only for an entry that recorded one', async () => {
    await mount();
    // Two of the four entries recorded a change; the table and the phone’s cards each draw its button.
    expect(expanders().length).toBe(4);
  });

  it('shows what it was and what it became, as the registry’s fields, and says when one side is empty', async () => {
    await mount();
    await act(async () => expanders()[0]!.click());
    expect(text()).toContain('"isActive": true');
    expect(text()).toContain('"reason": "Unpaid"');
    expect(container.querySelector('button[aria-expanded="true"]')).toBeTruthy();
    // The third entry has no `before`.
    await act(async () => expanders()[expanders().length - 1]!.click());
    expect(text()).toContain(en.platform.audit.page.details.none);
  });
});

describe('the log’s rules', () => {
  it('takes a municipality from the address only when it is an id, and writes it only then', () => {
    expect(uuidParam.parse(TENANT_ID.toUpperCase())).toBe(TENANT_ID);
    expect(uuidParam.parse(' not-an-id ')).toBe('');
    expect(uuidParam.parse(null)).toBe('');
    expect(uuidParam.serialize(TENANT_ID)).toBe(TENANT_ID);
    expect(uuidParam.serialize('junk')).toBeNull();
    expect(uuidParam.serialize('')).toBeNull();
  });

  it('has details only where a side holds something', () => {
    expect(hasAuditDetails({ before: null, after: null })).toBe(false);
    expect(hasAuditDetails({ before: undefined, after: undefined })).toBe(false);
    expect(hasAuditDetails({ before: { a: 1 }, after: null })).toBe(true);
    expect(hasAuditDetails({ before: null, after: { a: 1 } })).toBe(true);
  });

  it('writes a side as indented JSON, and nothing as null', () => {
    expect(auditJson({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(auditJson(null)).toBeNull();
  });
});
