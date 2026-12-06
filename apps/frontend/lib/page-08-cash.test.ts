// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiRequestError,
  cancelBill,
  getCitizenProfile,
  getMunicipalitySettings,
  getPaymentById,
  getTenantConfig,
  settlePayment,
  type CitizenProfile,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import SettleCashPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/[citizenId]/payments/[paymentId]/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 3: the net under «تسجيل دفعة نقدية» (`citizens/[citizenId]/payments/
  [paymentId]`), the counter's cash page, written against the page before its words, reads and sections moved. It
  mounts the real page in both languages, on a fixed day, and reads it whole — every word, then every aria-label,
  placeholder and title, in document order — for a part-paid bill as the accountant; a bill nothing was paid on, tied to
  a request, as the manager (with «إلغاء الفاتورة» open); paid in dollars with change to hand back; in both currencies at
  another rate; with no official rate; with too many pounds; a shared unit bill; and a bill that is paid, cancelled,
  written off, in euros, missing, or whose read failed. It then drives the press: what is sent and under which key, a
  second press while the first is on the wire, a refusal that names the receipt the key already took, and figures that
  moved under it. `lib/__fixtures__/page-08-cash.json` holds what it said:

    UPDATE_PAGE_08_CASH=1 pnpm --filter @mechanization/frontend test -- page-08-cash

  The receipt, the bill's receipts, «شطب» and the shared bill's payer field are stood in; they have their own tests.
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
  return { push, replace, router: { push, replace, back: () => {}, prefetch: () => {} }, locale: 'ar', search: new URLSearchParams() };
});
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  useParams: () => ({ tenant: 't', locale: nav.locale, adminPath: 'a', citizenId: 'c1', paymentId: 'b1' }),
  usePathname: () => `/t/${nav.locale}/a/citizens/c1/payments/b1`,
  useSearchParams: () => nav.search,
}));
const MANAGER = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
const ACCOUNTANT = { token: 'tok', user: { id: 'me', role: 'ACCOUNTANT', name: 'Rima' } };
const session = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  clearSession: vi.fn(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getCitizenProfile: vi.fn(),
  getTenantConfig: vi.fn(),
  getMunicipalitySettings: vi.fn(),
  getPaymentById: vi.fn(),
  settlePayment: vi.fn(),
  cancelBill: vi.fn(),
}));
vi.mock('@/components/admin/payment-receipt', async () => {
  const { createElement: h } = await import('react');
  return {
    PaymentReceipt: ({ open, recorded, municipalityName }: { open: boolean; recorded: { receiptNumber: string } | null; municipalityName: string }) =>
      open ? h('div', null, `[receipt ${recorded?.receiptNumber} for ${municipalityName}]`) : null,
  };
});
vi.mock('@/components/admin/finance/bill-receipts', () => ({ BillReceipts: () => null }));
vi.mock('@/components/admin/fees/write-off-bill-dialog', () => ({ WriteOffBillDialog: () => null }));
vi.mock('@/components/admin/fees/shared-bill-payer', async () => {
  const { createElement: h } = await import('react');
  return {
    SharedBillPayerField: ({ value, debtors }: { value: string; debtors: Array<{ name: string }> }) =>
      h('div', null, `[payer ${value} of ${debtors.map((debtor) => debtor.name).join('/')}]`),
  };
});

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-cash.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_CASH);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

const bill = (patch: Record<string, unknown> = {}) => ({
  id: 'b1',
  title: 'رسم القيمة التأجيرية',
  amount: 300_000,
  paidAmount: 100_000,
  remaining: 200_000,
  currency: 'LBP',
  dueDate: '2026-12-31',
  paymentStatus: 'UNPAID',
  paymentMethod: null,
  invoiceNumber: 'INV-2611-0001',
  whishTransactionRef: null,
  paidAt: null,
  reviewNote: null,
  frequency: 'ANNUALLY',
  ...patch,
});
const fileWith = (payment: unknown) =>
  ({ id: 'c1', fullName: 'محمد أحمد خليل', payments: payment ? [payment] : [] }) as unknown as CitizenProfile;
