// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { BuildingCensusSummary } from '@/components/admin/building-census-summary';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  D3-201, found on the real API: with Cadastre off the building's details still said «Sector: Z-1 · …». A sector is
  Cadastre's. The real summary, which the unit matrix and the citizen review card both draw.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });
const building = { parcelNumber: '2', zoneCode: 'Z-1', zoneName: 'Town centre', located: true } as never;

async function mount(features: TenantFeatureState | null): Promise<void> {
  const summary = createElement(BuildingCensusSummary, { building, locale: 'en' });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        messages: en as never,
        children: features ? createElement(TenantFeaturesProvider, { value: features, children: summary }) : summary,
      }),
    );
  });
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('the building summary’s sector row', () => {
  it.each([
    ['Cadastre on', known('buildings', 'cadastre')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
    ['no provider', null],
  ])('is drawn (%s)', async (_label, features) => {
    await mount(features);
    expect(container.textContent).toContain('Sector');
    expect(container.textContent).toContain('Z-1 · Town centre');
  });

  it.each([
    ['Cadastre off', known('buildings')],
    ['still loading', { state: 'loading' } as TenantFeatureState],
  ])('is not drawn (%s), and the rest of the summary is', async (_label, features) => {
    await mount(features);
    expect(container.textContent).not.toContain('Z-1 · Town centre');
    expect(container.textContent).not.toContain('Sector');
    expect(container.textContent).toContain('Located');
  });
});
