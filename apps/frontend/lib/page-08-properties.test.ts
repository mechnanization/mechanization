// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getBuilding, getCitizenProfile, type BuildingDetail, type CitizenProfile } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import CitizenPropertiesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/[citizenId]/properties/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 3: the net under «عقارات المواطن» (`citizens/[citizenId]/properties`),
  written against the page before its words and sections moved. It mounts the real page in both languages and reads it
  whole — every word, then every aria-label, placeholder and title, in document order; a card's tabs are all in the
  page, the inactive ones made invisible — for a household holding every kind of card: a building it owns, with its
  units (one ended, one seasonal and vacant, one whose card and census disagree), its census record and co-owners; a
  flat it rents from a linked landlord the register does not list as an owner; a flat it occupies, linked to nobody; a
  house; land; and a card that ended. As the manager and as a viewer, filtered to the ended cards, with nothing on file,
  and with a read that failed. `lib/__fixtures__/page-08-properties.json` holds what it said:

    UPDATE_PAGE_08_PROPERTIES=1 pnpm --filter @mechanization/frontend test -- page-08-properties

  The drawing, the three dialogs and the owner-billing summary are stood in; they have their own tests or reads.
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
  return { push, replace, router: { push, replace, back: () => {}, prefetch: () => {} }, locale: 'ar', search: '' };
});
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  useParams: () => ({ tenant: 't', locale: nav.locale, adminPath: 'a', citizenId: 'c1' }),
  usePathname: () => `/t/${nav.locale}/a/citizens/c1/properties`,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
const MANAGER = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
const VIEWER = { token: 'tok', user: { id: 'me', role: 'VIEWER', name: 'Rima' } };
const session = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  clearSession: vi.fn(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getCitizenProfile: vi.fn(),
  getBuilding: vi.fn(),
}));
vi.mock('@/components/admin/property-illustrations', () => ({ PropertyScene: () => null }));
vi.mock('@/components/admin/end-ownership-dialog', () => ({ EndOwnershipDialog: () => null }));
vi.mock('@/components/admin/end-tenancy-dialog', () => ({ EndTenancyDialog: () => null }));
vi.mock('@/components/admin/landlord-unlink-dialog', () => ({ LandlordUnlinkDialog: () => null }));
vi.mock('@/components/admin/owner-billing-panel', async () => {
  const { createElement: h } = await import('react');
  return { OwnerBillingSummary: () => h('span', null, '[owner-billing]') };
});

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-properties.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_PROPERTIES);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

const unit = (patch: Record<string, unknown>) => ({
  id: 'u0',
  unitId: null,
  unitCode: null,
  unitPostedNumber: null,
  unitType: 'APARTMENT',
  floor: null,
  side: null,
  unitArea: null,
  sharedRights: [],
  unitStatus: null,
  ...patch,
});
const card = (patch: Record<string, unknown>) => ({
  id: 'p0',
  neighborhood: null,
  propertyNumber: null,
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
  unitCount: 0,
  units: [],
  ...patch,
});

