// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import {
  ApiRequestError,
  declarePayment,
  getCitizenPortalSettings,
  getMyPayments,
  loginByReference,
  startWhishCheckout,
  type CitizenPaymentItem,
} from '@/lib/api-client';
import { clearSession, loadSession, saveSession } from '@/lib/session';
import { signOutCitizen } from '@/lib/citizen-sign-out';
import CitizenPayments from '@/app/[tenant]/[locale]/(citizen)/payments/page';
import PaymentsLogin from '@/app/[tenant]/[locale]/(citizen)/payments/login/page';

/*
  PAGE-16 (cleanup sprint, 2026-12-01), part 1: «مدفوعاتي», its sign-in by رقم مرجعي and phone, and the pay dialog, as
  the citizen reads them — written before their words moved into messages.

  Each state is mounted in both languages and read whole: every word on the page, then every placeholder and
  aria-label, in document order. `lib/__fixtures__/page-16-payments.json` holds what the pages said, as text, so a
  difference reads as one:

    UPDATE_PAGE_16_PAYMENTS=1 pnpm --filter @mechanization/frontend test -- page-16-payments

  rewrites it when the words changed on purpose. The test runner's React is 18.3, which has no `use`; the test stands
  one in that reads already-resolved params. The portal mounts no query cache, toasts or tooltips, and neither does this.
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
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/payments',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/online-payment', () => ({
  get ONLINE_PAYMENT_OPEN() {
    return nav.online;
  },
}));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  loadSession: vi.fn(),
  clearSession: vi.fn(),
  saveSession: vi.fn(),
}));
vi.mock('@/lib/citizen-sign-out', () => ({ signOutCitizen: vi.fn(async () => undefined) }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getMyPayments: vi.fn(),
  getCitizenPortalSettings: vi.fn(),
  declarePayment: vi.fn(),
  startWhishCheckout: vi.fn(),
  loginByReference: vi.fn(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'page-16-payments.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_16_PAYMENTS);
const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;
type Locale = (typeof LOCALES)[number];

/** One object for the whole test: a page whose effect depends on what this returns must not see a new one each render. */
const SESSION = { accessToken: 'tok', user: { id: 'c1', kind: 'CITIZEN', name: 'سامي حداد' } };

const bill = (patch: Partial<CitizenPaymentItem>): CitizenPaymentItem => ({
  id: `b-${Math.random().toString(36).slice(2)}`,
  invoiceNumber: null,
  title: 'رسم القيمة التأجيرية',
  amount: 300_000,
  paidAmount: 0,
  remaining: 300_000,
  currency: 'LBP',
  dueDate: '2026-12-31',
  paymentStatus: 'UNPAID',
  paymentMethod: null,
  whishTransactionRef: null,
  paidAt: null,
  reviewNote: null,
  frequency: 'ANNUALLY',
  ...patch,
});
const arrears = (patch: Record<string, unknown>) => ({
  year: 2019,
  feeType: 'RENTAL_VALUE',
  feeTypeNote: null,
  component: 'PRINCIPAL',
  propertyNumber: '1042',
  unitCode: null,
  oldReference: null,
  ...patch,
});
const BILLS: CitizenPaymentItem[] = [
  bill({ id: 'part', title: 'رسم الأرصفة', amount: 300_000, paidAmount: 100_000, remaining: 200_000, invoiceNumber: 'INV-2611-0001' }),
  bill({ id: 'overdue', title: 'رسم النفايات', amount: 50_000, remaining: 50_000, paymentStatus: 'OVERDUE', dueDate: '2026-10-01', frequency: 'MONTHLY' }),
  bill({ id: 'refused', title: 'رسم الإنارة', reviewNote: 'رقم العملية غير موجود في حساب البلدية.' }),
  bill({ id: 'review', title: 'رسم المجارير', paymentStatus: 'PENDING_REVIEW', frequency: null }),
  bill({ id: 'paid', title: 'رسم ترخيص', amount: 80_000, paidAmount: 80_000, remaining: 0, paymentStatus: 'PAID' }),
  bill({ id: 'cancelled', title: 'رسم ملغى', paymentStatus: 'CANCELLED' }),
  bill({ id: 'written', title: 'رسم مشطوب', paymentStatus: 'WRITTEN_OFF' }),
  bill({ id: 'shared', title: 'رسم الوحدة', sharedUnit: { unitCode: 'B-1042-1-01', buildingCode: 'B-1042-01', debtorCount: 3 } as never }),
  bill({ id: 'arr', title: 'متأخرات', invoiceNumber: 'ARR-2611-0001', arrears: arrears({}) as never }),
  bill({ id: 'lump', title: 'رصيد', invoiceNumber: 'ARR-2611-0002', arrears: arrears({ feeType: 'LUMP_SUM', year: 2023 }) as never }),
];
const SETTINGS = { whishMoneyNumber: '76123456', cashOfficeHours: 'من 8 حتى 2', cashOfficeAddress: 'الطابق الأرضي، مكتب الجباية' };

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  nav.online = false;
  nav.push.mockReset();
  nav.replace.mockReset();
  vi.mocked(loadSession).mockReset().mockReturnValue(SESSION as never);
  vi.mocked(clearSession).mockReset();
  vi.mocked(saveSession).mockReset();
  vi.mocked(signOutCitizen).mockClear();
  vi.mocked(getMyPayments).mockReset().mockResolvedValue({ items: BILLS } as never);
  vi.mocked(getCitizenPortalSettings).mockReset().mockResolvedValue(SETTINGS as never);
  vi.mocked(declarePayment).mockReset();
  vi.mocked(startWhishCheckout).mockReset();
  vi.mocked(loginByReference).mockReset();
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = '';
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

