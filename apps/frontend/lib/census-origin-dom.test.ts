// @vitest-environment jsdom
import { act, createElement, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { BuildingDetail, PublicTenantConfig } from '@/lib/api-client';
import { getBuilding, getTenantConfig } from '@/lib/api-client';
import { CensusOriginChip } from '@/components/admin/census-origin-chip';
import { CitizenEditor } from '@/components/admin/citizen-editor';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { censusOriginNumbers, censusOriginOf } from '@/lib/census-origin';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  FX-08 (D3-684): a registration opened from a flat in the census names that building, and that
  flat, beside the title. The number shown is the painted one when there is one, else the system's
  code (D14; FX-P1's Q3, answered on the ticket 2026-12-10), for the unit as for the building.

  (a) the rule and the chip, for the four ways in: no `?buildingId=`, a building alone, a building
      and one of its flats, a building and a `unitId` that is none of its flats;
  (b) the editor mounted with `getBuilding` answering and failing: the chip only on an answer, and
      a failed read said by the editor's own alert, with no chip.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** One object each, as the real hooks keep theirs: a fresh one per render would re-run the editor's effects forever. */
const stable = vi.hoisted(() => ({
  router: { push: () => {}, replace: () => {}, back: () => {}, prefetch() {} },
  params: { tenant: 't', locale: 'ar', adminPath: 'a' },
  search: new URLSearchParams(),
  session: { token: 'tok', user: { id: 'u1', role: 'SUPER_ADMIN', name: 'Rima' } },
  unitTypes: { data: [] as unknown[] },
  queue: { pending: 0, blocked: 0, syncing: false, authRequired: false, sync: () => {} },
  leaveTo: () => {},
}));

vi.mock('next/navigation', () => ({
  useRouter: () => stable.router,
  usePathname: () => '/t/ar/a/citizens/new',
  useSearchParams: () => stable.search,
  useParams: () => stable.params,
}));
vi.mock('@/lib/use-staff-session', () => ({
  useStaffSession: () => stable.session,
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getTenantConfig: vi.fn(),
  getBuilding: vi.fn(),
  getCase: vi.fn(),
  getCitizenForm: vi.fn(),
  logApiError: vi.fn(),
}));
vi.mock('@/lib/unit-types', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/unit-types')>()),
  useUnitTypes: () => stable.unitTypes,
}));
vi.mock('@/lib/offline-sync', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/offline-sync')>()),
  useOnlineStatus: () => true,
  useOfflineQueue: () => stable.queue,
  getQueuedSubmission: vi.fn(async () => null),
}));
vi.mock('@/lib/nav-history', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/nav-history')>()),
  useLeaveTo: () => stable.leaveTo,
}));
vi.mock('@/components/admin/shell-nav', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/admin/shell-nav')>()),
  ShellLink: ({ href, children, className }: { href: string; children?: ReactNode; className?: string }) =>
    createElement('a', { href, className }, children),
}));
// The form below the header is not what this test is about; its own suites mount it.
vi.mock('@/components/admin/citizen-form', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/components/admin/citizen-form')>()),
  CitizenForm: () => createElement('div', { 'data-testid': 'citizen-form' }),
}));

const CONFIG: PublicTenantConfig = {
  slug: 't',
  name: 'Town',
  nameAr: 'البلدة',
  enabledPropertyTypes: ['BUILDING', 'HOUSE', 'LAND', 'TENT'],
  requiredDocuments: [],
  branding: {},
} as unknown as PublicTenantConfig;

const unit = (id: string, unitCode: string, postedNumber: string | null) => ({
  id,
  buildingId: 'b1',
  floor: 2,
  sequence: 1,
  startCol: 0,
  endCol: 0,
  unitCode,
  postedNumber,
  unitType: 'APARTMENT',
  unitTypeId: null,
  side: null,
  unitArea: 120,
  unitStatus: null,
});

const building = (patch: Partial<BuildingDetail> = {}): BuildingDetail =>
  ({
    id: 'b1',
    parcelNumber: '1854',
    codeSuffix: 'A',
    code: 'A2-1854-A',
    name: null,
    postedNumber: '12',
    structureType: 'RESIDENTIAL_BUILDING',
    zoneCode: 'A2',
    zoneName: 'Zone A2',
    units: [unit('u-1', 'A2-1854-A-02-01', '7'), unit('u-2', 'A2-1854-A-02-02', null)],
    ...patch,
  }) as unknown as BuildingDetail;

let container: HTMLDivElement;
let root: Root;

async function mount(locale: 'ar' | 'en', element: ReactElement): Promise<void> {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, element)),
        ),
      }),
    );
  });
}

/** Lets the editor's load settle: its promises, then the renders they cause. */
async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const chip = (): HTMLElement | null => container.querySelector('[data-census-origin]');
const numbersIn = (element: HTMLElement): Array<{ text: string; title: string | null; dir: string | null }> =>
  [...element.querySelectorAll('bdi')].map((bdi) => ({
    text: bdi.textContent ?? '',
    title: bdi.getAttribute('title'),
    dir: bdi.getAttribute('dir'),
  }));

