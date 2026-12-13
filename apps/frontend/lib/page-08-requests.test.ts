// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getCounterForms, getRequestForm, getRequestForms } from '@/lib/request-forms-api';
import {
  canCancelRequest,
  canRejectRequest,
  REQUEST_STATUS,
  STAFF_ROLE,
  type RequestStatus,
} from '@mechanization/shared-schemas';
import { getRequest, getRequestQueue, rejectRequest } from '@/lib/requests-api';
import { REQUEST_HANDLE_ROLES } from '@/lib/staff-roles';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import RequestsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/requests/page';
import RequestFormsPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/requests/forms/page';
import RequestFormPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/requests/forms/[formId]/page';
import NewRequestPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/requests/new/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 4: the net under the requests pages — «طلبات المعاملات» (`requests`), «نماذج
  الإفادات» (`requests/forms`), one form (`requests/forms/[formId]`) and «طلب جديد» (`requests/new`) — written against
  the pages before their reads changed. It mounts each in both languages and reads it whole — every word, then every
  aria-label, placeholder and title, in document order — as the manager and as a viewer, with rows of every status and
  channel, a form list of every state, and the new request's offered forms, none, and a read that failed.
  `lib/__fixtures__/page-08-requests.json` holds what it said:

    UPDATE_PAGE_08_REQUESTS=1 pnpm --filter @mechanization/frontend test -- page-08-requests

  The request's sheet, the counter form, the form's settings and builder and «نموذج جديد» are stood in: their words
  were in messages before this pass, and they have their own tests.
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
  usePathname: () => `/t/${nav.locale}/a/requests`,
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
vi.mock('@/lib/requests-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/requests-api')>()),
  getRequestQueue: vi.fn(),
  getRequest: vi.fn(),
  rejectRequest: vi.fn(),
}));
vi.mock('@/lib/request-forms-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/request-forms-api')>()),
  getRequestForms: vi.fn(),
  getRequestForm: vi.fn(),
  getCounterForms: vi.fn(),
}));
vi.mock('@/components/admin/requests/request-sheet', () => ({ RequestSheet: () => null }));
vi.mock('@/components/admin/requests/counter-request-form', async () => {
  const { createElement: h } = await import('react');
  return {
    CounterRequestForm: ({ forms }: { forms: Array<{ nameAr: string }> }) =>
      h('div', null, `[counter form: ${forms.map((form) => form.nameAr).join('/')}]`),
  };
});
vi.mock('@/components/admin/request-forms/form-settings', async () => {
  const { createElement: h } = await import('react');
  return { FormSettings: ({ form }: { form: { nameAr: string } }) => h('div', null, `[settings of ${form.nameAr}]`) };
});
vi.mock('@/components/admin/request-forms/form-builder', async () => {
  const { createElement: h } = await import('react');
  return { FormBuilder: () => h('div', null, '[builder]') };
});
vi.mock('@/components/admin/request-forms/new-form-dialog', () => ({ NewFormDialog: () => null }));

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-requests.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_REQUESTS);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

const FORM_REF = { id: 'f1', nameAr: 'إفادة سكن', nameEn: 'Residence certificate' };
const row = (patch: Record<string, unknown>) => ({
  id: 'q0',
  requestNumber: 'REQ-2611-0001',
  status: 'IN_REVIEW',
  channel: 'ONLINE',
  requestType: 'OTHER',
  form: FORM_REF,
  citizenId: 'c1',
  citizenName: 'محمد أحمد خليل',
  propertyNumber: '498',
  fee: 50_000,
  billStatus: 'PAID',
  attachmentCount: 2,
  createdAt: '2026-11-20T10:00:00.000Z',
  ...patch,
});
const QUEUE = {
  items: [
    row({ id: 'q1' }),
    row({ id: 'q2', requestNumber: 'REQ-2611-0002', status: 'AWAITING_PAYMENT', channel: 'COUNTER', billStatus: 'UNPAID', propertyNumber: null }),
    row({ id: 'q3', requestNumber: 'REQ-2611-0003', status: 'READY_FOR_PICKUP', form: null, requestType: 'CLEARANCE', fee: null, billStatus: null }),
    row({ id: 'q4', requestNumber: 'REQ-2611-0004', status: 'REJECTED', fee: null, billStatus: null }),
  ],
  total: 4,
};
const listItem = (patch: Record<string, unknown>) => ({
  id: 'f0',
  nameAr: 'إفادة سكن',
  nameEn: 'Residence certificate',
  feeAmount: 50_000,
  enabled: true,
  systemType: null,
  archivedAt: null,
  fieldCount: 4,
  hasDraft: false,
  requestCount: 12,
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...patch,
});
const FORMS = [
  listItem({ id: 'f1' }),
  listItem({ id: 'f2', nameAr: 'براءة ذمة', nameEn: null, systemType: 'CLEARANCE', hasDraft: true, feeAmount: 0 }),
  listItem({ id: 'f3', nameAr: 'إفادة إشغال', enabled: false, requestCount: 0 }),
  listItem({ id: 'f4', nameAr: 'نموذج فارغ', fieldCount: 0 }),
  listItem({ id: 'f5', nameAr: 'إفادة قديمة', archivedAt: '2026-10-01T10:00:00.000Z' }),
];
const FORM = { ...listItem({ id: 'f1' }), draft: null, current: { id: 'v1' } };
const OFFERED = [{ id: 'f1', nameAr: 'إفادة سكن', nameEn: 'Residence certificate' }];

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function render(locale: 'ar' | 'en', page: ReactElement): Promise<QueryClient> {
  nav.locale = locale;
  document.documentElement.lang = locale;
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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, page)),
        ),
      }),
    );
  });
  await settle();
  return client;
}
const params = (locale: string, extra: Record<string, string> = {}) =>
  Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a', ...extra } }) as never;
