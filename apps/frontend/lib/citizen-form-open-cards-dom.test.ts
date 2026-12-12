// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { CitizenForm } from '@/components/admin/citizen-form';
import { ToastProvider } from '@/components/ui/toast';
import { emptyCitizen, type CitizenFormValues, type PropertyDraft } from '@/lib/citizen-form-values';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  FX-07 (D3-683): which property cards are open, and what a linked card says before a flat is tapped.

  What D3-683 asks, with the user's choices for the copy and the ?unitId rule:
  1. Before a flat is tapped on a saved building card, its questions stay hidden behind a visible
     sentence: «اختر الوحدة من المخطّط أعلاه لتظهر بقية أسئلة هذا العقار.»
  2. On load, one property opens; with several, the saved ones fold except the card ?unitId names
     (and any card holding an error, which only a refused save makes); a new card opens.

  (a) the prompt and the card's body before and after a tap on the matrix, in both languages;
  (b) the form as the census opens it (new, from ?buildingId=&unitId=), and as an edit opens it with
      one saved property and with three. The pure rules are in `citizen-form-state.test.ts`.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so it has no scrolling: the wizard scrolls on a step change.
Element.prototype.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

vi.mock('next/navigation', () => ({
  useParams: () => ({ tenant: 't', locale: 'en', adminPath: 'a' }),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
  usePathname: () => '/t/en/a/citizens/new',
  useSearchParams: () => new URLSearchParams(),
}));

const BUILDING_ID = 'b0000000-0000-4000-8000-000000000001';
const U1 = 'u0000000-0000-4000-8000-000000000001';
const U2 = 'u0000000-0000-4000-8000-000000000002';
const unitRow = (id: string, unitCode: string, sequence: number, unitArea: number | null = 100) => ({
  id,
  buildingId: BUILDING_ID,
  unitCode,
  unitType: 'APARTMENT',
  unitTypeId: null,
  floor: 1,
  sequence,
  side: null,
  unitArea,
  postedNumber: null,
  unitStatus: null,
  surveyStatus: 'SURVEYED',
  occupants: [],
  visits: [],
  visitCount: 0,
});
const DETAIL = {
  id: BUILDING_ID,
  code: 'A1-100-A',
  parcelNumber: '100',
  structureType: 'RESIDENTIAL_BUILDING',
  floorsCount: 2,
  basementsCount: 0,
  zoneCode: null,
  zoneName: null,
  units: [unitRow(U1, '0101', 1), unitRow(U2, '0102', 2, null)],
};

// The building is served from the client's cache, so the picker fetches nothing.
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  peekBuilding: () => DETAIL,
  getBuildingCached: async () => DETAIL,
  peekParcelBuildings: () => ({ buildings: [DETAIL] }),
  getParcelBuildings: async () => ({ buildings: [DETAIL] }),
  peekPropertyNumberCheck: () => undefined,
  checkPropertyNumber: () => new Promise(() => {}),
}));

const CONFIG = {
  slug: 't',
  name: 't',
  nameAr: 't',
  enabledPropertyTypes: ['BUILDING', 'HOUSE', 'LAND', 'TENT'],
  requiredDocuments: [],
  branding: {},
} as never;

const card = (patch: Record<string, unknown>): PropertyDraft => patch as PropertyDraft;
/** A saved building card linked to the census, holding flat U1. */
const linkedCard = (id: string, unitId = U1) =>
  card({
    id,
    propertyType: 'BUILDING',
    propertyNumber: '100',
    buildingId: BUILDING_ID,
    occupancyType: 'OWNER',
    units: [{ id: `${id}-row`, unitId, unitType: 'APARTMENT', floor: '1' }],
  });
const house = (id: string, propertyNumber: string) =>
  card({ id, propertyType: 'HOUSE', propertyNumber, occupancyType: 'OWNER', unitStatus: 'OWNER_OCCUPIED', unitArea: '100' });