beforeEach(() => {
  window.localStorage.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getTenantConfig).mockReset().mockResolvedValue(CONFIG);
  vi.mocked(getBuilding).mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('the rule (D14)', () => {
  it('names the painted number of the building and of the flat, else their codes', () => {
    expect(censusOriginNumbers(censusOriginOf(building(), 'u-1'))).toEqual({ building: '12', unit: '7' });
    expect(censusOriginNumbers(censusOriginOf(building(), 'u-2'))).toEqual({
      building: '12',
      unit: 'A2-1854-A-02-02',
    });
    expect(censusOriginNumbers(censusOriginOf(building({ postedNumber: null }), undefined))).toEqual({
      building: 'A2-1854-A',
      unit: null,
    });
    // A blank painted number is no painted number.
    expect(censusOriginNumbers(censusOriginOf(building({ postedNumber: '  ' }), undefined)).building).toBe(
      'A2-1854-A',
    );
  });

  it('keeps both numbers as the server sent them', () => {
    expect(censusOriginOf(building(), 'u-1')).toEqual({
      building: { code: 'A2-1854-A', postedNumber: '12' },
      unit: { unitCode: 'A2-1854-A-02-01', postedNumber: '7' },
    });
  });

  it('gives the building alone when the unitId is none of its flats', () => {
    expect(censusOriginOf(building(), 'gone').unit).toBeNull();
    expect(censusOriginOf(building(), undefined).unit).toBeNull();
  });
});

describe('the chip, for the four ways in', () => {
  it('draws nothing without a census origin (no ?buildingId=)', async () => {
    await mount('ar', createElement(CensusOriginChip, { origin: null }));
    expect(chip()).toBeNull();
    expect(container.textContent).toBe('');
  });

  it.each(['ar', 'en'] as const)('names the building alone, in %s', async (locale) => {
    await mount(locale, createElement(CensusOriginChip, { origin: censusOriginOf(building(), undefined) }));
    const element = chip();
    expect(element).not.toBeNull();
    expect(element!.textContent).toContain(locale === 'en' ? 'Building' : 'المبنى');
    expect(element!.textContent).not.toContain(locale === 'en' ? 'Unit' : 'الوحدة');
    expect(numbersIn(element!)).toEqual([{ text: '12', title: '12', dir: 'ltr' }]);
    expect(element!.querySelector('bdi')!.className).toContain('font-mono');
  });

  it.each(['ar', 'en'] as const)('names the building and the tapped flat, in %s', async (locale) => {
    await mount(locale, createElement(CensusOriginChip, { origin: censusOriginOf(building(), 'u-2') }));
    const element = chip()!;
    expect(element.textContent).toContain(locale === 'en' ? 'Unit' : 'الوحدة');
    // The flat has no painted number, so its code; the building's painted number.
    expect(numbersIn(element)).toEqual([
      { text: '12', title: '12', dir: 'ltr' },
      { text: 'A2-1854-A-02-02', title: 'A2-1854-A-02-02', dir: 'ltr' },
    ]);
  });

  it('names the building alone when the unitId is none of its flats', async () => {
    await mount('ar', createElement(CensusOriginChip, { origin: censusOriginOf(building(), 'gone') }));
    expect(numbersIn(chip()!)).toEqual([{ text: '12', title: '12', dir: 'ltr' }]);
  });

  it('truncates a long number and keeps its whole value in the title (LAY-6)', async () => {
    const long = 'A2-1854-A-ANNEX-WEST-BLOCK-9';
    await mount(
      'en',
      createElement(CensusOriginChip, { origin: censusOriginOf(building({ postedNumber: null, code: long }), undefined) }),
    );
    const bdi = chip()!.querySelector('bdi')!;
    expect(bdi.className).toContain('truncate');
    expect(bdi.className).toContain('min-w-0');
    expect(bdi.getAttribute('title')).toBe(long);
    expect(chip()!.className).toContain('max-w-full');
  });
});

describe('the editor, as the census opens it', () => {
  const editor = (lockedCensusTarget: { buildingId: string; unitId?: string } | null) =>
    createElement(CitizenEditor, { tenant: 't', locale: 'ar', adminPath: 'a', lockedCensusTarget });

  it('draws the chip once getBuilding answers', async () => {
    vi.mocked(getBuilding).mockResolvedValue(building());
    await mount('ar', editor({ buildingId: 'b1', unitId: 'u-1' }));
    await settle();
    expect(getBuilding).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getBuilding).mock.calls[0]?.[2]).toBe('b1');
    expect(container.querySelector('[data-testid="citizen-form"]')).not.toBeNull();
    expect(numbersIn(chip()!).map((entry) => entry.text)).toEqual(['12', '7']);
    // Beside the title from `sm`, under it on a phone: one column that turns into a row.
    expect(chip()!.parentElement!.querySelector('h1')).not.toBeNull();
    expect(chip()!.parentElement!.className).toContain('sm:flex-row');
  });

  it('draws no chip when getBuilding fails, and says the failure instead', async () => {
    vi.mocked(getBuilding).mockRejectedValue(new Error('offline'));
    await mount('ar', editor({ buildingId: 'b1', unitId: 'u-1' }));
    await settle();
    expect(container.querySelector('[data-testid="citizen-form"]')).not.toBeNull();
    expect(chip()).toBeNull();
    expect(container.textContent).toContain(ar.citizenForm.prefillFailed.building);
  });

  it('reads no building and draws no chip on a plain arrival', async () => {
    await mount('ar', editor(null));
    await settle();
    expect(container.querySelector('[data-testid="citizen-form"]')).not.toBeNull();
    expect(getBuilding).not.toHaveBeenCalled();
    expect(chip()).toBeNull();
  });
});
