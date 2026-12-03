// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createStaff, getStaff } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import StaffPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/staff/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-15 (cleanup sprint, 2026-12-01), part 1: the net under «الموظفون», written against the page before its words,
  columns and dialog moved. It mounts the real page in both languages and pins the directory's columns and actions,
  the role chips, and the one-time 2FA key dialog a new administrator's account opens. The form, the salary and
  commission dialogs, presence and the deleted list are stood in for; they have their own tests.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
// Stable across renders, as Next's router is.
const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/t/ar/a/staff',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } }),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getStaff: vi.fn(),
  createStaff: vi.fn(),
}));
vi.mock('@/lib/day3ati-roles', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/day3ati-roles')>()),
  // Day3ati connected, with no role offered: the directory's words are the subject here.
  useDay3atiRoles: () => ({ data: { status: 'READY', roles: [] }, loading: false, error: null, refetch: () => undefined }),
}));
vi.mock('@/lib/use-staff-presence', () => ({
  useStaffPresence: () => ({ isOnline: () => false, lastSeen: () => null, now: () => new Date('2026-12-01T10:00:00Z') }),
}));
vi.mock('@/components/admin/staff/deleted-staff-section', () => ({ DeletedStaffSection: () => null }));
vi.mock('@/components/admin/staff/staff-salary-dialog', () => ({ StaffSalaryDialog: () => null }));
vi.mock('@/components/admin/inspector-payout-dialog', () => ({ InspectorPayoutDialog: () => null }));
vi.mock('@/components/admin/staff/presence-cell', () => ({ PresenceCell: () => null }));
vi.mock('@/components/admin/staff-form', async () => {
  const { createElement: h } = await import('react');
  return {
    // The form, reduced to the one press that saves it.
    StaffForm: ({ open, onSubmit }: { open: boolean; onSubmit: (values: unknown) => void }) =>
      open
        ? h('button', {
            type: 'button',
            'data-save': true,
            onClick: () => onSubmit({
                firstName: 'Karim',
                lastName: 'Saleh',
                email: 'karim@example.org',
                password: 'secret-pass-1',
                role: 'SUPER_ADMIN',
                day3ati: { on: false, role: '' },
              }),
          })
        : null,
  };
});

const STAFF = [
  {
    id: 'me', firstName: 'Rima', lastName: 'Haddad', fullName: 'Rima Haddad', email: 'rima@example.org', role: 'SUPER_ADMIN',
    isActive: true, hasConfirmedTotp: true, lastLoginAt: '2026-11-30T09:00:00.000Z', lastSeenAt: null,
  },
  {
    id: 'i1', firstName: 'Ali', lastName: 'Nour', fullName: 'Ali Nour', email: 'ali@example.org', role: 'FIELD_INSPECTOR',
    isActive: true, hasConfirmedTotp: false, lastLoginAt: null, lastSeenAt: null,
  },
] as never;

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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(StaffPage, { params: params as never }))),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const labels = () => [...container.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label'));
const buttonNamed = (name: string) => [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === name);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getStaff).mockResolvedValue({ items: STAFF } as never);
  vi.mocked(createStaff).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('the staff directory’s words, in both languages (the net)', () => {
  it.each([
    ['ar', ['الموظف', 'الصلاحية', 'الحالة', 'آخر دخول', 'إجراءات', 'أنت', 'فعّال', 'لم يدخل بعد', 'إضافة موظف', 'الكل (2)'], ['الأداء والعمولات', 'تعديل', 'حذف', 'تحقق ثنائي']],
    ['en', ['Staff member', 'Role', 'Status', 'Last login', 'Actions', 'You', 'Active', 'Never', 'Add staff member', 'All (2)'], ['Performance & earnings', 'Edit', 'Delete', '2FA on']],
  ] as const)('the columns, the cells and the actions in %s', async (locale, words, actions) => {
    await mount(locale);
    for (const phrase of words) expect(text(), phrase).toContain(phrase);
    for (const action of actions) expect(labels(), action).toContain(action);
  });

  it.each([
    ['ar', 'إضافة موظف', ['رمز التحقق بخطوتين (2FA)', 'تم إنشاء حساب المسؤول', 'Karim Saleh', 'مفتاح الإعداد (Setup Key):', 'ABCDEF123456', 'نسخ', 'تنبيه', 'لمرة واحدة فقط', 'تم الحفظ والإغلاق']],
    ['en', 'Add staff member', ['Two-Factor Authentication (2FA)', 'Admin account', 'Karim Saleh', 'Setup Key:', 'ABCDEF123456', 'Copy', 'Notice', 'only once', 'Saved & Close']],
  ] as const)('the one-time 2FA key after a new administrator is created, in %s', async (locale, add, words) => {
    vi.mocked(createStaff).mockResolvedValue({ totp: { secret: 'ABCDEF123456', keyUri: 'otpauth://x' } } as never);
    await mount(locale);
    await act(async () => buttonNamed(add)!.click());
    await act(async () => (container.querySelector('[data-save]') as HTMLButtonElement).click());
    await settle();
    for (const phrase of words) expect(text(), phrase).toContain(phrase);
  });
});

describe('the staff page’s contract (PAGE-15)', () => {
  it('says nothing in Arabic on /en/, the 2FA key included', async () => {
    vi.mocked(createStaff).mockResolvedValue({ totp: { secret: 'ABCDEF123456', keyUri: 'otpauth://x' } } as never);
    await mount('en');
    await act(async () => buttonNamed('Add staff member')!.click());
    await act(async () => (container.querySelector('[data-save]') as HTMLButtonElement).click());
    await settle();
    expect(text()).toContain('Saved & Close');
    expect(text()).not.toMatch(/[؀-ۿ]/);
    expect(labels().join(' ')).not.toMatch(/[؀-ۿ]/);
  });

  it('creates one account for two presses in one tick', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(createStaff).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('ar');
    await act(async () => buttonNamed('إضافة موظف')!.click());
    const save = container.querySelector('[data-save]') as HTMLButtonElement;
    await act(async () => {
      save.click();
      save.click();
    });
    expect(createStaff).toHaveBeenCalledTimes(1);
    await act(async () => answer({ totp: null }));
    await settle();
  });

  it.each([
    ['ar', 'تعذّر تحميل الموظفين.'],
    ['en', 'Could not load the staff accounts.'],
  ] as const)('keeps the directory when a re-read fails, and says so (%s)', async (locale, failed) => {
    const client = await mount(locale);
    expect(text()).toContain('Ali Nour');
    vi.mocked(getStaff).mockRejectedValue(new Error('offline'));
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['staff', 't'] });
    });
    await settle();
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain(failed);
  });

  it('says a failed first read in the page’s language, with no rows', async () => {
    vi.mocked(getStaff).mockRejectedValue(new Error('offline'));
    await mount('en');
    expect(text()).not.toContain('Ali Nour');
    expect(text()).toContain('Failed to load staff accounts.');
  });
});
