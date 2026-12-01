// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiRequestError, createZone, deleteZone, getZone, getZones, updateZone } from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import ZonesPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/zones/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-09 (cleanup sprint, 2026-12-01), part 2: the net under «القطاعات», written against the page and its modal before
  their reads left their effects and their words moved. It mounts the real page and modal in both languages and pins
  the sector list, a new sector drawn and saved (the panel, the parcel chips, the modal and what it sends), an existing
  one opened and saved, a deletion, and the per-sector reads that colour the map. The map itself needs WebGL, which
  jsdom has not: it is stood in for by a control that selects parcels and raises a notice through the same props.

  The test runner's React is 18.3, which has no `use`; the test stands one in that reads already-resolved params.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => ({
  router: { push: () => {}, replace: vi.fn(), back: () => {}, prefetch: () => {} },
  session: { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } },
  selected: [] as string[],
}));
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  usePathname: () => '/t/ar/a/zones',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => nav.session }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getZones: vi.fn(),
  getZone: vi.fn(),
  createZone: vi.fn(),
  updateZone: vi.fn(),
  deleteZone: vi.fn(),
}));
// `next/dynamic` loads the stand-in once mounted, as it would load the real map in the browser.
vi.mock('next/dynamic', async () => {
  const React = await import('react');
  return {
    default: (loader: () => Promise<React.ComponentType<Record<string, unknown>>>) =>
      function Dynamic(props: Record<string, unknown>) {
        const [Loaded, setLoaded] = React.useState<React.ComponentType<Record<string, unknown>> | null>(null);
        React.useEffect(() => {
          void loader().then((component) => setLoaded(() => component));
        }, []);
        return Loaded ? React.createElement(Loaded, props) : null;
      },
  };
});
vi.mock('@/components/admin/zone-editor-map', async () => {
  const { createElement: h } = await import('react');
  return {
    ZoneEditorMap: ({ onSelectedChange, onNotice }: { onSelectedChange: (next: string[]) => void; onNotice: (m: string) => void }) =>
      h(
        'div',
        null,
        h('button', { type: 'button', 'data-select': true, onClick: () => onSelectedChange(nav.selected) }),
        h('button', { type: 'button', 'data-notice': true, onClick: () => onNotice('notice from the map') }),
      ),
  };
});
vi.mock('@/components/admin/draggable-panel', async () => {
  const { createElement: h } = await import('react');
  return {
    DraggablePanel: ({ title, children }: { title: string; children: React.ReactNode }) =>
      h('section', null, h('h2', { 'data-panel-title': true }, title), children),
  };
});

const ZONES = [
  { id: 'z1', name: 'East', code: 'SEC-E', color: '#3B82F6', parcelCount: 2 },
  { id: 'z2', name: 'West', code: 'SEC-W', color: '#10B981', parcelCount: 1 },
];
const DETAILS: Record<string, unknown> = {
  z1: { ...ZONES[0], description: 'Eastern parcels', parcelNumbers: ['10', '11'] },
  z2: { ...ZONES[1], description: null, parcelNumbers: ['20'] },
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

async function mount(locale: 'ar' | 'en'): Promise<QueryClient> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const params = Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a' } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(ToastProvider, null, createElement(TooltipProvider, null, createElement(ZonesPage, { params: params as never }))),
        ),
      }),
    );
  });
  await settle();
  return client;
}

const text = () => document.body.textContent ?? '';
const panelTitle = () => document.body.querySelector('[data-panel-title]')?.textContent ?? '';
const buttons = (name: string) =>
  [...document.body.querySelectorAll('button')].filter((node) => node.textContent?.trim() === name || node.getAttribute('aria-label') === name);
