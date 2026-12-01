// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getStaff } from '@/lib/api-client';
import { InspectorEarningsRoster } from '@/components/admin/inspector-earnings-roster';
import { TooltipProvider } from '@/components/ui/tooltip';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-07 (cleanup sprint, 2026-12-01): the net under the manager's «أرباح المسح الميداني» roster, written against the
  screen before its words moved to messages: the totals, each inspector's facts and figures, a deleted account and the
  empty roster, in both languages. The payout dialog is stood in for; it has its own tests.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch() {} }),
  usePathname: () => '/t/ar/a/inspector/profile',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getStaff: vi.fn(),
}));
vi.mock('@/components/admin/inspector-payout-dialog', () => ({ InspectorPayoutDialog: () => null }));

const row = (over: Record<string, unknown>) => ({
  id: 'a1111111-1111-4111-8111-111111111111',
  fullName: 'Rima Haddad',
  role: 'FIELD_INSPECTOR',
  isActive: true,
  email: 'rima@example.org',
  createdAt: '2026-01-05T08:00:00.000Z',
  lastLoginAt: null,
  deletedAt: null,
  registeredCitizensCount: 1234,
  registeredPropertiesCount: 56,
  totalEarnings: 1290,
  paidBalance: 1000,
  pendingBalance: 290,
  overpaidBalance: 0,
  ...over,
});

let container: HTMLDivElement;
let root: Root;

async function mount(locale: 'ar' | 'en'): Promise<void> {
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
          createElement(TooltipProvider, null, createElement(InspectorEarningsRoster, { tenant: 't', locale, base: `/t/${locale}/a`, token: 'tok' })),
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
  vi.mocked(getStaff).mockResolvedValue({
    items: [
      row({}),
      row({
        id: 'b2222222-2222-4222-8222-222222222222',
        fullName: 'Karim Saleh',
        isActive: false,
        deletedAt: '2026-11-01T00:00:00.000Z',
        lastLoginAt: '2026-10-01T00:00:00.000Z',
        pendingBalance: 0,
        overpaidBalance: 15,
      }),
    ],
  } as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('the roster’s words, in both languages (the net)', () => {
  it.each([
    [
      'ar',
      ['من سجّل بيانات', 'الوحدات المحتسبة', 'مواطن مسجَّل', 'إجمالي الأرباح', 'إجمالي المدفوع', 'إجمالي المتبقي', 'مدفوع بالزيادة'],
      ['الصفة', 'الحساب', 'فعّال', 'معطّل', 'البريد', 'انضم في', 'آخر دخول', 'لم يدخل بعد', 'محذوف'],
      ['المواطنون', 'المدفوع', 'المتبقي المستحق', 'تسجيل دفعة', 'سجل الدفعات'],
    ],
    [
      'en',
      ['People who filed', 'Billable units', 'citizens registered', 'Total earned', 'Total paid', 'Total pending', 'overpaid'],
      ['Role', 'Account', 'Active', 'Disabled', 'Email', 'Joined', 'Last login', 'never', 'Deleted'],
      ['Citizens', 'Earned', 'Paid', 'Pending', 'Overpaid', 'Pay', 'History'],
    ],
  ] as const)('the totals, the facts and the figures in %s', async (locale, totals, facts, figures) => {
    await mount(locale);
    for (const words of [...totals, ...facts, ...figures]) expect(text(), words).toContain(words);
    expect(text()).toContain('$2,580.00');
    expect(text()).toContain('$15.00');
  });

  it.each([
    ['ar', 'لا يوجد مفتشون ميدانيون', 'إدارة الموظفين'],
    ['en', 'No field inspectors', 'Manage staff'],
  ] as const)('an empty roster in %s', async (locale, title, action) => {
    vi.mocked(getStaff).mockResolvedValue({ items: [] } as never);
    await mount(locale);
    expect(text()).toContain(title);
    expect(text()).toContain(action);
  });

  it.each([
    ['ar', 'تعذّر تحميل قائمة الموظفين'],
    ['en', 'Failed to load the staff list'],
  ] as const)('a roster that failed to load in %s', async (locale, words) => {
    vi.mocked(getStaff).mockRejectedValue(new Error('down'));
    await mount(locale);
    expect(text()).toContain(words);
  });
});

describe('the roster against the page contract (PAGE-07)', () => {
  it('offers no refresh over its read (item 2)', async () => {
    await mount('en');
    expect(text()).not.toMatch(/Refresh/);
    expect(container.querySelector('svg.lucide-refresh-cw')).toBeNull();
  });

  it('writes its counts in Latin digits on the Arabic page (TYP-4)', async () => {
    await mount('ar');
    expect(text()).toContain('2,468');
    expect(text()).not.toMatch(/[٠-٩]/);
  });
});
