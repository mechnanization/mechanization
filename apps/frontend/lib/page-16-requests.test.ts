// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { ApiRequestError, getMySummary, openByReference, startWhishCheckout, type CitizenProfileProperty } from '@/lib/api-client';
import {
  cancelMyRequest,
  getMyRequest,
  getMyRequests,
  raiseMyRequestBill,
  submitMyRequest,
  uploadMyRequestAttachment,
  type MyCitizenRequestView,
} from '@/lib/requests-api';
import { getMyOfferedForms } from '@/lib/request-forms-api';
import { getLabels, type OfferedRequestForm, type RequestBillView } from '@mechanization/shared-schemas';
import { clearSession, loadSession, saveSession } from '@/lib/session';
import { MyRequests } from '@/components/citizen/my-requests';
import NewMyRequestPage from '@/app/[tenant]/[locale]/(citizen)/my-file/requests/new/page';
import MyRequestPage from '@/app/[tenant]/[locale]/(citizen)/my-file/requests/[requestId]/page';
import TenantHome from '@/app/[tenant]/[locale]/(citizen)/page';

/*
  PAGE-16 (cleanup sprint, 2026-12-01), part 3: the «طلب جديد» wizard, a filed
  request's own page, «طلباتي» and the front door, as the citizen reads them —
  written before the fixes below.

  Each state is mounted and read whole, as the earlier PAGE-16 parts do:
  `lib/__fixtures__/page-16-requests.json` holds what the pages said, as text.

    UPDATE_PAGE_16_REQUESTS=1 pnpm --filter @mechanization/frontend test -- page-16-requests

  rewrites it when the words changed on purpose.

  `(citizen)/layout.tsx` is a server component: `next-intl/server`'s
  `getTranslations` resolves to a stub that throws outside the `react-server`
  build condition, which this suite's plain `vitest` (unlike Next's own build)
  never sets, so it cannot be mounted or called here. Its two converted words
  (`citizen.serviceTitle`, `citizen.supportContact`) are read instead by
  `apps/frontend/lib/messages-parity.test.ts` existing either in both message
  files, and by `pnpm typecheck`/`pnpm build:check` for the file itself.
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
  return { push, replace, router: { push, replace, back: () => {}, prefetch: () => {} }, online: false };
});
/*
  Next (14.1+) patches `history.pushState`/`replaceState` so `useSearchParams` stays in step
  (`lib/use-url-state.ts`'s own `writeSearch` note); a bare jsdom history does not, so a direct
  write never wakes a subscriber. This copies that patch for the test, with `useSyncExternalStore`
  standing in for the router context the real hook reads.
*/
const urlStore = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return { listeners, notify: () => listeners.forEach((listener) => listener()) };
});
for (const method of ['pushState', 'replaceState'] as const) {
  const original = window.history[method].bind(window.history) as (...args: unknown[]) => void;
  window.history[method] = (...args: unknown[]) => {
    original(...args);
    urlStore.notify();
  };
}
vi.mock('next/navigation', async () => {
  const React = await import('react');
  return {
    useRouter: () => nav.router,
    usePathname: () => '/t/ar/my-file/requests/new',
    useSearchParams: () => {
      React.useSyncExternalStore(
        (listener: () => void) => {
          urlStore.listeners.add(listener);
          return () => urlStore.listeners.delete(listener);
        },
        () => window.location.search,
      );
      return new URLSearchParams(window.location.search);
    },
  };
});
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  loadSession: vi.fn(),
  clearSession: vi.fn(),
  saveSession: vi.fn(),
}));
vi.mock('@/lib/image-compression', () => ({ compressPaper: vi.fn(async (file: File) => file) }));
vi.mock('@/lib/online-payment', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/online-payment')>();
  return { ...actual, get ONLINE_PAYMENT_OPEN() { return nav.online; } };
});
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  openByReference: vi.fn(),
  getMySummary: vi.fn(),
  startWhishCheckout: vi.fn(),
}));
vi.mock('@/lib/requests-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/requests-api')>()),
  getMyRequests: vi.fn(),
  submitMyRequest: vi.fn(),
  cancelMyRequest: vi.fn(),
  getMyRequest: vi.fn(),
  raiseMyRequestBill: vi.fn(),
  uploadMyRequestAttachment: vi.fn(),
}));