const record = (properties: PropertyDraft[]): CitizenFormValues => ({
  ...emptyCitizen(),
  personal: {
    firstName: 'Jean', middleName: 'Paul', lastName: 'Xavier', gender: 'MALE',
    isLebanese: false, nationality: 'FR', residentStatus: 'DISPLACED',
    identityDocType: 'PASSPORT', identityDocNumber: 'T1234567',
  },
  properties,
} as CitizenFormValues);

const roots: Root[] = [];
async function mount(
  initial: CitizenFormValues,
  props: Record<string, unknown> = {},
  locale: 'ar' | 'en' = 'en',
): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () =>
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(ToastProvider, {
          children: createElement(CitizenForm, {
          tenant: 't',
          token: 'tok',
          config: CONFIG,
          mode: 'edit',
          initial,
          submitting: false,
          error: null,
          onSubmit() {},
          onCancel() {},
          locale,
          canAnswerLandlord: false,
          ...props,
          }),
        }),
      }),
    ),
  );
  // The picker reads the building in an effect, then reports its matrix up in another.
  for (let i = 0; i < 3; i += 1) await act(async () => {});
  return container;
}

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
});

/** Each card's fold toggle, in the order the cards are drawn. */
const cardToggles = (container: HTMLElement): HTMLButtonElement[] =>
  [...container.querySelectorAll<HTMLButtonElement>('#properties button[aria-expanded]')].filter((button) =>
    /^(Property|العقار) /.test(button.textContent?.trim() ?? ''),
  );
const expanded = (container: HTMLElement): boolean[] =>
  cardToggles(container).map((button) => button.getAttribute('aria-expanded') === 'true');
const prompts = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('[data-unit-prompt]')];
/** Whether the card's «نوع الإشغال» question is shown: its label, and nothing between it and the section, hidden. */
const occupancyShown = (container: HTMLElement, index: number): boolean => {
  let node: HTMLElement | null = container.querySelector(`[for="occ-${index}"]`);
  expect(node, `label for occ-${index}`).not.toBeNull();
  // Up to the properties section: the wizard hides the whole step around it while another step is shown.
  while (node && node.id !== 'properties') {
    if (node.classList.contains('hidden')) return false;
    node = node.parentElement;
  }
  return true;
};
async function tap(element: Element): Promise<void> {
  await act(async () => {
    (element as HTMLElement).click();
  });
  await act(async () => {});
}

describe('(a) a linked card before and after a flat is tapped', () => {
  it.each([
    ['en', en.citizenForm.pickUnitPrompt],
    ['ar', ar.citizenForm.pickUnitPrompt],
  ] as const)('says where to go instead of drawing an empty card, in %s', async (locale, sentence) => {
    const container = await mount(record([linkedCard('p1')]), {}, locale);

    expect(expanded(container)).toEqual([true]);
    expect(prompts(container).map((node) => node.textContent?.trim())).toEqual([sentence]);
    // The questions are hidden, never unmounted.
    expect(occupancyShown(container, 0)).toBe(false);

    // The held flat's tile on the matrix, by its code: the building's own chip is pressed too, and
    // pressing that unlinks the building, which would also clear the prompt, for the wrong reason.
    const tile = [...container.querySelectorAll<HTMLButtonElement>('#properties button[aria-pressed]')].find(
      (button) => button.textContent?.includes('0101'),
    );
    expect(tile, 'the held flat 0101 on the matrix').toBeTruthy();
    expect(tile!.getAttribute('aria-pressed')).toBe('false');
    const occupancyNode = container.querySelector('[for="occ-0"]');
    await tap(tile!);

    expect(tile!.getAttribute('aria-pressed')).toBe('true');
    expect(prompts(container)).toHaveLength(0);
    expect(occupancyShown(container, 0)).toBe(true);
    expect(container.querySelector('[for="occ-0"]')).toBe(occupancyNode);

    // Tapping the flat again closes it: the prompt comes back over the same, still mounted, questions.
    await tap(tile!);
    expect(tile!.getAttribute('aria-pressed')).toBe('false');
    expect(prompts(container)).toHaveLength(1);
    expect(occupancyShown(container, 0)).toBe(false);
    expect(container.querySelector('[for="occ-0"]')).toBe(occupancyNode);
  });

  it('draws no prompt on a card that is not driven by the matrix', async () => {
    const container = await mount(record([house('p1', '12')]));
    expect(prompts(container)).toHaveLength(0);
    expect(occupancyShown(container, 0)).toBe(true);
  });
});

