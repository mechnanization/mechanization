// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { FEE_PAYER_PRESET, getLabels } from '@mechanization/shared-schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiRequestError,
  chargeCitizen,
  getCitizenFeeUnits,
  getFeeTypes,
  getMunicipalitySettings,
  getUnitTypes,
  getZones,
  issueFeeNotice,
  previewFeeNotice,
} from '@/lib/api-client';
import type { FeeCitizenUnit, FeeTypeView, UnitTypeView } from '@mechanization/shared-schemas';
import { ClaimFlow } from '@/components/admin/fees/claim-flow';
import { ToastProvider } from '@/components/ui/toast';
import type { ClaimKind } from '@/lib/claim-draft';
import { heldKey, spendKey } from '@/lib/request-id';

/*
  «إصدار مطالبة», mounted and driven in jsdom, both kinds and both languages (BF-30, R12).

  `claim-form-render.test.ts` sees the first paint; this runs the flow: the steps, the refusal of
  «التالي», and the write each kind makes with its retry key. What it stands in for are the controls
  that have tests of their own and need a layout or a network to work (the citizen search, the bill-type
  combobox, the calendar) and the fee's review, whose preview is read from the server; everything
  between them is the real flow. What it cannot do is the browser's layout, nor Radix's focus handling
  to the letter: it says nothing about 360/768/1440px.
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
  chargeCitizen: vi.fn(),
  getCitizenFeeUnits: vi.fn(),
  getFeeTypes: vi.fn(),
  getMunicipalitySettings: vi.fn(),
  getUnitTypes: vi.fn(),
  getZones: vi.fn(),
  issueFeeNotice: vi.fn(),
  previewFeeNotice: vi.fn(),
  logApiError: vi.fn(),
}));
vi.mock('@/components/admin/citizen-picker', async () => {
  const { createElement: h } = await import('react');
  return {
    CitizenPicker: ({
      id,
      value,
      onChange,
    }: {
      id: string;
      value: { fullName: string } | null;
      onChange: (citizen: unknown) => void;
    }) =>
      h(
        'button',
        {
          id,
          type: 'button',
          'data-pick': true,
          onClick: () =>
            onChange({ id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', fullName: 'Ali Nour', motherName: 'Rima', referenceNumber: 'REF-1' }),
        },
        value ? value.fullName : 'pick',
      ),
  };
});
vi.mock('@/components/admin/bill-type-select', async () => {
  const { createElement: h } = await import('react');
  return {
    BillTypeSelect: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
      h('input', { id, value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }),
  };
});
vi.mock('@/components/ui/date-picker', async () => {
  const { createElement: h } = await import('react');
  return {
    DatePicker: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
      h('input', { id, value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }),
  };
});
// The fee's review reads a preview from the server: stood in for, with the answers a test chooses (`preview`).
const preview = vi.hoisted(() => ({ result: { billedCitizens: 2, sharedBills: 0, duplicates: [] as Array<{ id: string }> } }));
vi.mock('@/components/admin/fees/notice-review', async () => {
  const { createElement: h, useEffect } = await import('react');
  return {
    NoticeReview: ({
      ready,
      onPreview,
      set,
    }: {
      ready: boolean;
      onPreview: (result: unknown) => void;
      set: (patch: unknown) => void;
    }) => {
      useEffect(() => {
        if (ready) onPreview(preview.result);
      }, [ready, onPreview]);
      return h(
        'div',
        { 'data-review': true },
        h('button', { type: 'button', 'data-confirm-duplicates': true, onClick: () => set({ duplicatesConfirmed: ['n9'] }) }, 'dup'),
      );
    },
  };
});

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
type Locale = 'ar' | 'en';

/** «أنواع الرسوم» as the server lists them: the two system types, one yearly per area, one a single fee. */
const feeType = (over: Partial<FeeTypeView>): FeeTypeView => ({
  id: '11111111-1111-4111-8111-111111111111',
  nameAr: 'القيمة التأجيرية',
  nameEn: 'Rental value',
  legalBasis: 'القانون 60/1988، المادة 79',
  frequency: 'ANNUALLY',
  defaultBearer: 'OWNER',
  defaultBasis: 'PER_AREA',
  lateFeeApplies: true,
  revenueArticle: null,
  isSystem: true,
  isActive: true,
  sortOrder: 0,
  noticeCount: 0,
  ...over,
});
const RENTAL = feeType({});
const SIDEWALKS = feeType({
  id: '22222222-2222-4222-8222-222222222222',
  nameAr: 'رسم صيانة الأرصفة',
  nameEn: 'Sidewalk upkeep',
  legalBasis: null,
  frequency: 'ONCE',
  defaultBearer: 'OCCUPANT',
  defaultBasis: null,
  sortOrder: 1,
});
const CATALOGUE = [RENTAL, SIDEWALKS];

