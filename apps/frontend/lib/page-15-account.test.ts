// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiRequestError,
  beginStaffTotpEnrolment,
  changeStaffEmail,
  getStaffSelf,
  sendStaffPasswordResetEmail,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import AccountSecurityPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/account/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-15 (cleanup sprint, 2026-12-01), part 2: the net under «أمان الحساب», written against the page before its
  own-account read, its words and its cards moved. It mounts the real page in both languages and pins the three cards,
  the email form, the reset link's toast, the 2FA setup (its confirmation dialog and the panel with the key), and the
  2FA dialogs of an account whose factor is on. Nothing here signs out: the writes that do are not pressed.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
// Stable across renders, as Next's router is.
const router = vi.hoisted(() => ({ push: () => {}, replace: vi.fn(), back: () => {}, prefetch: () => {} }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/t/ar/a/account',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => ({ token: 'tok', user: { id: 'staff-42', role: 'FIELD_INSPECTOR', name: 'Rima Haddad' } }),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getStaffSelf: vi.fn(),
  changeStaffEmail: vi.fn(),
  sendStaffPasswordResetEmail: vi.fn(),
  beginStaffTotpEnrolment: vi.fn(),
  confirmStaffTotpEnrolment: vi.fn(),
  disableStaffTotp: vi.fn(),
  changeStaffPassword: vi.fn(),
  logoutStaff: vi.fn(),
}));

const SELF = { id: 'staff-42', email: 'rima@example.org', hasConfirmedTotp: false };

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
          createElement(
            ToastProvider,
            null,
            createElement(TooltipProvider, null, createElement(AccountSecurityPage, { params: params as never })),
          ),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const button = (name: string) =>
  [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim() === name);
async function press(name: string): Promise<void> {
  const target = button(name);
  expect(target, name).toBeTruthy();
  await act(async () => target!.click());
  await settle();
}
async function type(id: string, value: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getStaffSelf).mockReset().mockResolvedValue(SELF as never);
  vi.mocked(changeStaffEmail).mockReset();
  vi.mocked(sendStaffPasswordResetEmail).mockReset().mockResolvedValue(undefined as never);
  vi.mocked(beginStaffTotpEnrolment).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const WORDS = {
  ar: {
    cards: [
      'Rima Haddad', 'مسجّل الدخول كـ', 'staff-42', 'البريد الإلكتروني', 'البريد الذي تسجّل الدخول به', 'البريد الحالي',
      'rima@example.org', 'موثّق', 'تغيير البريد الإلكتروني', 'كلمة المرور', 'اختر كلمة طويلة', 'محمي', 'كلمة مرور الحساب',
      'إرسال رابط آمن لإعادة تعيين', 'إرسال رابط إعادة تعيين كلمة المرور', 'التحقق بخطوتين', 'تطبيق المصادقة', 'موصى به',
      'طلب رمز تحقق سداسي مؤقت', 'إعداد تطبيق المصادقة',
    ],
    changeEmail: 'تغيير البريد الإلكتروني',
    emailForm: ['البريد الجديد', 'كلمة المرور الحالية (للتأكيد)', 'إرسال رابط تأكيد التغيير', 'إلغاء'],
    sendReset: 'إرسال رابط إعادة تعيين كلمة المرور',
    resetToast: ['تم إرسال رابط إعادة التعيين', 'تم إرسال بريد إعادة تعيين كلمة المرور إلى rima@example.org'],
    setUp: 'إعداد تطبيق المصادقة',
    setupDialog: ['كلمة المرور الحالية', 'تأكيد ومتابعة'],
    unlock: 'تأكيد ومتابعة',
    panel: [
      'جاهز لإعادة الضبط', 'امسح بتطبيق المصادقة', '1. أضف الرمز إلى تطبيق المصادقة', 'ABCD EFGH IJKL MNOP',
      '2. التحقق من الرمز السداسي', 'أدخل الرمز المكوّن من 6 أرقام', 'تفعيل التحقق', 'إغلاق الإعداد',
    ],
    on: ['مفعّل', 'التحقق بخطوتين مفعّل ومحمي', 'إعادة الضبط'],
    disable: 'إلغاء',
    disableDialog: ['إلغاء تفعيل التحقق بخطوتين', 'كلمة المرور الحالية', 'تأكيد وإلغاء التفعيل'],
    reconfigure: 'إعادة الضبط',
    reconfigureDialog: ['إعادة ضبط تطبيق المصادقة', 'تأكيد ومتابعة'],
  },
  en: {
    cards: [
      'Rima Haddad', 'Signed in as', 'staff-42', 'Email address', 'The address you sign in with', 'Current email',
      'rima@example.org', 'Verified', 'Change Email Address', 'Password', 'Choose something long', 'Protected',
      'Account Password', 'Send a secure password reset link', 'Send Reset Password Email', 'Two-factor authentication',
      'Authenticator app', 'Recommended', 'Require a temporary 6-digit verification code', 'Set Up Authenticator',
    ],
    changeEmail: 'Change Email Address',
    emailForm: ['New email', 'Current Password (to confirm)', 'Send Change Confirmation', 'Cancel'],
    sendReset: 'Send Reset Password Email',
    resetToast: ['Reset link sent', 'A password reset email has been sent to rima@example.org'],
    setUp: 'Set Up Authenticator',
    setupDialog: ['Current Password', 'Unlock & Reconfigure'],
    unlock: 'Unlock & Reconfigure',
    panel: [
      'Ready to configure', 'Scan with Authenticator', '1. Add to Authenticator App', 'ABCD EFGH IJKL MNOP',
      '2. Verify 6-digit Code', 'Enter the 6-digit code generated by your app', 'Activate 2FA', 'Close Setup',
    ],
    on: ['Active', 'Two-factor authentication is active', 'Reconfigure'],
    disable: 'Disable',
    disableDialog: ['Disable Two-Factor Authentication', 'Current Password', 'Confirm & Disable'],
    reconfigure: 'Reconfigure',
    reconfigureDialog: ['Reconfigure Authenticator App', 'Unlock & Reconfigure'],
  },
} as const;