describe('(b) which cards are open when the form opens', () => {
  it.each([
    ['en', U1, '0101', true],
    ['ar', U2, '0102', false],
  ] as const)('opens the property and selected unit from the matrix (%s)', async (locale, unitId, code, measured) => {
    const seeded = card({
      propertyType: 'BUILDING',
      propertyNumber: '100',
      buildingId: BUILDING_ID,
      units: [{ unitId, unitType: 'APARTMENT', floor: '1' }],
    });
    const container = await mount(record([seeded]), {
      mode: 'create',
      lockedCensusTarget: { buildingId: BUILDING_ID, unitId },
    }, locale);
    expect(expanded(container)).toEqual([true]);
    // The tapped flat was named by the link, so the matrix does not wait for a tap.
    expect(prompts(container)).toHaveLength(0);
    expect(occupancyShown(container, 0)).toBe(true);
    const unitToggle = container.querySelector<HTMLButtonElement>('#unit-row-0-0 button[aria-expanded]')!;
    expect(unitToggle.textContent).toContain(code);
    expect(unitToggle.getAttribute('aria-expanded')).toBe('true');
    const area = container.querySelector<HTMLInputElement>('#ua-0-0')!;
    expect(area.value).toBe(measured ? '100' : '');
    expect(area.readOnly).toBe(measured);

    await tap(unitToggle);
    expect(unitToggle.getAttribute('aria-expanded')).toBe('false');
    expect(container.querySelector('#ua-0-0')).toBeNull();
  });

  it('edit with one saved property: it is open', async () => {
    const container = await mount(record([house('p1', '12')]));
    expect(expanded(container)).toEqual([true]);
  });

  it('edit with three saved properties: all three fold, and a new one added opens', async () => {
    const container = await mount(record([house('p1', '12'), house('p2', '13'), house('p3', '14')]));
    expect(expanded(container)).toEqual([false, false, false]);
    // Folded cards are hidden, not unmounted: their questions are in the document.
    for (const index of [0, 1, 2]) expect(container.querySelector(`[for="occ-${index}"]`)).not.toBeNull();

    const add = [...container.querySelectorAll('button')].find(
      (node) => node.textContent?.trim() === 'Add Another Property',
    );
    expect(add, 'a button reading «Add Another Property»').toBeTruthy();
    await tap(add!);
    expect(expanded(container)).toEqual([false, false, false, true]);
  });

  it('edit with three saved properties and a link naming one of their flats: that card stays open', async () => {
    const container = await mount(
      record([linkedCard('p1', U2), house('p2', '13'), house('p3', '14')]),
      { lockedCensusTarget: { buildingId: BUILDING_ID, unitId: U2 } },
    );
    expect(expanded(container)).toEqual([true, false, false]);
  });

  it('a refused save opens the folded card holding the error and leaves the others folded', async () => {
    const container = await mount(
      record([house('p1', '12'), card({ ...house('p2', '13'), unitArea: '-1' }), house('p3', '14')]),
    );
    expect(expanded(container)).toEqual([false, false, false]);
    // The phone's bar saves from the third step (FX-03).
    const phoneBar = container.querySelector<HTMLElement>('.fixed.sm\\:hidden')!;
    const button = (text: string) => {
      const found = [...phoneBar.querySelectorAll('button')].find((node) => node.textContent?.trim() === text);
      expect(found, `a button reading «${text}»`).toBeTruthy();
      return found!;
    };
    await tap(button('Next'));
    await tap(button('Next'));
    await tap(button('Save'));
    expect(expanded(container)).toEqual([false, true, false]);
  });
});