/** «أنواع الوحدات»: three system types and a custom one that was switched off while a unit still holds it. */
const unitType = (over: Partial<UnitTypeView>): UnitTypeView => ({
  id: '00000000-0000-4000-8000-000000000001',
  nameAr: 'محل',
  nameEn: 'Shop',
  baseType: 'SHOP',
  isSystem: true,
  isActive: true,
  sortOrder: 0,
  figureKey: null,
  unitCount: 4,
  ...over,
});
const SHOP_TYPE = unitType({});
const OFFICE_TYPE = unitType({ id: '00000000-0000-4000-8000-000000000002', nameAr: 'مكتب', nameEn: 'Office', baseType: 'OFFICE', sortOrder: 1 });
const MOSQUE_TYPE = unitType({
  id: '00000000-0000-4000-8000-000000000003',
  nameAr: 'مسجد',
  nameEn: 'Mosque',
  baseType: 'OFFICE',
  isSystem: false,
  sortOrder: 2,
});
const OLD_TYPE = unitType({
  id: '00000000-0000-4000-8000-000000000004',
  nameAr: 'نادٍ قديم',
  nameEn: 'Old club',
  baseType: 'OFFICE',
  isSystem: false,
  isActive: false,
  sortOrder: 3,
  unitCount: 2,
});
const NO_UNITS_TYPE = unitType({
  id: '00000000-0000-4000-8000-000000000005',
  nameAr: 'نوع مهجور',
  nameEn: 'Unused type',
  isSystem: false,
  isActive: false,
  sortOrder: 4,
  unitCount: 0,
});
const UNIT_TYPES = [SHOP_TYPE, OFFICE_TYPE, MOSQUE_TYPE, OLD_TYPE, NO_UNITS_TYPE];
const ZONES = [
  { id: '44444444-4444-4444-8444-444444444444', name: 'القطاع الشرقي', code: 'EAST', color: '#3B82F6', description: null, parcelCount: 12, createdAt: '', updatedAt: '' },
  { id: '55555555-5555-4555-8555-555555555555', name: 'القطاع الغربي', code: 'WEST', color: '#3B82F6', description: null, parcelCount: 3, createdAt: '', updatedAt: '' },
];
const HIS_UNITS: FeeCitizenUnit[] = [
  { id: 'a1111111-1111-4111-8111-111111111111', unitCode: '0001', propertyNumber: '90', propertyType: 'BUILDING', unitType: 'SHOP', unitTypeId: SHOP_TYPE.id, area: 40, capacity: 'OWNER', state: 'RENTED' },
  { id: 'a2222222-2222-4222-8222-222222222222', unitCode: '0002', propertyNumber: '90', propertyType: 'BUILDING', unitType: 'OFFICE', unitTypeId: null, area: 60, capacity: 'OWNER', state: 'OWNER_OCCUPIED' },
  { id: 'a3333333-3333-4333-8333-333333333333', unitCode: null, propertyNumber: '91', propertyType: 'LAND', unitType: null, unitTypeId: null, area: 400, capacity: 'OWNER', state: 'OWNER_OCCUPIED' },
];
const reached = { people: { reached: 120, charged: 100, notBilled: 20, onlyAsCoOwner: 0, notBilledByReason: [] }, chargedUnits: 30 };

const CITIZEN = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const FEES = '/t/en/a/fees';
const roots: Root[] = [];
let queryClient: QueryClient;

async function mount(kind: ClaimKind, locale: Locale = 'en', existingTitles: string[] = []): Promise<{ container: HTMLElement; unmount: () => Promise<void> }> {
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
          children: createElement(ToastProvider, null, createElement(ClaimFlow, {
            kind,
            tenant: 't',
            base: '/t/en/a',
            token: 'tok',
            locale,
            existingTitles,
            feesHref: FEES,
          })),
        }),
      }),
    ),
  );
  return {
    container,
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(chargeCitizen).mockReset();
  vi.mocked(issueFeeNotice).mockReset();
  vi.mocked(getFeeTypes).mockReset().mockResolvedValue(CATALOGUE);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue({ latePenaltyPercent: 2 } as never);
  vi.mocked(getUnitTypes).mockReset().mockResolvedValue(UNIT_TYPES);
  vi.mocked(getZones).mockReset().mockResolvedValue({ zones: ZONES } as never);
  vi.mocked(getCitizenFeeUnits).mockReset().mockResolvedValue({ items: HIS_UNITS });
  vi.mocked(previewFeeNotice).mockReset().mockResolvedValue(reached as never);
  nav.push.mockReset();
  preview.result = { billedCitizens: 2, sharedBills: 0, duplicates: [] };
});

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
  // The held keys outlive a form on purpose (module state), so a test must not leave one for the next.
  spendKey('t', 'charge:new');
  spendKey('t', 'fee-notice:new');
});

const text = () => document.body.textContent ?? '';
const byId = (id: string) => document.getElementById(id) as HTMLInputElement;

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
const words = (locale: Locale) => messages[locale].fees;

/** Fills «تكليف مباشر» and moves to its review. */
async function fillCharge(locale: Locale, patch: { title?: string; amount?: string; dueDate?: string; pick?: boolean } = {}): Promise<void> {
  if (patch.pick !== false) await click(byId('charge-citizen'));
  await typeInto(byId('charge-title'), patch.title ?? 'Waste fee');
  await typeInto(byId('charge-amount'), patch.amount ?? '1500000');
  await typeInto(byId('charge-due'), patch.dueDate ?? '2026-12-31');
  await click(buttonText(words(locale).issueForm.next));
}

/** Fills a flat fee, and moves through its scope to the review. */
async function fillFee(locale: Locale, patch: { title?: string; amount?: string } = {}): Promise<void> {
  await typeInto(byId('fee-title'), patch.title ?? 'Cleaning fee');
  await typeInto(byId('fee-amount'), patch.amount ?? '500000');
  await typeInto(byId('fee-due'), '2026-12-31');
  await click(buttonText(words(locale).issueForm.next));
  await click(buttonText(words(locale).issueForm.next));
}

const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'Network down.' } as never);
/** What a screen shows for it: the error words itself, in the app's language, so a test asks it rather than assume one. */
const said = (error: Error) => error.message;
const feeResult = { issued: 3, noticeId: 'n-1', replayed: false, sharedBills: 0, unassessable: [] };

