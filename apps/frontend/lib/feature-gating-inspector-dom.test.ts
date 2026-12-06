// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getInspectorProfile, getMyInspectorProfile } from '@/lib/api-client';
import { InspectorProfileDetail } from '@/components/admin/inspector-profile-detail';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  D3-201: an inspector's profile is Buildings' work and the Treasury's money. With the Treasury off it draws the work and
  what it earned and nothing of what was paid: no «Pay», no «History», no payouts tab and no paid or owed figure. The real
  component, mounted as `lib/page-07-profile.test.ts` mounts it, with the panels that read for themselves stood in for.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => {
  const router = { push: () => {}, replace: () => {}, back: () => {}, prefetch() {} };
  return { router, search: { value: '' } };
});
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/en/a/inspector/profile',
  useSearchParams: () => new URLSearchParams(nav.search.value),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getMyInspectorProfile: vi.fn(),
  getInspectorProfile: vi.fn(),
}));
vi.mock('@/components/admin/quality/my-tasks', () => ({ MyQualityTasks: () => null }));
vi.mock('@/components/admin/quality/officer-quality', () => ({ OfficerQuality: () => null }));
vi.mock('@/components/admin/inspector-payout-dialog', () => ({
  InspectorPayoutDialog: () => createElement('span', null, '[payout dialog]'),
}));
vi.mock('@/components/admin/inspector/earnings-tables', () => ({
  PayoutsTable: () => createElement('span', null, '[payouts table]'),
  SurveyBreakdownTable: () => null,
  SurveyLogTable: () => createElement('span', null, '[survey log]'),
}));

const INSPECTOR = 'a1111111-1111-4111-8111-111111111111';
const PROFILE = {
  inspector: { id: INSPECTOR, name: 'Rima Haddad', role: 'FIELD_INSPECTOR', isActive: true, email: 'rima@example.org', createdAt: '2026-01-05T08:00:00.000Z', lastLoginAt: '2026-11-30T09:00:00.000Z' },
  totalCitizens: 1234,
  totalProperties: 56,
  totalEarnings: 1290,
  paidBalance: 1000,
  overpaidBalance: 0,
  pendingBalance: 290,
  payouts: [{}, {}],
  breakdown: {},
  recentRegistrations: [{}, {}, {}],
} as never;

let container: HTMLDivElement;
let root: Root;

async function mount(features: TenantFeatureState | null): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const profile = createElement(InspectorProfileDetail, {
    tenant: 't',
    locale: 'en',
    base: '/t/en/a',
    token: 'tok',
    currentUser: { id: 'admin-1', role: 'SUPER_ADMIN', name: 'Admin' },
    staffId: INSPECTOR,
  });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(TooltipProvider, null, features ? createElement(TenantFeaturesProvider, { value: features, children: profile }) : profile),
        ),
      }),
    );
  });
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

const text = () => container.textContent ?? '';
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });
const hrefs = () => [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));
const buttonNamed = (name: string) => [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === name);
const tabs = () => [...container.querySelectorAll('[role=tab]')].map((tab) => tab.textContent?.trim() ?? '');

beforeEach(() => {
  nav.search.value = '';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getMyInspectorProfile).mockResolvedValue(PROFILE);
  vi.mocked(getInspectorProfile).mockResolvedValue(PROFILE);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('an inspector’s profile with the Treasury on', () => {
  it.each([
    ['on', known('buildings', 'treasury')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
    ['no provider at all', null],
  ])('draws the payments (%s)', async (_label, features) => {
    await mount(features);
    expect(buttonNamed('Pay'), 'the pay button').toBeTruthy();
    expect(hrefs()).toContain(`/t/en/a/inspector/profile/${INSPECTOR}/payouts`);
    expect(tabs().join('|')).toContain('Payouts');
    expect(text()).toContain('Paid');
    expect(text()).toContain('Pending');
    expect(text()).toContain('[payout dialog]');
    expect(text()).toContain('Total earned');
  });
});

describe('an inspector’s profile with the Treasury off', () => {
  it.each([
    ['off', known('buildings')],
    ['loading', { state: 'loading' } as TenantFeatureState],
  ])('draws the work and what it earned and nothing paid (%s)', async (_label, features) => {
    await mount(features);
    expect(buttonNamed('Pay'), 'the pay button').toBeFalsy();
    expect(hrefs().filter((href) => href?.endsWith('/payouts'))).toEqual([]);
    expect(tabs().join('|')).not.toContain('Payouts');
    expect(tabs().join('|')).toContain('Field survey log');
    expect(text()).not.toContain('[payout dialog]');
    expect(text()).not.toContain('[payouts table]');
    expect(text()).not.toMatch(/\bPaid\b/);
    expect(text()).not.toContain('Pending');
    expect(text()).not.toContain('$1,000.00');
    expect(text()).not.toContain('$290.00');
    // what the work earned stays
    expect(text()).toContain('Total earned');
    expect(text()).toContain('$1,290.00');
    expect(text()).toContain('[survey log]');
  });

  it('opens the log, not a payouts tab that is not there, for an old ?tab=payouts link', async () => {
    nav.search.value = 'tab=payouts';
    await mount(known('buildings'));
    expect(text()).toContain('[survey log]');
    expect(text()).not.toContain('[payouts table]');
  });

  it('still opens the payouts tab for ?tab=payouts with the Treasury on', async () => {
    nav.search.value = 'tab=payouts';
    await mount(known('buildings', 'treasury'));
    expect(text()).toContain('[payouts table]');
  });

  it('shows an overpaid inspector’s figure only with the Treasury', async () => {
    const overpaid = { ...(PROFILE as object), overpaidBalance: 40, pendingBalance: 0 } as never;
    vi.mocked(getInspectorProfile).mockResolvedValue(overpaid);
    await mount(known('buildings', 'treasury'));
    expect(text()).toContain('Overpaid');
    act(() => root.unmount());
    root = createRoot(container);
    await mount(known('buildings'));
    expect(text()).not.toContain('Overpaid');
  });
});