async function mount(locale: Locale, page: typeof CitizenPayments | typeof PaymentsLogin): Promise<void> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale } });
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

/** Every word the citizen reads, then every placeholder and aria-label, in document order. */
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

const buttons = (words: string[]) =>
  [...document.querySelectorAll('button')].filter((button) => words.some((word) => button.textContent?.includes(word)));
const howToPay = () => buttons(['How to pay', 'طريقة الدفع'])[0];

describe('«مدفوعاتي»', () => {
  for (const locale of LOCALES) {
    it(`every kind of bill, online payment paused, in ${locale}`, async () => {
      await mount(locale, CitizenPayments);
      check(`payments-list-${locale}`);
    });

    it(`every kind of bill, online payment open, in ${locale}`, async () => {
      nav.online = true;
      await mount(locale, CitizenPayments);
      check(`payments-list-online-${locale}`);
    });

    it(`no bills, in ${locale}`, async () => {
      vi.mocked(getMyPayments).mockResolvedValue({ items: [] } as never);
      await mount(locale, CitizenPayments);
      check(`payments-empty-${locale}`);
    });

    it(`a first read that failed, in ${locale}`, async () => {
      vi.mocked(getMyPayments).mockRejectedValue(new Error('boom'));
      await mount(locale, CitizenPayments);
      check(`payments-failed-${locale}`);
    });

    it(`the pay dialog with Whish Money set up, in ${locale}`, async () => {
      await mount(locale, CitizenPayments);
      await click(howToPay());
      check(`payments-dialog-whish-${locale}`);
      await click(buttons(['Cash at Municipality', 'نقداً في البلدية'])[0]);
      check(`payments-dialog-cash-${locale}`);
    });

    it(`the pay dialog with no Whish Money number, in ${locale}`, async () => {
      vi.mocked(getCitizenPortalSettings).mockResolvedValue({ whishMoneyNumber: null, cashOfficeHours: null, cashOfficeAddress: null } as never);
      await mount(locale, CitizenPayments);
      await click(howToPay());
      check(`payments-dialog-cash-only-${locale}`);
    });

    it(`a transfer reported, then the list read again, in ${locale}`, async () => {
      vi.mocked(declarePayment).mockResolvedValue({} as never);
      await mount(locale, CitizenPayments);
      await click(howToPay());
      await typeInto(document.querySelector('#whish-ref'), 'TX123456');
      await settle();
      await click(buttons(['Declare Payment', 'أبلغ عن الدفع']).at(-1));
      expect(declarePayment).toHaveBeenCalledWith('t', 'tok', 'part', { method: 'WHISH_MONEY', whishTransactionRef: 'TX123456' });
      expect(getMyPayments).toHaveBeenCalledTimes(2);
      check(`payments-declared-${locale}`);
    });

    it(`a report the server refused, in ${locale}`, async () => {
      vi.mocked(declarePayment).mockRejectedValue(new Error('boom'));
      await mount(locale, CitizenPayments);
      await click(howToPay());
      await typeInto(document.querySelector('#whish-ref'), 'TX123456');
      await settle();
      await click(buttons(['Declare Payment', 'أبلغ عن الدفع']).at(-1));
      check(`payments-declare-failed-${locale}`);
    });

    it(`a report that went through and a re-read that failed, in ${locale}`, async () => {
      vi.mocked(declarePayment).mockResolvedValue({} as never);
      await mount(locale, CitizenPayments);
      vi.mocked(getMyPayments).mockRejectedValue(new Error('boom'));
      await click(howToPay());
      await typeInto(document.querySelector('#whish-ref'), 'TX123456');
      await settle();
      await click(buttons(['Declare Payment', 'أبلغ عن الدفع']).at(-1));
      check(`payments-reread-failed-${locale}`);
    });

    it(`a Whish checkout that could not start, in ${locale}`, async () => {
      nav.online = true;
      vi.mocked(startWhishCheckout).mockRejectedValue(new Error('boom'));
      await mount(locale, CitizenPayments);
      await click(buttons(['Pay with Whish', 'ادفع عبر Whish'])[0]);
      check(`payments-whish-failed-${locale}`);
    });
  }

  it('sends a visitor with no citizen session to the payments sign-in, and a 401 there too', async () => {
    vi.mocked(loadSession).mockReturnValue(null);
    await mount('ar', CitizenPayments);
    expect(nav.replace).toHaveBeenCalledWith('/t/ar/payments/login');
    expect(getMyPayments).not.toHaveBeenCalled();
    await act(async () => root!.unmount());
    root = null;

    vi.mocked(loadSession).mockReturnValue(SESSION as never);
    nav.replace.mockReset();
    vi.mocked(getMyPayments).mockRejectedValue(new ApiRequestError(401, { code: 'UNAUTHORIZED', message: 'x' } as never));
    await mount('en', CitizenPayments);
    expect(clearSession).toHaveBeenCalledWith('t');
    expect(nav.replace).toHaveBeenCalledWith('/t/en/payments/login');
  });

  it('signs out on the server, then goes to the front door', async () => {
    await mount('ar', CitizenPayments);
    await click(buttons(['خروج'])[0]);
    expect(signOutCitizen).toHaveBeenCalledWith('t');
    expect(nav.push).toHaveBeenCalledWith('/t/ar');
  });

  /* What PAGE-16 changed: written to fail on the page before it. */

  it('a first read that failed says so with a retry, never «no fees» and «0 owed» (PAGE-16)', async () => {
    vi.mocked(getMyPayments).mockRejectedValueOnce(new Error('boom'));
    await mount('en', CitizenPayments);
    const text = document.body.textContent ?? '';
    expect(text).toContain(messages.en.citizenPayments.page.loadFailed);
    expect(text).not.toContain(messages.en.citizenPayments.page.emptyTitle);
    expect(text).not.toContain('0 LBP');
    await click(buttons([messages.en.errorState.retry])[0]);
    expect(getMyPayments).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('رسم الأرصفة');
  });

  it('a re-read that failed keeps the bills and offers to read them again (PAGE-16)', async () => {
    vi.mocked(declarePayment).mockResolvedValue({} as never);
    await mount('en', CitizenPayments);
    vi.mocked(getMyPayments).mockRejectedValueOnce(new Error('boom'));
    await click(howToPay());
    await typeInto(document.querySelector('#whish-ref'), 'TX123456');
    await settle();
    await click(buttons(['Declare Payment']).at(-1));
    expect(document.body.textContent).toContain('رسم الأرصفة');
    await click(buttons([messages.en.common.retry])[0]);
    expect(getMyPayments).toHaveBeenCalledTimes(3);
    expect(document.body.textContent).not.toContain(messages.en.citizenPayments.page.loadFailed);
  });

  it('two presses of «خروج» in one tick end the session once (PAGE-16)', async () => {
    let finish: () => void = () => {};
    vi.mocked(signOutCitizen).mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    await mount('ar', CitizenPayments);
    const signOut = buttons(['خروج'])[0] as HTMLElement;
    await act(async () => {
      signOut.click();
      signOut.click();
    });
    finish();
    await settle();
    expect(signOutCitizen).toHaveBeenCalledTimes(1);
  });
});