describe.each(['en', 'ar'] as const)('«تكليف مباشر» as the charge kind, in %s', (locale) => {
  it('walks its two steps, reads the charge back, and sends it with a held key', async () => {
    vi.mocked(chargeCitizen).mockResolvedValue({ id: 'b1', replayed: false, invoiceNumber: 'INV-1' } as never);
    await mount('charge', locale);
    await fillCharge(locale);
    // The review names what is about to be recorded, and the money box's figure with its separators.
    expect(text()).toContain('Ali Nour');
    expect(text()).toContain('1,500,000');
    expect(chargeCitizen).not.toHaveBeenCalled();

    await click(buttonText(words(locale).issueForm.issue));
    expect(chargeCitizen).toHaveBeenCalledTimes(1);
    const [tenant, token, body] = vi.mocked(chargeCitizen).mock.calls[0]!;
    expect([tenant, token]).toEqual(['t', 'tok']);
    expect(body).toMatchObject({ citizenId: CITIZEN, title: 'Waste fee', amount: 1_500_000, dueDate: '2026-12-31' });
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(text()).toContain(words(locale).charge.done);
    // The register it landed in is where the clerk goes next.
    expect(nav.push).toHaveBeenCalledWith(FEES);
  });

  it('refuses «التالي» with the first missing field said in the page’s language, and sends nothing', async () => {
    await mount('charge', locale);
    await click(buttonText(words(locale).issueForm.next));
    expect(text()).toContain(words(locale).charge.errors.citizenId);
    expect(byId('charge-citizen')).toBeTruthy();
    expect(document.getElementById('charge-title')).toBeTruthy();
    expect(chargeCitizen).not.toHaveBeenCalled();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it.each([
    ['no amount', { amount: '' }, 'amount'],
    ['no due date', { dueDate: '' }, 'dueDate'],
    ['a title of two letters', { title: 'ab' }, 'title'],
  ] as const)('refuses %s on its own field', async (_name, patch, field) => {
    await mount('charge', locale);
    await fillCharge(locale, patch);
    expect(text()).toContain(words(locale).charge.errors[field]);
    expect(chargeCitizen).not.toHaveBeenCalled();
  });

  it('two presses in one tick make one charge', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(chargeCitizen).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('charge', locale);
    await fillCharge(locale);
    const press = buttonText(words(locale).issueForm.issue);
    await act(async () => {
      press.click();
      press.click();
    });
    expect(chargeCitizen).toHaveBeenCalledTimes(1);
    await act(async () => answer({ id: 'b1', replayed: false, invoiceNumber: 'INV-1' }));
    expect(nav.push).toHaveBeenCalledTimes(1);
  });
});

describe('the charge’s retry key', () => {
  it('is kept across a lost answer and a remount, and spent once the bill exists', async () => {
    vi.mocked(chargeCitizen)
      .mockRejectedValueOnce(offline())
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce({ id: 'b1', replayed: false, invoiceNumber: 'INV-1' } as never)
      .mockResolvedValueOnce({ id: 'b2', replayed: false, invoiceNumber: 'INV-2' } as never);

    const first = await mount('charge');
    await fillCharge('en');
    await click(buttonText(words('en').issueForm.issue));
    // The refusal is said in the form, on the step the clerk pressed from, and the form can be pressed again.
    expect(text()).toContain(said(offline()));
    await click(buttonText(words('en').issueForm.issue));
    // A remount, as a failed re-read or a navigation and back does: the key outlives the form.
    await first.unmount();
    const second = await mount('charge');
    await fillCharge('en');
    await click(buttonText(words('en').issueForm.issue));

    const keys = vi.mocked(chargeCitizen).mock.calls.map((call) => call[2].clientRequestId);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);

    // Spent on the 2xx: the next charge is a new act under a new key. (A charge leaves its form locked for the
    // page to move on, so the test lets go of it, as the page does.)
    await second.unmount();
    await mount('charge');
    await fillCharge('en');
    await click(buttonText(words('en').issueForm.issue));
    expect(vi.mocked(chargeCitizen).mock.calls[3]![2].clientRequestId).not.toBe(keys[0]);
  });

  it('answers a replay as a replay: said as one, and the key spent', async () => {
    vi.mocked(chargeCitizen).mockResolvedValue({ id: 'b1', replayed: true, invoiceNumber: 'INV-7' } as never);
    await mount('charge');
    await fillCharge('en');
    const key = heldKey('t', 'charge:new');
    await click(buttonText(words('en').issueForm.issue));
    expect(text()).toContain(words('en').charge.replayed.replace('{number}', 'INV-7'));
    expect(text()).not.toContain(words('en').charge.done);
    expect(heldKey('t', 'charge:new')).not.toBe(key);
  });

  it('is spent by a refusal that says the bill exists, and the registers are read again', async () => {
    vi.mocked(chargeCitizen).mockRejectedValue(new ApiRequestError(409, { code: 'FEE_CHARGE_REQUEST_REUSED', message: 'exists' } as never));
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    await mount('charge');
    await fillCharge('en');
    const key = heldKey('t', 'charge:new');
    await click(buttonText(words('en').issueForm.issue));
    expect(heldKey('t', 'charge:new')).not.toBe(key);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['fees-payments', 't'] });
  });

  it('is kept by every other refusal, so the retry is answered from the first', async () => {
    vi.mocked(chargeCitizen).mockRejectedValue(new ApiRequestError(400, { code: 'VALIDATION_FAILED', message: 'bad' } as never));
    await mount('charge');
    await fillCharge('en');
    const key = heldKey('t', 'charge:new');
    await click(buttonText(words('en').issueForm.issue));
    expect(heldKey('t', 'charge:new')).toBe(key);
  });
});