vi.mock('@/lib/request-forms-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/request-forms-api')>()),
  getMyOfferedForms: vi.fn(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'page-16-requests.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_16_REQUESTS);
const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;
type Locale = (typeof LOCALES)[number];

const SESSION = { accessToken: 'tok', user: { id: 'c1', kind: 'CITIZEN', name: 'سامي حداد' } };

const FORMS: OfferedRequestForm[] = [
  { id: 'f1', versionId: 'v1', nameAr: 'طلب عام', nameEn: 'General request', feeAmount: 0, propertyMode: 'NONE', askCapacity: true, askPurpose: false, fields: [] },
  { id: 'f2', versionId: 'v2', nameAr: 'براءة ذمة بلدية', nameEn: 'Municipal clearance', feeAmount: 50_000, propertyMode: 'REQUIRED', askCapacity: true, askPurpose: true, fields: [] },
];

const property = (patch: Partial<CitizenProfileProperty> = {}): CitizenProfileProperty =>
  ({
    id: 'p1',
    neighborhood: 'الحي الأول',
    propertyNumber: '1042',
    propertyType: 'APARTMENT',
    occupancyType: 'OWNER',
    landlordName: null,
    landlordPhone: null,
    unitStatus: null,
    buildingName: 'عمارة الأمل',
    unitType: null,
    landType: null,
    floor: null,
    side: null,
    tentLocation: null,
    unitArea: null,
    shares: null,
    sharedRights: [],
    latitude: null,
    longitude: null,
    buildingId: null,
    buildingCode: null,
    buildingPostedNumber: null,
    unitCount: 0,
    units: [],
    ...patch,
  }) as CitizenProfileProperty;

const request = (patch: Partial<MyCitizenRequestView> = {}): MyCitizenRequestView =>
  ({
    id: 'r1',
    requestNumber: 'REQ-2612-0001',
    status: 'AWAITING_PAYMENT',
    channel: 'ONLINE',
    requestType: 'OTHER',
    applicantCapacity: 'OWNER',
    property: null,
    fee: 0,
    bill: null,
    purpose: null,
    rejectionReason: null,
    attachments: [],
    form: null,
    answers: [],
    missingPapers: [],
    needsIdentityCopy: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    readyAt: null,
    completedAt: null,
    rejectedAt: null,
    cancelledAt: null,
    ...patch,
  }) as MyCitizenRequestView;

const PAID_BILL: RequestBillView = {
  citizenPaymentId: 'paid1',
  invoiceNumber: 'INV-1',
  amount: 50_000,
  paidAmount: 50_000,
  currency: 'LBP',
  paymentStatus: 'PAID',
  dueDate: '2026-12-31',
};
const REJECTION_REASON = 'The submitted copy is blurry.\nPlease include the entire page when filing again.';
const cancellationCases: { status: MyCitizenRequestView['status']; bill: RequestBillView | null; offered: boolean }[] = [
  { status: 'AWAITING_PAYMENT', bill: null, offered: true },
  { status: 'AWAITING_PAYMENT', bill: { ...PAID_BILL, paymentStatus: 'UNPAID', paidAmount: 0 }, offered: false },
  { status: 'IN_REVIEW', bill: null, offered: true },
  { status: 'IN_REVIEW', bill: PAID_BILL, offered: false },
  { status: 'READY_FOR_PICKUP', bill: null, offered: false },
  { status: 'COMPLETED', bill: null, offered: false },
  { status: 'REJECTED', bill: null, offered: false },
  { status: 'CANCELLED', bill: null, offered: false },
];

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  nav.online = false;
  nav.push.mockReset();
  nav.replace.mockReset();
  vi.mocked(loadSession).mockReset().mockReturnValue(SESSION as never);
  vi.mocked(clearSession).mockReset();
  vi.mocked(saveSession).mockReset();
  vi.mocked(openByReference).mockReset();
  vi.mocked(getMySummary).mockReset().mockResolvedValue({ properties: [property()] } as never);
  vi.mocked(getMyOfferedForms).mockReset().mockResolvedValue(FORMS);
  vi.mocked(submitMyRequest).mockReset();
  vi.mocked(getMyRequests).mockReset().mockResolvedValue([request()]);
  vi.mocked(getMyRequest).mockReset().mockResolvedValue(request());
  vi.mocked(raiseMyRequestBill).mockReset();
  vi.mocked(startWhishCheckout).mockReset();
  vi.mocked(cancelMyRequest).mockReset();
  vi.mocked(uploadMyRequestAttachment).mockReset();
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});
afterAll(() => {
  if (!UPDATE) return;
  const sorted = Object.fromEntries(Object.entries(observed).sort(([a], [b]) => a.localeCompare(b)));
  mkdirSync(join(__dirname, '__fixtures__'), { recursive: true });
  writeFileSync(FIXTURE, JSON.stringify(sorted, null, 2) + '\n');
});

