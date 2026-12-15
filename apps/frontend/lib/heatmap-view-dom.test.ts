// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Heatmap, UnitTypeView } from '@mechanization/shared-schemas';
import { HeatmapView } from '@/components/admin/heatmap/heatmap-view';
import { getDashboardHeatmap } from '@/lib/api-client';
import { getUnitTypes } from '@/lib/api-client';
import { HEATMAP_URL } from '@/lib/heatmap-url';
import en from '../messages/en.json';

/*
  DR-19: «الخريطة الحرارية» in full. The filters and the address they live in; the map itself is stood in for,
  as jsdom has no WebGL.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ search: '' }));
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useRouter: () => ({ push() {}, replace() {}, back() {}, prefetch() {} }),
    usePathname: () => '/t/en/a/dashboard/heatmap',
    // Next patches `replaceState` to keep this in step; here the same is done by hand.
    useSearchParams: () => {
      const search = useSyncExternalStore(
        (changed) => {
          window.addEventListener('test:url', changed);
          return () => window.removeEventListener('test:url', changed);
        },
        () => window.location.search,
      );
      nav.search = search;
      return new URLSearchParams(search);
    },
  };
});
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light' }) }));
vi.mock('@/components/admin/heatmap/heatmap-map', async () => {
  const { createElement: h } = await import('react');
  return { default: () => h('div', { 'data-map': '' }) };
});
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getDashboardHeatmap: vi.fn(),
  getUnitTypes: vi.fn(),
}));

const FLAT = '11111111-1111-4111-8111-111111111111';
const CAFE = '22222222-2222-4222-8222-222222222222';
const type = (id: string, nameEn: string, baseType: string, sortOrder: number) =>
  ({ id, nameAr: nameEn, nameEn, baseType, sortOrder, isActive: true, isSystem: true }) as unknown as UnitTypeView;

const answer: Heatmap = {
  squares: [{ latitude: 33.25, longitude: 35.26, value: 186, units: 49 }],
  minUnits: 5,
  hiddenUnits: 23,
  unlocatedUnits: 4,
  valueWithoutUnit: 0,
  currency: null,
  otherCurrencies: [],
};

let container: HTMLDivElement;
let root: Root;
const replace = window.history.replaceState.bind(window.history);

async function settle(ms = 0): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, turn === 0 ? ms : 0));
    });
  }
}

async function mount(search = ''): Promise<void> {
  replace(null, '', `/t/en/a/dashboard/heatmap${search}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(HeatmapView, { tenant: 't', base: '/t/en/a', token: 'tok', locale: 'en', feesShown: true }),
        ),
      }),
    );
  });
  await settle();
}

const words = en.dashboard.heatmap;
const text = () => container.textContent ?? '';
const button = (label: string) =>
  [...container.querySelectorAll('button')].find((candidate) => candidate.textContent === label)!;
const asked = () => vi.mocked(getDashboardHeatmap).mock.calls.at(-1)!;
async function press(label: string): Promise<void> {
  await act(async () => button(label).click());
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.spyOn(window.history, 'replaceState').mockImplementation((state, unused, url) => {
    replace(state, unused, url);
    window.dispatchEvent(new Event('test:url'));
  });
  vi.mocked(getDashboardHeatmap).mockReset().mockResolvedValue(answer);
  vi.mocked(getUnitTypes).mockReset().mockResolvedValue([type(FLAT, 'Flat', 'APARTMENT', 1), type(CAFE, 'Cafe', 'SHOP', 2)]);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('the full heat map', () => {
  it('starts on people with every type and a minimum of 5, and always says what is left out', async () => {
    await mount();
    expect(asked()[2]).toBe('people');
    expect(asked()[4]).toEqual({ unitTypeIds: [], min: 5 });
    expect(window.location.search).toBe('');
    expect(text()).toContain(words.counts.hidden + '23');
    expect(text()).toContain(words.counts.unlocated + '4');
    expect(text()).toContain(words.counts.chosen + '76');
  });

  it('reads its filters back from the address, as after a reload', async () => {
    await mount(`?layer=survey&types=${FLAT}&min=12`);
    expect(asked()[2]).toBe('survey');
    expect(asked()[4]).toEqual({ unitTypeIds: [FLAT], min: 12 });
    expect(button('Flat').getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector<HTMLInputElement>('#heatmap-min')!.value).toBe('12');
  });

  it('keeps the minimum at 5 or above, whatever the address says', async () => {
    await mount('?min=1');
    expect(asked()[4]!.min).toBe(5);
    expect(container.querySelector<HTMLInputElement>('#heatmap-min')!.min).toBe('5');
  });

  it('switches to units when a business type is chosen on people, says so, and drops the minimum control', async () => {
    await mount();
    await press('Cafe');
    expect(asked()[2]).toBe('units');
    expect(Object.fromEntries(new URLSearchParams(window.location.search))).toEqual({ layer: 'units', types: CAFE });
    expect(text()).toContain(words.switched);
    expect(container.querySelector('#heatmap-min')).toBeNull();
    expect(text()).toContain(words.businessTitle);
    // Back to people: the business type goes with the layer.
    await press(words.layers.people);
    expect(asked()[2]).toBe('people');
    expect(asked()[4]!.unitTypeIds).toEqual([]);
    expect(text()).not.toContain(words.switched);
  });

  it('keeps the control when a home type is chosen beside a business type', async () => {
    await mount(`?layer=units&types=${FLAT},${CAFE}`);
    expect(container.querySelector('#heatmap-min')).not.toBeNull();
  });

  it('drops an unknown type id rather than sending it to be refused', async () => {
    await mount('?types=99999999-9999-4999-8999-999999999999');
    expect(asked()[4]!.unitTypeIds).toEqual([]);
  });

  it('parses only ids from the address', () => {
    expect(HEATMAP_URL.types.parse(`${FLAT},x,${FLAT.toUpperCase()},${CAFE}`)).toEqual([FLAT, CAFE]);
  });
});
