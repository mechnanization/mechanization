// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/components/platform/login-form';
import { ApiRequestError } from '@/lib/api/core';
import { clearPlatformSession, setPlatformSession } from '@/lib/platform-session';
import en from '../messages/en.json';

/**
 * The console's sign-in, driven (docs/platform-admin-plan.md §4.4, §9.5): the button waits for the three
 * parts, one press is one request even when it is pressed twice in a tick, a refusal is said in the words for
 * its code and clears the one-time code, a success moves on only to a page of this console, and a session
 * already in memory skips the form.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  signIn: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mocks.replace, push: vi.fn(), prefetch() {} }),
  usePathname: () => '/platform/en/login',
  useSearchParams: () => new URLSearchParams(),
}));
// The switches in the header are not under test: they need the router and the theme provider.
vi.mock('@/components/language-switcher', () => ({ LanguageSwitcher: () => null }));
vi.mock('@/components/theme-toggle', () => ({ ThemeToggle: () => null }));
vi.mock('@/lib/platform-api-client', () => ({ signInPlatform: mocks.signIn }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  clearPlatformSession();
  mocks.replace.mockReset();
  mocks.signIn.mockReset();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  clearPlatformSession();
});

async function mount(next?: string) {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: createElement(LoginForm, { locale: 'en', next }),
      }),
    );
  });
}

const field = (id: string) => container.querySelector<HTMLInputElement>(`#${id}`)!;
const button = () => container.querySelector<HTMLButtonElement>('button[type="submit"]')!;

async function type(id: string, value: string) {
  const input = field(id);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function fill(code = '123456') {
  await type('platform-email', ' ops@example.org ');
  await type('platform-password', 'correct horse');
  await type('platform-code', code);
}

const submit = () =>
  act(async () => {
    container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });

describe('the sign-in form', () => {
  it('stays off until the email, the password and all six digits are there', async () => {
    await mount();
    expect(button().disabled).toBe(true);
    await type('platform-email', 'ops@example.org');
    await type('platform-password', 'correct horse');
    await type('platform-code', '12345');
    expect(button().disabled).toBe(true);
    await type('platform-code', '123456');
    expect(button().disabled).toBe(false);
  });

  it('keeps only digits in the code, six at most', async () => {
    await mount();
    await type('platform-code', '12 3-4a5678');
    expect(field('platform-code').value).toBe('123456');
  });

  it('sends the trimmed email, the password and the code, and moves on to the console’s home', async () => {
    mocks.signIn.mockResolvedValue({});
    await mount();
    await fill();

    await submit();

    expect(mocks.signIn).toHaveBeenCalledWith({ email: 'ops@example.org', password: 'correct horse', totpCode: '123456' });
    expect(mocks.replace).toHaveBeenCalledWith('/platform/en');
  });

  it('sends one request for two presses in the same tick, and stays locked after a success', async () => {
    let finish!: (value: unknown) => void;
    mocks.signIn.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await mount();
    await fill();

    await act(async () => {
      const form = container.querySelector('form')!;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(mocks.signIn).toHaveBeenCalledTimes(1);

    await act(async () => finish({}));
    await submit();
    expect(mocks.signIn).toHaveBeenCalledTimes(1);
  });

  it('says a refusal in the words for its code, clears the code, and lets the next press through', async () => {
    const refusal = new ApiRequestError(401, { code: 'PLATFORM_LOGIN_INVALID', kind: 'UNAUTHORIZED', message: 'raw server text' } as never);
    expect(refusal.message).not.toBe('');
    mocks.signIn.mockRejectedValueOnce(refusal);
    await mount();
    await fill();

    await submit();

    expect(container.querySelector('[role="alert"]')?.textContent).toContain(refusal.message);
    expect(field('platform-code').value).toBe('');
    expect(field('platform-password').value).toBe('correct horse');
    expect(mocks.replace).not.toHaveBeenCalled();

    mocks.signIn.mockResolvedValueOnce({});
    await type('platform-code', '654321');
    await submit();
    expect(mocks.signIn).toHaveBeenCalledTimes(2);
  });

  it('says its own line for a failure that is not the API’s', async () => {
    mocks.signIn.mockRejectedValueOnce(new Error('boom'));
    await mount();
    await fill();
    await submit();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(en.platform.login.failed);
  });

  it('keeps the page asked for when it is one of this console’s, in this language', async () => {
    mocks.signIn.mockResolvedValue({});
    await mount('/platform/en/tenants?page=2');
    await fill();
    await submit();
    expect(mocks.replace).toHaveBeenCalledWith('/platform/en/tenants?page=2');
  });

  it.each(['https://evil.example/platform/en', '//evil.example', '/acme/ar/dashboard', '/platform/ar/tenants'])(
    'ignores %s as the page to go to',
    async (next) => {
      mocks.signIn.mockResolvedValue({});
      await mount(next);
      await fill();
      await submit();
      expect(mocks.replace).toHaveBeenCalledWith('/platform/en');
    },
  );

  it('skips the form when a session is already held in this tab', async () => {
    setPlatformSession({
      accessToken: 't',
      expiresAt: '2026-12-05T10:10:00.000Z',
      operator: { id: 'op-1', email: 'ops@example.org', displayName: 'Operator' },
    });
    await mount();
    expect(mocks.replace).toHaveBeenCalledWith('/platform/en');
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
});
