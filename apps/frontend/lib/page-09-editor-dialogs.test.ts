// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { correctBuildingParcel, getParcelCorrectionPreview, type ParcelCorrectionPreview } from '@/lib/api-client';
import { BuildingReviewDialog } from '@/components/admin/building-review-dialog';
import { ParcelCorrectionDialog } from '@/components/admin/parcel-correction-dialog';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';

/*
  PAGE-09 (cleanup sprint, 2026-12-01), part 4: the building editor's two dialogs — «مراجعة التعديلات» and
  «تصحيح رقم العقار» — as the officer reads them, written before their words moved into messages.

  Each state is mounted in both languages and read whole: every word on the page, then every placeholder and
  aria-label, in document order. `lib/__fixtures__/page-09-editor-dialogs.json` holds what the dialogs said before
  the move, as text, so a difference reads as one:

    UPDATE_PAGE_09_DIALOGS=1 pnpm --filter @mechanization/frontend test -- page-09-editor-dialogs

  rewrites it when the words changed on purpose.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('next/navigation', () => ({
  useParams: () => ({ tenant: 't', locale: 'ar', adminPath: 'a' }),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
  usePathname: () => '/t/ar/a/buildings/b1/edit',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getParcelCorrectionPreview: vi.fn(),
  correctBuildingParcel: vi.fn(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'page-09-editor-dialogs.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_09_DIALOGS);
const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;
type Locale = (typeof LOCALES)[number];

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = '';
  vi.mocked(getParcelCorrectionPreview).mockReset();
  vi.mocked(correctBuildingParcel).mockReset();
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

async function mount(locale: Locale, element: React.ReactElement): Promise<void> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: messages[locale],
        children: createElement(ToastProvider, null, createElement(TooltipProvider, null, element)),
      }),
    );
  });
  await settle();
}

/** Every word the officer reads, then every placeholder and aria-label, in document order. */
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

