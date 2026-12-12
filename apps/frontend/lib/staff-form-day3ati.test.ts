// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { Day3atiRolesAnswer } from '@mechanization/shared-schemas';
import { StaffForm, type StaffFormValues } from '@/components/admin/staff-form';
import type { StaffSummary } from '@/lib/api-client';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  «حساب دعيتي» in the staff form (decision of 2026-12-02), mounted for real: the box and the role picker, the
  suggestion a new administrator starts with, what an edit warns of, and what the save hands the page.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const ready: Day3atiRolesAnswer = {
  status: 'READY',
  roles: [
    {
      key: 'complaints_officer',
      name: { ar: 'مسؤول الشكاوى', en: 'Complaints officer', fr: null },
      description: null,
      permissions: ['complaints.manage', 'complaints.view', 'dashboard.access'],
    },
    {
      key: 'news_editor',
      name: { ar: 'محرر الأخبار', en: 'News editor', fr: null },
      description: { ar: 'يكتب الأخبار وينشرها', en: 'Writes and publishes news', fr: null },
      permissions: ['dashboard.access', 'news.publish', 'news.write'],
    },
  ],
};

const editing = (over: Partial<StaffSummary> = {}): StaffSummary =>
  ({
    id: 's1',
    email: 'rima@example.org',
    fullName: 'Rima Haddad',
    firstName: 'Rima',
    lastName: 'Haddad',
    role: 'COLLECTOR',
    isActive: true,
    createdAt: '2026-11-01T00:00:00Z',
    lastLoginAt: null,
    day3atiRole: 'news_editor',
    day3atiPermissions: ['news.write'],
    day3atiReady: true,
    ...over,
  }) as StaffSummary;

let container: HTMLDivElement;
let root: Root;
let submitted: StaffFormValues[];

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(
  locale: 'ar' | 'en',
  options: { answer?: Day3atiRolesAnswer; failed?: boolean; edit?: StaffSummary | null } = {},
): Promise<void> {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(StaffForm, {
          open: true,
          editing: options.edit ?? null,
          submitting: false,
          error: null,
          onOpenChange: () => undefined,
          onSubmit: (values: StaffFormValues) => submitted.push(values),
          locale,
          day3ati: {
            answer: 'answer' in options ? options.answer : ready,
            loading: false,
            failed: options.failed ?? false,
            retry: () => undefined,
          },
        }),
      }),
    );
  });
  await settle();
}

const text = () => document.body.textContent ?? '';
const box = () => document.body.querySelector('button[role="checkbox"]') as HTMLButtonElement | null;
const button = (name: string) => [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);

async function type(id: string, value: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  submitted = [];
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('a new account', () => {
  // The suggestion for an administrator is `initialDay3atiChoice`'s, pinned in lib/day3ati-roles.test.ts: Radix's
  // select cannot be driven in jsdom to change the staff role here.
  it('opens a new field inspector unticked: nothing is suggested for that role', async () => {
    await mount('ar');
    expect(box()?.getAttribute('aria-checked')).toBe('false');
    expect(text()).toContain(ar.staff.day3ati.switch);
  });

  it('holds the save while the box is ticked with no role, and sends the choice with the rest of the form', async () => {
    await mount('en');
    await type('firstName', 'Karim');
    await type('lastName', 'Saleh');
    await type('email', 'karim@example.org');
    await type('password', 'secret-pass-1');
    await type('confirmPassword', 'secret-pass-1');
    await act(async () => box()?.click());
    // Ticked with no role yet: the save waits for one.
    expect((button('Create Account') as HTMLButtonElement).disabled).toBe(true);
    expect(text()).toContain(en.staff.day3ati.role);

    await act(async () => box()?.click());
    expect((button('Create Account') as HTMLButtonElement).disabled).toBe(false);
    await act(async () => button('Create Account')?.click());
    expect(submitted.at(-1)?.day3ati).toEqual({ on: false, role: '' });
  });

  it('says why no role can be chosen, and leaves the account savable without one', async () => {
    await mount('en', { answer: { status: 'NOT_LINKED', roles: [] } });
    expect(text()).toContain(en.staff.day3ati.notConnected.NOT_LINKED);
    expect(box()?.disabled).toBe(true);

    await mount('en', { answer: undefined, failed: true });
    expect(text()).toContain(en.staff.day3ati.unavailableTitle);
    expect(button(en.staff.day3ati.retry)).toBeDefined();
  });
});

describe('an account being edited', () => {
  it('shows the role it holds, by its name in the page’s language and what it opens', async () => {
    await mount('en', { edit: editing() });
    expect(box()?.getAttribute('aria-checked')).toBe('true');
    expect(text()).toContain(en.staff.day3ati.switchHeld);
    expect(text()).toContain('News editor');
    expect(text()).toContain('Writes and publishes news');
    expect(text()).toContain('Opens in the municipality dashboard: News.');
  });

  it('warns before the Day3ati account is taken away, and hands the removal to the save', async () => {
    await mount('ar', { edit: editing() });
    await act(async () => box()?.click());
    expect(text()).toContain(ar.staff.day3ati.change.remove);
    await act(async () => button('حفظ التعديلات')?.click());
    expect(submitted.at(-1)?.day3ati).toEqual({ on: false, role: 'news_editor' });
  });

  it('keeps a role Day3ati no longer lists, named by its key, and says so', async () => {
    await mount('ar', { edit: editing({ day3atiRole: 'mayor' }) });
    expect(text()).toContain('mayor (لم يعد متاحاً)');
    expect(text()).toContain(ar.staff.day3ati.heldButGoneHint);
  });

  it('never ticks «مشاهد فقط»', async () => {
    await mount('ar', { edit: editing({ role: 'VIEWER', day3atiRole: null }) });
    expect(box()?.disabled).toBe(true);
    expect(text()).toContain(ar.staff.day3ati.viewer);
  });
});