const PAGES = {
  queue: (locale: string) => createElement(RequestsPage, { params: params(locale) }),
  forms: (locale: string) => createElement(RequestFormsPage, { params: params(locale) }),
  form: (locale: string) => createElement(RequestFormPage, { params: params(locale, { formId: 'f1' }) }),
  new: (locale: string) => createElement(NewRequestPage, { params: params(locale) }),
};

/** Every word on the page, then every aria-label, placeholder and title, in document order. */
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
  vi.mocked(getRequestQueue).mockReset().mockResolvedValue(QUEUE as never);
  vi.mocked(getRequestForms).mockReset().mockResolvedValue(FORMS as never);
  vi.mocked(getRequestForm).mockReset().mockResolvedValue(FORM as never);
  vi.mocked(getCounterForms).mockReset().mockResolvedValue(OFFERED as never);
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

describe('the requests pages, in both languages (the net)', () => {
  for (const locale of LOCALES) {
    for (const [name, page] of Object.entries(PAGES)) {
      it(`${name}, as the manager and as a viewer, in ${locale}`, async () => {
        await render(locale, page(locale));
        check(`${name}-manager-${locale}`);
        remount();
        session.value = VIEWER;
        await render(locale, page(locale));
        check(`${name}-viewer-${locale}`);
      });
    }

    it(`every page whose read failed, in ${locale}`, async () => {
      vi.mocked(getRequestQueue).mockRejectedValue(new Error('boom'));
      vi.mocked(getRequestForms).mockRejectedValue(new Error('boom'));
      vi.mocked(getRequestForm).mockRejectedValue(new Error('boom'));
      vi.mocked(getCounterForms).mockRejectedValue(new Error('boom'));
      for (const [name, page] of Object.entries(PAGES)) {
        await render(locale, page(locale));
        check(`${name}-failed-${locale}`);
        remount();
      }
    });

    it(`a new request with no form offered, in ${locale}`, async () => {
      vi.mocked(getCounterForms).mockResolvedValue([] as never);
      await render(locale, PAGES.new(locale));
      check(`new-none-${locale}`);
    });
  }
});

/*
  The page contract (PAGE-08 part 4). Each case fails on the pages before it: a failed re-read replaced the queue's and
  the form list's rows, said nothing over a form, and replaced the counter form — whatever the clerk had typed in it —
  with an error; and the queue's primary action came second.
*/
describe('the requests pages (the contract)', () => {
  const refreshFails = async (page: ReactElement, key: readonly unknown[], fail: () => void): Promise<string> => {
    const client = await render('en', page);
    fail();
    await act(async () => client.invalidateQueries({ queryKey: key }));
    await settle();
    return document.body.textContent ?? '';
  };

  it('keeps the queue on screen when a re-read fails, and says so', async () => {
    const text = await refreshFails(PAGES.queue('en'), ['requests', 't'], () =>
      vi.mocked(getRequestQueue).mockRejectedValue(new Error('boom')),
    );
    expect(text).toContain('REQ-2611-0001');
    expect(text).toContain(en.common.refreshFailed);
  });

  it('keeps the form list on screen when a re-read fails, and says so', async () => {
    const text = await refreshFails(PAGES.forms('en'), ['request-forms', 't'], () =>
      vi.mocked(getRequestForms).mockRejectedValue(new Error('boom')),
    );
    expect(text).toContain('براءة ذمة');
    expect(text).toContain(en.common.refreshFailed);
  });

  it('says over a form that its re-read failed', async () => {
    const text = await refreshFails(PAGES.form('en'), ['request-forms', 't', 'form', 'f1'], () =>
      vi.mocked(getRequestForm).mockRejectedValue(new Error('boom')),
    );
    expect(text).toContain('[settings of إفادة سكن]');
    expect(text).toContain(en.common.refreshFailed);
  });

  it('keeps the counter form when its forms are read again and that fails', async () => {
    const text = await refreshFails(PAGES.new('en'), ['requests', 't', 'counter-forms'], () =>
      vi.mocked(getCounterForms).mockRejectedValue(new Error('boom')),
    );
    expect(text).toContain('[counter form: إفادة سكن]');
    expect(text).toContain(en.common.refreshFailed);
  });

  it("puts the queue's primary action first", async () => {
    await render('en', PAGES.queue('en'));
    const links = [...document.body.querySelectorAll('a')].map((node) => node.textContent?.trim());
    expect(links.indexOf(en.requests.queue.new)).toBeLessThan(links.indexOf(en.requests.queue.forms));
  });
});