const SETTINGS = {
  secondaryCurrency: 'USD',
  exchangeRate: 89_500,
  exchangeRateUpdatedAt: '2026-11-20T10:00:00.000Z',
  largeExchangeThreshold: 100,
  governorate: 'الجنوب',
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

async function mount(locale: 'ar' | 'en', seed?: (client: QueryClient) => void): Promise<QueryClient> {
  nav.locale = locale;
  document.documentElement.lang = locale;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  seed?.(client);
  const params = Object.assign(Promise.resolve({}), {
    __value: { tenant: 't', locale, adminPath: 'a', citizenId: 'c1', paymentId: 'b1' },
  });
  const page = createElement(SettleCashPage, { params: params as never });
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
const button = (words: string) =>
  [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim() === words) ?? null;
async function press(words: string): Promise<void> {
  const target = button(words);
  if (!target) throw new Error(`no button «${words}»`);
  await act(async () => target.click());
  await settle();
}
/** Types into one of the page's fields as a person would: React reads the input event. */
async function type(id: string, text: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | null;
  if (!input) throw new Error(`no field #${id}`);
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
}
/** The words on each locale's buttons, read from the page's own segments so the drives work in both languages. */
const radio = (index: number) => document.body.querySelectorAll('[role="radio"]')[index] as HTMLElement;
async function choose(index: number): Promise<void> {
  await act(async () => radio(index).click());
  await settle();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T09:00:00.000Z'));
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  session.value = ACCOUNTANT;
  nav.push.mockReset();
  nav.replace.mockReset();
  nav.search = new URLSearchParams();
  vi.mocked(getCitizenProfile).mockReset().mockResolvedValue(fileWith(bill()));
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue({ name: 'Bazourieh', nameAr: 'البازورية' } as never);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue(SETTINGS as never);
  vi.mocked(getPaymentById).mockReset().mockResolvedValue({
    sharedDebtors: [
      { citizenId: 'c1', name: 'محمد أحمد خليل', role: 'OWNER' },
      { citizenId: 'c2', name: 'سعاد خليل', role: 'OWNER', responsible: true },
    ],
  } as never);
  vi.mocked(settlePayment).mockReset();
  vi.mocked(cancelBill).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  vi.useRealTimers();
});
afterAll(() => {
  if (!UPDATE) return;
  const sorted = Object.fromEntries(Object.entries(observed).sort(([a], [b]) => a.localeCompare(b)));
  mkdirSync(join(__dirname, '__fixtures__'), { recursive: true });
  writeFileSync(FIXTURE, JSON.stringify(sorted, null, 2) + '\n');
});

const REQUEST_BILL = bill({
  paidAmount: 0,
  remaining: 300_000,
  request: { id: 'q1', requestNumber: 'REQ-2611-0007', requestType: 'CLEARANCE', status: 'AWAITING_PAYMENT' },
});

describe('the cash page, in both languages (the net)', () => {
  for (const locale of LOCALES) {
    it(`a part-paid bill, as the accountant, in ${locale}`, async () => {
      await mount(locale);
      check(`cash-ordinary-${locale}`);
    });

    it(`a bill tied to a request, as the manager, with «إلغاء الفاتورة» open, in ${locale}`, async () => {
      session.value = MANAGER;
      vi.mocked(getCitizenProfile).mockResolvedValue(fileWith(REQUEST_BILL));
      await mount(locale);
      check(`cash-manager-${locale}`);
      await press(locale === 'en' ? en.counterPayment.cancelBill.action : ar.counterPayment.cancelBill.action);
      check(`cash-manager-cancel-${locale}`);
    });

    it(`paid in dollars, with change to hand back, in ${locale}`, async () => {
      await mount(locale);
      await choose(1);
      await type('tender-foreign', '3');
      check(`cash-foreign-${locale}`);
    });

    it(`in both currencies at another rate, in ${locale}`, async () => {
      await mount(locale);
      await choose(2);
      const other = [...document.body.querySelectorAll('button')].find((node) => node.querySelector('.lucide-pencil'));
      await act(async () => other!.click());
      await settle();
      await type('tender-rate', '90000');
      await type('tender-foreign', '1');
      await type('tender-lbp', '50000');
      check(`cash-other-rate-${locale}`);
    });

    it(`with no official rate, in ${locale}`, async () => {
      vi.mocked(getMunicipalitySettings).mockResolvedValue({ ...SETTINGS, exchangeRate: null } as never);
      await mount(locale);
      await choose(1);
      await type('tender-foreign', '2');
      check(`cash-no-rate-${locale}`);
    });

    it(`with more pounds than are owed, in ${locale}`, async () => {
      await mount(locale);
      await type('tender-lbp', '250000');
      check(`cash-too-much-${locale}`);
    });

    it(`a shared unit bill, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockResolvedValue(fileWith(bill({ sharedUnit: { unitId: 'u1', unitCode: 'X-1-A-01' } })));
      await mount(locale);
      check(`cash-shared-${locale}`);
    });

    for (const [name, payment] of [
      ['paid', bill({ paymentStatus: 'PAID', paidAmount: 300_000, remaining: 0 })],
      ['cancelled', bill({ ...REQUEST_BILL, paymentStatus: 'CANCELLED', cancellationReason: 'سُجّلت خطأً' })],
      ['written-off', bill({ paymentStatus: 'WRITTEN_OFF' })],
      ['euros', bill({ currency: 'EUR' })],
      ['missing', null],
    ] as const) {
      it(`a bill that is ${name}, in ${locale}`, async () => {
        session.value = MANAGER;
        vi.mocked(getCitizenProfile).mockResolvedValue(fileWith(payment));
        await mount(locale);
        check(`cash-${name}-${locale}`);
      });
    }

    it(`a read that failed, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`cash-failed-${locale}`);
    });
  }

  it('reads the file, the settings and the municipality; a shared bill\'s debtors only for a shared bill', async () => {
    await mount('ar');
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c1');
    expect(getMunicipalitySettings).toHaveBeenCalledWith('t', 'tok');
    expect(getTenantConfig).toHaveBeenCalledWith('t');
    expect(getPaymentById).not.toHaveBeenCalled();
  });
});