async function press(node: Element | null | undefined): Promise<void> {
  expect(node).toBeTruthy();
  await act(async () => (node as HTMLElement).click());
  await settle();
}
async function type(id: string, value: string): Promise<void> {
  const input = document.getElementById(id) as HTMLInputElement;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setValue.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  nav.selected = ['30', '31'];
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getZones).mockReset().mockResolvedValue({ zones: ZONES } as never);
  vi.mocked(getZone).mockReset().mockImplementation(async (_tenant, _token, id) => DETAILS[id] as never);
  vi.mocked(createZone).mockReset().mockResolvedValue({} as never);
  vi.mocked(updateZone).mockReset().mockResolvedValue({} as never);
  vi.mocked(deleteZone).mockReset().mockResolvedValue(undefined as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

const WORDS = {
  ar: {
    heading: 'القطاعات',
    list: ['East', 'SEC-E', '2 عقار', 'West', 'SEC-W', '1 عقار', 'قطاع جديد'],
    edit: 'تعديل',
    deleteEast: 'حذف East',
    newZone: 'قطاع جديد',
    newPanel: ['قطاع جديد', '0 عقار محدّد', 'لم يتم تحديد أي عقار بعد', 'حفظ القطاع', 'إلغاء'],
    selected: '2 عقار محدّد',
    removeChip: 'إزالة العقار 30',
    saveZone: 'حفظ القطاع',
    modal: ['قطاع جديد', '2 عقار محدّد على الخريطة', 'اسم القطاع', 'رمز القطاع', 'لون القطاع', 'ملاحظات', 'إلغاء', 'إنشاء القطاع'],
    swatches: ['أزرق', 'أخضر', 'برتقالي', 'أحمر', 'بنفسجي', 'وردي', 'فيروزي', 'ليموني'],
    namePlaceholder: 'المنطقة الشرقية - قطاع أ',
    create: 'إنشاء القطاع',
    editPanel: 'تعديل: East',
    saveChanges: 'حفظ التعديلات',
    editModal: ['تعديل القطاع', '2 عقار محدّد على الخريطة'],
    deleteDialog: ['حذف القطاع', 'سيُحذف القطاع', '2 عقار بلا قطاع. العقارات نفسها لا تتأثر.'],
    deleteConfirm: 'حذف القطاع',
    empty: 'لا توجد قطاعات بعد',
  },
  en: {
    heading: 'Zones / Sectors',
    list: ['East', 'SEC-E', '2 parcels', 'West', 'SEC-W', '1 parcels', 'New Zone'],
    edit: 'Edit',
    deleteEast: 'Delete East',
    newZone: 'New Zone',
    newPanel: ['New Zone / Sector', '0 parcels selected', 'No parcels selected yet', 'Save Zone', 'Cancel'],
    selected: '2 parcels selected',
    removeChip: 'Remove parcel 30',
    saveZone: 'Save Zone',
    modal: ['New Sector', '2 parcel(s) selected on map', 'Sector Name', 'Sector Code', 'Sector Color', 'Notes / Description', 'Cancel', 'Create Sector'],
    swatches: ['Blue', 'Green', 'Orange', 'Red', 'Purple', 'Pink', 'Teal', 'Lime'],
    namePlaceholder: 'East Region - Sector A',
    create: 'Create Sector',
    editPanel: 'Edit: East',
    saveChanges: 'Save Changes',
    editModal: ['Edit Sector', '2 parcel(s) selected on map'],
    deleteDialog: ['Delete Zone', 'Zone East will be deleted, and 2 parcels will become unassigned. Parcels themselves are not deleted.'],
    deleteConfirm: 'Delete Zone',
    empty: 'No zones or sectors created yet',
  },
} as const;

describe('«القطاعات», in both languages (the net)', () => {
  it.each(['ar', 'en'] as const)('the list, and the per-sector reads that colour the map, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    expect(document.querySelector('h1')?.textContent).toBe(words.heading);
    for (const phrase of words.list) expect(text(), phrase).toContain(phrase);
    expect(buttons(words.edit)).toHaveLength(2);
    expect(getZones).toHaveBeenCalledWith('t', 'tok');
    expect(vi.mocked(getZone).mock.calls.map((call) => call[2]).sort()).toEqual(['z1', 'z2']);
  });

  it.each(['ar', 'en'] as const)('a new sector, drawn and saved, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    await press(buttons(words.newZone)[0]);
    expect(panelTitle()).toBe(words.newPanel[0]);
    for (const phrase of words.newPanel.slice(1)) expect(text(), phrase).toContain(phrase);

    await press(document.body.querySelector('[data-select]'));
    expect(text()).toContain(words.selected);
    expect(buttons(words.removeChip)).toHaveLength(1);

    await press(buttons(words.saveZone)[0]);
    for (const phrase of words.modal) expect(text(), phrase).toContain(phrase);
    for (const swatch of words.swatches) expect(buttons(swatch), swatch).toHaveLength(1);
    expect((document.getElementById('zone-name') as HTMLInputElement).placeholder).toBe(words.namePlaceholder);
    expect(buttons(words.create)[0].disabled).toBe(true);

    await type('zone-name', 'North');
    await type('zone-code', 'SEC-N');
    await press(buttons(words.create)[0]);
    expect(createZone).toHaveBeenCalledWith('t', 'tok', {
      name: 'North', code: 'SEC-N', color: '#3B82F6', description: undefined, parcelNumbers: ['30', '31'],
    });
    // The list is read again, and the panel is the list once more.
    expect(vi.mocked(getZones).mock.calls.length).toBeGreaterThan(1);
    expect(text()).toContain(words.list[0]);
  });

  it.each(['ar', 'en'] as const)('an existing sector, opened and saved, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    await press(buttons(words.edit)[0]);
    expect(panelTitle()).toBe(words.editPanel);
    expect(text()).toContain(words.selected);
    await press(buttons(words.saveChanges)[0]);
    for (const phrase of words.editModal) expect(text(), phrase).toContain(phrase);
    expect((document.getElementById('zone-name') as HTMLInputElement).value).toBe('East');
    await press(buttons(words.saveChanges).at(-1));
    expect(updateZone).toHaveBeenCalledWith('t', 'tok', 'z1', {
      name: 'East', code: 'SEC-E', color: '#3B82F6', description: 'Eastern parcels', parcelNumbers: ['10', '11'],
    });
  });

  it.each(['ar', 'en'] as const)('a deletion, in %s', async (locale) => {
    const words = WORDS[locale];
    await mount(locale);
    await press(buttons(words.deleteEast)[0]);
    for (const phrase of words.deleteDialog) expect(text(), phrase).toContain(phrase);
    const confirm = [...document.body.querySelectorAll('[role="alertdialog"] button, [role="dialog"] button')].find(
      (node) => node.textContent?.trim() === words.deleteConfirm,
    );
    await press(confirm);
    expect(deleteZone).toHaveBeenCalledWith('t', 'tok', 'z1');
    expect(text()).toContain((locale === 'en' ? en : ar).zones.deleted.title);
  });

  it.each(['ar', 'en'] as const)('no sector yet, in %s', async (locale) => {
    vi.mocked(getZones).mockResolvedValue({ zones: [] } as never);
    await mount(locale);
    expect(text()).toContain(WORDS[locale].empty);
  });
});