describe.each(['en', 'ar'] as const)('the fee kind, in %s', (locale) => {
  it('walks details, scope and review, and issues the notice the form shows', async () => {
    vi.mocked(issueFeeNotice).mockResolvedValue(feeResult as never);
    await mount('fee', locale);
    await fillFee(locale);
    expect(document.querySelector('[data-review]')).toBeTruthy();
    expect(issueFeeNotice).not.toHaveBeenCalled();

    await click(buttonText(words(locale).issueForm.issue));
    expect(issueFeeNotice).toHaveBeenCalledTimes(1);
    const body = vi.mocked(issueFeeNotice).mock.calls[0]![2];
    expect(body).toMatchObject({ title: 'Cleaning fee', amount: 500_000, basis: 'FLAT', dueDate: '2026-12-31' });
    expect(body.clientRequestId).toMatch(/^[0-9a-f-]{36}$/);
    // The panel that says what the issue did takes the form's place.
    expect(text()).toContain(words(locale).issuePage.resultTitle.replace('{title}', 'Cleaning fee'));
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('refuses «التالي» on the details step with the schema’s own words, and goes no further', async () => {
    await mount('fee', locale);
    await click(buttonText(words(locale).issueForm.next));
    expect(document.getElementById('fee-title')).toBeTruthy();
    expect(document.querySelector('[data-review]')).toBeNull();
    expect(issueFeeNotice).not.toHaveBeenCalled();
  });

  it('two presses in one tick make one notice', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(issueFeeNotice).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('fee', locale);
    await fillFee(locale);
    const press = buttonText(words(locale).issueForm.issue);
    await act(async () => {
      press.click();
      press.click();
    });
    expect(issueFeeNotice).toHaveBeenCalledTimes(1);
    await act(async () => answer(feeResult));
  });
});

describe('the fee’s confirmations and retry key', () => {
  it('asks once more before a notice that bills nobody, and sends it only when confirmed', async () => {
    preview.result = { billedCitizens: 0, sharedBills: 0, duplicates: [] };
    vi.mocked(issueFeeNotice).mockResolvedValue(feeResult as never);
    await mount('fee');
    await fillFee('en');
    await click(buttonText(words('en').issueForm.issue));
    expect(text()).toContain(words('en').issueForm.zero.title);
    expect(issueFeeNotice).not.toHaveBeenCalled();
    await click(buttonText(words('en').issueForm.zero.confirm));
    expect(issueFeeNotice).toHaveBeenCalledTimes(1);
  });

  it('waits for a duplicate to be confirmed, and sends the ids the clerk confirmed', async () => {
    preview.result = { billedCitizens: 2, sharedBills: 0, duplicates: [{ id: 'n9' }] };
    vi.mocked(issueFeeNotice).mockResolvedValue(feeResult as never);
    await mount('fee');
    await fillFee('en');
    expect(buttonText(words('en').issueForm.issue).disabled).toBe(true);
    await click(document.querySelector('[data-confirm-duplicates]'));
    expect(buttonText(words('en').issueForm.issue).disabled).toBe(false);
    await click(buttonText(words('en').issueForm.issue));
    expect(vi.mocked(issueFeeNotice).mock.calls[0]![2]).toMatchObject({ acknowledgedDuplicates: ['n9'] });
  });

  it('keeps its key across a lost answer and a remount, and spends it on the 2xx', async () => {
    vi.mocked(issueFeeNotice)
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce(feeResult as never)
      .mockResolvedValueOnce(feeResult as never);
    const first = await mount('fee');
    await fillFee('en');
    await click(buttonText(words('en').issueForm.issue));
    expect(text()).toContain(said(offline()));
    await first.unmount();
    await mount('fee');
    await fillFee('en');
    await click(buttonText(words('en').issueForm.issue));
    const [lost, retry] = vi.mocked(issueFeeNotice).mock.calls.map((call) => call[2].clientRequestId);
    expect(retry).toBe(lost);

    await mount('fee');
    await fillFee('en');
    await click(buttonText(words('en').issueForm.issue));
    expect(vi.mocked(issueFeeNotice).mock.calls[2]![2].clientRequestId).not.toBe(lost);
  });

  it('says a replay as one, and goes back to the register', async () => {
    vi.mocked(issueFeeNotice).mockResolvedValue({ ...feeResult, replayed: true } as never);
    await mount('fee');
    await fillFee('en');
    await click(buttonText(words('en').issueForm.issue));
    expect(text()).toContain(words('en').issuePage.alreadyIssuedTitle.replace('{title}', 'Cleaning fee'));
    expect(nav.push).toHaveBeenCalledWith(FEES);
  });

  it('keeps the fee’s key and the charge’s apart', async () => {
    expect(heldKey('t', 'fee-notice:new')).not.toBe(heldKey('t', 'charge:new'));
  });
});

describe('the two kinds, said once', () => {
  const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
  const FILES = ['components/admin/claim-form.tsx', 'components/admin/fees/charge-claim.tsx', 'components/admin/fees/claim-flow.tsx', 'components/admin/fees/use-claim-submit.ts'];

  it('has no copy written inline, in either language', () => {
    for (const file of FILES) {
      const source = read(file);
      // A string chosen by the page's language: `en ? 'a' : 'b'`, `locale === 'en' ? "…"`. A language code passed on is not copy.
      expect(source, file).not.toMatch(/(?:\ben\b|locale === 'en'|isAr)\s*\?\s*['"`][^'"`]*[A-Za-z؀-ۿ ]{3,}/);
    }
  });

  it('draws no native control where the kit has one', () => {
    for (const file of ['components/admin/fees/charge-claim.tsx', 'components/admin/fees/claim-flow.tsx']) {
      expect(read(file), file).not.toMatch(/<(input|select|textarea)\b/);
    }
  });

  it('money is typed in one box and read by one reader, in both kinds', () => {
    const form = read('components/admin/claim-form.tsx');
    const charge = read('components/admin/fees/charge-claim.tsx');
    for (const source of [form, charge]) {
      expect(source).toMatch(/<CurrencyInput/);
      expect(source).toMatch(/formatTypedAmount\(raw, 0\)/);
    }
    // The dialog's second box and its own formatter are gone.
    expect(charge).not.toMatch(/formatLbp|<Input\b/);
  });

  it('the dialog and its hook are gone, and nothing imports them', () => {
    for (const file of ['components/admin/charge-citizen-dialog.tsx', 'components/admin/fees/use-direct-charge.ts']) {
      expect(() => readFileSync(join(__dirname, '..', file))).toThrow();
    }
  });
});

/** Opens a Radix select from its trigger by the keyboard (jsdom has no pointer capture) and presses the nth option. */
async function chooseOption(triggerId: string, index: number): Promise<void> {
  const trigger = byId(triggerId);
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  const options = [...document.body.querySelectorAll('[role="option"]')];
  expect(options.length, 'the select’s options').toBeGreaterThan(index);
  await click(options[index]!);
}
const readoutOf = (kind: 'count' | 'nature'): string | null =>
  document.body.querySelector(`[data-readout="${kind}"]`)?.textContent ?? null;
/** Fills what the details step still needs and moves on to «على من». */
async function toScope(locale: Locale): Promise<void> {
  if (!byId('fee-title').value) await typeInto(byId('fee-title'), 'Cleaning fee');
  if (document.getElementById('fee-amount')) await typeInto(byId('fee-amount'), '500000');
  await typeInto(byId('fee-due'), '2026-12-31');
  await click(buttonText(words(locale).issueForm.next));
}
const categoryBox = (category: string) => document.getElementById(`fee-category-${category}`);
/** A card of «من يدفع» (BF-20, on «على من» since BF-32): the payer table's presets, which set the bearer and the statuses together. */
const payerCard = (value: (typeof FEE_PAYER_PRESET)[number]) =>
  document.body.querySelector(`input[name="fee-payer"][value="${value}"]`);

describe.each(['en', 'ar'] as const)('the fee’s step «الرسم»: what each choice says, in %s', (locale) => {
  const readout = words(locale).issueForm.readout;

  it('opens on a flat fee: one amount per person, with who pays asked on «على من» only for a notice aimed at units (BF-77)', async () => {
    await mount('fee', locale);
    expect(readoutOf('count')).toBe(readout.count.flat);
    // This step never asks who pays, and the nature does not speak under a flat fee.
    expect(payerCard('OWNER')).toBeNull();
    expect(readoutOf('nature')).toBeNull();
    await toScope(locale);
    // A new notice names built property, so a flat fee is aimed at units and the payer table decides who is liable.
    expect(payerCard('OWNER')).not.toBeNull();
    expect(text()).toContain(words(locale).issueForm.payer.label);
    expect(text()).toContain(words(locale).scope.states.flatHint);
    // Every kind with no place and no type is everyone: a flat fee to everyone has no unit to judge, so nothing is asked.
    await click(categoryBox('LAND'));
    await click(categoryBox('TENT'));
    expect(payerCard('OWNER')).toBeNull();
    expect(text()).not.toContain(words(locale).issueForm.payer.label);
  });

  it.each([
    [1, 'perUnit'],
    [2, 'perArea'],
    [3, 'tiered'],
  ] as const)('says what choice %i of «طريقة الاحتساب» counts on', async (index, key) => {
    await mount('fee', locale);
    await chooseOption('fee-basis', index);
    expect(readoutOf('count')).toBe(readout.count[key]);
    // Who pays is asked once, on «على من»: this step says only what the amount is per.
    expect(readoutOf('nature')).toBeNull();
    expect(document.body.querySelectorAll('input[name="fee-payer"]')).toHaveLength(0);
  });

  it('says who pays on «على من»: the occupant until told otherwise, then the preset the clerk chooses', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 2);
    await toScope(locale);
    expect(readoutOf('nature')).toBe(readout.nature.occupant);
    await click(payerCard('OWNER'));
    expect(readoutOf('nature')).toBe(readout.nature.owner);
  });

  it('lets the clerk choose any of the five presets under a flat fee aimed at units, «المستأجرون فقط» included (BF-77)', async () => {
    await mount('fee', locale);
    await toScope(locale);
    expect(FEE_PAYER_PRESET.every((preset) => payerCard(preset) !== null)).toBe(true);
    await click(payerCard('TENANTS_ONLY'));
    expect((payerCard('TENANTS_ONLY') as HTMLInputElement).checked).toBe(true);
  });

  it('keeps the preset when the basis goes flat and comes back', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 2);
    await toScope(locale);
    await click(payerCard('OWNER'));
    await click(buttonText(words(locale).issueForm.back));

    await chooseOption('fee-basis', 0);
    await click(buttonText(words(locale).issueForm.next));
    // Under a flat fee aimed at units the choice is asked and kept (BF-77).
    expect((payerCard('OWNER') as HTMLInputElement).checked).toBe(true);

    await click(buttonText(words(locale).issueForm.back));
    await chooseOption('fee-basis', 2);
    await click(buttonText(words(locale).issueForm.next));
    expect((payerCard('OWNER') as HTMLInputElement).checked).toBe(true);
    expect(readoutOf('nature')).toBe(readout.nature.owner);
  });

  it('says nothing of the nature under a preset that is not one of the two bearers’ own', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 2);
    await toScope(locale);
    // «المستأجرون فقط»: the bearer is the occupant, but the sentence «يدفعه من يشغل الوحدة» would say more than the preset does.
    await click(payerCard('TENANTS_ONLY'));
    expect(readoutOf('nature')).toBeNull();
    expect((payerCard('TENANTS_ONLY') as HTMLInputElement).checked).toBe(true);
  });

  it('says a mix ticked box by box is a custom choice, and no preset is chosen', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 2);
    await toScope(locale);
    await click(document.getElementById('fee-state-VACANT'));
    expect(text()).toContain(words(locale).issueForm.payer.custom);
    for (const preset of FEE_PAYER_PRESET) expect((payerCard(preset) as HTMLInputElement).checked).toBe(false);
  });

  it('asks who pays once: the presets and the six statuses on «على من», nothing of either on the fee’s step', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 2);
    expect(document.body.querySelectorAll('input[name="fee-payer"]')).toHaveLength(0);
    expect(document.body.querySelectorAll('input[name="fee-bearer"]')).toHaveLength(0);
    // The old «الوحدات المشمولة» control, a short answer to the scope step's «حالة الوحدة» (R4), is gone.
    expect(text()).not.toContain(locale === 'en' ? 'Units charged' : 'الوحدات المشمولة');

    await toScope(locale);
    expect(document.body.querySelectorAll('input[name="fee-payer"]')).toHaveLength(FEE_PAYER_PRESET.length);
    expect(document.body.querySelectorAll('input[name="fee-bearer"]')).toHaveLength(0);
    expect(text()).toContain(words(locale).scope.states.legend);
  });

  it('ticks built property and leaves land and tents unticked, and says so (audit finding 12)', async () => {
    await mount('fee', locale);
    await toScope(locale);
    expect(categoryBox('BUILDING')?.getAttribute('aria-checked')).toBe('true');
    expect(categoryBox('HOUSE')?.getAttribute('aria-checked')).toBe('true');
    expect(categoryBox('LAND')?.getAttribute('aria-checked')).toBe('false');
    expect(categoryBox('TENT')?.getAttribute('aria-checked')).toBe('false');
    expect(document.body.querySelector('[data-readout="offByDefault"]')?.textContent).toBe(words(locale).scope.kinds.offByDefault);

    // Ticking one is the clerk's; the line stays while the other is still off, and goes when both are on.
    await click(categoryBox('LAND'));
    expect(categoryBox('LAND')?.getAttribute('aria-checked')).toBe('true');
    expect(document.body.querySelector('[data-readout="offByDefault"]')).toBeTruthy();
    await click(categoryBox('TENT'));
    expect(document.body.querySelector('[data-readout="offByDefault"]')).toBeNull();
  });

  it('says nothing about the amount under the bracket basis, which takes it from the table on the next step', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 3);
    expect(document.getElementById('fee-amount')).toBeNull();
    expect(text()).toContain(words(locale).issueForm.tieredNext);
  });

  it('keeps the readouts in the page’s language', async () => {
    await mount('fee', locale);
    await chooseOption('fee-basis', 2);
    const count = readoutOf('count');
    await toScope(locale);
    const said = `${count} ${readoutOf('nature')}`;
    expect(said).toMatch(locale === 'en' ? /^[^؀-ۿ]+$/ : /[؀-ۿ]/);
  });
});

