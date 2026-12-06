// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { TooltipProvider } from '@/components/ui/tooltip';
import { VisitForm, type VisitValues } from '@/components/admin/building-unit-forms';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import en from '../messages/en.json';

/*
  D3-201: a visit that finds no one home may ask to come back, and that is a follow-up case. With Cases off the form asks
  for no date and sends none, so the visit is logged and no case is opened. The real form.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch() {} }),
  usePathname: () => '/t/en/a',
  useSearchParams: () => new URLSearchParams(),
}));

let container: HTMLDivElement;
let root: Root;
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });

async function mount(features: TenantFeatureState | null, onSubmit: (values: VisitValues) => void): Promise<void> {
  const form = createElement(VisitForm, { busy: false, locale: 'en', attempts: 0, visits: [], onSubmit });
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(TooltipProvider, null, features ? createElement(TenantFeaturesProvider, { value: features, children: form }) : form),
      }),
    );
  });
}
const dateField = () => container.querySelector('#visit-revisit');
const submit = async () => {
  const button = [...container.querySelectorAll('button')].find((candidate) => candidate.textContent?.includes('Log the visit'));
  await act(async () => button!.click());
};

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

describe('a visit’s follow-up date', () => {
  it.each([
    ['Cases on', known('buildings', 'cases')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
    ['no provider', null],
  ])('is asked for when the outcome has a follow-up (%s)', async (_label, features) => {
    await mount(features, () => {});
    expect(container.textContent).toContain('Come back on');
    expect(dateField()).toBeTruthy();
  });

  it.each([
    ['Cases off', known('buildings')],
    ['still loading', { state: 'loading' } as TenantFeatureState],
  ])('is not asked for (%s), and the visit is sent with no date', async (_label, features) => {
    const sent: VisitValues[] = [];
    await mount(features, (values) => sent.push(values));
    expect(container.textContent).not.toContain('Come back on');
    expect(dateField()).toBeNull();
    await submit();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.revisitAt).toBe('');
  });
});
