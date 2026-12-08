// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { FEATURE_KEYS, type FeatureKey, type PlatformFeaturesView } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeaturesTab } from '@/components/platform/tenants/features-tab';
import { TenantAuditList } from '@/components/platform/tenants/tenant-audit-list';
import { ToastProvider } from '@/components/ui/toast';
import { ApiRequestError } from '@/lib/api/core';
import en from '../messages/en.json';

/**
 * The Features tab and the overview's latest changes, driven (D3-200): the catalogue grouped, a switch offered only
 * where the server would accept it (and the blockers named where not), one change for the whole edit, the preview
 * and its open work, what a refusal does, and a draft that is cleared rather than applied over a set it was not made
 * from.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const api = vi.hoisted(() => ({
  getPlatformFeatures: vi.fn(),
  previewPlatformFeatureChange: vi.fn(),
  applyPlatformFeatureChange: vi.fn(),
  listPlatformAudit: vi.fn(),
}));
vi.mock('@/lib/platform-api', () => api);

const ID = '5f0b8d1e-0000-4000-8000-000000000001';
const V1 = '2026-12-05T08:00:00.000Z';
const V2 = '2026-12-05T09:00:00.000Z';
const view = (enabled: readonly FeatureKey[], updatedAt = V1, tier: PlatformFeaturesView['tier'] = null): PlatformFeaturesView => ({
  tier,
  updatedAt,
  features: FEATURE_KEYS.map((key) => ({ key, enabled: enabled.includes(key), changedAt: null, changedBy: null })),
});
const ALL = [...FEATURE_KEYS];
const refusal = (status: number, code: string) => new ApiRequestError(status, { code, kind: 'CONFLICT', message: 'raw' } as never);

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

const sleep = (ms: number) => act(async () => void (await new Promise((resolve) => setTimeout(resolve, ms))));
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
  await sleep(30);
}
const box = (key: FeatureKey) => document.getElementById(`feature-${key}`) as HTMLButtonElement;
const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('button')].find((candidate) => candidate.textContent?.trim() === label)!;
const click = (element: HTMLElement) => act(async () => element.click());
const text = () => document.body.textContent ?? '';
const open = () => mount(createElement(FeaturesTab, { tenantId: ID }));

describe('the Features tab', () => {
  it('lists every feature of the catalogue in its group, with its words and one line on what it is', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    for (const key of FEATURE_KEYS) expect(box(key), key).toBeTruthy();
    for (const word of ['Register and map', 'Money', 'Services', 'Oversight', 'Building census', 'Old debts', 'News & complaints', 'The parcel map and the sectors.']) expect(text()).toContain(word);
    expect(box('buildings').getAttribute('aria-checked')).toBe('true');
  });

  it('says what no switch hides, and why', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    expect(text()).toContain(en.platform.tenants.featuresTab.core.reason);
    expect(text()).toContain('The citizen register and registration');
  });

  it('holds a feature on while others need it, and names them before any request', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    expect(box('fees').disabled).toBe(true);
    expect(text()).toContain('Needed by Old debts, Requests & certificates. Turn those off first.');
    expect(box('treasury').disabled).toBe(false);
    expect(api.previewPlatformFeatureChange).not.toHaveBeenCalled();
  });

  it('holds a feature off while what it needs is off, and names what to turn on first', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(['buildings']));
    await open();
    expect(box('arrears').disabled).toBe(true);
    expect(text()).toContain('Turn on first: Fees & collection.');
    expect(box('fees').disabled).toBe(false);
  });

  it('frees a feature once the ones that needed it are off', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    await click(box('arrears'));
    expect(box('fees').disabled).toBe(true);
    await click(box('requests'));
    expect(box('fees').disabled).toBe(false);
    expect(text()).toContain('2 unsaved changes');
  });

  it('cannot apply a tier while none is decided, and says so', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    expect(text()).toContain(en.platform.tenants.featuresTab.tier.undecided);
    expect(document.querySelector<HTMLButtonElement>('button[aria-label="Tier"]')!.disabled).toBe(true);
  });

  it('says a failed read, with a retry, and draws no switches', async () => {
    api.getPlatformFeatures.mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never));
    await open();
    expect(text()).toContain(en.platform.tenants.featuresTab.loadError);
    expect(box('fees')).toBeNull();
  });
});

describe('saving a change', () => {
  const turnOffTwo = async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    await click(box('arrears'));
    await click(box('requests'));
  };
  const preview = (extra: Partial<{ openWork: unknown[]; problems: unknown[] }> = {}) => ({
    resulting: ALL.filter((key) => key !== 'arrears' && key !== 'requests'),
    problems: [],
    openWork: [],
    ...extra,
  });

  it('previews the whole edit as one change, then asks nothing of the server until confirmed', async () => {
    api.previewPlatformFeatureChange.mockResolvedValue(preview());
    await turnOffTwo();
    await click(button('Review changes'));
    await sleep(30);

    expect(api.previewPlatformFeatureChange).toHaveBeenCalledTimes(1);
    expect(api.previewPlatformFeatureChange.mock.calls[0]![0]).toBe(ID);
    expect(api.previewPlatformFeatureChange.mock.calls[0]![1]).toEqual({ disable: ['arrears', 'requests'] });
    expect(api.applyPlatformFeatureChange).not.toHaveBeenCalled();
    expect(text()).toContain('Will be turned off');
    expect(text()).toContain(en.platform.tenants.featureChange.kept);
  });

  it('shows the open work a disable would hide, holds the button until it is acknowledged, then sends exactly what was shown', async () => {
    const openWork = [
      { feature: 'arrears', kind: 'BATCHES_IN_PROGRESS', count: 2 },
      { feature: 'requests', kind: 'OPEN_REQUESTS', count: 1 },
    ];
    api.previewPlatformFeatureChange.mockResolvedValue(preview({ openWork }));
    const after = view(ALL.filter((key) => key !== 'arrears' && key !== 'requests'), V2);
    api.applyPlatformFeatureChange.mockResolvedValue(after);
    await turnOffTwo();
    // What the server holds once the change is applied: the read that follows the save sees it.
    api.getPlatformFeatures.mockResolvedValue(after);
    await click(button('Review changes'));
    await sleep(30);

    expect(text()).toContain('2 old-debt batches in progress');
    expect(text()).toContain('1 open request');
    expect(button('Turn off and save').disabled).toBe(true);
    await click(document.getElementById('open-work-ack')!);
    expect(button('Turn off and save').disabled).toBe(false);

    await click(button('Turn off and save'));
    await sleep(30);
    expect(api.applyPlatformFeatureChange).toHaveBeenCalledTimes(1);
    expect(api.applyPlatformFeatureChange).toHaveBeenCalledWith(ID, { disable: ['arrears', 'requests'], expectedUpdatedAt: V1, confirmedOpenWork: openWork });
    // Saved: the dialog is gone and the new state is the tab's.
    expect(text()).not.toContain('Review the change');
    expect(box('arrears').getAttribute('aria-checked')).toBe('false');
    expect(text()).not.toContain('unsaved change');
    // Reading back what was just saved is not «changed under you».
    expect(text()).not.toContain(en.platform.tenants.featuresTab.stale);
  });

  it('asks for no acknowledgement when nothing open would be hidden, and says nothing of hiding when only turning on', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(['buildings', 'fees']));
    api.previewPlatformFeatureChange.mockResolvedValue({ resulting: ['buildings', 'fees', 'treasury'], problems: [], openWork: [] });
    await open();
    await click(box('treasury'));
    await click(button('Review changes'));
    await sleep(30);
    expect(text()).toContain('Will be turned on');
    expect(text()).not.toContain(en.platform.tenants.featureChange.kept);
    expect(document.getElementById('open-work-ack')).toBeNull();
    expect(button('Save changes').disabled).toBe(false);
  });

  it('sends one request for two presses in the same tick', async () => {
    api.previewPlatformFeatureChange.mockResolvedValue(preview());
    api.applyPlatformFeatureChange.mockReturnValue(new Promise(() => {}));
    await turnOffTwo();
    await click(button('Review changes'));
    await sleep(30);
    const confirm = button('Turn off and save');
    await act(async () => {
      confirm.click();
      confirm.click();
    });
    expect(api.applyPlatformFeatureChange).toHaveBeenCalledTimes(1);
  });

  it('reads the open work again when it moved after it was shown, and clears the acknowledgement', async () => {
    const shown = [{ feature: 'requests', kind: 'OPEN_REQUESTS', count: 1 }];
    const now = [{ feature: 'requests', kind: 'OPEN_REQUESTS', count: 4 }];
    api.previewPlatformFeatureChange.mockResolvedValueOnce(preview({ openWork: shown })).mockResolvedValue(preview({ openWork: now }));
    const moved = refusal(409, 'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED');
    api.applyPlatformFeatureChange.mockRejectedValueOnce(moved);
    await turnOffTwo();
    await click(button('Review changes'));
    await sleep(30);
    await click(document.getElementById('open-work-ack')!);
    await click(button('Turn off and save'));
    await sleep(30);

    expect(api.previewPlatformFeatureChange).toHaveBeenCalledTimes(2);
    expect(text()).toContain(moved.message);
    expect(text()).toContain('4 open requests');
    expect(button('Turn off and save').disabled).toBe(true);
    expect((document.getElementById('open-work-ack') as HTMLButtonElement).getAttribute('aria-checked')).toBe('false');
  });

  it('closes the dialog and reads the features again when the copy was stale', async () => {
    api.previewPlatformFeatureChange.mockResolvedValue(preview());
    api.applyPlatformFeatureChange.mockRejectedValueOnce(refusal(409, 'PLATFORM_TENANT_CHANGED_SINCE_LOADED'));
    await turnOffTwo();
    const reads = api.getPlatformFeatures.mock.calls.length;
    await click(button('Review changes'));
    await sleep(30);
    await click(button('Turn off and save'));
    await sleep(60);
    expect(text()).not.toContain('Review the change');
    expect(api.getPlatformFeatures.mock.calls.length).toBeGreaterThan(reads);
  });

  it('says a failed preview with a retry, and cannot be confirmed', async () => {
    api.previewPlatformFeatureChange.mockRejectedValueOnce(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never)).mockResolvedValue(preview());
    await turnOffTwo();
    await click(button('Review changes'));
    await sleep(30);
    // Nothing is known to be hidden, so the button is the plain one, and it is off.
    expect(button('Save changes').disabled).toBe(true);
    await click(button('Try again'));
    await sleep(30);
    expect(api.previewPlatformFeatureChange).toHaveBeenCalledTimes(2);
    expect(text()).toContain('Will be turned off');
  });

  it('refuses to confirm a set the server says is not valid', async () => {
    api.previewPlatformFeatureChange.mockResolvedValue(preview({ problems: [{ feature: 'arrears', requires: 'fees' }] }));
    await turnOffTwo();
    await click(button('Review changes'));
    await sleep(30);
    expect(text()).toContain('Old debts needs Fees & collection');
    expect(button('Turn off and save').disabled).toBe(true);
  });

  it('discards what was selected, and sends nothing', async () => {
    await turnOffTwo();
    await click(button('Discard changes'));
    expect(box('arrears').getAttribute('aria-checked')).toBe('true');
    expect(text()).not.toContain('unsaved change');
    expect(api.previewPlatformFeatureChange).not.toHaveBeenCalled();
  });
});

describe('a municipality changed under the open tab', () => {
  it('clears an unsaved draft and says so, rather than applying it over a set it was not made from', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    await click(box('treasury'));
    expect(text()).toContain('1 unsaved change');

    // Another operator switched Quality off.
    api.getPlatformFeatures.mockResolvedValue(view(ALL.filter((key) => key !== 'quality'), V2));
    await act(async () => void (await client.invalidateQueries({ queryKey: ['platform', 'tenants', 'features', ID] })));
    await sleep(30);

    expect(text()).toContain(en.platform.tenants.featuresTab.stale);
    expect(text()).not.toContain('unsaved change');
    expect(box('treasury').getAttribute('aria-checked')).toBe('true');
    expect(box('quality').getAttribute('aria-checked')).toBe('false');
  });

  it('says nothing when there was nothing in progress', async () => {
    api.getPlatformFeatures.mockResolvedValue(view(ALL));
    await open();
    api.getPlatformFeatures.mockResolvedValue(view(ALL.filter((key) => key !== 'quality'), V2));
    await act(async () => void (await client.invalidateQueries({ queryKey: ['platform', 'tenants', 'features', ID] })));
    await sleep(30);
    expect(text()).not.toContain(en.platform.tenants.featuresTab.stale);
    expect(box('quality').getAttribute('aria-checked')).toBe('false');
  });
});

describe('a municipality’s latest changes', () => {
  const entry = (id: string, action: string, who: string | null) => ({ id, createdAt: '2026-12-05T08:00:00.000Z', action, operator: who ? { id: 'op', displayName: who } : null, tenant: { id: ID, slug: 'acme' }, entityType: 'tenant', entityId: ID, before: null, after: null });

  it('asks for the five newest of this municipality and words each action, by whom', async () => {
    api.listPlatformAudit.mockResolvedValue({ items: [entry('1', 'tenant.features_change', 'Operator One'), entry('2', 'tenant.provisioned', null), entry('3', 'some.future_action', 'Operator Two')], total: 3 });
    await mount(createElement(TenantAuditList, { tenantId: ID }));
    expect(api.listPlatformAudit.mock.calls[0]![0]).toEqual({ tenantId: ID, limit: 5, offset: 0 });
    expect(text()).toContain('Features changed');
    expect(text()).toContain('by Operator One');
    expect(text()).toContain('Set-up completed');
    expect(text()).toContain('by System');
    // An action this build has no words for is still a line, as its code.
    expect(text()).toContain('some.future_action');
  });

  it('says there is nothing yet, and says a failed read', async () => {
    api.listPlatformAudit.mockResolvedValue({ items: [], total: 0 });
    await mount(createElement(TenantAuditList, { tenantId: ID }));
    expect(text()).toContain(en.platform.tenants.detail.latest.empty);
  });

  it('says a failed read, with a retry', async () => {
    api.listPlatformAudit.mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL', message: 'boom' } as never));
    await mount(createElement(TenantAuditList, { tenantId: ID }));
    expect(text()).toContain(en.platform.tenants.detail.latest.loadError);
  });
});