describe('«أمان الحساب», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the three cards, the email form and the reset link, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    for (const phrase of words.cards) expect(text(), phrase).toContain(phrase);

    await press(words.changeEmail);
    for (const phrase of words.emailForm) expect(text(), phrase).toContain(phrase);

    await press(words.sendReset);
    expect(sendStaffPasswordResetEmail).toHaveBeenCalledWith('t', 'tok', expect.stringMatching(/\/t\/.+\/a\/reset-password$/));
    for (const phrase of words.resetToast) expect(text(), phrase).toContain(phrase);
  });

  it.each(['ar', 'en'] as const)('setting up the authenticator: the password, then the key, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(beginStaffTotpEnrolment).mockResolvedValue({
      secret: 'ABCDEFGHIJKLMNOP',
      keyUri: 'otpauth://totp/x?secret=ABCDEFGHIJKLMNOP',
    } as never);
    await mount(locale);
    await press(words.setUp);
    for (const phrase of words.setupDialog) expect(text(), phrase).toContain(phrase);

    await type('reconfigure-2fa-password', 'secret-pass-1');
    await press(words.unlock);
    expect(beginStaffTotpEnrolment).toHaveBeenCalledWith('t', 'tok', { currentPassword: 'secret-pass-1', totpToken: undefined });
    for (const phrase of words.panel) expect(text(), phrase).toContain(phrase);
    expect(document.body.querySelector('svg')).not.toBeNull();
  });

  it.each(['ar', 'en'] as const)('an account whose second factor is on: its two dialogs, in %s', async (locale) => {
    const words = WORDS[locale];
    vi.mocked(getStaffSelf).mockResolvedValue({ ...SELF, hasConfirmedTotp: true } as never);
    await mount(locale);
    for (const phrase of words.on) expect(text(), phrase).toContain(phrase);

    await press(words.disable);
    for (const phrase of words.disableDialog) expect(text(), phrase).toContain(phrase);
    expect(document.getElementById('disable-2fa-code')).not.toBeNull();
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await settle();

    await press(words.reconfigure);
    for (const phrase of words.reconfigureDialog) expect(text(), phrase).toContain(phrase);
    expect(document.getElementById('reconfigure-2fa-code')).not.toBeNull();
  });
});

