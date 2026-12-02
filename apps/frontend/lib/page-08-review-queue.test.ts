// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getReviewQueue } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import ReviewQueuePage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/review/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 4: the net under «ملفات ناقصة» (`citizens/review`), written against the
  page before its read changed: the rows (open fields, a file with no phone, one filed by another officer) as the
  manager and as a viewer, nothing waiting, and a read that failed, in both languages.
  `lib/__fixtures__/page-08-review-queue.json` holds what it said:

    UPDATE_PAGE_08_REVIEW_QUEUE=1 pnpm --filter @mechanization/frontend test -- page-08-review-queue

  The owner filter is stood in: it reads the staff list, and has its own tests.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => {
  const push = vi.fn();
  const replace = vi.fn();
  return { push, replace, router: { push, replace, back: () => {}, prefetch: () => {} }, locale: 'ar' };
});
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  useParams: () => ({ tenant: 't', locale: nav.locale, adminPath: 'a' }),
  usePathname: () => `/t/${nav.locale}/a/citizens/review`,
  useSearchParams: () => new URLSearchParams(),
}));
const MANAGER = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
const VIEWER = { token: 'tok', user: { id: 'me', role: 'VIEWER', name: 'Rima' } };
const session = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  clearSession: vi.fn(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getReviewQueue: vi.fn(),
}));
vi.mock('@/components/admin/worklist-owner-filter', async (importOriginal) => {
  const { createElement: h } = await import('react');
  return {
    ...(await importOriginal<typeof import('@/components/admin/worklist-owner-filter')>()),
    WorklistOwnerFilter: () => h('div', null, '[owner filter]'),
  };
});

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-review-queue.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_REVIEW_QUEUE);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};

const item = (patch: Record<string, unknown>) => ({
  id: 'c1',
  fullName: 'محمد أحمد خليل',
  motherName: 'فاطمة سعد',
  referenceNumber: 'BZR-2608-5HLQBM',
  phone: '70123456',
  hasNoPhone: false,
  openFieldCount: 3,
  filedById: 'me',
  filedByName: 'Rima',
  ...patch,
});
const QUEUE = {
  items: [
    item({}),
    item({ id: 'c2', fullName: 'هدى صالح', motherName: null, phone: null, hasNoPhone: true, openFieldCount: 1 }),
    item({ id: 'c3', fullName: 'كمال بيطار', referenceNumber: null, filedById: 'o1', filedByName: 'سامي', openFieldCount: 7 }),
  ],
  total: 3,
};

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(locale: 'ar' | 'en'): Promise<QueryClient> {
  nav.locale = locale;
  document.documentElement.lang = locale;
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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(ReviewQueuePage, { params: params as never }))),
        ),
      }),
    );
  });
  await settle();
  return client;
}

function read(): string {
  const attributes = [...document.body.querySelectorAll('[placeholder], [aria-label], [title]')]
    .flatMap((node) => [node.getAttribute('placeholder'), node.getAttribute('aria-label'), node.getAttribute('title')])
    .filter((value): value is string => Boolean(value));
  const words = (document.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  return `${words} ‖ ${attributes.join(' | ')}`;
}
function check(name: string): void {
  observed[name] = read();
  if (UPDATE) return;
  expect(observed[name], name).toBe(expected[name]);
}
function remount(): void {
  act(() => root.unmount());
  root = createRoot(container);
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  session.value = MANAGER;
  vi.mocked(getReviewQueue).mockReset().mockResolvedValue(QUEUE as never);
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

describe('«ملفات ناقصة», in both languages (the net)', () => {
  for (const locale of ['ar', 'en'] as const) {
    it(`the rows as the manager and as a viewer, nothing waiting, and a failed read, in ${locale}`, async () => {
      await mount(locale);
      check(`review-manager-${locale}`);
      remount();
      session.value = VIEWER;
      await mount(locale);
      check(`review-viewer-${locale}`);
      remount();
      vi.mocked(getReviewQueue).mockResolvedValue({ items: [], total: 0 } as never);
      await mount(locale);
      check(`review-empty-${locale}`);
      remount();
      vi.mocked(getReviewQueue).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`review-failed-${locale}`);
    });
  }
});

/* The page contract (PAGE-08 part 4): it fails on the page before it, whose table replaced its rows on a failed re-read. */
describe('«ملفات ناقصة» (the contract)', () => {
  it('keeps the rows on screen when a re-read fails, and says so', async () => {
    const client = await mount('en');
    vi.mocked(getReviewQueue).mockRejectedValue(new Error('boom'));
    await act(async () => client.invalidateQueries({ queryKey: ['citizens', 't', 'review-queue'] }));
    await settle();
    const text = document.body.textContent ?? '';
    expect(text).toContain('كمال بيطار');
    expect(text).toContain(en.common.refreshFailed);
  });
});