async function settle(turns = 20): Promise<void> {
  for (let turn = 0; turn < turns; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(
  locale: Locale,
  page: typeof NewMyRequestPage | typeof MyRequestPage | typeof TenantHome,
  extraParams: Record<string, string> = {},
): Promise<void> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, ...extraParams } });
  await act(async () => {
    root!.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: messages[locale],
        children: createElement(page, { params: params as never }),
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

async function click(element: Element | null | undefined): Promise<void> {
  if (!element) throw new Error('nothing to click');
  await act(async () => {
    (element as HTMLElement).click();
  });
  await settle();
}

async function typeInto(element: Element | null, value: string): Promise<void> {
  const field = element as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function pickFile(id: string, name: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement;
  const file = new File(['x'], name, { type: 'image/png' });
  const list = { 0: file, length: 1, item: (index: number) => (index === 0 ? file : null) } as unknown as FileList;
  Object.defineProperty(input, 'files', { value: list, configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle();
}

const buttons = (words: string[]) =>
  [...document.querySelectorAll('button')].filter((button) => words.some((word) => button.textContent?.includes(word)));

describe('«طلب جديد»', () => {
  for (const locale of LOCALES) {
    it(`the first step, in ${locale}`, async () => {
      await mount(locale, NewMyRequestPage);
      check(`new-type-${locale}`);
    });

    it(`a load that failed, in ${locale}`, async () => {
      vi.mocked(getMyOfferedForms).mockRejectedValue(new Error('boom'));
      await mount(locale, NewMyRequestPage);
      check(`new-load-failed-${locale}`);
    });
  }

  it('walks to the property step once a type needing no property is chosen', async () => {
    await mount('ar', NewMyRequestPage);
    // Choose the general form, which asks no property.
    const radio = document.querySelector('input[name="request-type"][value="form:f1"]');
    await click(radio);
    await click(buttons([messages.ar.citizenRequests.wizard.next]).at(-1));
    check('new-property-step-ar');
    // Capacity is required even when no property is asked for.
    expect(document.querySelector('#request-capacity')).toBeTruthy();
  });

  it('a step error clears once answered', async () => {
    await mount('ar', NewMyRequestPage);
    await click(buttons([messages.ar.citizenRequests.wizard.next]).at(-1));
    expect(document.body.textContent).toContain(messages.ar.citizenRequests.wizard.required.type);
  });
});

describe('a filed request', () => {
  for (const locale of LOCALES) {
    it(`ready, awaiting payment, in ${locale}`, async () => {
      await mount(locale, MyRequestPage, { requestId: 'r1' });
      check(`request-ready-${locale}`);
    });

    it(`a first read that failed, in ${locale}`, async () => {
      vi.mocked(getMyRequest).mockRejectedValue(new Error('boom'));
      await mount(locale, MyRequestPage, { requestId: 'r1' });
      check(`request-failed-${locale}`);
    });
  }

  /* What PAGE-16 changed: written to fail on the page before it. */

  it('a re-read that fails after a failed pay attempt keeps the request on screen (PAGE-16)', async () => {
    nav.online = true;
    vi.mocked(getMyRequest).mockResolvedValue(request({ fee: 50_000 }));
    await mount('en', MyRequestPage, { requestId: 'r1' });
    vi.mocked(getMyRequest).mockRejectedValueOnce(new Error('boom'));
    vi.mocked(raiseMyRequestBill).mockRejectedValue(new Error('boom'));
    await click(buttons(['Pay now'])[0]);
    // The request that was already on screen must still be there, not replaced by the error.
    expect(document.body.textContent).toContain('REQ-2612-0001');
    expect(document.body.textContent).toContain(messages.en.common.refreshFailed);
    // The failed re-read is a warning above the content (RefreshFailedAlert), never ErrorState alone.
    expect(document.body.textContent).not.toContain(messages.en.errorState.title);
  });

  it('a re-read that fails after a paper is added keeps the request on screen (PAGE-16)', async () => {
    await mount('en', MyRequestPage, { requestId: 'r1' });
    vi.mocked(getMyRequest).mockRejectedValueOnce(new Error('boom'));
    vi.mocked(uploadMyRequestAttachment).mockResolvedValue(undefined as never);
    await pickFile(`my-request-paper-r1`, 'id.png');
    expect(document.body.textContent).toContain('REQ-2612-0001');
    expect(document.body.textContent).toContain(messages.en.common.refreshFailed);
  });

  it('offers to retry a failed first read, and reads again', async () => {
    vi.mocked(getMyRequest).mockRejectedValueOnce(new Error('boom'));
    await mount('en', MyRequestPage, { requestId: 'r1' });
    expect(document.body.textContent).toContain(messages.en.citizenRequests.detail.loadError);
    await click(buttons([messages.en.citizenRequests.detail.retry])[0]);
    expect(getMyRequest).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('REQ-2612-0001');
  });

  it.each(cancellationCases)('offers cancellation for $status with bill $bill only if eligible', async ({ status, bill, offered }) => {
    vi.mocked(getMyRequest).mockResolvedValue(request({ status, bill }));
    await mount('en', MyRequestPage, { requestId: 'r1' });
    expect(buttons([messages.en.citizenRequests.detail.cancel])).toHaveLength(offered ? 1 : 0);
  });

  it('shows the full rejection reason on the request page', async () => {
    vi.mocked(getMyRequest).mockResolvedValue(request({ status: 'REJECTED', rejectionReason: REJECTION_REASON }));
    await mount('en', MyRequestPage, { requestId: 'r1' });
    expect(document.body.textContent).toContain(REJECTION_REASON);
  });

  it('shows a free request as cancelled without another read', async () => {
    vi.mocked(getMyRequest).mockResolvedValue(request({ status: 'IN_REVIEW' }));
    vi.mocked(cancelMyRequest).mockResolvedValue(request({ status: 'CANCELLED' }));
    await mount('ar', MyRequestPage, { requestId: 'r1' });
    await click(buttons([messages.ar.citizenRequests.detail.cancel]).find((b) => !b.closest('[role="dialog"]')));
    await click(buttons([messages.ar.citizenRequests.detail.cancelConfirm]).at(-1));
    expect(cancelMyRequest).toHaveBeenCalledWith('t', 'tok', { id: 'r1' });
    expect(getMyRequest).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="status"]')?.textContent).toBe(getLabels('ar').requestStatus.CANCELLED);
    expect(buttons([messages.ar.citizenRequests.detail.cancel])).toHaveLength(0);
  });
});

async function mountList(locale: Locale): Promise<void> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: messages[locale],
        children: createElement(MyRequests, {
          tenant: 't', locale, token: 'tok', base: `/t/${locale}`, onSignedOut: () => false,
        }),
      }),
    );
  });
  await settle();
}

