// @vitest-environment jsdom
import { Component, act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NextIntlClientProvider } from 'next-intl';
import type { FeatureKey } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MyFilePage from '@/app/[tenant]/[locale]/(citizen)/my-file/page';
import { getMyPayments, getMySummary, type CitizenPaymentItem, type MyCitizenSummary } from '@/lib/api-client';
import { PortalFeatureGuard, PortalFeaturesProvider } from '@/lib/portal-features';
import { loadSession } from '@/lib/session';
import en from '../messages/en.json';

/**
 * The citizen portal showing only what the platform has enabled (D3-201): «ملفّي» draws the bills and what is owed
 * only with Fees and «طلباتي» only with Requests, a page of a feature that is off is the app's own not-found, and a
 * public config with no `portalFeatures` (an API one deploy behind) shows everything.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => ({ ...(await importOriginal<typeof import('react')>()), use: (resolved: { __value: unknown }) => resolved.__value }));
// The router is one object for the whole test, as Next's is: a page whose effect depends on it must not see a new one each render.
const nav = vi.hoisted(() => ({ router: { push() {}, replace() {}, back() {}, prefetch() {} }, notFound: vi.fn(() => { throw new Error('NEXT_NOT_FOUND'); }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/en/my-file',
  useSearchParams: () => new URLSearchParams(),
  notFound: nav.notFound,
}));
vi.mock('@/lib/online-payment', () => ({ ONLINE_PAYMENT_OPEN: false }));
vi.mock('@/components/citizen/my-requests', () => ({ MyRequests: () => createElement('div', { 'data-testid': 'my-requests' }, 'my requests') }));
vi.mock('@/lib/session', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/session')>()), loadSession: vi.fn(), clearSession: vi.fn() }));
vi.mock('@/lib/citizen-sign-out', () => ({ signOutCitizen: vi.fn(async () => undefined) }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getMySummary: vi.fn(),
  getMyPayments: vi.fn(),
  startWhishCheckout: vi.fn(),
}));

const SESSION = { accessToken: 'tok', user: { id: 'c1', kind: 'CITIZEN', name: 'Sami' } };
const SUMMARY = {
  fullName: 'Sami Haddad',
  referenceNumber: 'BZR-2608-5HLQBM',
  registeredAt: '2026-03-05',
  isActive: true,
  phone: '03123456',
  gender: 'MALE',
  residentStatus: 'VILLAGE_RESIDENT',
  residence: 'RESIDENT',
  unestablishedFields: [],
  properties: [],
  payments: [],
  fees: { feesTotal: 0, paidTotal: 0, outstandingTotal: 0, overdueTotal: 0, overdueCount: 0, pendingReviewCount: 0 },
} as unknown as MyCitizenSummary;
const bill = (patch: Partial<CitizenPaymentItem>): CitizenPaymentItem => ({ id: 'b', invoiceNumber: null, title: 'Rental value fee', amount: 300_000, paidAmount: 0, remaining: 300_000, currency: 'LBP', dueDate: '2026-12-31', paymentStatus: 'UNPAID', paymentMethod: null, whishTransactionRef: null, paidAt: null, reviewNote: null, frequency: 'ANNUALLY', ...patch });

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(loadSession).mockReset().mockReturnValue(SESSION as never);
  vi.mocked(getMySummary).mockReset().mockResolvedValue(SUMMARY);
  vi.mocked(getMyPayments).mockReset().mockResolvedValue({ items: [bill({ id: 'open' }), bill({ id: 'refused', title: 'Lighting fee', reviewNote: 'That transfer reference is not in the municipality’s account' }), bill({ id: 'paid', title: 'Old fee', paymentStatus: 'PAID', paidAmount: 80_000, remaining: 0, paidAt: '2026-02-01' })] } as never);
  nav.notFound.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function openMyFile(features: readonly FeatureKey[] | null) {
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale: 'en' } });
  await act(async () => {
    root.render(createElement(NextIntlClientProvider, { locale: 'en', timeZone: 'Asia/Beirut', messages: en as never, children: createElement(PortalFeaturesProvider, { features, children: createElement(MyFilePage, { params: params as never }) }) }));
  });
  for (let turn = 0; turn < 20; turn += 1) await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 0))));
}
const text = () => container.textContent ?? '';
const requests = () => container.querySelector('[data-testid="my-requests"]');
const BILL_WORDS = [en.myFile.page.outstandingTitle, en.myFile.page.settledTitle, en.myFile.page.amountDue];

describe('«ملفّي»', () => {
  it.each([
    ['both enabled', ['fees', 'requests'] as FeatureKey[] | null],
    ['a public config with no portalFeatures', null],
  ])('shows the bills and «طلباتي» with %s', async (_what, features) => {
    await openMyFile(features);
    for (const word of BILL_WORDS) expect(text(), word).toContain(word);
    expect(requests()).toBeTruthy();
  });

  it('draws no bill, no note on one and nothing owed without Fees, and keeps «طلباتي»', async () => {
    await openMyFile(['fees', 'requests']);
    expect(text()).toContain('That transfer reference is not in the municipality’s account');
    act(() => root.unmount());
    root = createRoot(container);
    await openMyFile(['requests']);
    expect(text()).not.toContain('That transfer reference is not in the municipality’s account');
    for (const word of BILL_WORDS) expect(text(), word).not.toContain(word);
    expect(text()).not.toContain('Rental value fee');
    expect(requests()).toBeTruthy();
    expect(text()).toContain('Sami Haddad');
  });

  it('draws no «طلباتي» without Requests, and keeps the bills', async () => {
    await openMyFile(['fees']);
    expect(requests()).toBeNull();
    for (const word of BILL_WORDS) expect(text(), word).toContain(word);
  });

  it('draws the file alone when neither is enabled', async () => {
    await openMyFile([]);
    expect(requests()).toBeNull();
    for (const word of BILL_WORDS) expect(text(), word).not.toContain(word);
    expect(text()).toContain('Sami Haddad');
  });
});

/** Catches what `notFound()` throws, as Next's boundary does, so a test can say the page was refused. */
class Boundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  render() {
    return this.state.error ? createElement('p', { 'data-testid': 'refused' }, this.state.error) : this.props.children;
  }
}

