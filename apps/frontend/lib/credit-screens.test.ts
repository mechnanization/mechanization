// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CitizenCreditView } from '@mechanization/shared-schemas';
import { getCitizenCredits, getMyCredits } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { CitizenCreditsSection } from '@/components/admin/fees/credits/citizen-credits-section';
import { ApplyCreditOffer } from '@/components/admin/fees/credits/apply-credit-offer';
import { MyCredits } from '@/components/citizen/my-file/my-credits';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  BF-74 part 2: the credit screens rendered for a person who actually holds a credit — the two render nets
  (`page-08-citizen-file`, `page-16-my-file`) mock the credit reads empty, so nothing else draws one. The file's section
  as the manager, as a role that may not pay out, and for a credit already spent; the portal's card, which must name
  no staff; and the counter's offer, which must stay away from a shared unit bill, a bill under a claim and a bill in
  another currency. Both languages; what is asserted is what the person reads, not the markup.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.replace, replace: nav.replace, back: () => {}, prefetch: () => {} }),
  usePathname: () => '/t/ar/a/citizens/c1',
  useSearchParams: () => new URLSearchParams(),
}));
const session = vi.hoisted(() => ({ value: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } } }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getCitizenCredits: vi.fn(),
  getMyCredits: vi.fn(),
}));

const credit = (over: Partial<CitizenCreditView> = {}): CitizenCreditView => ({
  id: 'cr1',
  amount: 150_000,
  currency: 'LBP',
  balance: 100_000,
  sourceChargeId: 'ch0',
  sourceBillId: 'b0',
  sourceInvoiceNumber: 'INV-0031',
  chargeAmountBefore: 500_000,
  chargeAmountAfter: 350_000,
  reason: 'اعتراض مقبول: المساحة أقلّ',
  raisedBy: 'الرئيس',
  at: '2027-02-10T09:00:00.000Z',
  uses: [
    { id: 'u1', kind: 'APPLIED', amount: 30_000, chargeId: 'ch1', billId: 'b1', invoiceNumber: 'INV-0042', voucherNumber: null, at: '2027-02-20T09:00:00.000Z' },
    { id: 'u2', kind: 'REFUNDED', amount: 20_000, chargeId: null, billId: null, invoiceNumber: null, voucherNumber: 'PV-000007', at: '2027-02-25T09:00:00.000Z' },
    { id: 'u3', kind: 'REFUNDED', amount: -20_000, chargeId: null, billId: null, invoiceNumber: null, voucherNumber: 'PV-000007', at: '2027-02-26T09:00:00.000Z' },
  ],
  ...over,
});

let container: HTMLDivElement;
let root: Root;
const text = () => (document.body.textContent ?? '').replace(/\s+/g, ' ');
const buttons = (pattern: RegExp) => [...document.body.querySelectorAll('button')].filter((node) => pattern.test(node.textContent ?? ''));