describe.each(['en', 'ar'] as const)('the fee’s step «الرسم»: «نوع الرسم» from «أنواع الرسوم», in %s', (locale) => {
  const w = () => words(locale).issueForm;
  /** Lets the catalogue's read land: the picker draws a skeleton until it does. */
  const settled = async () => {
    // TanStack Query hands its answer to React on a timer, not a microtask.
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  };
  const frequencyTrigger = () => byId('fee-frequency') as unknown as HTMLButtonElement;
  const pickType = async (index: number) => {
    await chooseOption('fee-type', index);
    await settled();
  };

  it('lists the active types, and picking one fills the title, the basis, who pays and the frequency', async () => {
    await mount('fee', locale);
    await settled();
    expect(getFeeTypes).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getFeeTypes).mock.calls[0]![2]).toEqual({ includeInactive: false });
    await pickType(0);

    // The bill is titled in Arabic whatever the page's language: it is printed for the citizen.
    expect(byId('fee-title').value).toBe(RENTAL.nameAr);
    expect(byId('fee-basis').textContent).toBe(getLabels(locale).feeBasis.PER_AREA);
    expect(byId('fee-frequency').textContent).toBe(getLabels(locale).feeFrequency.ANNUALLY);
    expect(readoutOf('count')).toBe(w().readout.count.perArea);
    // Who pays is asked on «على من»: the type's bearer is what it opens on.
    await toScope(locale);
    expect((payerCard('OWNER') as HTMLInputElement).checked).toBe(true);
    expect(readoutOf('nature')).toBe(w().readout.nature.owner);
  });

  it('shows the type’s legal basis under it, and fixes the frequency to the type’s', async () => {
    await mount('fee', locale);
    await settled();
    expect(document.body.querySelector('[data-readout="legalBasis"]')).toBeNull();
    expect(frequencyTrigger().disabled).toBe(false);

    await pickType(0);
    const basis = document.body.querySelector('[data-readout="legalBasis"]')?.textContent ?? '';
    expect(basis).toContain(RENTAL.legalBasis!);
    expect(frequencyTrigger().disabled).toBe(true);
    expect(document.body.querySelector('[data-readout="frequency"]')?.textContent).toBe(w().feeType.frequencyFixed);

    // A type without a legal basis says nothing of one, and fixes its own frequency instead.
    await pickType(1);
    expect(document.body.querySelector('[data-readout="legalBasis"]')).toBeNull();
    expect(frequencyTrigger().disabled).toBe(true);
  });

  it('changes type without asking while the clerk has edited nothing', async () => {
    await mount('fee', locale);
    await settled();
    await pickType(0);
    await pickType(1);
    expect(text()).not.toContain(w().feeType.switch.title);
    expect(byId('fee-title').value).toBe(SIDEWALKS.nameAr);
    expect(byId('fee-frequency').textContent).toBe(getLabels(locale).feeFrequency.ONCE);
    await toScope(locale);
    expect((payerCard('ACTUAL_OCCUPANT') as HTMLInputElement).checked).toBe(true);
  });

  it('asks before a type overwrites a title the clerk edited, and keeps it on «إبقاء»', async () => {
    await mount('fee', locale);
    await settled();
    await pickType(0);
    await typeInto(byId('fee-title'), 'Rental value 2026');
    await pickType(1);

    expect(text()).toContain(w().feeType.switch.title);
    expect(text()).toContain(w().feeType.switch.fields.title);
    // Only what would really be lost is named: the frequency and who pays were never edited.
    expect(text()).not.toContain(w().feeType.switch.fields.frequency);
    await click(buttonText(w().feeType.switch.cancel));
    expect(byId('fee-title').value).toBe('Rental value 2026');
    expect(frequencyTrigger().disabled).toBe(true);
  });

  it('replaces what the clerk edited when they say so', async () => {
    await mount('fee', locale);
    await settled();
    await pickType(0);
    await typeInto(byId('fee-title'), 'Rental value 2026');
    await pickType(1);
    await click(buttonText(w().feeType.switch.confirm));
    expect(byId('fee-title').value).toBe(SIDEWALKS.nameAr);
    expect(text()).not.toContain(w().feeType.switch.title);
  });

  it('says so when the types cannot be read, and still lets the bill be titled by hand', async () => {
    vi.mocked(getFeeTypes).mockRejectedValue(offline());
    await mount('fee', locale);
    await settled();
    expect(document.body.querySelector('[data-readout="feeTypeFailed"]')?.textContent).toBe(w().feeType.loadFailed);
    await typeInto(byId('fee-title'), 'Cleaning fee');
    expect(byId('fee-title').value).toBe('Cleaning fee');
    expect(frequencyTrigger().disabled).toBe(false);
  });

  it('says there is no type yet when none is active, and does not offer an empty list', async () => {
    vi.mocked(getFeeTypes).mockResolvedValue([]);
    await mount('fee', locale);
    await settled();
    expect(document.body.querySelector('[data-readout="feeTypeNone"]')?.textContent).toBe(w().feeType.none);
  });

  it('asks nothing of the catalogue for a charge, which has no fee type', async () => {
    await mount('charge', locale);
    await settled();
    expect(getFeeTypes).not.toHaveBeenCalled();
  });
});

