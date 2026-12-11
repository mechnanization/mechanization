// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import {
  ApiRequestError,
  getMyPayments,
  getMySummary,
  startWhishCheckout,
  type CitizenPaymentItem,
  type CitizenProfileProperty,
  type CitizenProfileUnit,
  type MyCitizenSummary,
} from '@/lib/api-client';
import { clearSession, loadSession } from '@/lib/session';
import { signOutCitizen } from '@/lib/citizen-sign-out';
import MyFilePage from '@/app/[tenant]/[locale]/(citizen)/my-file/page';

/*
  PAGE-16 (cleanup sprint, 2026-12-01), part 2: «ملفّي», the citizen's whole file, as they read it — written before its
  words moved into messages and the page was split.

  Each state is mounted in both languages and read whole: every word on the page, then every placeholder, aria-label
  and title, in document order. `lib/__fixtures__/page-16-my-file.json` holds what the page said, as text:

    UPDATE_PAGE_16_MY_FILE=1 pnpm --filter @mechanization/frontend test -- page-16-my-file

  rewrites it when the words changed on purpose. «طلباتي» (`MyRequests`) is stood in for: it reads its own list and is
  part 3's. The test runner's React is 18.3, which has no `use`; the test stands one in that reads resolved params.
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
  usePathname: () => '/t/ar/my-file',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/online-payment', () => ({
  get ONLINE_PAYMENT_OPEN() {
    return nav.online;
  },
}));
vi.mock('@/components/citizen/my-requests', () => ({ MyRequests: () => null }));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  loadSession: vi.fn(),
  clearSession: vi.fn(),
}));
vi.mock('@/lib/citizen-sign-out', () => ({ signOutCitizen: vi.fn(async () => undefined) }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getMySummary: vi.fn(),
  getMyPayments: vi.fn(),
  startWhishCheckout: vi.fn(),
  // No credit on these files (BF-74): the card draws nothing, as for anyone who never had one.
  getMyCredits: vi.fn(async () => ({ credits: [], balance: [] })),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'page-16-my-file.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_16_MY_FILE);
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

const unit = (patch: Partial<CitizenProfileUnit>): CitizenProfileUnit =>
  ({
    id: `u-${Math.random().toString(36).slice(2)}`,
    unitId: null,
    unitCode: null,
    unitPostedNumber: null,
    unitType: 'APARTMENT',
    floor: null,
    side: null,
    unitArea: null,
    sharedRights: [],
    unitStatus: null,
    censusUnitStatus: null,
    presenceMonths: [],
    vacancy: null,
    feeExemption: null,
    feeExemptionValidUntil: null,
    ownerBilling: null,
    ...patch,
  }) as CitizenProfileUnit;

const property = (patch: Partial<CitizenProfileProperty>): CitizenProfileProperty =>
  ({
    id: `p-${Math.random().toString(36).slice(2)}`,
    neighborhood: 'الحي الشرقي',
    propertyNumber: '1042',
    propertyType: 'BUILDING',
    occupancyType: 'OWNER',
    landlordName: null,
    landlordPhone: null,
    unitStatus: null,
    buildingName: null,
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
    buildingLifecycleStatus: null,
    unitCount: 0,
    units: [],
    heldUnits: [],
    ...patch,
  }) as CitizenProfileProperty;

const PROPERTIES: CitizenProfileProperty[] = [
  property({
    buildingName: 'بناية النور',
    unitCount: 4,
    units: [
      unit({ unitCode: 'B-1042-2-01', floor: '2', unitArea: 120, side: 'شمالي', sharedRights: ['سطح', 'مصعد'], unitStatus: 'OWNER_OCCUPIED' }),
      unit({ unitPostedNumber: '3أ', floor: '3', censusUnitStatus: 'VACANT', vacancy: { id: 'v1', basis: 'FIELD_INSPECTION', observedAt: '2026-03-01', awaitingConfirmation: false } }),
      unit({ unitType: null, unitStatus: 'SEASONAL', presenceMonths: [7, 8] }),
      unit({ unitType: 'SHOP', feeExemption: 'PLACE_OF_WORSHIP', feeExemptionValidUntil: '2026-12-31' }),
      unit({ unitType: 'OFFICE', feeExemption: 'PUBLIC_FACILITY' }),
      unit({ ownerBilling: { mode: 'BY_SHARES', effectiveMode: 'BY_SHARES', share: { numerator: 1, denominator: 2 } } }),
    ],
  }),
  property({
    propertyType: 'HOUSE',
    unitStatus: 'SEASONAL',
    unitType: 'INDEPENDENT_HOUSE',
    unitArea: 180,
    floor: '0',
    side: 'غربي',
    heldUnits: [
      { unitId: 'h1', unitCode: 'B-1100-0-01', feeExemption: 'OTHER', feeExemptionValidUntil: null, ownerBilling: null },
      { unitId: 'h2', unitCode: 'B-1100-0-02', feeExemption: null, ownerBilling: { mode: 'EQUAL', effectiveMode: 'EQUAL', share: { numerator: 1, denominator: 3 } } },
    ],
  }),
  property({ propertyType: 'LAND', propertyNumber: null, neighborhood: null, landType: 'AGRICULTURAL', shares: 1200 }),
  property({ propertyType: 'LAND', occupancyType: 'TENANT', shares: 600, landType: 'INDUSTRIAL' }),
  property({
    occupancyType: 'TENANT',
    landlordName: 'جورج نصر',
    landlordPhone: '71123456',
    buildingLifecycleStatus: 'WAR_DAMAGED_UNINHABITED',
    propertyNumber: '1300',
  }),
  property({ propertyType: 'TENT', occupancyType: 'FREE_OCCUPANT', tentLocation: 'قرب المدرسة', propertyNumber: null, neighborhood: 'السهل', unitStatus: 'VACANT' }),
];

const HOUSEHOLD: MyCitizenSummary = {
  fullName: 'سامي يوسف حداد',
  referenceNumber: 'BZR-2608-5HLQBM',
  registeredAt: '2026-03-05',
  isActive: false,
  phone: '03123456',
  whatsapp: '70123456',
  gender: 'MALE',
  nationality: null,
  isLebanese: true,
  residentStatus: 'VILLAGE_RESIDENT',
  maritalStatus: 'MARRIED',
  bloodType: null,
  totalRegisteredMembers: 7,
  actualHouseholdMembers: 5,
  identityDocType: 'NATIONAL_ID',
  identityDocNumberMasked: '•••567',
  civilRecordNumberMasked: '•••12',
  motherName: 'مريم خوري',
  residence: 'RESIDENT',
  unestablishedFields: ['phone', 'properties.0.propertyNumber'],
  properties: PROPERTIES,
  payments: [],
  fees: { feesTotal: 0, paidTotal: 0, outstandingTotal: 0, overdueTotal: 50_000, overdueCount: 1, pendingReviewCount: 1 },
} as MyCitizenSummary;

const OTHER_KINDS: Record<string, MyCitizenSummary> = {
  'non-resident': {
    ...HOUSEHOLD,
    isActive: true,
    residence: 'NON_RESIDENT_OWNER',
    residencePlace: 'بيروت',
    localContactName: 'خليل حداد',
    localContactPhone: '76123456',
    nationality: 'فرنسية',
    unestablishedFields: [],
    properties: [],
    fees: { ...HOUSEHOLD.fees, overdueTotal: 0, overdueCount: 0 },
  } as MyCitizenSummary,
  estate: {
    ...HOUSEHOLD,
    isActive: true,
    residence: 'ESTATE',
    fullName: 'ورثة المرحوم يوسف حداد',
    localContactName: 'سامي حداد',
    localContactPhone: '03123456',
    unestablishedFields: [],
    properties: [],
  } as MyCitizenSummary,
  institution: {
    ...HOUSEHOLD,
    isActive: true,
    residence: 'INSTITUTION',
    fullName: 'وقف كنيسة مار جرجس',
    referenceNumber: null,
    localContactName: 'الأب يوحنا',
    localContactPhone: null,
    unestablishedFields: [],
    properties: [],
  } as MyCitizenSummary,
};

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
  bill({ id: 'part', title: 'رسم الأرصفة', paidAmount: 100_000, remaining: 200_000, assessment: { basis: 'FLAT', exemptUnitCount: 1 } as never }),
  bill({ id: 'overdue', title: 'رسم النفايات', amount: 50_000, remaining: 50_000, paymentStatus: 'OVERDUE', dueDate: '2026-10-01' }),
  bill({ id: 'refused', title: 'رسم الإنارة', reviewNote: 'رقم العملية غير موجود في حساب البلدية.' }),
  bill({ id: 'review', title: 'رسم المجارير', paymentStatus: 'PENDING_REVIEW' }),
  bill({ id: 'paid', title: 'رسم ترخيص', amount: 80_000, paidAmount: 80_000, remaining: 0, paymentStatus: 'PAID', paidAt: '2026-11-02', paymentMethod: 'CASH' }),
  bill({ id: 'paid2', title: 'رسم قديم', amount: 20_000, paidAmount: 20_000, remaining: 0, paymentStatus: 'PAID', paidAt: '2026-09-10', paymentMethod: null }),
  bill({ id: 'cancelled', title: 'رسم ملغى', paymentStatus: 'CANCELLED' }),
  bill({ id: 'arr', title: 'متأخرات', invoiceNumber: 'ARR-2611-0001', arrears: arrears({}) as never }),
  bill({ id: 'lump', title: 'رصيد', invoiceNumber: 'ARR-2611-0002', arrears: arrears({ feeType: 'LUMP_SUM', year: 2023 }) as never }),
];

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  nav.online = false;
  nav.push.mockReset();
  nav.replace.mockReset();
  vi.mocked(loadSession).mockReset().mockReturnValue(SESSION as never);
  vi.mocked(clearSession).mockReset();
  vi.mocked(signOutCitizen).mockClear();
  vi.mocked(getMySummary).mockReset().mockResolvedValue(HOUSEHOLD);
  vi.mocked(getMyPayments).mockReset().mockResolvedValue({ items: BILLS } as never);
  vi.mocked(startWhishCheckout).mockReset();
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

async function mount(locale: Locale): Promise<void> {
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
        children: createElement(MyFilePage, { params: params as never }),
      }),
    );
  });
  await settle();
}

/** Every word the citizen reads, then every placeholder, aria-label and title, in document order. */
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