async function mount(locale: 'ar' | 'en', node: React.ReactElement): Promise<void> {
  document.documentElement.lang = locale;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(QueryClientProvider, { client }, createElement(ToastProvider, null, node)),
      }),
    );
  });
  for (let round = 0; round < 6; round += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

const WORDS = {
  ar: { title: 'رصيد دائن', refund: 'صرف رصيد دائن', applied: 'استُعمل على الفاتورة INV-0042', refunded: 'صُرف نقداً بالسند PV-000007', returned: 'أُعيد إلى الرصيد بإلغاء السند PV-000007', none: 'لا رصيد متاحاً', by: 'بواسطة الرئيس' },
  en: { title: 'Credit', refund: 'Pay out credit', applied: 'Used on bill INV-0042', refunded: 'Paid out by voucher PV-000007', returned: 'Returned when voucher PV-000007 was cancelled', none: 'Nothing available', by: 'by الرئيس' },
} as const;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  session.value = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
  vi.mocked(getCitizenCredits).mockReset().mockResolvedValue({ credits: [credit()], balance: [{ currency: 'LBP', balance: 100_000 }] });
  vi.mocked(getMyCredits).mockReset().mockResolvedValue({ credits: [credit({ raisedBy: null })], balance: [{ currency: 'LBP', balance: 100_000 }] });
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe.each(['ar', 'en'] as const)('credit screens in %s', (locale) => {
  const words = WORDS[locale];
  const section = () => createElement(CitizenCreditsSection, { tenant: 't', base: '/t/ar/a', locale, citizenId: 'c1' });

  it("the file shows where the credit came from, what is left and what became of the rest, and the manager may pay it out", async () => {
    await mount(locale, section());
    const read = text();
    expect(read).toContain(words.title);
    expect(read).toContain('INV-0031');
    expect(read).toContain('اعتراض مقبول: المساحة أقلّ');
    expect(read).toContain(words.by);
    expect(read).toContain(words.applied);
    expect(read).toContain(words.refunded);
    expect(read).toContain(words.returned);
    expect(buttons(new RegExp(words.refund))).toHaveLength(1);
    expect(getCitizenCredits).toHaveBeenCalledWith('t', 'tok', 'c1', expect.anything());
  });

  it('a role that may not pay out sees the credit and no «صرف رصيد دائن»', async () => {
    session.value = { token: 'tok', user: { id: 'me', role: 'ACCOUNTANT', name: 'Rima' } };
    await mount(locale, section());
    expect(text()).toContain('INV-0031');
    expect(buttons(new RegExp(words.refund))).toHaveLength(0);
  });

  it('a credit already spent is listed with nothing left to pay out', async () => {
    vi.mocked(getCitizenCredits).mockResolvedValue({ credits: [credit({ balance: 0 })], balance: [] });
    await mount(locale, section());
    expect(text()).toContain(words.none);
    expect(buttons(new RegExp(words.refund))).toHaveLength(0);
  });

  it('a person who never had a credit sees no section at all', async () => {
    vi.mocked(getCitizenCredits).mockResolvedValue({ credits: [], balance: [] });
    await mount(locale, section());
    expect(text()).not.toContain(words.title);
  });

  it("the portal's card shows the credit and names no staff member", async () => {
    await mount(locale, createElement(MyCredits, { tenant: 't', token: 'tok', onSignedOut: () => false }));
    const read = text();
    expect(read).toContain('INV-0031');
    expect(read).toContain(words.applied);
    expect(read).not.toContain('الرئيس');
  });

  describe('the counter offer', () => {
    const offer = (bill: Partial<{ remaining: number; currency: string; paymentStatus: string; shared: boolean }> = {}) =>
      createElement(ApplyCreditOffer, {
        tenant: 't',
        base: '/t/ar/a',
        token: 'tok',
        locale,
        citizenId: 'c1',
        bill: { id: 'b1', remaining: 300_000, currency: 'LBP', paymentStatus: 'UNPAID', shared: false, ...bill },
        onApplied: () => undefined,
      });
    const offered = () => buttons(/100,000/).length > 0;

    it('is offered on a bill the credit can pay, for what it can pay', async () => {
      await mount(locale, offer());
      expect(offered()).toBe(true);
    });

    it('offers no more than the bill still owes', async () => {
      await mount(locale, offer({ remaining: 40_000 }));
      expect(buttons(/40,000/)).toHaveLength(1);
      expect(buttons(/100,000/)).toHaveLength(0);
    });

    it.each([
      ['a shared unit bill', { shared: true }],
      ['a bill under a citizen\'s claim', { paymentStatus: 'PENDING_REVIEW' }],
      ['a bill with nothing left', { remaining: 0 }],
      ['a bill in another currency', { currency: 'USD' }],
    ])('is not offered on %s', async (_name, bill) => {
      await mount(locale, offer(bill));
      expect(offered()).toBe(false);
      expect(buttons(/Use the credit|استعمال الرصيد/)).toHaveLength(0);
    });
  });
});
