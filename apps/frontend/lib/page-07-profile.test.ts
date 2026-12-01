// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getInspectorProfile, getMyInspectorProfile } from '@/lib/api-client';
import { InspectorProfileDetail } from '@/components/admin/inspector-profile-detail';
import { TooltipProvider } from '@/components/ui/tooltip';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-07 (cleanup sprint, 2026-12-01): the net under «أرباح المسح الميداني», written against the screen before its
  words moved to messages. It mounts the profile in both languages with the real query cache and pins what a reader
  sees: the facts, the figures and the tabs. The panels that read for themselves (the quality tables, the log, the
  payout dialog) are stood in for; they have their own tests.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch() {} }),
  usePathname: () => '/t/ar/a/inspector/profile',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getMyInspectorProfile: vi.fn(),
  getInspectorProfile: vi.fn(),
}));
vi.mock('@/components/admin/quality/my-tasks', () => ({ MyQualityTasks: () => null }));
vi.mock('@/components/admin/quality/officer-quality', () => ({ OfficerQuality: () => null }));
vi.mock('@/components/admin/inspector-payout-dialog', () => ({ InspectorPayoutDialog: () => null }));
vi.mock('@/components/admin/inspector/earnings-tables', () => ({
  PayoutsTable: () => null,
  SurveyBreakdownTable: () => null,
  SurveyLogTable: () => null,
}));

