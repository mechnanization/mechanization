// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HEATMAP_LATITUDE_STEP, type Heatmap } from '@mechanization/shared-schemas';
import { backToTown, outsideTown, scaleMax, squareFeatures } from '@/components/admin/heatmap/heatmap-layers';
import { HeatmapCard } from '@/components/admin/heatmap/heatmap-card';
import { getDashboardHeatmap } from '@/lib/api-client';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  DR-18: the heat map card of «لوحة التحكم», with the map itself stood in for (jsdom has no WebGL): the layer
  switch, the words that say what the colours cannot, its empty and failed states, and the shapes it draws.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const router = vi.hoisted(() => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch: () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/t/en/a/dashboard' }));
vi.mock('next-themes', () => ({ useTheme: () => ({ resolvedTheme: 'light' }) }));
vi.mock('@/components/admin/heatmap/heatmap-map', async () => {
  const { createElement: h } = await import('react');
  return { default: ({ squares, max }: { squares: unknown[]; max: number }) => h('div', { 'data-map': `${squares.length}:${max}` }) };
});
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getDashboardHeatmap: vi.fn(),
}));

const answer = (over: Partial<Heatmap> = {}): Heatmap => ({
  squares: [
    { latitude: 33.25, longitude: 35.26, value: 186, units: 49 },
    { latitude: 33.26, longitude: 35.27, value: 14, units: 6 },
  ],
  minUnits: 5,
  hiddenUnits: 23,
  unlocatedUnits: 4,
  valueWithoutUnit: 9,
  currency: null,
  otherCurrencies: [],
  ...over,
});

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(locale: 'ar' | 'en' = 'en', feesShown = true): Promise<void> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: (locale === 'en' ? en : ar) as never,
        children: createElement(
          QueryClientProvider,
          { client },
          createElement(HeatmapCard, { tenant: 't', base: '/t/en/a', token: 'tok', locale, feesShown }),
        ),
      }),
    );
  });
  await settle();
}

const text = () => container.textContent ?? '';
const radios = () => [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const words = en.dashboard.heatmap;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(getDashboardHeatmap).mockReset().mockResolvedValue(answer());
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('the heat map card', () => {
  it('reads the people layer first and says in words what the map shows', async () => {
    await mount();
    expect(vi.mocked(getDashboardHeatmap).mock.calls[0]![2]).toBe('people');
    expect(container.querySelector('[data-map]')?.getAttribute('data-map')).toBe('2:186');
    for (const words_ of [
      '2 coloured squares holding 55 units. Uncoloured: 23. No location: 4.',
      'People in the coloured squares: 200',
      'fewer than 5 units stays uncoloured',
      'People with no home in the census: 9',
      'Highest square: 186 · 49 units',
    ]) {
      expect(text(), words_).toContain(words_);
    }
  });

  it('asks for the chosen layer, and offers no overdue layer when Fees is off', async () => {
    await mount();
    expect(radios().map((radio) => radio.textContent)).toEqual(['People', 'Units', 'Overdue', 'Survey']);
    vi.mocked(getDashboardHeatmap).mockResolvedValue(answer({ squares: [{ latitude: 33.25, longitude: 35.26, value: 0.5, units: 10 }] }));
    await act(async () => {
      radios()[3]!.click();
    });
    await settle();
    expect(vi.mocked(getDashboardHeatmap).mock.calls.at(-1)![2]).toBe('survey');
    expect(text()).toContain('Surveyed share of the coloured squares: 50%');
    expect(container.querySelector('[data-map]')?.getAttribute('data-map')).toBe('1:1');

    act(() => root.unmount());
    root = createRoot(container);
    await mount('en', false);
    expect(radios().map((radio) => radio.textContent)).toEqual(['People', 'Units', 'Survey']);
  });

  it('still shows the town when no square reaches the minimum', async () => {
    vi.mocked(getDashboardHeatmap).mockResolvedValue(answer({ squares: [] }));
    await mount();
    expect(text()).toContain(words.empty);
    expect(container.querySelector('[data-map]')).not.toBeNull();
  });

  it('says it failed, in Arabic too', async () => {
    vi.mocked(getDashboardHeatmap).mockRejectedValue(new Error('down'));
    await mount('ar');
    expect(text()).toContain(ar.dashboard.heatmap.loadFailed);
    expect(container.querySelector('[data-map]')).toBeNull();
  });
});

describe('what the map is given', () => {
  it('draws each square as the ground the server counted it on, banded against the top of the scale', () => {
    const squares = answer().squares;
    const features = squareFeatures(squares, scaleMax('people', squares)).features;
    expect(features.map((feature) => feature.properties!.band)).toEqual([3, 0]);
    const ring = (features[0]!.geometry as GeoJSON.Polygon).coordinates[0]!;
    expect(ring[2]![1]! - ring[0]![1]!).toBeCloseTo(HEATMAP_LATITUDE_STEP, 10);
    expect(scaleMax('survey', squares)).toBe(1);
  });

  it('cuts the town out of the world, and fades nothing without a border', () => {
    const town = [[35.2, 33.2], [35.3, 33.2], [35.3, 33.3], [35.2, 33.2]];
    const mask = outsideTown({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: [[town]] } }] });
    expect((mask!.features[0]!.geometry as GeoJSON.Polygon).coordinates[1]).toEqual(town);
    expect(outsideTown(null)).toBeNull();
    expect(outsideTown({ type: 'FeatureCollection', features: [] })).toBeNull();
  });

  it('leaves a point inside the town where it is, and brings one outside back to the nearest border', () => {
    const square = (x: number) => [[x, 33], [x + 1, 33], [x + 1, 34], [x, 34], [x, 33]];
    const town = { type: 'FeatureCollection' as const, features: [{ type: 'Feature' as const, properties: {}, geometry: { type: 'MultiPolygon' as const, coordinates: [[square(35)], [square(37)]] } }] };
    expect(backToTown(town, [35.5, 33.5])).toBeNull();
    expect(backToTown(town, [37.5, 33.5]), 'the second piece is the town too').toBeNull();
    const closeTo = (point: [number, number], want: [number, number]) => {
      const back = backToTown(town, point)!;
      expect(back[0]).toBeCloseTo(want[0], 6);
      expect(back[1]).toBeCloseTo(want[1], 6);
    };
    closeTo([35.4, 35], [35.4, 34]);
    closeTo([34, 32], [35, 33]);
    closeTo([36.9, 33.2], [37, 33.2]);
    expect(backToTown(null, [35.5, 33.5])).toBeNull();
  });
});