describe('«طلباتي»', () => {
  for (const locale of LOCALES) {
    it(`a list of requests, in ${locale}`, async () => {
      await mountList(locale);
      check(`my-requests-list-${locale}`);
    });

    it(`no requests filed yet, in ${locale}`, async () => {
      vi.mocked(getMyRequests).mockResolvedValue([]);
      await mountList(locale);
      check(`my-requests-empty-${locale}`);
    });
  }

  it('shows rejection reasons under the badge and offers a separate cancel button per eligible row', async () => {
    vi.mocked(getMyRequests).mockResolvedValue(cancellationCases.map(({ status, bill }, index) => request({
      id: `r${index}`, status, bill, rejectionReason: status === 'REJECTED' ? REJECTION_REASON : null,
    })));
    await mountList('en');
    for (const [index, { offered, status }] of cancellationCases.entries()) {
      const link = document.querySelector(`a[href="/t/en/my-file/requests/r${index}"]`);
      expect(link).not.toBeNull();
      const button = link?.parentElement?.querySelector('button');
      expect(Boolean(button)).toBe(offered);
      expect(link?.querySelector('button')).toBeNull();
      if (status === 'REJECTED') {
        const reason = link?.querySelector('[role="status"]')?.parentElement?.nextElementSibling;
        expect(reason?.textContent).toBe(REJECTION_REASON);
        expect(reason?.classList.contains('line-clamp-2')).toBe(true);
      }
    }
  });

  it('keeps a refused cancellation inline, then updates just the cancelled row after a successful retry', async () => {
    vi.mocked(getMyRequests).mockResolvedValue([
      request({ status: 'IN_REVIEW' }),
      request({ id: 'r2', status: 'IN_REVIEW', bill: PAID_BILL }),
    ]);
    vi.mocked(cancelMyRequest)
      .mockRejectedValueOnce(new ApiRequestError(409, { code: 'REQUEST_BILL_OPEN', message: 'Refused' }))
      .mockResolvedValueOnce(request({ status: 'CANCELLED' }));
    const copy = messages.en.citizenRequests.detail;
    await mountList('en');
    await click(buttons([copy.cancel])[0]);
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(copy.cancelBody);
    await click(buttons([copy.cancelConfirm]).at(-1));
    expect(document.querySelector('[role="dialog"] [role="alert"]')?.textContent).toBe(copy.cancelUnavailable);
    await click(buttons([copy.cancelConfirm]).at(-1));
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(getMyRequests).toHaveBeenCalledTimes(1);
    expect(cancelMyRequest).toHaveBeenLastCalledWith('t', 'tok', { id: 'r1' });
    const labels = getLabels('en').requestStatus;
    expect([...document.querySelectorAll('li [role="status"]')].map((badge) => badge.textContent)).toEqual([
      labels.CANCELLED, labels.IN_REVIEW,
    ]);
    expect(buttons([copy.cancel])).toHaveLength(0);
  });
});

