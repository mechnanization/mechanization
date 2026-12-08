// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import type { FeeCitizenUnit, ViolationFineView, ViolationTypeView } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, getCitizenFeeUnits, getViolationTypes, recordViolationFine } from '@/lib/api-client';
import { ClaimFlow } from '@/components/admin/fees/claim-flow';
import { ToastProvider } from '@/components/ui/toast';
import { heldKey, spendKey } from '@/lib/request-id';

/*
  «غرامة مخالفة», mounted and driven in jsdom in both languages (BF-41): the one step, the review, and the write with its
  retry key. The controls with tests of their own are stood in for as `claim-flow-dom.test.ts` does (the citizen search,
  the calendar) and the type and unit selects, which are Radix's and need a layout to open: here an item is a button.
  It says nothing about 360/768/1440px.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push, replace() {}, prefetch() {}, back() {} }),
  usePathname: () => '/t/en/a/fees/new',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getCitizenFeeUnits: vi.fn(),
  getViolationTypes: vi.fn(),
  recordViolationFine: vi.fn(),
  logApiError: vi.fn(),
}));
vi.mock('@/components/admin/citizen-picker', async () => {
  const { createElement: h } = await import('react');
  return {
    CitizenPicker: ({ id, value, onChange }: { id: string; value: { fullName: string } | null; onChange: (citizen: unknown) => void }) =>
      h(
        'button',
        {
          id,
          type: 'button',
          onClick: () =>
            onChange({ id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', fullName: 'Ali Nour', motherName: 'Rima', referenceNumber: 'REF-1' }),
        },
        value ? value.fullName : 'pick',
      ),
  };
});
vi.mock('@/components/ui/date-picker', async () => {
  const { createElement: h } = await import('react');
  return {
    DatePicker: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
      h('input', { id, value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }),
  };
});
vi.mock('@/components/ui/select', async () => {
  const { createElement: h, createContext, useContext } = await import('react');
  const Ctx = createContext<(value: string) => void>(() => {});
  return {
    Select: ({ onValueChange, children }: { onValueChange: (value: string) => void; children: React.ReactNode }) =>
      h(Ctx.Provider, { value: onValueChange }, h('div', null, children)),
    SelectTrigger: ({ id, children }: { id: string; children: React.ReactNode }) => h('div', { id }, children),
    SelectValue: ({ placeholder }: { placeholder?: string }) => h('span', null, placeholder ?? ''),
    SelectContent: ({ children }: { children: React.ReactNode }) => h('div', null, children),
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => {
      const choose = useContext(Ctx);
      return h('button', { type: 'button', 'data-item': value, onClick: () => choose(value) }, children);
    },
  };
});

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
type Locale = 'ar' | 'en';

const CITIZEN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const TYPE_BUILD = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const TYPE_SIGN = '8d0f7780-8536-41ef-a55c-f18fd2a91bf8';
const UNIT = 'a1111111-1111-4111-8111-111111111111';
const FEES = '/t/en/a/fees';

const violationType = (over: Partial<ViolationTypeView>): ViolationTypeView => ({
  id: TYPE_BUILD,
  nameAr: 'بناء مخالف',
  nameEn: 'Unlicensed construction',
  legalBasis: 'المرسوم الاشتراعي 118/1977، المادة 74',
  defaultAmount: 2_000_000,
  revenueArticle: null,
  isActive: true,
  sortOrder: 0,
  fineCount: 0,
  ...over,
});
const TYPES = [violationType({}), violationType({ id: TYPE_SIGN, nameAr: 'لافتة مخالفة', nameEn: 'Illegal sign', defaultAmount: null, sortOrder: 1 })];
const HIS_UNITS: FeeCitizenUnit[] = [
  { id: UNIT, unitCode: '0001', propertyNumber: '90', propertyType: 'BUILDING', unitType: 'SHOP', unitTypeId: null, area: 40, capacity: 'OWNER', state: 'RENTED' },
];
const recorded = (over: Partial<ViolationFineView> = {}): ViolationFineView => ({
  id: 'f1',
  number: null,
  status: 'PENDING_APPROVAL',
  citizen: { id: CITIZEN, name: 'Ali Nour' },
  type: { id: TYPE_BUILD, nameAr: 'بناء مخالف', nameEn: 'Unlicensed construction' },
  amount: 2_000_000,
  currency: 'LBP',
  referenceNumber: '125/2026',
  referenceDate: null,
  violationDate: '2026-11-20',
  reason: null,
  property: null,
  recordedAt: '2026-11-21T08:00:00Z',
  recordedByName: 'Clerk',
  approvedAt: null,
  approvedByName: null,
  cancelledAt: null,
  cancelledByName: null,
  cancellationReason: null,
  billId: null,
  paidAmount: null,
  ...over,
});

const roots: Root[] = [];
let queryClient: QueryClient;

async function mount(locale: Locale = 'en'): Promise<{ unmount: () => Promise<void> }> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () =>
    root.render(
      createElement(QueryClientProvider, {
        client: queryClient,
        children: createElement(NextIntlClientProvider, {
          locale,
          messages: messages[locale],
          children: createElement(
            ToastProvider,
            null,
            createElement(ClaimFlow, { kind: 'fine', tenant: 't', base: '/t/en/a', token: 'tok', locale, existingTitles: [], feesHref: FEES }),
          ),
        }),
      }),
    ),
  );
  return {
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(getViolationTypes).mockReset().mockResolvedValue(TYPES);
  vi.mocked(getCitizenFeeUnits).mockReset().mockResolvedValue({ items: HIS_UNITS });
  vi.mocked(recordViolationFine).mockReset();
  nav.push.mockReset();
});

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
  // The held key outlives a form on purpose (module state), so a test must not leave one for the next.
  spendKey('t', 'violation-fine:new');
});

const text = () => document.body.textContent ?? '';
const byId = (id: string) => document.getElementById(id) as HTMLInputElement;
const words = (locale: Locale) => messages[locale].fees;

async function typeInto(input: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(element: Element | null): Promise<void> {
  expect(element, 'an element to press').toBeTruthy();
  await act(async () => {
    (element as HTMLElement).click();
  });
}
const buttonText = (label: string): HTMLButtonElement => {
  const found = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.trim() === label);
  expect(found, `a button reading «${label}»`).toBeTruthy();
  return found as HTMLButtonElement;
};
const item = (value: string): HTMLButtonElement => {
  const found = document.body.querySelector(`button[data-item="${value}"]`);
  expect(found, `a select item ${value}`).toBeTruthy();
  return found as HTMLButtonElement;
};
const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'Network down.' } as never);
const said = (error: Error) => error.message;

/** Fills «غرامة مخالفة» and moves to its review. */
async function fillFine(
  locale: Locale,
  patch: { pick?: boolean; type?: string; amount?: string; reference?: string; date?: string } = {},
): Promise<void> {
  if (patch.pick !== false) await click(byId('fine-citizen'));
  if (patch.type !== '') await click(item(patch.type ?? TYPE_SIGN));
  await typeInto(byId('fine-amount'), patch.amount ?? '750000');
  await typeInto(byId('fine-reference'), patch.reference ?? '125/2026');
  await typeInto(byId('fine-violation-date'), patch.date ?? '2026-11-20');
  await click(buttonText(words(locale).issueForm.next));
}