async function typeInto(element: Element | null, value: string): Promise<void> {
  const field = element as HTMLInputElement | HTMLTextAreaElement;
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function click(element: Element | null | undefined): Promise<void> {
  if (!element) throw new Error('nothing to click');
  await act(async () => {
    (element as HTMLElement).click();
  });
}

/* ── «مراجعة التعديلات» ─────────────────────────────────────────────────── */

const LOADED = {
  name: 'بناية النور',
  postedNumber: '12',
  structureType: 'RESIDENTIAL_BUILDING',
  lifecycleStatus: 'IN_USE',
  isPartitioned: false,
  partitionNumbers: [],
  sharedParcelNumbers: [],
  floorsCount: 3,
  basementsCount: 0,
  notes: null,
  latitude: 33.5,
  longitude: 35.4,
};

const REVIEWS: Record<string, { loaded: Record<string, unknown>; building: Record<string, unknown>; result: { removed: string[]; updated: string[]; added: string[] } }> = {
  everything: {
    loaded: LOADED,
    building: {
      name: 'بناية الأمل',
      postedNumber: '14',
      structureType: 'MIXED_USE',
      lifecycleStatus: 'DERELICT',
      isPartitioned: true,
      partitionNumbers: ['3', '4'],
      sharedParcelNumbers: ['1043'],
      floorsCount: 4,
      basementsCount: 1,
      notes: 'مدخل خلفي',
      latitude: 33.6,
      longitude: 35.4,
    },
    result: { removed: ['B-1042-1-01'], updated: ['B-1042-1-02', 'B-1042-2-01'], added: ['B-1042-4-01'] },
  },
  'pin-added': {
    loaded: { ...LOADED, latitude: null, longitude: null },
    building: { latitude: 33.5, longitude: 35.4 },
    result: { removed: [], updated: [], added: [] },
  },
  'pin-removed': {
    loaded: LOADED,
    building: { latitude: null, longitude: null, isPartitioned: false },
    result: { removed: [], updated: [], added: [] },
  },
  'partition-undone': {
    loaded: { ...LOADED, isPartitioned: true },
    building: { isPartitioned: false, notes: '', latitude: 33.5, longitude: 35.4 },
    result: { removed: [], updated: [], added: ['B-1042-1-03'] },
  },
  nothing: {
    loaded: LOADED,
    building: { name: 'بناية النور', latitude: 33.5, longitude: 35.4 },
    result: { removed: [], updated: [], added: [] },
  },
};

describe('«مراجعة التعديلات»', () => {
  for (const locale of LOCALES) {
    it.each(Object.keys(REVIEWS))(`%s, in ${locale}`, async (name) => {
      const review = REVIEWS[name];
      await mount(
        locale,
        createElement(BuildingReviewDialog, {
          loaded: review.loaded as never,
          review: { save: { building: review.building } as never, result: { dryRun: true, building: {} as never, ...review.result } },
          open: true,
          onCancel: () => {},
          onConfirm: () => {},
          saving: false,
          locale,
        }),
      );
      check(`review-${name}-${locale}`);
    });
  }
});

/* ── «تصحيح رقم العقار» ──────────────────────────────────────────────────── */

const BUILDING = { id: 'b1', code: 'B-1042-01', parcelNumber: '1042', updatedAt: '2026-11-30T10:00:00.000Z' };

const neighbour = (id: string, code: string, extra: Record<string, unknown> = {}) => ({
  id,
  code,
  name: null,
  postedNumber: null,
  structureType: 'RESIDENTIAL_BUILDING',
  lifecycleStatus: 'IN_USE',
  unitsTotal: 6,
  latitude: null,
  longitude: null,
  distanceMetres: null,
  ...extra,
});

const FULL: ParcelCorrectionPreview = {
  building: { id: 'b1', code: 'B-1042-01', parcelNumber: '1042', sharedParcelNumbers: [], zoneCode: 'Z1', zoneName: 'الحي الشرقي', hasPin: true, updatedAt: BUILDING.updatedAt },
  next: { parcelNumber: '1200', codeSuffix: '02', code: 'B-1200-02', zoneCode: null, zoneName: null, zoneChanged: true, reclaimsOwnCode: true, wasSharedParcel: true },
  cadastre: { known: true, point: null, pinInside: false },
  neighbours: [
    neighbour('n1', 'B-1200-01', { name: 'بناية الصفاء', distanceMetres: 18 }),
    neighbour('n2', 'B-1200-03', { unitsTotal: 2 }),
  ] as never,
  cards: {
    toRewrite: 3,
    current: 2,
    citizenCount: 4,
    citizens: [
      { citizenId: 'c1', name: 'سامي حداد' },
      { citizenId: 'c2', name: 'ريما خوري' },
    ],
    underSharedParcel: 1,
    otherNumber: 2,
  },
  unlinkedOnOldParcel: 1,
  unlinkedOnNewParcel: 2,
  cases: 2,
};

const PLAIN: ParcelCorrectionPreview = {
  ...FULL,
  next: { ...FULL.next, parcelNumber: '1300', code: 'B-1300-01', zoneChanged: false, reclaimsOwnCode: false, wasSharedParcel: false, zoneName: 'الحي الغربي' },
  cadastre: { known: false, point: null, pinInside: null },
  neighbours: [neighbour('n3', 'B-1300-02', { unitsTotal: 1, distanceMetres: 40 })] as never,
  cards: { toRewrite: 0, current: 0, citizenCount: 0, citizens: [], underSharedParcel: 0, otherNumber: 0 },
  unlinkedOnOldParcel: 0,
  unlinkedOnNewParcel: 0,
  cases: 0,
};

/** The single-card branch: one card rewritten, none ended, no names past the list, and a sector that moves from none. */
const ONE: ParcelCorrectionPreview = {
  ...PLAIN,
  building: { ...FULL.building, zoneName: null },
  next: { ...PLAIN.next, parcelNumber: '1400', code: 'B-1400-01', zoneChanged: true, zoneName: 'الحي الغربي' },
  cadastre: { known: null, point: null, pinInside: true },
  neighbours: [],
  cards: { toRewrite: 1, current: 1, citizenCount: 1, citizens: [{ citizenId: 'c3', name: 'هالة نصر' }], underSharedParcel: 0, otherNumber: 0 },
  cases: 1,
};

/** The dialog reads the page's language from the provider (it took a `locale` prop before PAGE-09 part 4). */
function CorrectionHost() {
  const [open, setOpen] = useState(true);
  return createElement(ParcelCorrectionDialog, {
    tenant: 't',
    token: 'tok',
    building: BUILDING,
    open,
    onOpenChange: setOpen,
    onCorrected: () => {},
  });
}

const parcelField = () => document.querySelector('input[inputmode="numeric"]');
const buttonNamed = (words: string[]) =>
  [...document.querySelectorAll('button')].filter((button) => words.some((word) => button.textContent?.includes(word))).at(-1);
const checkboxes = () => [...document.querySelectorAll('button[role="checkbox"]')];

async function openWith(locale: Locale, parcel: string, preview: ParcelCorrectionPreview | Error): Promise<void> {
  if (preview instanceof Error) vi.mocked(getParcelCorrectionPreview).mockRejectedValue(preview);
  else vi.mocked(getParcelCorrectionPreview).mockResolvedValue(preview);
  await mount(locale, createElement(CorrectionHost));
  await typeInto(parcelField(), parcel);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450));
  });
  await settle();
}