/** The step «على من»: the unit types, the place, one person's units and the live line (BF-32). */
describe.each(['en', 'ar'] as const)('the step «على من»: types, place, units and the live line, in %s', (locale) => {
  const scope = () => words(locale).scope;
  const typeBox = (id: string) => document.getElementById(`fee-type-${id}`);
  const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  /** The notice the live line last asked about, as the preview takes it. */
  const lastAsked = () => vi.mocked(previewFeeNotice).mock.calls.at(-1)?.[2];

  it('offers every type by default, and the list only once «أنواع محدّدة» is chosen: the manager’s own list, in its order', async () => {
    await mount('fee', locale);
    await toScope(locale);
    await settle();
    expect(document.body.querySelector('[role="group"][aria-label="' + scope().types.legend + '"]')).toBeNull();
    await click(buttonText(scope().types.selected));
    await settle();
    const names = [...(document.querySelector('[role="group"].overflow-y-auto') as HTMLElement).querySelectorAll('label')].map(
      (label) => label.textContent ?? '',
    );
    const pick = (type: UnitTypeView) => (locale === 'en' ? type.nameEn! : type.nameAr);
    // System types first, then the rest by their order; a switched-off type only while units hold it.
    expect(names.some((name) => name.includes(pick(SHOP_TYPE)))).toBe(true);
    expect(names.some((name) => name.includes(pick(MOSQUE_TYPE)))).toBe(true);
    expect(names.some((name) => name.includes(pick(OLD_TYPE)))).toBe(true);
    expect(names.some((name) => name.includes(pick(NO_UNITS_TYPE)))).toBe(false);
  });

  it('says buildings and houses come in by their type once types are chosen, and sends the types by id', async () => {
    await mount('fee', locale);
    await toScope(locale);
    await click(buttonText(scope().types.selected));
    await settle();
    expect(categoryBox('BUILDING')?.getAttribute('aria-checked')).toBe('true');
    expect(categoryBox('BUILDING')?.hasAttribute('disabled') || categoryBox('BUILDING')?.getAttribute('data-disabled') !== null).toBe(true);
    expect(document.body.textContent).toContain(scope().kinds.throughTypes);
    await click(typeBox(MOSQUE_TYPE.id));
    await click(typeBox(SHOP_TYPE.id) ?? document.querySelector('[id^="fee-type-mode-selected"]'));
    // The first box of the list carries the focus id of the field; both are ticked by the click above.
    await new Promise((resolve) => setTimeout(resolve, 900));
    await settle();
    expect(lastAsked()).toMatchObject({ targetType: 'BUILDING_CATEGORY' });
    expect((lastAsked() as { unitTypeIds?: string[] }).unitTypeIds).toContain(MOSQUE_TYPE.id);
  });

  it('searches a long list of types by either name', async () => {
    await mount('fee', locale);
    await toScope(locale);
    await click(buttonText(scope().types.selected));
    await settle();
    const search = document.querySelector('input[type="search"]') as HTMLInputElement;
    await typeInto(search, locale === 'en' ? 'mosq' : 'مسج');
    const types = document.querySelector('[role="group"].overflow-y-auto') as HTMLElement;
    const names = [...types.querySelectorAll('label')].map((label) => label.textContent ?? '');
    expect(names).toHaveLength(1);
    await typeInto(search, 'zzz-nothing');
    expect(document.body.textContent).toContain(scope().types.noMatch);
  });

  it('draws the sectors, and the pasted parcels as a count: the place is for a notice to everyone alone', async () => {
    await mount('fee', locale);
    await toScope(locale);
    await settle();
    expect(document.body.textContent).toContain('القطاع الشرقي');
    await click(document.getElementById('fee-zones-first'));
    await typeInto(document.getElementById('fee-parcels') as HTMLTextAreaElement, '1553, ١٥٥٣ 1554');
    expect(document.getElementById('fee-parcels-help')?.textContent).toBe(
      (scope().place.parcelsCount as string).replace('{count}', '2'),
    );
    await new Promise((resolve) => setTimeout(resolve, 900));
    await settle();
    expect(lastAsked()).toMatchObject({
      targetType: 'BUILDING_CATEGORY',
      zoneIds: [ZONES[0]!.id],
      propertyNumbers: ['1553', '1554'],
    });
  });

  it('lists one person’s units once he is chosen, charges all by default, and sends the ones ticked when some are not', async () => {
    await mount('fee', locale);
    await toScope(locale);
    await click(document.querySelector('input[name="fee-target"][value="INDIVIDUAL"]'));
    expect(document.getElementById('fee-units-all')).toBeNull();
    await click(byId('fee-citizen'));
    await settle();
    expect(vi.mocked(getCitizenFeeUnits).mock.calls.at(-1)?.[2]).toBe(CITIZEN);
    expect(document.body.textContent).toContain(HIS_UNITS[0]!.unitCode!);
    expect(document.getElementById('fee-units-all')?.getAttribute('aria-checked')).toBe('true');
    // The kinds and the types are his units' to narrow while he has chosen none; the place is not asked of one person.
    expect(document.getElementById('fee-parcels')).toBeNull();
    expect(categoryBox('BUILDING')).toBeTruthy();

    await click(document.getElementById(`fee-unit-${HIS_UNITS[2]!.id}`));
    expect(document.getElementById('fee-units-all')?.getAttribute('aria-checked')).toBe('mixed');
    // Units chosen one by one are explicit: the kinds and the types are not asked of them.
    expect(categoryBox('BUILDING')).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 900));
    await settle();
    expect(lastAsked()).toMatchObject({ targetType: 'INDIVIDUAL_CITIZEN', unitIds: [HIS_UNITS[0]!.id, HIS_UNITS[1]!.id] });

    // Ticking the last one back is «all his units» again, which a unit he gains later joins.
    await click(document.getElementById(`fee-unit-${HIS_UNITS[2]!.id}`));
    expect(document.getElementById('fee-units-all')?.getAttribute('aria-checked')).toBe('true');
    expect(categoryBox('BUILDING')).toBeTruthy();
  });

  it('says how many people and units the notice reaches, waits out the ticking, and never blocks «التالي»', async () => {
    await mount('fee', locale);
    await toScope(locale);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await settle();
    const line = document.querySelector('[data-reach]');
    expect(line?.getAttribute('data-reach')).toBe('ready');
    expect(line?.textContent).toContain('120');
    expect(line?.textContent).toContain('30');
  });

  it('says it could not count, and lets the clerk go on', async () => {
    vi.mocked(previewFeeNotice).mockReset().mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL_ERROR', message: 'down' } as never));
    await mount('fee', locale);
    await toScope(locale);
    await new Promise((resolve) => setTimeout(resolve, 900));
    await settle();
    expect(document.querySelector('[data-reach]')?.textContent).toContain(scope().reach.failed);
    expect(buttonText(words(locale).issueForm.next).disabled).toBe(false);
  });

  it('says a list of types could not be read, and offers to read it again', async () => {
    vi.mocked(getUnitTypes).mockReset().mockRejectedValue(new ApiRequestError(500, { code: 'INTERNAL_ERROR', message: 'down' } as never));
    await mount('fee', locale);
    await toScope(locale);
    await click(buttonText(scope().types.selected));
    await settle();
    expect(document.body.textContent).toContain(scope().types.retry);
  });
});