const OWNED_BUILDING = card({
  id: 'p1',
  neighborhood: 'الحي الشرقي',
  propertyNumber: '498',
  shares: 600,
  sharedRights: ['ممر مشترك', 'خزان'],
  latitude: 33.27,
  longitude: 35.2,
  buildingId: 'b1',
  buildingCode: 'X-498-A',
  buildingPostedNumber: '12',
  unitCount: 3,
  units: [
    unit({
      id: 'l3',
      unitId: 'cu3',
      unitCode: 'X-498-A-0303',
      unitPostedNumber: '7',
      floor: '3',
      side: 'شمال',
      unitArea: 140,
      unitStatus: 'SEASONAL',
      censusUnitStatus: 'SEASONAL',
      presenceMonths: [7, 8],
      ownerLastStayAt: '2026-08-20T10:00:00.000Z',
      vacancyDeclaredAt: '2026-09-01T10:00:00.000Z',
      vacancy: { observedAt: '2026-10-01T10:00:00.000Z', basis: 'FIELD_INSPECTION' },
      owners: [
        { citizenId: 'c1', name: 'محمد أحمد خليل', phone: '70123456', shares: 1200 },
        { citizenId: 'c2', name: 'سعاد خليل', phone: null, hasNoPhone: true, contactPhone: '71999888', shares: 1200 },
      ],
      feeExemption: 'OTHER',
      feeExemptionValidUntil: '2027-01-31',
      ownerBilling: { mode: 'SPLIT', effectiveMode: 'SPLIT', share: { numerator: 1, denominator: 2 } },
    }),
    unit({
      id: 'l1',
      unitId: 'cu1',
      unitCode: 'X-498-A-0001',
      floor: '0',
      unitArea: 90,
      unitStatus: 'OWNER_OCCUPIED',
      censusUnitStatus: 'RENTED',
      sharedRights: ['حديقة'],
      owners: [{ citizenId: 'c1', name: 'محمد أحمد خليل', phone: null, shares: null }],
    }),
    unit({ id: 'l2', unitId: null, unitCode: 'X-498-A-0102', unitType: 'SHOP', endedAt: '2026-06-01T10:00:00.000Z' }),
  ],
  heldUnits: [{ unitId: 'cu9', unitCode: 'X-498-A-0909', feeExemption: 'PLACE_OF_WORSHIP', feeExemptionValidUntil: null, ownerBilling: null }],
});
const RENTED_FLAT = card({
  id: 'p2',
  occupancyType: 'TENANT',
  neighborhood: 'الساحة',
  propertyNumber: '77',
  buildingName: 'بناية النور',
  buildingId: 'b2',
  buildingCode: 'Y-77-A',
  buildingLifecycleStatus: 'UNDER_CONSTRUCTION',
  landlordName: 'جورج حداد',
  landlordNameAsTyped: 'أبو جورج',
  landlordPhone: '03111222',
  landlordCitizenId: 'c7',
  unitCount: 1,
  units: [
    unit({
      id: 'l4',
      unitId: 'cu4',
      unitCode: 'Y-77-A-0201',
      floor: '2',
      unitArea: 110,
      unitStatus: 'RENTED',
      owners: [{ citizenId: 'c8', name: 'إيلي حداد', phone: '76000111', shares: 2400 }],
    }),
  ],
});
const OCCUPIED_FLAT = card({
  id: 'p3',
  occupancyType: 'FREE_OCCUPANT',
  propertyNumber: '78',
  unitCount: 1,
  units: [unit({ id: 'l5', unitCode: null, unitPostedNumber: '4', unitType: null, owners: [{ name: 'رجل من البلدة', shares: null }] })],
});
const HOUSE = card({
  id: 'p4',
  propertyType: 'HOUSE',
  neighborhood: 'الضيعة',
  propertyNumber: null,
  unitType: 'INDEPENDENT_HOUSE',
  floor: '0',
  side: 'غرب',
  unitStatus: 'OWNER_OCCUPIED',
  unitArea: 200,
  unitCount: 1,
});
const LAND = card({ id: 'p5', propertyType: 'LAND', propertyNumber: '1002', landType: 'AGRICULTURAL', shares: 2400, unitArea: 1500 });
const ENDED = card({
  id: 'p6',
  occupancyType: 'TENANT',
  propertyNumber: '55',
  tentLocation: 'المخيم الجنوبي',
  propertyType: 'TENT',
  endedAt: '2026-03-01T10:00:00.000Z',
  endReason: 'MOVED_OUT',
  landlordName: 'مالك قديم',
});

const profileWith = (properties: unknown[]) =>
  ({
    id: 'c1',
    fullName: 'محمد أحمد خليل',
    registrations: [{ id: 'r1', properties }],
  }) as unknown as CitizenProfile;
const HOUSEHOLD = profileWith([OWNED_BUILDING, RENTED_FLAT, OCCUPIED_FLAT, HOUSE, LAND, ENDED]);

