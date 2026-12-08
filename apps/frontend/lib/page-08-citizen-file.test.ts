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
  getCitizenProfile,
  getMunicipalitySettings,
  getTenantConfig,
  type CitizenProfile,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { HeaderBackContext, type HeaderBack } from '@/components/admin/header-back-link';
import CitizenProfilePage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/[citizenId]/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 2: the net under the citizen file (`citizens/[citizenId]`), written against
  the page before its words, reads and sections moved. It mounts the real page in both languages and reads it whole —
  every word, then every aria-label, placeholder and title, in document order — for a household with everything on it
  (open fields, notes and papers on its newest application, an older one, tenants past and present in its properties,
  every kind of bill), a non-resident owner's record that keeps what it held as a household, an estate, a deactivated
  file with no bills, a file that does not exist and a read that failed; as the manager and as a viewer.
  `lib/__fixtures__/page-08-citizen-file.json` holds what it said:

    UPDATE_PAGE_08_CITIZEN_FILE=1 pnpm --filter @mechanization/frontend test -- page-08-citizen-file

  The merge widgets, the activity trail, the completion and unlink dialogs, the receipt and the bulk bar are stood in
  for; they have their own tests or reads. The test runner's React is 18.3, which has no `use`; the test stands one in.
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
  useParams: () => ({ tenant: 't', locale: nav.locale, adminPath: 'a', citizenId: 'c1' }),
  usePathname: () => `/t/${nav.locale}/a/citizens/c1`,
  useSearchParams: () => new URLSearchParams(),
}));
const session = vi.hoisted(() => ({ value: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } } }));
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
  // No credit on these files (BF-74): the section draws nothing, as for anyone who never had one.
  getCitizenCredits: vi.fn(async () => ({ credits: [], balance: [] })),
}));
vi.mock('@/components/admin/citizen-merges', async () => {
  const { createElement: h } = await import('react');
  return {
    useCitizenMerges: () => ({ merges: null, reload: () => {} }),
    CitizenMergeNotes: () => null,
    MergeWithAnotherButton: () => h('button', { type: 'button', 'data-merge': true }, 'merge'),
  };
});
vi.mock('@/components/admin/activity-trail', () => ({ ActivityTrail: () => null }));
vi.mock('@/components/admin/complete-record-dialog', () => ({ CompleteRecordDialog: () => null }));
vi.mock('@/components/admin/landlord-unlink-dialog', () => ({ LandlordUnlinkDialog: () => null }));
vi.mock('@/components/admin/payment-receipt', () => ({ PaymentReceipt: () => null }));
vi.mock('@/components/admin/bulk-settle/bulk-settle-bar', () => ({ BulkSettleBar: () => null }));

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-citizen-file.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_CITIZEN_FILE);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