describe('«تصحيح رقم العقار»', () => {
  for (const locale of LOCALES) {
    it(`opened, before a number is typed, in ${locale}`, async () => {
      await mount(locale, createElement(CorrectionHost));
      check(`correction-empty-${locale}`);
    });

    it(`the number it already has, in ${locale}`, async () => {
      await mount(locale, createElement(CorrectionHost));
      await typeInto(parcelField(), '1042');
      await settle();
      check(`correction-same-${locale}`);
    });

    it(`every finding the preview can carry, in ${locale}`, async () => {
      await openWith(locale, '1200', FULL);
      check(`correction-full-${locale}`);
    });

    it(`kept as a shared parcel, in ${locale}`, async () => {
      await openWith(locale, '1200', FULL);
      await click(checkboxes().at(-1));
      check(`correction-full-keep-${locale}`);
    });

    it(`an unknown parcel with one neighbour and no cards, in ${locale}`, async () => {
      await openWith(locale, '1300', PLAIN);
      check(`correction-plain-${locale}`);
    });

    it(`one card, one case, a sector from none, in ${locale}`, async () => {
      await openWith(locale, '1400', ONE);
      check(`correction-one-${locale}`);
    });

    it(`a preview that failed, in ${locale}`, async () => {
      await openWith(locale, '1200', new Error('boom'));
      check(`correction-preview-failed-${locale}`);
    });

    it(`corrected, with the cards that followed, in ${locale}`, async () => {
      vi.mocked(correctBuildingParcel).mockResolvedValue({
        building: { id: 'b1', parcelNumber: '1200', codeSuffix: '02', code: 'B-1200-02', sharedParcelNumbers: [], updatedAt: BUILDING.updatedAt },
        previousCode: 'B-1042-01',
        reclaimedOwnCode: false,
        cardsCorrected: 3,
        citizensAffected: 2,
        casesCorrected: 2,
        pinInsideNewParcel: false,
      });
      await openWith(locale, '1200', FULL);
      await click(checkboxes()[0]);
      await typeInto(document.querySelector('textarea'), 'الصحيفة العقارية');
      await click(buttonNamed(['تصحيح رقم العقار', 'Correct the parcel number']));
      await settle();
      expect(correctBuildingParcel).toHaveBeenCalledTimes(1);
      check(`correction-done-${locale}`);
    });

    it(`corrected with no card to follow, in ${locale}`, async () => {
      vi.mocked(correctBuildingParcel).mockResolvedValue({
        building: { id: 'b1', parcelNumber: '1400', codeSuffix: '01', code: 'B-1400-01', sharedParcelNumbers: [], updatedAt: BUILDING.updatedAt },
        previousCode: 'B-1042-01',
        reclaimedOwnCode: false,
        cardsCorrected: 0,
        citizensAffected: 0,
        casesCorrected: 0,
        pinInsideNewParcel: true,
      });
      await openWith(locale, '1400', ONE);
      await typeInto(document.querySelector('textarea'), 'الصحيفة العقارية');
      await click(buttonNamed(['تصحيح رقم العقار', 'Correct the parcel number']));
      await settle();
      check(`correction-done-no-cards-${locale}`);
    });

    it(`a correction that failed, in ${locale}`, async () => {
      vi.mocked(correctBuildingParcel).mockRejectedValue(new Error('boom'));
      await openWith(locale, '1400', ONE);
      await typeInto(document.querySelector('textarea'), 'الصحيفة العقارية');
      await click(buttonNamed(['تصحيح رقم العقار', 'Correct the parcel number']));
      await settle();
      check(`correction-failed-${locale}`);
    });
  }
});