describe.each(['en', 'ar'] as const)('«غرامة مخالفة» as the fine kind, in %s', (locale) => {
  it('walks its step and the review, and records the fine with a held key', async () => {
    vi.mocked(recordViolationFine).mockResolvedValue(recorded());
    await mount(locale);
    await fillFine(locale);
    // The review reads the person, the type and the figure back, and says nothing is owed yet.
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain(locale === 'en' ? 'Illegal sign' : 'لافتة مخالفة');
    expect(text()).toContain('750,000');
    expect(text()).toContain(words(locale).fine.owesNothing);
    expect(recordViolationFine).not.toHaveBeenCalled();

    await click(buttonText(words(locale).fine.record));
    expect(recordViolationFine).toHaveBeenCalledTimes(1);
    const [tenant, token, body] = vi.mocked(recordViolationFine).mock.calls[0]!;
    expect([tenant, token]).toEqual(['t', 'tok']);
    expect(body).toMatchObject({ citizenId: CITIZEN, violationTypeId: TYPE_SIGN, amount: 750_000, referenceNumber: '125/2026', violationDate: '2026-11-20' });
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.unitId).toBeUndefined();
    expect(text()).toContain(words(locale).fine.recorded);
    // The queue the manager approves from is where the clerk goes next.
    expect(nav.push).toHaveBeenCalledWith(`${FEES}/fines`);
  });

  it('starts the amount at the type’s own, and never over one already typed', async () => {
    await mount(locale);
    await click(byId('fine-citizen'));
    await click(item(TYPE_BUILD));
    expect(byId('fine-amount').value).toBe('2,000,000');
    await typeInto(byId('fine-amount'), '900000');
    await click(item(TYPE_SIGN));
    await click(item(TYPE_BUILD));
    expect(byId('fine-amount').value).toBe('900,000');
  });

  it('refuses «التالي» with the first missing field said in the page’s language, and sends nothing', async () => {
    await mount(locale);
    await click(buttonText(words(locale).issueForm.next));
    expect(text()).toContain(words(locale).fine.errors.citizenId);
    expect(recordViolationFine).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it.each([
    ['no reference number', { reference: '' }, 'referenceNumber'],
    ['no amount', { amount: '' }, 'amount'],
    ['no date of the violation', { date: '' }, 'violationDate'],
    ['no type', { type: '' }, 'violationTypeId'],
  ] as const)('refuses %s on its own field', async (_name, patch, field) => {
    await mount(locale);
    await fillFine(locale, patch);
    expect(text()).toContain(words(locale).fine.errors[field]);
    expect(recordViolationFine).not.toHaveBeenCalled();
  });

  it('says a violation dated ahead has not come yet, and a missing date is asked for', async () => {
    await mount(locale);
    await fillFine(locale, { date: '2999-01-01' });
    expect(text()).toContain(words(locale).fine.errors.violationDateAhead);
    expect(text()).not.toContain(words(locale).fine.errors.violationDate);
    expect(recordViolationFine).not.toHaveBeenCalled();
  });

  it('offers his units and sends the one chosen, never with a typed parcel', async () => {
    vi.mocked(recordViolationFine).mockResolvedValue(recorded());
    await mount(locale);
    await click(byId('fine-citizen'));
    // His units are read once he is chosen.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await click(item(UNIT));
    await typeInto(byId('fine-parcel'), '1553');
    // Typing a parcel names the property another way, so the unit is let go.
    await fillFine(locale, { pick: false });
    await click(buttonText(words(locale).fine.record));
    const body = vi.mocked(recordViolationFine).mock.calls[0]![2];
    expect(body.propertyNumber).toBe('1553');
    expect(body.unitId).toBeUndefined();
  });

  it('two presses in one tick record one fine', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(recordViolationFine).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount(locale);
    await fillFine(locale);
    const press = buttonText(words(locale).fine.record);
    await act(async () => {
      press.click();
      press.click();
    });
    expect(recordViolationFine).toHaveBeenCalledTimes(1);
    await act(async () => answer(recorded()));
    expect(nav.push).toHaveBeenCalledTimes(1);
  });
});