const INSPECTOR = 'a1111111-1111-4111-8111-111111111111';
const PROFILE = {
  inspector: {
    id: INSPECTOR,
    name: 'Rima Haddad',
    role: 'FIELD_INSPECTOR',
    isActive: true,
    email: 'rima@example.org',
    createdAt: '2026-01-05T08:00:00.000Z',
    lastLoginAt: '2026-11-30T09:00:00.000Z',
  },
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

async function mount(locale: 'ar' | 'en', viewer: { id: string; role: string }, staffId?: string): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(
            TooltipProvider,
            null,
            createElement(InspectorProfileDetail, {
              tenant: 't',
              locale,
              base: `/t/${locale}/a`,
              token: 'tok',
              currentUser: { ...viewer, name: 'Viewer' },
              staffId,
            }),
          ),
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

beforeEach(() => {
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

describe('the profile’s words, in both languages (the net)', () => {
  it.each([
    [
      'ar',
      ['الصفة', 'الحساب', 'فعّال', 'البريد', 'انضم في', 'آخر دخول', 'معدل العمولة', '$1.00 لكل عقار أو وحدة'],
      ['المواطنون المسجلون', 'الوحدات المحتسبة', 'إجمالي الأرباح', 'المدفوع', 'دفعة مسجلة', 'المتبقي المستحق'],
    ],
    [
      'en',
      ['Role', 'Account', 'Active', 'Email', 'Joined', 'Last login', 'Rate', '$1.00 per property or unit'],
      ['Citizens registered', 'Billable units', 'Total earned', 'Paid', 'payouts', 'Pending'],
    ],
  ] as const)('the facts and the figures in %s', async (locale, facts, figures) => {
    await mount(locale, { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    for (const words of [...facts, ...figures]) expect(text(), words).toContain(words);
    expect(text()).toContain('$1,290.00');
    expect(text()).toContain('$290.00');
  });

  it.each([
    ['ar', 'معطّل'],
    ['en', 'Disabled'],
  ] as const)('a disabled account in %s', async (locale, words) => {
    vi.mocked(getMyInspectorProfile).mockResolvedValue({
      ...(PROFILE as object),
      inspector: { ...(PROFILE as { inspector: object }).inspector, isActive: false },
    } as never);
    await mount(locale, { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    expect(text()).toContain(words);
  });

  it.each([
    ['ar', 'مدفوع بالزيادة'],
    ['en', 'Overpaid'],
  ] as const)('an overpaid balance in %s', async (locale, words) => {
    vi.mocked(getMyInspectorProfile).mockResolvedValue({ ...(PROFILE as object), overpaidBalance: 15 } as never);
    await mount(locale, { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    expect(text()).toContain(words);
    expect(text()).toContain('$15.00');
  });

  it.each([
    ['ar', 'أرباح المفتش: Rima Haddad', 'سجل الدفعات', 'تسجيل دفعة'],
    ['en', 'Inspector earnings: Rima Haddad', 'History', 'Pay'],
  ] as const)('another inspector’s profile, opened by the manager, in %s', async (locale, title, history, pay) => {
    await mount(locale, { id: 'b2222222-2222-4222-8222-222222222222', role: 'SUPER_ADMIN' }, INSPECTOR);
    expect(text()).toContain(title);
    expect(text()).toContain(history);
    expect(text()).toContain(pay);
  });

  it.each([
    ['ar', 'تعذّر تحميل بيانات المفتش الميداني'],
    ['en', 'Failed to load the inspector profile'],
  ] as const)('a profile that failed to load in %s', async (locale, words) => {
    vi.mocked(getMyInspectorProfile).mockRejectedValue(new Error('down'));
    await mount(locale, { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    expect(text()).toContain(words);
  });

  it('names its two tabs with their counts, as real tabs (UX-08)', async () => {
    await mount('en', { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    const tabs = [...container.querySelectorAll('[role="tab"]')].map((node) => node.textContent);
    expect(tabs).toEqual([`${en.inspectorEarnings.tabs.registrations}3`, `${en.inspectorEarnings.tabs.payouts}2`]);
    expect(container.querySelector('[role="tablist"]')?.getAttribute('aria-label')).toBe(en.inspectorEarnings.profile.tabsLabel);
  });
});

describe('the profile against the page contract (PAGE-07)', () => {
  it.each([
    ['ar', ar.nav.items.earnings],
    ['en', en.nav.items.earnings],
  ] as const)('an inspector’s own page is titled with its row’s name in %s (item 1)', async (locale, title) => {
    await mount(locale, { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    expect(container.querySelector('h1')?.textContent).toBe(title);
  });

  it('puts the one primary action first, then the history, and offers no refresh over its read (item 2)', async () => {
    await mount('en', { id: 'b2222222-2222-4222-8222-222222222222', role: 'SUPER_ADMIN' }, INSPECTOR);
    const header = container.querySelector('h1')!.closest('header, div')!.parentElement!;
    const actions = [...header.querySelectorAll('a, button')].map((node) => node.textContent?.trim()).filter(Boolean);
    expect(actions.slice(0, 2)).toEqual(['Pay', 'History']);
    expect(text()).not.toMatch(/Refresh|تحديث/);
  });

  it('writes its counts in Latin digits on the Arabic page (TYP-4)', async () => {
    await mount('ar', { id: INSPECTOR, role: 'FIELD_INSPECTOR' });
    expect(text()).toContain('1,234');
    expect(text()).not.toMatch(/[٠-٩]/);
  });
});

describe('the round and the payout history against the contract (sources)', () => {
  const read = (path: string): string => readFileSync(join(__dirname, '..', path), 'utf8').replace(/\r\n/g, '\n');
  const ROUND = 'app/[tenant]/[locale]/[adminPath]/(protected)/my-round/page.tsx';
  const PAYOUTS = 'app/[tenant]/[locale]/[adminPath]/(protected)/inspector/profile/[staffId]/payouts/page.tsx';

  it('«جولتي» keeps its pockets and receipts on a failed re-read, and says so (item 3)', () => {
    const source = read(ROUND);
    expect(source).toMatch(/const view = readView\(round\.data, round\.error\);/);
    expect(source).toMatch(/view\.state === 'ready' && view\.refreshFailed \? \(\s*<RefreshFailedAlert message=\{view\.refreshFailed\} onRetry=\{round\.refetch\} \/>/);
    expect(source).toMatch(/view\.state === 'failed' \? \(/);
    expect(source).not.toMatch(/\{round\.error \? \(/);
    expect(source).toMatch(/offline=\{round\.offline\}/);
  });

  it('the payout history puts its primary action first and offers no refresh over its read (item 2)', () => {
    const source = read(PAYOUTS);
    const start = source.indexOf('actions={');
    expect(start).toBeGreaterThan(-1);
    const pay = source.indexOf("t('pay')", start);
    expect(pay).toBeGreaterThan(-1);
    expect(pay).toBeLessThan(source.indexOf("t('dashboard')", start));
    expect(source).not.toMatch(/RefreshCw|t\('refresh'\)/);
    expect(source).toMatch(/offline=\{offline\}/);
  });
});