async function click(element: Element | null | undefined): Promise<void> {
  if (!element) throw new Error('nothing to click');
  await act(async () => {
    (element as HTMLElement).click();
  });
  await settle();
}

const buttons = (words: string[]) =>
  [...document.querySelectorAll('button')].filter((button) => words.some((word) => button.textContent?.includes(word)));

describe('«ملفّي»', () => {
  for (const locale of LOCALES) {
    it(`a household's whole file, online payment paused, in ${locale}`, async () => {
      await mount(locale);
      check(`household-${locale}`);
    });

    it(`a household's whole file, online payment open, in ${locale}`, async () => {
      nav.online = true;
      await mount(locale);
      check(`household-online-${locale}`);
    });

    for (const kind of Object.keys(OTHER_KINDS)) {
      it(`a ${kind} file with nothing owed and nothing held, in ${locale}`, async () => {
        vi.mocked(getMySummary).mockResolvedValue(OTHER_KINDS[kind]);
        vi.mocked(getMyPayments).mockResolvedValue({ items: [] } as never);
        await mount(locale);
        check(`${kind}-${locale}`);
      });
    }

    it(`a first read that failed, in ${locale}`, async () => {
      vi.mocked(getMySummary).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`failed-${locale}`);
    });

    it(`a Whish checkout that could not start, in ${locale}`, async () => {
      nav.online = true;
      vi.mocked(startWhishCheckout).mockRejectedValue(new Error('boom'));
      await mount(locale);
      await click(buttons(['Pay with Whish', 'ادفع عبر Whish'])[0]);
      expect(startWhishCheckout).toHaveBeenCalledWith('t', 'tok', 'part');
      check(`whish-failed-${locale}`);
    });
  }

  it('sends a visitor with no citizen session to the front door, and a 401 there too', async () => {
    vi.mocked(loadSession).mockReturnValue(null);
    await mount('ar');
    expect(nav.replace).toHaveBeenCalledWith('/t/ar');
    expect(getMySummary).not.toHaveBeenCalled();
    await act(async () => root!.unmount());
    root = null;

    vi.mocked(loadSession).mockReturnValue(SESSION as never);
    nav.replace.mockReset();
    vi.mocked(getMySummary).mockRejectedValue(new ApiRequestError(401, { code: 'UNAUTHORIZED', message: 'x' } as never));
    await mount('en');
    expect(clearSession).toHaveBeenCalledWith('t');
    expect(nav.replace).toHaveBeenCalledWith('/t/en');
  });

  it('signs out on the server, then goes back to the front door', async () => {
    await mount('ar');
    await click(buttons(['خروج'])[0]);
    expect(signOutCitizen).toHaveBeenCalledWith('t');
    expect(nav.replace).toHaveBeenCalledWith('/t/ar');
  });

  /* What PAGE-16 changed: written to fail on the page before it. */

  it('a first read that failed says so with a retry, never «0 owed» and «fully settled» (PAGE-16)', async () => {
    vi.mocked(getMySummary).mockRejectedValueOnce(new Error('boom'));
    await mount('en');
    const text = document.body.textContent ?? '';
    expect(text).toContain(messages.en.myFile.page.loadFailed);
    expect(text).not.toContain(messages.en.myFile.page.outstandingEmpty);
    expect(text).not.toContain('0 LBP');
    await click(buttons([messages.en.errorState.retry])[0]);
    expect(getMySummary).toHaveBeenCalledTimes(2);
    expect(document.body.textContent).toContain('سامي يوسف حداد');
  });

  it('two presses of «خروج» in one tick end the session once (PAGE-16)', async () => {
    let finish: () => void = () => {};
    vi.mocked(signOutCitizen).mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    await mount('ar');
    const signOut = buttons(['خروج'])[0] as HTMLElement;
    await act(async () => {
      signOut.click();
      signOut.click();
    });
    finish();
    await settle();
    expect(signOutCitizen).toHaveBeenCalledTimes(1);
  });

  it('the page and the pieces it was split into each stay under 600 lines (PAGE-16, CODE-6)', () => {
    const FRONTEND = join(__dirname, '..');
    const pieces = join(FRONTEND, 'components', 'citizen', 'my-file');
    const files = [
      join(FRONTEND, 'app', '[tenant]', '[locale]', '(citizen)', 'my-file', 'page.tsx'),
      ...['payment-list.tsx', 'profile-card.tsx', 'property-row.tsx'].map((file) => join(pieces, file)),
    ];
    for (const file of files) expect(readFileSync(file, 'utf8').split(/\r?\n/).length, file).toBeLessThan(600);
  });
});