describe('the fine’s retry key', () => {
  it('is kept across a lost answer and a remount, and spent once the fine exists', async () => {
    vi.mocked(recordViolationFine)
      .mockRejectedValueOnce(offline())
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce(recorded())
      .mockResolvedValueOnce(recorded({ id: 'f2' }));

    const first = await mount();
    await fillFine('en');
    await click(buttonText(words('en').fine.record));
    // The refusal is said in the form, and the form can be pressed again.
    expect(text()).toContain(said(offline()));
    await click(buttonText(words('en').fine.record));
    await first.unmount();
    const second = await mount();
    await fillFine('en');
    await click(buttonText(words('en').fine.record));

    const keys = vi.mocked(recordViolationFine).mock.calls.map((call) => call[2].clientRequestId);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);

    // Spent on the 2xx: the next fine is a new act under a new key.
    await second.unmount();
    await mount();
    await fillFine('en');
    await click(buttonText(words('en').fine.record));
    expect(vi.mocked(recordViolationFine).mock.calls[3]![2].clientRequestId).not.toBe(keys[0]);
  });

  it('answers a replay as a replay: said as one, and the key spent', async () => {
    vi.mocked(recordViolationFine).mockResolvedValue(recorded({ replayed: true, referenceNumber: '125/2026' }));
    await mount();
    await fillFine('en');
    const key = heldKey('t', 'violation-fine:new');
    await click(buttonText(words('en').fine.record));
    expect(text()).toContain(words('en').fine.replayed.replace('{reference}', '125/2026'));
    expect(text()).not.toContain(words('en').fine.recorded);
    expect(heldKey('t', 'violation-fine:new')).not.toBe(key);
  });

  it('spends the key when the server says it already recorded a fine, since that fine exists', async () => {
    vi.mocked(recordViolationFine).mockRejectedValueOnce(
      new ApiRequestError(409, { code: 'VIOLATION_FINE_REQUEST_REUSED', message: 'Reused.' } as never),
    );
    await mount();
    await fillFine('en');
    const key = heldKey('t', 'violation-fine:new');
    await click(buttonText(words('en').fine.record));
    // The refusal says the key's act exists, so it is spent: the next press is a new act.
    expect(heldKey('t', 'violation-fine:new')).not.toBe(key);
  });
});