describe('the cash page\'s press (the net)', () => {
  const record = 'Record payment';

  it('sends the notes, the figures it shows and the held key, once, and opens the receipt', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(settlePayment).mockImplementation(() => new Promise((resolve) => (answer = resolve)) as never);
    await mount('en');
    await type('tender-lbp', '200000');
    const target = button(record)!;
    await act(async () => {
      target.click();
      target.click();
    });
    expect(settlePayment).toHaveBeenCalledTimes(1);
    const [tenant, token, id, body] = vi.mocked(settlePayment).mock.calls[0]!;
    expect([tenant, token, id]).toEqual(['t', 'tok', 'b1']);
    expect(body).toMatchObject({
      method: 'CASH',
      tendered: { local: 200_000, foreign: 0, foreignCurrency: 'USD' },
      expected: { credit: 200_000, change: 0 },
    });
    expect(typeof (body as { clientRequestId: unknown }).clientRequestId).toBe('string');
    await act(async () =>
      answer({ receiptNumber: 'RCP-2612-0001', occurredAt: '2026-12-02T09:00:00.000Z', received: 200_000, remaining: 0, changeGiven: 0 }),
    );
    await settle();
    expect(document.body.textContent).toContain('[receipt RCP-2612-0001 for البازورية]');
    expect(button(record)).toHaveProperty('disabled', true);
  });

  it('says which receipt the key already took, and reads the bill again', async () => {
    vi.mocked(settlePayment).mockRejectedValue(
      new ApiRequestError(409, { code: 'PAYMENT_IDEMPOTENCY_KEY_REUSED', message: 'x', params: { receiptNumber: 'RCP-2612-0009' } } as never),
    );
    await mount('en');
    await type('tender-lbp', '200000');
    await press(record);
    expect(document.body.textContent).toContain(en.counterPayment.earlierRecorded.replace('{number}', 'RCP-2612-0009'));
    expect(getCitizenProfile).toHaveBeenCalledTimes(2);
  });

  it('keeps the key when the figures moved, and reads the rate and the bill again', async () => {
    vi.mocked(settlePayment).mockRejectedValue(new ApiRequestError(409, { code: 'PAYMENT_FIGURES_CHANGED', message: 'x' } as never));
    await mount('en');
    await type('tender-lbp', '200000');
    await press(record);
    // Nothing was written: the rate and the bill are read again, and the next press is the same act.
    expect(getMunicipalitySettings).toHaveBeenCalledTimes(2);
    expect(getCitizenProfile).toHaveBeenCalledTimes(2);
    await press(record);
    const keys = vi.mocked(settlePayment).mock.calls.map((call) => (call[3] as { clientRequestId: string }).clientRequestId);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });
});

