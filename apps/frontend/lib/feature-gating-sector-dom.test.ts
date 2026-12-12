// @vitest-environment jsdom
import { createElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { BuildingCensusSummary } from '@/components/admin/building-census-summary';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  D3-201, found on the real API: with Cadastre off the building's details still said «Sector: Z-1 · …». A sector is
  Cadastre's. The real summary, which the unit matrix and the citizen review card both draw.
*/
// Testing Library (D3-686): `render` wraps the mount in `act` and sets IS_REACT_ACT_ENVIRONMENT itself. Vitest runs with
// `globals` off, so its auto-cleanup never registers: unmount after each test by hand.
afterEach(cleanup);

let container: HTMLElement;
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });
const building = { parcelNumber: '2', zoneCode: 'Z-1', zoneName: 'Town centre', located: true } as never;

function mount(features: TenantFeatureState | null): void {
  const summary = createElement(BuildingCensusSummary, { building, locale: 'en' });
  ({ container } = render(
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages: en as never,
      children: features ? createElement(TenantFeaturesProvider, { value: features, children: summary }) : summary,
    }),
  ));
}

describe('the building summary’s sector row', () => {
  it.each([
    ['Cadastre on', known('buildings', 'cadastre')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
    ['no provider', null],
  ])('is drawn (%s)', (_label, features) => {
    mount(features);
    expect(container.textContent).toContain('Sector');
    expect(container.textContent).toContain('Z-1 · Town centre');
  });

  it.each([
    ['Cadastre off', known('buildings')],
    ['still loading', { state: 'loading' } as TenantFeatureState],
  ])('is not drawn (%s), and the rest of the summary is', (_label, features) => {
    mount(features);
    expect(container.textContent).not.toContain('Z-1 · Town centre');
    expect(container.textContent).not.toContain('Sector');
    expect(container.textContent).toContain('Located');
  });
});
