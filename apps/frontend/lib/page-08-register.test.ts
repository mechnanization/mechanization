// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getTenantConfig, listCitizens, setCitizenActive, type CitizenListItem } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import CitizensPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 1: the net under «المواطنون», written against the page before its words,
  columns and writes moved. It mounts the real page in both languages and reads it whole — every word, then every
  aria-label and placeholder, in document order — for a register that holds every kind of row (a plain household,
  one under review, one merged away, one archived, a non-resident owner, one found by a relative's number, one in
  arrears with a payment under review), an empty register, and a read that failed. `lib/__fixtures__/page-08-register.json`
  holds what it said, as text:

    UPDATE_PAGE_08_REGISTER=1 pnpm --filter @mechanization/frontend test -- page-08-register

  rewrites it when the words changed on purpose. The import and archive dialogs and the offline queue are stood in for;
  they have their own tests. The test runner's React is 18.3, which has no `use`; the test stands one in.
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

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-register.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_REGISTER);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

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

async function mount(locale: 'ar' | 'en'): Promise<void> {
  nav.locale = locale;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a' } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(CitizensPage, { params: params as never }))),
        ),
      }),
    );
  });
  await settle();
}

/** Every word on the page, then every aria-label and placeholder, in document order. */
function read(): string {
  const attributes = [...document.body.querySelectorAll('[placeholder], [aria-label]')]
    .flatMap((node) => [node.getAttribute('placeholder'), node.getAttribute('aria-label')])
    .filter((value): value is string => Boolean(value));
  const words = (document.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  return `${words} ‖ ${attributes.join(' | ')}`;
}
function check(name: string): void {
  observed[name] = read();
  if (UPDATE) return;
  expect(observed[name], name).toBe(expected[name]);
}
const named = (label: string) => [...document.body.querySelectorAll(`[aria-label="${label}"]`)] as HTMLElement[];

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
});
afterAll(() => {
  if (!UPDATE) return;
  const sorted = Object.fromEntries(Object.entries(observed).sort(([a], [b]) => a.localeCompare(b)));
  mkdirSync(join(__dirname, '__fixtures__'), { recursive: true });
  writeFileSync(FIXTURE, JSON.stringify(sorted, null, 2) + '\n');
});

describe('«المواطنون», in both languages (the net)', () => {
  for (const locale of LOCALES) {
    it(`every kind of row, as the manager, in ${locale}`, async () => {
      await mount(locale);
      check(`register-rows-${locale}`);
    });

    it(`every kind of row, as a viewer, in ${locale}`, async () => {
      session.value = { token: 'tok', user: { id: 'me', role: 'VIEWER', name: 'Rima' } };
      await mount(locale);
      check(`register-rows-viewer-${locale}`);
    });

    it(`an empty register, in ${locale}`, async () => {
      vi.mocked(listCitizens).mockResolvedValue({ items: [], total: 0, totals: { ...TOTALS, requiringReview: 0, families: 0 } } as never);
      await mount(locale);
      check(`register-empty-${locale}`);
    });

    it(`a read that failed, in ${locale}`, async () => {
      vi.mocked(listCitizens).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`register-failed-${locale}`);
    });
  }

  it('reads the register for the page and the search it shows', async () => {
    await mount('ar');
    expect(listCitizens).toHaveBeenCalledWith('t', 'tok', { search: undefined, limit: 10, offset: 0 }, expect.anything());
  });

  it('restores an archived file and says so', async () => {
    vi.mocked(setCitizenActive).mockResolvedValue({} as never);
    await mount('en');
    const restore = named(en.citizens.restoreLabel.replace('{name}', 'رنا خليل'))[0];
    await act(async () => restore.click());
    await settle();
    expect(setCitizenActive).toHaveBeenCalledWith('t', 'tok', 'c4', true);
    expect(document.body.textContent).toContain(en.citizens.restored.title);
  });

  /* What PAGE-08 changed: written to fail on the page before it. */

  it('two presses of «إعادة من الأرشيف» in one tick restore the file once (PAGE-08)', async () => {
    let finish: (value: unknown) => void = () => {};
    vi.mocked(setCitizenActive).mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)) as never);
    await mount('ar');
    const restore = named(ar.citizens.restoreLabel.replace('{name}', 'رنا خليل'))[0];
    await act(async () => {
      restore.click();
      restore.click();
    });
    finish({});
    await settle();
    expect(setCitizenActive).toHaveBeenCalledTimes(1);
  });

  it('a first read that failed draws no figures in the strip, never «0 LBP» owed (PAGE-08)', async () => {
    vi.mocked(listCitizens).mockRejectedValue(new Error('boom'));
    await mount('en');
    expect(document.body.textContent).not.toContain('0 LBP');
    expect(document.body.textContent).toContain(en.citizens.register.table.loadError);
  });

  it('the header puts its primary action, «تسجيل مواطن جديد», first (PAGE-08)', async () => {
    await mount('en');
    const header = document.body.querySelector('header') ?? document.body;
    const actions = [...header.querySelectorAll('a, button')].map((node) => node.textContent?.trim()).filter(Boolean);
    expect(actions.indexOf('Register new citizen')).toBeGreaterThanOrEqual(0);
    expect(actions.indexOf('Register new citizen')).toBeLessThan(actions.indexOf('Import from file'));
  });
});
