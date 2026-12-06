// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getStaff } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import StaffPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/staff/page';
import en from '../messages/en.json';

/*
  D3-201: a salary and a commission are paid out of the Treasury. The staff directory offers «Pay salary / wage» and
  «Pay commission» only while the platform has it on; the directory itself (who works here) is core. The real page,
  mounted as `lib/page-15-staff.test.ts` mounts it.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/t/en/a/staff',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } }),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getStaff: vi.fn(),
}));
vi.mock('@/lib/day3ati-roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/day3ati-roles')>()),
  useDay3atiRoles: () => ({ data: { status: 'READY', roles: [] }, loading: false, error: null, refetch: () => undefined }),
}));
vi.mock('@/lib/use-staff-presence', () => ({
  useStaffPresence: () => ({ isOnline: () => false, lastSeen: () => null, now: () => new Date('2026-12-01T10:00:00Z') }),
}));
vi.mock('@/components/admin/staff/deleted-staff-section', () => ({ DeletedStaffSection: () => null }));
vi.mock('@/components/admin/staff/staff-salary-dialog', () => ({ StaffSalaryDialog: () => null }));
vi.mock('@/components/admin/inspector-payout-dialog', () => ({ InspectorPayoutDialog: () => null }));
vi.mock('@/components/admin/staff/presence-cell', () => ({ PresenceCell: () => null }));
vi.mock('@/components/admin/staff-form', () => ({ StaffForm: () => null }));

const STAFF = [
  { id: 'me', firstName: 'Rima', lastName: 'Haddad', fullName: 'Rima Haddad', email: 'rima@example.org', role: 'SUPER_ADMIN', isActive: true, hasConfirmedTotp: true, lastLoginAt: '2026-11-30T09:00:00.000Z', lastSeenAt: null },
  { id: 'i1', firstName: 'Ali', lastName: 'Nour', fullName: 'Ali Nour', email: 'ali@example.org', role: 'FIELD_INSPECTOR', isActive: true, hasConfirmedTotp: false, lastLoginAt: null, lastSeenAt: null },
] as never;

let container: HTMLDivElement;
let root: Root;

async function mount(features: TenantFeatureState | null): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale: 'en', adminPath: 'a' } });
  const page = createElement(StaffPage, { params: params as never });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, features ? createElement(TenantFeaturesProvider, { value: features, children: page }) : page)),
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

const labels = () => [...container.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label'));
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getStaff).mockResolvedValue({ items: STAFF } as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('the staff directory’s payment actions', () => {
  it.each([
    ['the Treasury on', known('buildings', 'treasury')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
    ['no provider', null],
  ])('offers a salary for each active account and a commission for an inspector (%s)', async (_label, features) => {
    await mount(features);
    // The table draws each row twice (table and phone-card layouts): a salary for both accounts, a commission for the one inspector.
    const salary = labels().filter((label) => label === 'Pay salary / wage').length;
    const commission = labels().filter((label) => label === 'Pay commission').length;
    expect(salary).toBeGreaterThan(0);
    expect(commission).toBeGreaterThan(0);
    expect(salary).toBe(commission * 2);
  });

  it.each([
    ['the Treasury off', known('buildings')],
    ['still loading', { state: 'loading' } as TenantFeatureState],
  ])('offers neither, and still lists who works here (%s)', async (_label, features) => {
    await mount(features);
    expect(labels()).not.toContain('Pay salary / wage');
    expect(labels()).not.toContain('Pay commission');
    expect(container.textContent).toContain('Rima Haddad');
    expect(container.textContent).toContain('Ali Nour');
    // the row's other actions are untouched
    expect(labels()).toContain('Edit');
  });
});
