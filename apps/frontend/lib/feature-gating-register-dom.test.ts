// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getTenantConfig, listCitizens, setCitizenActive, type CitizenListItem } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { FEATURE_KEYS, type FeatureKey } from '@mechanization/shared-schemas';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import CitizensPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/page';
import en from '../messages/en.json';

/*
  D3-201: the citizen register hides what the platform has not enabled — the strip's three fee figures and the two fee
  columns follow Fees — and shows everything when the set is not known. Same stand-ins as `page-08-register.test.ts`.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => ({
  router: { push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} },
  locale: 'ar',
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => `/t/${nav.locale}/a/citizens`,
  useSearchParams: () => new URLSearchParams(),
}));
const session = vi.hoisted(() => ({ value: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } } }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  listCitizens: vi.fn(),
  getTenantConfig: vi.fn(),
  setCitizenActive: vi.fn(),
  importCitizens: vi.fn(),
}));
vi.mock('@/components/admin/offline-queue', () => ({ OfflineQueuePanel: () => null }));
vi.mock('@/components/admin/import-citizens-dialog', () => ({ ImportCitizensDialog: () => null }));
vi.mock('@/components/admin/citizen-archive-dialog', () => ({ CitizenArchiveDialog: () => null }));


const row = (patch: Partial<CitizenListItem>): CitizenListItem => ({
  id: 'c0',
  fullName: 'سامي حداد',
  motherName: null,
  phone: '70123456',
  whatsapp: null,
  hasNoPhone: false,
  contactPhone: null,
  matchedOnContactPhone: false,
  gender: 'MALE',
  referenceNumber: 'BZR-2608-5HLQBM',
  identityDocType: 'NATIONAL_ID',
  identityDocNumber: '000123',
  residentStatus: 'PERMANENT',
  residence: 'RESIDENT',
  isActive: true,
  mergedIntoId: null,
  registeredAt: '2026-10-01T10:00:00.000Z',
  registrationCount: 1,
  propertyCount: 2,
  latestSubmittedAt: '2026-10-01T10:00:00.000Z',
  latestStatus: 'PENDING',
  unestablishedFieldCount: 0,
  feesTotal: 0,
  paidTotal: 0,
  outstandingTotal: 0,
  overdueTotal: 0,
  overdueCount: 0,
  pendingReviewCount: 0,
  ...patch,
});
const ROWS: CitizenListItem[] = [
  row({ id: 'c1', whatsapp: '70123456' }),
  row({ id: 'c2', fullName: 'هدى صالح', latestStatus: 'REQUIRES_REVIEW', unestablishedFieldCount: 3, propertyCount: 0 }),
  row({ id: 'c3', fullName: 'علي نور', mergedIntoId: 'c1', isActive: false }),
  row({ id: 'c4', fullName: 'رنا خليل', isActive: false }),
  row({ id: 'c5', fullName: 'كمال بيطار', residence: 'NON_RESIDENT_OWNER', phone: null, hasNoPhone: true }),
  row({ id: 'c6', fullName: 'منى سعد', phone: null, contactPhone: '71222333', matchedOnContactPhone: true }),
  row({
    id: 'c7',
    fullName: 'عمر حداد',
    feesTotal: 900_000,
    paidTotal: 300_000,
    outstandingTotal: 600_000,
    overdueTotal: 400_000,
    overdueCount: 2,
    pendingReviewCount: 1,
  }),
  row({ id: 'c8', fullName: 'ليلى نصر', feesTotal: 200_000, outstandingTotal: 200_000 }),
];
const TOTALS = { outstanding: 800_000, overdue: 400_000, inArrears: 1, requiringReview: 1, families: 6 };

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}


async function mount(features: TenantFeatureState): Promise<void> {
  nav.locale = 'en';
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale: 'en', adminPath: 'a' } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(TenantFeaturesProvider, { value: features, children: createElement(CitizensPage, { params: params as never }) }))),
        ),
      }),
    );
  });
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  localStorage.clear();
  session.value = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
  vi.mocked(listCitizens).mockReset().mockResolvedValue({ items: ROWS, total: 48, totals: TOTALS } as never);
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue({ name: 'Bazourieh', nameAr: 'البازورية' } as never);
  vi.mocked(setCitizenActive).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  sessionStorage.clear();
  localStorage.clear();
});

const known = (...off: FeatureKey[]): TenantFeatureState => ({ state: 'known', enabled: FEATURE_KEYS.filter((key) => !off.includes(key)) });
const text = () => document.body.textContent ?? '';
const STRIP = [en.citizens.register.unpaidFees, en.citizens.register.overdueArrears, en.citizens.register.citizensInArrears];
const headers = () => [...document.body.querySelectorAll('th')].map((cell) => cell.textContent?.trim());

describe('the citizen register hides what the platform has not enabled', () => {
  it('shows the fee figures and both fee columns with Fees on, and when the set is not known', async () => {
    for (const features of [known(), { state: 'unknown' } as TenantFeatureState]) {
      await mount(features);
      for (const word of STRIP) expect(text(), word).toContain(word);
      expect(headers()).toContain(en.citizens.register.fees);
      expect(headers()).toContain(en.citizens.register.overdue);
      act(() => root.unmount());
      root = createRoot(container);
    }
  });

  it('draws no fee figure and no fee column with Fees off, and keeps the register', async () => {
    await mount(known('fees', 'arrears', 'requests'));
    for (const word of STRIP) expect(text(), word).not.toContain(word);
    expect(headers()).not.toContain(en.citizens.register.fees);
    expect(headers()).not.toContain(en.citizens.register.overdue);
    expect(text()).toContain(en.citizens.families);
    expect(headers().length).toBeGreaterThan(3);
  });

  it('lays the strip out for what is left: one figure is one column', async () => {
    await mount(known('fees', 'arrears', 'requests'));
    const columns = (strip: Element | undefined) => (strip as HTMLElement | undefined)?.style.getPropertyValue('--stat-columns');
    const strip = () => [...document.body.querySelectorAll('dl')].find((node) => node.textContent?.includes(en.citizens.families));
    expect(columns(strip())).toBe('1');
    act(() => root.unmount());
    root = createRoot(container);
    await mount(known());
    expect(columns(strip())).toBe('4');
  });
});