/*
  The page contract (PAGE-08 part 3). It fails on the page before it, which read the municipality's name in an effect
  on every visit, under no key.
*/
describe('a previous holder debt paid by the owner today (?payer=, D15)', () => {
  const OWNER = '22222222-2222-4222-8222-222222222222';
  const ownerFile = { id: OWNER, fullName: 'المالك الحالي', phone: '03999999', payments: [] } as unknown as CitizenProfile;
  const asOwner = () => {
    nav.search = new URLSearchParams({ payer: OWNER });
    vi.mocked(getCitizenProfile).mockImplementation(async (_t, _k, id) => (id === OWNER ? ownerFile : fileWith(bill())));
  };

  it('names the debtor and the payer, and records the payment as the owner own', async () => {
    asOwner();
    vi.mocked(settlePayment).mockResolvedValue({
      receiptNumber: 'RCP-2612-0007', occurredAt: '2026-12-02T09:00:00.000Z', received: 200_000, remaining: 0, changeGiven: 0,
    } as never);
    await mount('en');
    expect(document.body.textContent).toContain('Debtor');
    expect(document.body.textContent).toContain('محمد أحمد خليل');
    expect(document.body.textContent).toContain('Payer');
    expect(document.body.textContent).toContain('المالك الحالي');
    expect(vi.mocked(getCitizenProfile).mock.calls.map((call) => call[2])).toContain(OWNER);

    await type('tender-lbp', '200000');
    await act(async () => button('Record payment')!.click());
    await settle();
    expect(settlePayment).toHaveBeenCalledTimes(1);
    expect(vi.mocked(settlePayment).mock.calls[0]![3]).toMatchObject({ method: 'CASH', paidByCitizenId: OWNER });
  });

  it('holds the press until the payer file is read', async () => {
    asOwner();
    // The owner's file never answers: nothing may be recorded without knowing who is named on the receipt.
    vi.mocked(getCitizenProfile).mockImplementation((_t, _k, id) =>
      id === OWNER ? (new Promise(() => {}) as never) : (Promise.resolve(fileWith(bill())) as never),
    );
    await mount('en');
    await type('tender-lbp', '200000');
    expect(button('Record payment')).toHaveProperty('disabled', true);
    expect(document.body.textContent).toContain('Reading the payer');
  });

  it('ignores a payer that is the bill own citizen', async () => {
    nav.search = new URLSearchParams({ payer: 'c1' });
    vi.mocked(settlePayment).mockResolvedValue({
      receiptNumber: 'RCP-2612-0008', occurredAt: '2026-12-02T09:00:00.000Z', received: 200_000, remaining: 0, changeGiven: 0,
    } as never);
    await mount('en');
    expect(document.body.textContent).not.toContain('Payer');
    await type('tender-lbp', '200000');
    await act(async () => button('Record payment')!.click());
    await settle();
    expect(vi.mocked(settlePayment).mock.calls[0]![3]).not.toHaveProperty('paidByCitizenId');
  });
});

describe('the cash page reads through the cache (the contract)', () => {
  it("takes the municipality's name from the key the register and the citizen file share", async () => {
    vi.mocked(settlePayment).mockResolvedValue({
      receiptNumber: 'RCP-2612-0002',
      occurredAt: '2026-12-02T09:00:00.000Z',
      received: 200_000,
      remaining: 0,
      changeGiven: 0,
    } as never);
    await mount('en', (client) => client.setQueryData(['tenant-config', 't'], { name: 'Bazourieh', nameAr: 'بلدية البازورية' }));
    await type('tender-lbp', '200000');
    await press('Record payment');
    expect(getTenantConfig).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('[receipt RCP-2612-0002 for بلدية البازورية]');
  });
});