/*
  DR-03 (D3-711): the panel offers «رفض الطلب» and «إلغاء الطلب» exactly where the server takes them. The queue's cases
  above stand the panel in; these load the real one.
*/
describe("the request panel's reject and cancel buttons", () => {
  const view = (status: RequestStatus, billed: boolean) => ({
    id: 'q1',
    requestNumber: 'REQ-2611-0001',
    status,
    channel: 'COUNTER',
    requestType: 'OTHER',
    form: FORM_REF,
    citizen: { id: 'c1', name: 'محمد أحمد خليل', referenceNumber: null, identityDocNumber: null },
    applicantCapacity: null,
    purpose: null,
    answers: [],
    attachments: [],
    missingPapers: [],
    property: null,
    fee: billed ? 50_000 : 0,
    bill: billed ? { citizenPaymentId: 'p1', invoiceNumber: 'INV-2611-0001', paymentStatus: 'UNPAID', paidAmount: 0 } : null,
    requiresNoDues: false,
    statement: null,
    clearance: null,
    rejectionReason: null,
    createdAt: '2026-11-20T10:00:00.000Z',
    createdByName: null,
    paidAt: null,
    readyAt: null,
    completedAt: null,
    rejectedAt: null,
    cancelledAt: null,
  });
  const open = async (status: RequestStatus, billed: boolean, role: string): Promise<void> => {
    const { RequestSheet } = await vi.importActual<typeof import('@/components/admin/requests/request-sheet')>(
      '@/components/admin/requests/request-sheet',
    );
    vi.mocked(getRequest).mockReset().mockResolvedValue(view(status, billed) as never);
    await render(
      'en',
      createElement(RequestSheet, {
        open: true,
        onClose: () => {},
        tenant: 't',
        base: '/t/en/a',
        token: 'tok',
        locale: 'en',
        role,
        requestId: 'q1',
      }),
    );
  };
  const button = (label: string): HTMLButtonElement | undefined =>
    // The last of its name: a dialog opens after the panel, and both say «Reject».
    [...document.body.querySelectorAll('button')].filter((node) => node.textContent?.trim() === label).at(-1);
  const press = async (label: string): Promise<void> => {
    await act(async () => button(label)?.click());
    await settle();
  };

  it('offers each where the shared rule allows it, in every status, billed or not', async () => {
    for (const status of REQUEST_STATUS) {
      for (const billed of [false, true]) {
        await open(status, billed, 'ADMINISTRATIVE_OFFICER');
        expect(
          { reject: Boolean(button(en.requests.sheet.reject)), cancel: Boolean(button(en.requests.sheet.cancel)) },
          `${status}, ${billed ? 'billed' : 'unbilled'}`,
        ).toEqual({ reject: canRejectRequest(status, billed), cancel: canCancelRequest(status, billed) });
        remount();
      }
    }
  });

  it('offers neither to a role that does not handle requests', async () => {
    for (const role of STAFF_ROLE.filter((value) => !REQUEST_HANDLE_ROLES.includes(value))) {
      await open('IN_REVIEW', false, role);
      expect(document.body.textContent, role).toContain('REQ-2611-0001');
      expect(button(en.requests.sheet.reject), role).toBeUndefined();
      expect(button(en.requests.sheet.cancel), role).toBeUndefined();
      remount();
    }
  });

  it("keeps a refusal in the dialog and reads the request again", async () => {
    vi.mocked(rejectRequest).mockReset().mockRejectedValue(new Error('the request moved'));
    await open('AWAITING_PAYMENT', false, 'SUPER_ADMIN');
    await press(en.requests.sheet.reject);
    const reason = document.body.querySelector('textarea') as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(reason, 'the copy is unreadable');
      reason.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const reads = vi.mocked(getRequest).mock.calls.length;
    await press(en.requests.dialogs.reject.confirm);
    expect(document.body.textContent).toContain('the request moved');
    expect(vi.mocked(getRequest).mock.calls.length).toBeGreaterThan(reads);
  });
});