describe('the payments sign-in', () => {
  for (const locale of LOCALES) {
    it(`empty, filled, refused, in ${locale}`, async () => {
      vi.mocked(loginByReference).mockRejectedValue(new Error('boom'));
      await mount(locale, PaymentsLogin);
      check(`login-empty-${locale}`);
      await typeInto(document.querySelector('#reference'), 'BZR-123456');
      await typeInto(document.querySelector('#phone'), '03 123456');
      await settle();
      expect(buttons(['Sign In', 'دخول']).at(-1)?.hasAttribute('disabled')).toBe(false);
      await click(buttons(['Sign In', 'دخول']).at(-1));
      check(`login-refused-${locale}`);
    });
  }

  it('saves the session and opens «مدفوعاتي» once signed in', async () => {
    vi.mocked(loginByReference).mockResolvedValue(SESSION as never);
    await mount('ar', PaymentsLogin);
    await typeInto(document.querySelector('#reference'), 'BZR-123456');
    await typeInto(document.querySelector('#phone'), '03 123456');
    await settle();
    await click(buttons(['دخول']).at(-1));
    expect(loginByReference).toHaveBeenCalledWith('t', { referenceNumber: 'BZR-123456', phone: '03 123456' });
    expect(saveSession).toHaveBeenCalledWith('t', SESSION);
    expect(nav.push).toHaveBeenCalledWith('/t/ar/payments');
  });

  it('two presses of «دخول» in one tick sign in once (PAGE-16)', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(loginByReference).mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)) as never);
    await mount('ar', PaymentsLogin);
    await typeInto(document.querySelector('#reference'), 'BZR-123456');
    await typeInto(document.querySelector('#phone'), '03 123456');
    await settle();
    const signIn = buttons(['دخول']).at(-1) as HTMLElement;
    await act(async () => {
      signIn.click();
      signIn.click();
    });
    answer(SESSION);
    await settle();
    expect(loginByReference).toHaveBeenCalledTimes(1);
  });
});