describe('«أمان الحساب»’s contract (PAGE-15)', () => {
  const ARABIC = /[؀-ۿ]/;

  it('says nothing in Arabic on /en/: the cards, the setup panel and both dialogs', async () => {
    vi.mocked(beginStaffTotpEnrolment).mockResolvedValue({ secret: 'ABCDEFGHIJKLMNOP', keyUri: 'otpauth://x' } as never);
    await mount('en');
    await press('Change Email Address');
    await press('Set Up Authenticator');
    expect(text()).not.toMatch(ARABIC);
    await type('reconfigure-2fa-password', 'secret-pass-1');
    await press('Unlock & Reconfigure');
    expect(text()).toContain('Activate 2FA');
    expect(text()).not.toMatch(ARABIC);
    const named = [...document.body.querySelectorAll('[aria-label]')].map((node) => node.getAttribute('aria-label'));
    expect(named).toContain('Copy the secret key');
    expect(named.join(' ')).not.toMatch(ARABIC);
  });

  it('sends one reset email for two presses in one tick', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(sendStaffPasswordResetEmail).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('ar');
    const send = button('إرسال رابط إعادة تعيين كلمة المرور')!;
    await act(async () => {
      send.click();
      send.click();
    });
    expect(sendStaffPasswordResetEmail).toHaveBeenCalledTimes(1);
    await act(async () => answer(undefined));
    await settle();
  });

  it('shows the address the server answered after a change', async () => {
    vi.mocked(changeStaffEmail).mockResolvedValue({ email: 'rima.new@example.org' } as never);
    await mount('en');
    await press('Change Email Address');
    await type('new-email', 'rima.new@example.org');
    await type('email-current-password', 'secret-pass-1');
    await press('Send Change Confirmation');
    expect(changeStaffEmail).toHaveBeenCalledWith('t', 'tok', { newEmail: 'rima.new@example.org', currentPassword: 'secret-pass-1' });
    expect(text()).toContain('rima.new@example.org');
    expect(text()).toContain('Email updated successfully');
    expect(getStaffSelf).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ar', 'تعذّر تحميل بيانات حسابك', 'إعداد تطبيق المصادقة'],
    ['en', 'Could not read your account', 'Set Up Authenticator'],
  ] as const)('a failed first read is said with a retry, and the 2FA card waits for it (%s)', async (locale, title, setUp) => {
    expect((locale === 'en' ? en : ar).settings.ownAccount.loadFailedTitle).toBe(title);
    // What `apiFetch` throws for a dropped connection.
    vi.mocked(getStaffSelf).mockRejectedValueOnce(
      new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never),
    );
    await mount(locale);
    expect(text()).toContain(title);
    expect(text()).not.toContain('rima@example.org');
    expect(button(setUp)!.disabled).toBe(true);

    await press(locale === 'en' ? en.settings.ownAccount.retry : ar.settings.ownAccount.retry);
    expect(text()).not.toContain(title);
    expect(text()).toContain('rima@example.org');
    expect(button(setUp)!.disabled).toBe(false);
  });

  it('a failed re-read keeps the account as read, and the 2FA card usable', async () => {
    const client = await mount('en');
    vi.mocked(getStaffSelf).mockRejectedValue(new Error('offline'));
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['staff', 't', 'self'] });
    });
    await settle();
    expect(text()).toContain('rima@example.org');
    expect(text()).toContain(en.settings.ownAccount.loadFailed);
    expect(button('Set Up Authenticator')!.disabled).toBe(false);
  });
});
