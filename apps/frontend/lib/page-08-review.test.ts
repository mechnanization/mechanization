// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getCitizenForm, type CitizenFormData } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import ReviewFilePage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/review/[citizenId]/page';
import { file } from './quality-compare-harness';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 1: the net under «فحص الملف» (`citizens/review/[citizenId]`), written
  against the page before its words and its property card moved. It mounts the real page in both languages and reads it
  whole — every word, then every aria-label and placeholder — for a file with open fields on the person and on a
  property with a flat, a role that may not review, a read that failed, and a file in the queue with nothing left to
  answer. `lib/__fixtures__/page-08-review.json` holds what it said:

    UPDATE_PAGE_08_REVIEW=1 pnpm --filter @mechanization/frontend test -- page-08-review

  The test runner's React is 18.3, which has no `use`; the test stands one in.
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
  usePathname: () => `/t/${nav.locale}/a/citizens/review/c1`,
  useSearchParams: () => new URLSearchParams(),
}));
const session = vi.hoisted(() => ({ value: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } } }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getCitizenForm: vi.fn(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-review.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_REVIEW);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

const base = file('c1');
const OPEN: CitizenFormData = {
  ...base,
  status: 'REQUIRES_REVIEW',
  citizenReferenceNumber: 'BZR-2608-5HLQBM',
  lastStaffEdit: { at: '2026-11-20T10:00:00.000Z', name: 'رامي' },
  properties: [
    {
      ...base.properties[0]!,
      propertyNumber: '',
      units: [
        { id: 'u1', unitType: 'APARTMENT', floor: '', side: 'شمال', unitArea: 90, unitStatus: 'OWNER_OCCUPIED' },
        { id: 'u2', unitType: 'SHOP', floor: '0', side: '', unitArea: null, unitStatus: null },
      ] as never,
    },
  ],
  flags: [
    { path: 'personal.motherName', reason: 'لم يذكرها المواطن' },
    { path: 'properties.0.propertyNumber', reason: 'لا يعرف رقم العقار' },
    { path: 'properties.0.units.0.floor', reason: 'لم يُحدَّد' },
  ],
} as unknown as CitizenFormData;
const CLOSED: CitizenFormData = { ...OPEN, flags: [] } as CitizenFormData;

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
  const params = Object.assign(Promise.resolve({}), {
    __value: { tenant: 't', locale, adminPath: 'a', citizenId: 'c1' },
  });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(ReviewFilePage, { params: params as never }))),
        ),
      }),
    );
  });
  await settle();
}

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
const tabNamed = (words: string[]) =>
  [...document.body.querySelectorAll('[role="tab"], button')].find((node) => words.some((word) => node.textContent?.trim().startsWith(word)));

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  session.value = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
  vi.mocked(getCitizenForm).mockReset().mockResolvedValue(OPEN);
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as never;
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

describe('«فحص الملف», in both languages (the net)', () => {
  for (const locale of LOCALES) {
    it(`open fields on the person and on a property, in ${locale}`, async () => {
      await mount(locale);
      check(`review-open-${locale}`);
      // The card's other tab: what the property itself says.
      const property = tabNamed(['العقار', 'Property']);
      expect(property).toBeTruthy();
      await act(async () => (property as HTMLElement).click());
      await settle();
      check(`review-open-property-tab-${locale}`);
    });

    it(`a role that may not review, in ${locale}`, async () => {
      session.value = { token: 'tok', user: { id: 'me', role: 'ACCOUNTANT', name: 'Rima' } };
      await mount(locale);
      check(`review-not-permitted-${locale}`);
    });

    it(`a read that failed, in ${locale}`, async () => {
      vi.mocked(getCitizenForm).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`review-failed-${locale}`);
    });

    it(`a file with nothing left to answer, in ${locale}`, async () => {
      vi.mocked(getCitizenForm).mockResolvedValue(CLOSED);
      await mount(locale);
      check(`review-closed-${locale}`);
    });
  }

  it('reads the file it reviews', async () => {
    await mount('ar');
    expect(getCitizenForm).toHaveBeenCalledWith('t', 'tok', 'c1');
  });
});