describe('a portal page of a feature that is off', () => {
  const render = async (features: readonly FeatureKey[] | null, feature: 'fees' | 'requests') => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await act(async () => {
      root.render(createElement(Boundary, null, createElement(PortalFeaturesProvider, { features, children: createElement(PortalFeatureGuard, { feature, children: createElement('p', { 'data-testid': 'page' }, 'the page') }) })));
    });
    quiet.mockRestore();
    return { page: container.querySelector('[data-testid="page"]'), refused: container.querySelector('[data-testid="refused"]')?.textContent ?? null };
  };

  it('is the app’s own not-found, and is drawn from nothing', async () => {
    for (const [features, feature] of [[['requests'], 'fees'], [['fees'], 'requests'], [[], 'fees']] as const) {
      act(() => root.unmount());
      root = createRoot(container);
      const result = await render([...features] as FeatureKey[], feature);
      expect(result.page, `${feature} with ${features.join(',') || 'nothing'}`).toBeNull();
      expect(result.refused).toBe('NEXT_NOT_FOUND');
    }
  });

  it('is the page when its feature is on, and when the public config says nothing', async () => {
    for (const [features, feature] of [[['fees'], 'fees'], [['requests'], 'requests'], [null, 'fees']] as const) {
      act(() => root.unmount());
      root = createRoot(container);
      const result = await render(features as FeatureKey[] | null, feature);
      expect(result.page, `${feature} with ${features?.join(',') ?? 'null'}`).toBeTruthy();
    }
    expect(nav.notFound).not.toHaveBeenCalled();
  });

  it('is every page that belongs to Fees or Requests: «مدفوعاتي» and its sign-in, the request wizard and a request', () => {
    const root = join(__dirname, '..', 'app', '[tenant]', '[locale]', '(citizen)');
    const guarded: Array<[string, string]> = [
      ['payments/page.tsx', 'fees'],
      ['payments/login/page.tsx', 'fees'],
      ['my-file/requests/new/page.tsx', 'requests'],
      ['my-file/requests/[requestId]/page.tsx', 'requests'],
    ];
    for (const [file, feature] of guarded) {
      const source = readFileSync(join(root, ...file.split('/')), 'utf8');
      expect(source, file).toContain(`<PortalFeatureGuard feature="${feature}">`);
      // The page's own component is not the default export: the guarded wrapper is.
      expect(source, file).not.toMatch(/export default function \w+\(\{/);
    }
  });
});