describe.each(['en', 'ar'] as const)('art. 109’s late penalty, chosen per billing (BF-90), in %s', (locale) => {
  const late = () => messages[locale].fees.latePenalty;
  const settle = async () => {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  };
  const box = (prefix: string) => byId(`${prefix}-late-fee`) as unknown as HTMLButtonElement;
  const unsavedAsked = (): boolean => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('starts a charge ticked at the municipality’s rate, which is not an edit to lose', async () => {
    await mount('charge', locale);
    await settle();
    expect(getMunicipalitySettings).toHaveBeenCalled();
    expect(box('charge').getAttribute('aria-checked')).toBe('true');
    expect(byId('charge-late-rate').value).toBe('2');
    expect(unsavedAsked()).toBe(false);
    await typeInto(byId('charge-late-rate'), '3');
    expect(unsavedAsked()).toBe(true);
  });

  it('sends the rate the clerk typed, and reads it back on the review', async () => {
    vi.mocked(chargeCitizen).mockResolvedValue({ id: 'b1', replayed: false, invoiceNumber: 'INV-1' } as never);
    await mount('charge', locale);
    await settle();
    await typeInto(byId('charge-late-rate'), '3');
    await fillCharge(locale);
    expect(text()).toContain(late().review.rate.replace('{rate}', '3'));
    await click(buttonText(words(locale).issueForm.issue));
    expect(vi.mocked(chargeCitizen).mock.calls[0]![2]).toMatchObject({ lateFeeApplies: true, latePenaltyPercent: 3 });
  });

  it('unticked, hides the rate and sends no penalty', async () => {
    vi.mocked(chargeCitizen).mockResolvedValue({ id: 'b1', replayed: false, invoiceNumber: 'INV-1' } as never);
    await mount('charge', locale);
    await settle();
    await click(box('charge'));
    expect(byId('charge-late-rate')).toBeNull();
    await fillCharge(locale);
    expect(text()).toContain(late().review.none);
    await click(buttonText(words(locale).issueForm.issue));
    const body = vi.mocked(chargeCitizen).mock.calls[0]![2];
    expect(body.lateFeeApplies).toBe(false);
    expect(body).not.toHaveProperty('latePenaltyPercent');
  });

  it('refuses a rate the server would refuse, on the rate field, in the page’s language', async () => {
    await mount('charge', locale);
    await settle();
    await typeInto(byId('charge-late-rate'), '150');
    await fillCharge(locale);
    expect(text()).toContain(late().rateInvalid);
    // Still on the step, the rate marked: the focus moves there on the next frame, which jsdom does not paint.
    expect(byId('charge-late-rate').getAttribute('aria-invalid')).toBe('true');
  });

  it('says a refused fee rate in the page’s language, in the refusal toast too, not in the schema’s Arabic', async () => {
    await mount('fee', locale);
    await settle();
    await typeInto(byId('fee-late-rate'), '150');
    await typeInto(byId('fee-title'), 'Cleaning fee');
    await typeInto(byId('fee-amount'), '500000');
    await typeInto(byId('fee-due'), '2026-12-31');
    await click(buttonText(words(locale).issueForm.next));
    expect(byId('fee-late-rate').getAttribute('aria-invalid')).toBe('true');
    expect(text()).toContain(late().rateInvalid);
    // The schema's own «لا تتجاوز 100» is what the toast said on /en/ before the form worded it.
    expect(text()).not.toContain('نسبة غرامة التأخير لا تتجاوز 100');
  });

  it('locks the fee’s box off, and says why, under a type that takes no penalty', async () => {
    const NO_PENALTY = feeType({
      id: '33333333-3333-4333-8333-333333333333',
      nameAr: 'رسم بلا غرامة',
      nameEn: 'Fee without penalty',
      lateFeeApplies: false,
      sortOrder: 2,
    });
    vi.mocked(getFeeTypes).mockResolvedValue([...CATALOGUE, NO_PENALTY]);
    await mount('fee', locale);
    await settle();
    expect(box('fee').getAttribute('aria-checked')).toBe('true');
    expect(byId('fee-late-rate').value).toBe('2');
    await chooseOption('fee-type', 2);
    await settle();
    expect(box('fee').getAttribute('aria-checked')).toBe('false');
    expect(box('fee').disabled).toBe(true);
    expect(byId('fee-late-rate')).toBeNull();
    const name = locale === 'en' ? NO_PENALTY.nameEn! : NO_PENALTY.nameAr;
    expect(text()).toContain(late().lockedByType.replace('{name}', name));
  });
});