describe('«القطاعات»’s contract (PAGE-09)', () => {
  const ARABIC = /[؀-ۿ]/;
  const offline = () => new ApiRequestError(0, { code: 'NETWORK_ERROR', message: 'تعذّر الاتصال.' } as never);
  const named = () =>
    [...document.body.querySelectorAll('[aria-label], [placeholder]')].flatMap((node) =>
      ['aria-label', 'placeholder'].map((name) => node.getAttribute(name) ?? ''),
    );

  it('says nothing in Arabic on /en/: the list, the editor and its hint, the modal', async () => {
    await mount('en');
    expect(text()).not.toMatch(ARABIC);
    // «قطاع جديد» raises a hint over the map, which was an Arabic literal on every page.
    await press(buttons('New Zone')[0]);
    expect(text()).not.toMatch(ARABIC);
    await press(document.body.querySelector('[data-select]'));
    await press(buttons('Save Zone')[0]);
    expect(text()).not.toMatch(ARABIC);
    expect(named().join(' ')).not.toMatch(ARABIC);
  });

  it.each([
    ['ar', ar.zones.page.loadFailed, WORDS.ar.empty],
    ['en', en.zones.page.loadFailed, WORDS.en.empty],
  ] as const)('a failed first read is said with a retry, not as «no sectors yet» (%s)', async (locale, failed, empty) => {
    vi.mocked(getZones).mockRejectedValueOnce(offline());
    await mount(locale);
    expect(text()).toContain(failed);
    expect(text()).not.toContain(empty);
    await press(buttons((locale === 'en' ? en : ar).errorState.retry)[0]);
    expect(text()).toContain('East');
  });

  it.each([
    ['ar', ar.zones.page.loadFailed],
    ['en', en.zones.page.loadFailed],
  ] as const)('a failed re-read keeps the list, and says so (%s)', async (locale, failed) => {
    const client = await mount(locale);
    vi.mocked(getZones).mockRejectedValue(offline());
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['zones', 't'], exact: true });
    });
    await settle();
    expect(text()).toContain('East');
    expect(text()).toContain(failed);
  });

  it('creates one sector for two presses in one tick', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(createZone).mockReturnValue(new Promise((resolve) => (answer = resolve)) as never);
    await mount('en');
    await press(buttons('New Zone')[0]);
    await press(buttons('Save Zone')[0]);
    await type('zone-name', 'North');
    await type('zone-code', 'SEC-N');
    const create = buttons('Create Sector')[0];
    await act(async () => {
      create.click();
      create.click();
    });
    expect(createZone).toHaveBeenCalledTimes(1);
    await act(async () => answer({}));
    await settle();
  });

  it('a save re-reads the sectors every screen holds, under their one key', async () => {
    const client = await mount('en');
    client.setQueryData(['zones', 't', 'held-by-the-census'], { zones: [] });
    await press(buttons('Edit')[0]);
    await press(buttons('Save Changes')[0]);
    await press(buttons('Save Changes').at(-1));
    expect(client.getQueryState(['zones', 't', 'held-by-the-census'])?.isInvalidated).toBe(true);
  });
});
