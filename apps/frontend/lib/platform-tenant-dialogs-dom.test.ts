// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { FEATURE_KEYS, type PlatformTenantView } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CreateTenantDialog } from '@/components/platform/tenants/create-tenant-dialog';
import { EditTenantDialog } from '@/components/platform/tenants/edit-tenant-dialog';
import { DeactivateTenantDialog, ReactivateTenantDialog } from '@/components/platform/tenants/tenant-state-dialogs';
import { ToastProvider } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api/core';
import en from '../messages/en.json';

/**
 * The console's write dialogs, driven (D3-199): what each one asks for before it sends, that one press is one
 * request, what it sends (only what changed, the version it was opened on), how a refusal is said (in the words
 * for its code, in place, with what was typed kept), and the set-up watched until READY or FAILED.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout; Radix's checkbox (the feature boxes) measures itself with one.
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const api = vi.hoisted(() => ({
  createPlatformTenant: vi.fn(),
  getPlatformTenant: vi.fn(),
  retryPlatformProvisioning: vi.fn(),
  updatePlatformTenant: vi.fn(),
  deactivatePlatformTenant: vi.fn(),
  reactivatePlatformTenant: vi.fn(),
}));
vi.mock('@/lib/platform-api', () => api);
// The set-up is read every few milliseconds here, not every two seconds.
vi.mock('@/lib/platform-tenants', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/platform-tenants')>()), PROVISIONING_POLL_MS: 20 }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch() {} }), usePathname: () => '/platform/en/tenants' }));

const TENANT: PlatformTenantView = {
  id: '5f0b8d1e-0000-4000-8000-000000000001',
  slug: 'acme',
  name: 'Acme',
  nameAr: 'أكمي',
  isActive: true,
  provisioningStatus: 'READY',
  tier: null,
  updatedAt: '2026-12-05T08:00:00.000Z',
  referencePrefix: 'ACM',
  referencePrefixFrozen: false,
  branding: { primaryColor: '#112233' },
  supportPhone: null,
  deactivation: null,
  provisioning: { status: 'READY', error: null, attemptedAt: null, provisionedAt: '2026-12-05T07:00:00.000Z' },
  features: [],
};
const settingUp = (status: 'PENDING' | 'PROVISIONING' | 'READY' | 'FAILED', error: string | null = null): PlatformTenantView => ({
  ...TENANT,
  isActive: status === 'READY',
  provisioningStatus: status,
  provisioning: { status, error, attemptedAt: '2026-12-05T08:00:00.000Z', provisionedAt: null },
});
const refusal = (status: number, code: string) => new ApiRequestError(status, { code, kind: 'CONFLICT', message: 'raw server text' } as never);

let container: HTMLDivElement;
let root: Root;
let client: QueryClient;

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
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

async function mount(element: ReactElement) {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: createElement(QueryClientProvider, { client }, createElement(ToastProvider, null, element)),
      }),
    );
  });
}

const sleep = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
const byId = (id: string) => document.getElementById(id) as HTMLInputElement;
const button = (label: string | RegExp) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => (typeof label === 'string' ? candidate.textContent?.trim() === label : label.test(candidate.textContent ?? '')))!;
const dialogText = () => document.body.textContent ?? '';

async function type(id: string, value: string) {
  const input = byId(id);
  const setter = Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const click = (element: HTMLElement) => act(async () => element.click());
const submitForm = () =>
  act(async () => {
    document.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

async function fillCreate() {
  await type('tenant-name-ar', 'أكمي');
  await type('tenant-name', 'Acme');
  await type('tenant-slug', 'acme');
}

describe('«بلدية جديدة»', () => {
  const open = () => mount(createElement(CreateTenantDialog, { open: true, onOpenChange: vi.fn(), locale: 'en' }));

  it('says a refused identifier as it is typed, in words, and holds the button', async () => {
    await open();
    await type('tenant-slug', 'bad_slug');
    expect(dialogText()).toContain(en.errors.TENANT_SLUG_CHARACTERS);
    expect(button('Create municipality').disabled).toBe(true);
    await type('tenant-slug', 'platform');
    expect(dialogText()).toContain(en.errors.TENANT_SLUG_RESERVED);
    await type('tenant-slug', 'acme');
    expect(dialogText()).not.toContain(en.errors.TENANT_SLUG_RESERVED);
    expect(button('Create municipality').disabled).toBe(false);
  });

  it('sends nothing, and names the empty fields, when pressed with the names missing', async () => {
    await open();
    await submitForm();
    expect(api.createPlatformTenant).not.toHaveBeenCalled();
    expect(dialogText()).toContain(en.platform.tenants.create.invalid.nameAr);
    expect(dialogText()).toContain(en.platform.tenants.create.invalid.slug);
  });

  it('starts with every feature on and keeps the set whole as boxes are unticked', async () => {
    await open();
    expect(dialogText()).toContain(`${FEATURE_KEYS.length} of ${FEATURE_KEYS.length} features on`);
    const buildings = [...document.querySelectorAll<HTMLButtonElement>('button[role="checkbox"]')].find((box) => box.closest('label')?.textContent?.startsWith('Building census'))!;
    await click(buildings);
    // The five features that need the census, directly or through Fees, go with it.
    expect(dialogText()).toContain(`${FEATURE_KEYS.length - 6} of ${FEATURE_KEYS.length} features on`);
  });

  it('sends the trimmed names, the identifier and every feature, once for two presses, and then watches the set-up', async () => {
    let answer!: (view: PlatformTenantView) => void;
    api.createPlatformTenant.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    api.getPlatformTenant.mockResolvedValue(settingUp('PROVISIONING'));
    await open();
    await fillCreate();
    await type('tenant-prefix', 'acm');

    await act(async () => {
      const form = document.querySelector('form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(api.createPlatformTenant).toHaveBeenCalledTimes(1);
    expect(api.createPlatformTenant).toHaveBeenCalledWith({ slug: 'acme', name: 'Acme', nameAr: 'أكمي', referencePrefix: 'acm', features: [...FEATURE_KEYS] });

    await act(async () => answer(settingUp('PENDING')));
    expect(dialogText()).toContain('Setting up Acme');
    expect(dialogText()).not.toContain('Create municipality');
  });

  it('keeps reading the municipality until it is ready, then says so and links to it', async () => {
    api.createPlatformTenant.mockResolvedValue(settingUp('PENDING'));
    api.getPlatformTenant.mockResolvedValueOnce(settingUp('PROVISIONING')).mockResolvedValue(settingUp('READY'));
    await open();
    await fillCreate();
    await submitForm();
    await sleep(120);

    expect(api.getPlatformTenant.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(api.getPlatformTenant.mock.calls[0]![0]).toBe(TENANT.id);
    expect(dialogText()).toContain('Acme is ready');
    const link = [...document.querySelectorAll('a')].find((anchor) => anchor.textContent === 'Open the municipality')!;
    expect(link.getAttribute('href')).toBe(`/platform/en/tenants/${TENANT.id}`);

    const reads = api.getPlatformTenant.mock.calls.length;
    await sleep(100);
    expect(api.getPlatformTenant.mock.calls.length).toBe(reads);
  });

  it('says a failed set-up with the server’s reason, and retries with the version on screen', async () => {
    // A later copy than the one creating answered with: the retry must carry the one on screen.
    const failed = { ...settingUp('FAILED', 'SCHEMA_CREATE_FAILED: could not create the schema'), updatedAt: '2026-12-05T08:05:00.000Z' };
    api.createPlatformTenant.mockResolvedValue(settingUp('PENDING'));
    api.getPlatformTenant.mockResolvedValue(failed);
    api.retryPlatformProvisioning.mockResolvedValue(settingUp('PENDING'));
    await open();
    await fillCreate();
    await submitForm();
    await sleep(60);

    expect(dialogText()).toContain('Setting up Acme failed');
    expect(dialogText()).toContain('SCHEMA_CREATE_FAILED: could not create the schema');

    api.getPlatformTenant.mockResolvedValue(settingUp('PROVISIONING'));
    await click(button('Try again'));
    expect(api.retryPlatformProvisioning).toHaveBeenCalledWith(TENANT.id, { expectedUpdatedAt: failed.updatedAt });
    await sleep(60);
    expect(dialogText()).toContain('The data schema is being built.');
  });

  it('says a taken identifier under the identifier, and keeps what was typed', async () => {
    const taken = refusal(409, 'TENANT_SLUG_TAKEN');
    api.createPlatformTenant.mockRejectedValueOnce(taken);
    await open();
    await fillCreate();
    await submitForm();

    expect(dialogText()).toContain(taken.message);
    expect(byId('tenant-slug').value).toBe('acme');
    expect(byId('tenant-name').value).toBe('Acme');
    // The form is still there, and pressing again sends again.
    api.createPlatformTenant.mockResolvedValueOnce(settingUp('PENDING'));
    api.getPlatformTenant.mockResolvedValue(settingUp('PROVISIONING'));
    await type('tenant-slug', 'acme-two');
    await submitForm();
    expect(api.createPlatformTenant).toHaveBeenCalledTimes(2);
  });

  it('says an answer that never arrived is not a refusal: the municipality may exist', async () => {
    api.createPlatformTenant.mockRejectedValueOnce(new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'Could not reach the server.' } as never));
    await open();
    await fillCreate();
    await submitForm();
    expect(dialogText()).toContain(en.platform.tenants.create.unknownOutcome);
  });
});

describe('«إيقاف البلدية»', () => {
  const open = (extra: Partial<Parameters<typeof DeactivateTenantDialog>[0]> = {}) =>
    mount(createElement(DeactivateTenantDialog, { tenant: TENANT, open: true, onOpenChange: vi.fn(), onDone: vi.fn(), onStale: vi.fn(), ...extra }));
  const confirm = () => button('Deactivate municipality');

  it('states what it does, and stays off until the reason and the identifier are there', async () => {
    await open();
    expect(dialogText()).toContain('Staff and citizens of Acme lose access immediately.');
    expect(confirm().disabled).toBe(true);
    const typed = document.querySelector<HTMLInputElement>('input[aria-label="Type acme to confirm"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const typeIdentifier = (value: string) =>
      act(async () => {
        setter.call(typed, value);
        typed.dispatchEvent(new Event('input', { bubbles: true }));
      });
    // A wrong identifier with a reason is not enough, and neither is the right one with no reason.
    await type('deactivate-reason', 'Unpaid for two quarters');
    await typeIdentifier('acm');
    expect(confirm().disabled).toBe(true);
    await type('deactivate-reason', '   ');
    await typeIdentifier('acme');
    expect(confirm().disabled).toBe(true);
    await type('deactivate-reason', 'Unpaid for two quarters');
    expect(confirm().disabled).toBe(false);
  });

  async function fillAndConfirm() {
    await type('deactivate-reason', '  Unpaid for two quarters ');
    const typed = document.querySelector<HTMLInputElement>('input[aria-label="Type acme to confirm"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(typed, 'acme');
      typed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(confirm());
  }

  it('sends the trimmed reason, the identifier and the version it was opened on', async () => {
    const onDone = vi.fn();
    api.deactivatePlatformTenant.mockResolvedValue({ ...TENANT, isActive: false });
    await open({ onDone });
    await fillAndConfirm();
    expect(api.deactivatePlatformTenant).toHaveBeenCalledWith(TENANT.id, { expectedUpdatedAt: TENANT.updatedAt, reason: 'Unpaid for two quarters', confirmSlug: 'acme' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('says a refusal in place, keeps the dialog, and asks for a fresh read when the copy was stale', async () => {
    const onStale = vi.fn();
    const onDone = vi.fn();
    const stale = refusal(409, 'PLATFORM_TENANT_CHANGED_SINCE_LOADED');
    api.deactivatePlatformTenant.mockRejectedValueOnce(stale);
    await open({ onStale, onDone });
    await fillAndConfirm();
    expect(dialogText()).toContain(stale.message);
    expect(onStale).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it('does not ask for a fresh read for any other refusal', async () => {
    const onStale = vi.fn();
    api.deactivatePlatformTenant.mockRejectedValueOnce(refusal(409, 'TENANT_ALREADY_INACTIVE'));
    await open({ onStale });
    await fillAndConfirm();
    expect(onStale).not.toHaveBeenCalled();
  });
});

describe('«إعادة تفعيل البلدية»', () => {
  it('sends the identifier and the version, after the identifier is typed', async () => {
    const inactive = { ...TENANT, isActive: false };
    const onDone = vi.fn();
    api.reactivatePlatformTenant.mockResolvedValue(TENANT);
    await mount(createElement(ReactivateTenantDialog, { tenant: inactive, open: true, onOpenChange: vi.fn(), onDone, onStale: vi.fn() }));
    expect(button('Reactivate').disabled).toBe(true);
    const typed = document.querySelector<HTMLInputElement>('input[aria-label="Type acme to confirm"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(typed, 'acme');
      typed.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await click(button('Reactivate'));
    expect(api.reactivatePlatformTenant).toHaveBeenCalledWith(TENANT.id, { expectedUpdatedAt: TENANT.updatedAt, confirmSlug: 'acme' });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('«تعديل البلدية»', () => {
  const open = (tenant: PlatformTenantView = TENANT, extra: Partial<Parameters<typeof EditTenantDialog>[0]> = {}) =>
    mount(createElement(EditTenantDialog, { tenant, open: true, onOpenChange: vi.fn(), onSaved: vi.fn(), onStale: vi.fn(), ...extra }));
  const save = () => button('Save');

  it('is off until something differs, shows the identifier as fixed, and starts from the municipality as it is', async () => {
    await open();
    expect(save().disabled).toBe(true);
    expect(byId('edit-name').value).toBe('Acme');
    expect(byId('edit-primary').value).toBe('#112233');
    expect(dialogText()).toContain(en.platform.tenants.edit.slugLocked);
    await type('edit-name', 'Acme Town');
    expect(save().disabled).toBe(false);
  });

  it('sends only what changed, with the version it was opened on', async () => {
    const onSaved = vi.fn();
    api.updatePlatformTenant.mockResolvedValue({ ...TENANT, name: 'Acme Town' });
    await open(TENANT, { onSaved });
    await type('edit-name', ' Acme Town ');
    await submitForm();
    expect(api.updatePlatformTenant).toHaveBeenCalledWith(TENANT.id, { expectedUpdatedAt: TENANT.updatedAt, name: 'Acme Town' });
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it('sends one request for two presses in the same tick', async () => {
    api.updatePlatformTenant.mockReturnValue(new Promise(() => {}));
    await open();
    await type('edit-name', 'Acme Town');
    await act(async () => {
      const form = document.querySelector('form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(api.updatePlatformTenant).toHaveBeenCalledTimes(1);
  });

  it('names a field the shared schema refuses, and sends nothing', async () => {
    await open();
    await type('edit-primary', 'red');
    await submitForm();
    expect(api.updatePlatformTenant).not.toHaveBeenCalled();
    expect(dialogText()).toContain('Enter a colour of six hex digits, such as #1A5F7A.');
  });

  it('leaves the prefix alone once a number has been issued, and says why', async () => {
    await open({ ...TENANT, referencePrefixFrozen: true });
    expect(byId('edit-prefix').disabled).toBe(true);
    expect(dialogText()).toContain(en.platform.tenants.edit.prefixFrozen);
  });

  it('says a stale copy in words, asks for a fresh read and keeps what was typed', async () => {
    const onStale = vi.fn();
    const stale = refusal(409, 'PLATFORM_TENANT_CHANGED_SINCE_LOADED');
    api.updatePlatformTenant.mockRejectedValueOnce(stale);
    await open(TENANT, { onStale });
    await type('edit-name', 'Acme Town');
    await submitForm();
    expect(dialogText()).toContain(stale.message);
    expect(onStale).toHaveBeenCalledTimes(1);
    expect(byId('edit-name').value).toBe('Acme Town');
  });

  it('says a frozen prefix refusal under the prefix', async () => {
    const frozen = refusal(409, 'TENANT_REFERENCE_PREFIX_FROZEN');
    api.updatePlatformTenant.mockRejectedValueOnce(frozen);
    await open();
    await type('edit-prefix', 'xyz');
    await submitForm();
    expect(dialogText()).toContain(frozen.message);
  });
});