const card = (patch: Record<string, unknown> = {}) => ({
  id: 'p1',
  neighborhood: 'الحي الشرقي',
  propertyNumber: '498',
  propertyType: 'BUILDING',
  occupancyType: 'OWNER',
  landlordName: null,
  landlordPhone: null,
  unitStatus: null,
  buildingName: 'مبنى الزهراء',
  unitType: null,
  landType: null,
  floor: null,
  side: null,
  tentLocation: null,
  unitArea: null,
  shares: null,
  sharedRights: [],
  latitude: 33.27,
  longitude: 35.2,
  buildingId: 'b1',
  buildingCode: 'X-498-A',
  buildingPostedNumber: '12',
  unitCount: 1,
  units: [],
  ...patch,
});
const bill = (patch: Record<string, unknown>) => ({
  id: 'b0',
  title: 'رسم القيمة التأجيرية',
  amount: 300_000,
  paidAmount: 0,
  remaining: 300_000,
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
const HOUSEHOLD = {
  id: 'c1',
  fullName: 'محمد أحمد خليل',
  motherName: 'فاطمة سعد',
  phone: '70123456',
  whatsapp: '70123456',
  hasNoPhone: false,
  contactPhone: '71222333',
  gender: 'MALE',
  nationality: 'لبنانية',
  isLebanese: true,
  residencyNumber: null,
  residentStatus: 'VILLAGE_RESIDENT',
  identityDocType: 'NATIONAL_ID',
  identityDocNumber: '000123',
  civilRecordNumber: '48',
  totalRegisteredMembers: 6,
  actualHouseholdMembers: 4,
  maritalStatus: 'MARRIED',
  bloodType: 'A_POS',
  referenceNumber: 'BZR-2608-5HLQBM',
  residence: 'RESIDENT',
  residencePlace: null,
  localContactName: null,
  localContactPhone: null,
  registeredAt: '2026-08-01T10:00:00.000Z',
  isActive: true,
  registrations: [
    {
      id: 'r2',
      referenceNumber: 'REG-2611-0002',
      submittedAt: '2026-11-02T10:00:00.000Z',
      status: 'REQUIRES_REVIEW',
      flags: [
        { path: 'personal.motherName', reason: 'لم يذكرها المواطن' },
        { path: 'properties.0.propertyNumber', reason: 'لا يعرف رقم العقار' },
      ],
      notes: 'الباب الخلفي مغلق.\nالاتصال بعد الظهر.',
      properties: [card()],
      documents: [
        { id: 'd1', type: 'IDENTITY', mimeType: 'image/jpeg', sizeBytes: 120_000, propertyEntryId: null, createdAt: '2026-11-02T10:00:00.000Z' },
      ],
    },
    {
      id: 'r1',
      referenceNumber: 'REG-2608-0001',
      submittedAt: '2026-08-01T10:00:00.000Z',
      status: 'PENDING',
      flags: [],
      notes: null,
      properties: [card({ id: 'p0', endedAt: '2026-10-01', propertyNumber: '12' })],
      documents: [],
    },
  ],
  landlordOf: [
    {
      propertyEntryId: 'e1',
      occupancyType: 'TENANT',
      tenant: { id: 'c9', name: 'هدى صالح', referenceNumber: 'BZR-2609-AAAAAA' },
      buildingName: 'مبنى الزهراء',
      buildingCode: 'X-498-A',
      propertyNumber: '498',
      unitCodes: ['X-498-A-01'],
      linkedAt: '2026-09-01T10:00:00.000Z',
      endedAt: null,
    },
    {
      propertyEntryId: 'e2',
      occupancyType: 'FREE_OCCUPANT',
      tenant: { id: 'c8', name: 'رنا خليل', referenceNumber: null },
      buildingName: null,
      buildingCode: null,
      propertyNumber: '498',
      unitCodes: [],
      linkedAt: null,
      endedAt: '2026-10-15T10:00:00.000Z',
    },
  ],
  payments: [
    bill({ id: 'b1' }),
    bill({ id: 'b2', title: 'رسم النفايات', amount: 50_000, remaining: 50_000, paymentStatus: 'OVERDUE', dueDate: '2026-10-01' }),
    bill({ id: 'b3', title: 'رسم الإنارة', paymentStatus: 'PENDING_REVIEW' }),
    bill({ id: 'b4', title: 'رسم ترخيص', amount: 80_000, paidAmount: 80_000, remaining: 0, paymentStatus: 'PAID', paidAt: '2026-11-10T10:00:00.000Z' }),
  ],
  fees: { feesTotal: 730_000, paidTotal: 80_000, outstandingTotal: 650_000, overdueTotal: 50_000, overdueCount: 1, pendingReviewCount: 1 },
} as unknown as CitizenProfile;
const OWNER_ABROAD = {
  ...HOUSEHOLD,
  id: 'c1',
  fullName: 'كمال بيطار',
  residence: 'NON_RESIDENT_OWNER',
  residencePlace: 'أبيدجان',
  localContactName: 'سامي بيطار',
  localContactPhone: '76111222',
  contactPhone: null,
  registrations: [{ ...HOUSEHOLD.registrations[1]!, id: 'r9', properties: [card()] }],
  landlordOf: [],
  payments: [],
  fees: { feesTotal: 0, paidTotal: 0, outstandingTotal: 0, overdueTotal: 0, overdueCount: 0, pendingReviewCount: 0 },
} as unknown as CitizenProfile;
const ESTATE = {
  ...OWNER_ABROAD,
  fullName: 'ورثة المرحوم جميل نصر',
  residence: 'ESTATE',
  residencePlace: null,
  motherName: null,
  gender: null,
  bloodType: null,
  nationality: null,
  residentStatus: null,
  identityDocNumber: null,
  civilRecordNumber: null,
  maritalStatus: null,
  totalRegisteredMembers: null,
  actualHouseholdMembers: null,
} as unknown as CitizenProfile;
const DEACTIVATED = {
  ...HOUSEHOLD,
  isActive: false,
  phone: null,
  whatsapp: null,
  hasNoPhone: true,
  contactPhone: null,
  motherName: null,
  registrations: [{ ...HOUSEHOLD.registrations[1]!, properties: [] }],
  landlordOf: [],
  payments: [],
  fees: { feesTotal: 0, paidTotal: 0, outstandingTotal: 0, overdueTotal: 0, overdueCount: 0, pendingReviewCount: 0 },
} as unknown as CitizenProfile;

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

/** The way back the page hands the shell's header (`HeaderBackLink` draws nothing itself). */
let back: HeaderBack | null = null;
const setBack = (next: HeaderBack | null | ((current: HeaderBack | null) => HeaderBack | null)) => {
  back = typeof next === 'function' ? next(back) : next;
};

async function mount(locale: 'ar' | 'en'): Promise<QueryClient> {
  nav.locale = locale;
  // A coded refusal is worded in the page's language, which `ApiRequestError` reads from `<html lang>`.
  document.documentElement.lang = locale;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), {
    __value: { tenant: 't', locale, adminPath: 'a', citizenId: 'c1' },
  });
  const page = createElement(CitizenProfilePage, { params: params as never });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(
            HeaderBackContext.Provider,
            { value: setBack as never },
            createElement(ToastProvider, null, createElement(TooltipProvider, null, page)),
          ),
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
const buttons = (words: string[]) =>
  [...document.body.querySelectorAll('button')].filter((node) => words.some((word) => node.textContent?.trim() === word));
/** The server's answer for an id with no file (`CitizenController.getById`). Built when read, in the page's language. */
const notFound = () => new ApiRequestError(404, { code: 'CITIZEN_NOT_FOUND', message: 'This citizen could not be found.' } as never);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  sessionStorage.clear();
  back = null;
  session.value = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
  nav.push.mockReset();
  nav.replace.mockReset();
  vi.mocked(getCitizenProfile).mockReset().mockResolvedValue(HOUSEHOLD);
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue({ name: 'Bazourieh', nameAr: 'البازورية' } as never);
  vi.mocked(getMunicipalitySettings).mockReset().mockResolvedValue({ governorate: 'الجنوب', contactPhone: '07 1' } as never);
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

describe('the citizen file, in both languages (the net)', () => {
  for (const locale of LOCALES) {
    it(`a household with everything on it, as the manager, in ${locale}`, async () => {
      // The folded sections are `<details>`: what they hold is in the page, and read, while shut.
      await mount(locale);
      check(`file-household-${locale}`);
    });

    it(`a household, as a viewer, in ${locale}`, async () => {
      session.value = { token: 'tok', user: { id: 'me', role: 'VIEWER', name: 'Rima' } };
      await mount(locale);
      check(`file-household-viewer-${locale}`);
    });

    it(`a non-resident owner's record that keeps its household data, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockResolvedValue(OWNER_ABROAD);
      await mount(locale);
      check(`file-owner-abroad-${locale}`);
    });

    it(`an estate, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockResolvedValue(ESTATE);
      await mount(locale);
      check(`file-estate-${locale}`);
    });

    it(`a deactivated file with no bills, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockResolvedValue(DEACTIVATED);
      await mount(locale);
      check(`file-deactivated-${locale}`);
    });

    it(`a file that does not exist, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockImplementation(async () => {
        throw notFound();
      });
      await mount(locale);
      check(`file-not-found-${locale}`);
    });

    it(`a read that failed, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`file-failed-${locale}`);
    });
  }

  it('reads the file, the municipality and its settings', async () => {
    await mount('ar');
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c1');
    expect(getTenantConfig).toHaveBeenCalledWith('t');
    expect(getMunicipalitySettings).toHaveBeenCalledWith('t', 'tok');
  });

  it('shows more than six tenants only on request', async () => {
    const many = Array.from({ length: 8 }, (_, index) => ({
      ...HOUSEHOLD.landlordOf![0]!,
      propertyEntryId: `e${index}`,
      tenant: { id: `t${index}`, name: `مستأجر ${index}`, referenceNumber: null },
    }));
    vi.mocked(getCitizenProfile).mockResolvedValue({ ...HOUSEHOLD, landlordOf: many });
    await mount('en');
    expect(document.body.textContent).not.toContain('مستأجر 7');
    await act(async () => buttons(['Show all 8'])[0]!.click());
    await settle();
    expect(document.body.textContent).toContain('مستأجر 7');
  });
});

/*
  The page contract's reads (PAGE-08 part 2): the file is a `useStaffQuery` under the key every other screen that changes
  it invalidates, drawn through `readView`. Each case fails on the page before it: that page read the file once, in an
  effect, under no key, and said a failed read as an alert with a link to the dashboard.
*/
describe('the citizen file reads through the cache (the contract)', () => {
  it('is read again when another screen changes the file', async () => {
    const client = await mount('en');
    expect(getCitizenProfile).toHaveBeenCalledTimes(1);
    // The cash page, «العقارات» and the bulk settlement invalidate this key after a write.
    await act(async () => client.invalidateQueries({ queryKey: ['citizen-profile', 't', 'c1'] }));
    await settle();
    expect(getCitizenProfile).toHaveBeenCalledTimes(2);
  });

  it('keeps the file on screen when a re-read fails, and says so', async () => {
    const client = await mount('en');
    vi.mocked(getCitizenProfile).mockRejectedValue(new Error('boom'));
    await act(async () => client.invalidateQueries({ queryKey: ['citizen-profile', 't', 'c1'] }));
    await settle();
    const text = document.body.textContent ?? '';
    expect(text).toContain(HOUSEHOLD.fullName);
    expect(text).toContain(en.common.refreshFailed);
    expect(text).toContain(en.citizenFile.page.loadFailed);
    vi.mocked(getCitizenProfile).mockResolvedValue(HOUSEHOLD);
    await act(async () => buttons([en.common.retry])[0]!.click());
    await settle();
    expect(document.body.textContent).not.toContain(en.common.refreshFailed);
  });

  it('offers a retry when the first read fails, and leads back to the register', async () => {
    vi.mocked(getCitizenProfile).mockRejectedValueOnce(new Error('boom'));
    await mount('en');
    expect(document.body.textContent).not.toContain(HOUSEHOLD.fullName);
    expect(back).toEqual({ fallbackHref: '/t/en/a/citizens', label: en.citizenFile.page.back });
    await act(async () => buttons([en.errorState.retry])[0]!.click());
    await settle();
    expect(document.body.textContent).toContain(HOUSEHOLD.fullName);
  });

  it('says a file that does not exist in the server\'s words, with nothing to retry', async () => {
    vi.mocked(getCitizenProfile).mockImplementation(async () => {
      throw notFound();
    });
    await mount('en');
    expect(document.body.textContent).toContain(en.errors.CITIZEN_NOT_FOUND);
    expect(buttons([en.errorState.retry])).toHaveLength(0);
  });
});