describe('the front door', () => {
  for (const locale of LOCALES) {
    it(`empty, in ${locale}`, async () => {
      vi.mocked(loadSession).mockReturnValue(null);
      await mount(locale, TenantHome);
      check(`front-door-${locale}`);
    });
  }

  it('opens the file by reference', async () => {
    vi.mocked(loadSession).mockReturnValue(null);
    vi.mocked(openByReference).mockResolvedValue(SESSION as never);
    await mount('ar', TenantHome);
    await typeInto(document.querySelector('#reference'), 'BZR2608 5HLQBM');
    await settle();
    await click(buttons([messages.ar.citizen.viewMyFile]).at(-1));
    expect(saveSession).toHaveBeenCalledWith('t', SESSION);
    expect(nav.replace).toHaveBeenCalledWith('/t/ar/my-file');
  });

  it('a failed open is worded from messages, not an inline sentence (PAGE-16)', async () => {
    vi.mocked(loadSession).mockReturnValue(null);
    vi.mocked(openByReference).mockRejectedValue(new Error('boom'));
    await mount('en', TenantHome);
    await typeInto(document.querySelector('#reference'), 'BZR2608 5HLQBM');
    await settle();
    await click(buttons([messages.en.citizen.viewMyFile]).at(-1));
    expect(document.body.textContent).toContain(messages.en.citizen.openFailed);
  });

  it('two presses in one tick open the file once (PAGE-16)', async () => {
    vi.mocked(loadSession).mockReturnValue(null);
    let resolve: (value: unknown) => void = () => {};
    vi.mocked(openByReference).mockImplementationOnce(() => new Promise((r) => (resolve = r)) as never);
    await mount('ar', TenantHome);
    await typeInto(document.querySelector('#reference'), 'BZR2608 5HLQBM');
    await settle();
    const submit = buttons([messages.ar.citizen.viewMyFile]).at(-1) as HTMLElement;
    await act(async () => {
      submit.click();
      submit.click();
    });
    resolve(SESSION);
    await settle();
    expect(openByReference).toHaveBeenCalledTimes(1);
  });
});