const BUILDING_1 = {
  id: 'b1',
  name: 'مبنى الزهراء',
  postedNumber: '12',
  zoneName: 'القطاع الأول',
  structureType: 'RESIDENTIAL_BUILDING',
  lifecycleStatus: 'IN_USE',
  floorsCount: 4,
  basementsCount: 1,
  unitsTotal: 8,
  unitsSurveyed: 6,
  units: [
    { id: 'cu1', unitType: 'APARTMENT', occupants: [] },
    { id: 'cu3', unitType: 'APARTMENT', occupants: [] },
    { id: 'cu5', unitType: 'APARTMENT', occupants: [{ citizenId: 'c1', toDate: null }] },
  ],
} as unknown as BuildingDetail;
const BUILDING_2 = {
  id: 'b2',
  name: 'بناية النور',
  postedNumber: null,
  zoneName: null,
  structureType: 'MIXED_USE',
  lifecycleStatus: 'UNDER_CONSTRUCTION',
  floorsCount: 2,
  basementsCount: 0,
  unitsTotal: 1,
  unitsSurveyed: 1,
  units: [{ id: 'cu4', unitType: 'APARTMENT', occupants: [] }],
} as unknown as BuildingDetail;

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(locale: 'ar' | 'en'): Promise<QueryClient> {
  nav.locale = locale;
  document.documentElement.lang = locale;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), {
    __value: { tenant: 't', locale, adminPath: 'a', citizenId: 'c1' },
  });
  const page = createElement(CitizenPropertiesPage, { params: params as never });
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

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  nav.search = '';
  session.value = MANAGER;
  vi.mocked(getCitizenProfile).mockReset().mockResolvedValue(HOUSEHOLD);
  vi.mocked(getBuilding)
    .mockReset()
    .mockImplementation(async (_tenant, _token, id) => {
      if (id === 'b1') return BUILDING_1;
      if (id === 'b2') return BUILDING_2;
      throw new Error('no such building');
    });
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

describe('the citizen\'s properties, in both languages (the net)', () => {
  for (const locale of LOCALES) {
    it(`every kind of card, as the manager, in ${locale}`, async () => {
      await mount(locale);
      check(`properties-all-${locale}`);
    });

    it(`every kind of card, as a viewer, in ${locale}`, async () => {
      session.value = VIEWER;
      await mount(locale);
      check(`properties-viewer-${locale}`);
    });

    it(`the ended cards only, in ${locale}`, async () => {
      nav.search = 'filter=ended';
      await mount(locale);
      check(`properties-ended-${locale}`);
    });

    it(`nothing on file, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockResolvedValue(profileWith([]));
      await mount(locale);
      check(`properties-empty-${locale}`);
    });

    it(`a read that failed, in ${locale}`, async () => {
      vi.mocked(getCitizenProfile).mockRejectedValue(new Error('boom'));
      await mount(locale);
      check(`properties-failed-${locale}`);
    });
  }

  it('reads the file, then the drawing of each building it holds in', async () => {
    await mount('ar');
    expect(getCitizenProfile).toHaveBeenCalledWith('t', 'tok', 'c1');
    expect(vi.mocked(getBuilding).mock.calls.map((call) => call[2]).sort()).toEqual(['b1', 'b2']);
  });
});

/*
  The page contract (PAGE-08 part 3). Each case fails on the page before it: a failed re-read replaced the cards with an
  error state, a list was joined with «،» in English, and «2 basement» was not a plural.
*/
describe('the citizen\'s properties (the contract)', () => {
  it('keeps the cards on screen when a re-read fails, and says so', async () => {
    const client = await mount('en');
    vi.mocked(getCitizenProfile).mockRejectedValue(new Error('boom'));
    await act(async () => client.invalidateQueries({ queryKey: ['citizen-profile', 't', 'c1'] }));
    await settle();
    const text = document.body.textContent ?? '';
    expect(text).toContain('مبنى الزهراء');
    expect(text).toContain(en.common.refreshFailed);
    expect(text).toContain(en.citizenProperties.page.loadFailed);
  });

  it('joins a list with the page\'s own separator', async () => {
    await mount('en');
    expect(document.body.textContent).toContain(`ممر مشترك${en.common.listSeparator}خزان`);
  });

  it('counts basements as a plural in English', async () => {
    vi.mocked(getBuilding).mockImplementation(async (_tenant, _token, id) => {
      if (id === 'b1') return { ...BUILDING_1, basementsCount: 2 };
      return BUILDING_2;
    });
    await mount('en');
    expect(document.body.textContent).toContain('4 + 2 basements');
  });
});
