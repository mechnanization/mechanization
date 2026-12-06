// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuditEntryItem } from '@/components/admin/audit-entry';
import { FileHeaderActions } from '@/components/admin/citizen-file/file-header-actions';
import { TenantFeaturesProvider, type TenantFeatureState } from '@/lib/tenant-features';
import type { AuditEntry } from '@/lib/api-client';
import en from '../messages/en.json';

/*
  D3-201: a link into a page of a feature the platform has not enabled is not drawn. The audit trail names the target and
  links it only when its page is on (a building and a sector are Buildings' and Cadastre's, a case Cases', a citizen core);
  the citizen file's map button is Cadastre's. The real components.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {}, prefetch() {} }),
  usePathname: () => '/t/en/a',
  useSearchParams: () => new URLSearchParams(),
}));

const BASE = '/t/en/a';
let container: HTMLDivElement;
let root: Root;

async function mount(features: TenantFeatureState | null, element: ReactElement): Promise<void> {
  await act(async () => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale: 'en',
        timeZone: 'Asia/Beirut',
        messages: en as never,
        children: createElement(TooltipProvider, null, features ? createElement(TenantFeaturesProvider, { value: features, children: element }) : element),
      }),
    );
  });
}
const known = (...enabled: string[]): TenantFeatureState => ({ state: 'known', enabled: enabled as never });
const hrefs = () => [...container.querySelectorAll('a')].map((link) => link.getAttribute('href'));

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

const entry = (kind: 'citizen' | 'staff' | 'building' | 'case' | 'zone', id = 'abc'): AuditEntry =>
  ({
    id: 'e1',
    actorId: 'u1',
    actorType: 'STAFF',
    actorRole: 'SUPER_ADMIN',
    actorEmail: 'rima@example.org',
    action: 'CASE_UPDATED',
    entityType: 'Case',
    entityId: id,
    before: null,
    after: null,
    ipAddress: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    actor: { kind: 'STAFF', name: 'Rima', role: 'SUPER_ADMIN', email: 'rima@example.org' },
    target: { type: 'Case', id, label: 'The target', secondary: null, link: { kind, id }, missing: false },
  }) as AuditEntry;

const LINKS: Array<['citizen' | 'staff' | 'building' | 'case' | 'zone', string, string[]]> = [
  ['citizen', `${BASE}/citizens/abc`, ['buildings']],
  ['building', `${BASE}/buildings/abc/matrix`, ['buildings']],
  ['case', `${BASE}/cases/abc/edit`, ['buildings', 'cases']],
  ['zone', `${BASE}/zones`, ['buildings', 'cadastre']],
];

describe('the audit trail’s links', () => {
  it.each(LINKS)('links a %s target when its page is on', async (kind, href, enabled) => {
    await mount(known(...enabled), createElement(AuditEntryItem, { entry: entry(kind), locale: 'en', base: BASE }));
    expect(hrefs()).toContain(href);
  });

  it.each(LINKS)('links a %s target while the features are unknown, and with no provider', async (kind, href) => {
    await mount({ state: 'unknown' }, createElement(AuditEntryItem, { entry: entry(kind), locale: 'en', base: BASE }));
    expect(hrefs()).toContain(href);
    act(() => root.unmount());
    root = createRoot(container);
    await mount(null, createElement(AuditEntryItem, { entry: entry(kind), locale: 'en', base: BASE }));
    expect(hrefs()).toContain(href);
  });

  it.each([
    ['building', ['cases', 'cadastre', 'fees']],
    ['case', ['buildings', 'cadastre', 'fees']],
    ['zone', ['buildings', 'cases', 'fees']],
  ] as const)('names a %s target but does not link it when its feature is off', async (kind, enabled) => {
    await mount(known(...enabled), createElement(AuditEntryItem, { entry: entry(kind), locale: 'en', base: BASE }));
    expect(container.textContent).toContain('The target');
    expect(hrefs().filter((href) => href !== null && /\/(buildings|cases|zones)/.test(href))).toEqual([]);
  });

  it('links a citizen whatever is on, a citizen being core', async () => {
    await mount(known(), createElement(AuditEntryItem, { entry: entry('citizen'), locale: 'en', base: BASE }));
    expect(hrefs()).toContain(`${BASE}/citizens/abc`);
  });

  it('keeps a staff link’s query out of the judgement, and judges the inspector profile by its own row', async () => {
    await mount(known('buildings'), createElement(AuditEntryItem, { entry: entry('staff', 'staff-9'), locale: 'en', base: BASE }));
    expect(hrefs().some((href) => href?.startsWith(`${BASE}/inspector/profile`))).toBe(true);
  });
});

describe('the citizen file’s map button', () => {
  const props = {
    citizen: { id: 'c1' } as never,
    base: BASE,
    tenant: 't',
    token: 'tok',
    locale: 'en',
    canEdit: false,
    canMerge: false,
    merges: null,
    waHref: null,
    locatedProperty: undefined,
    onMerged: () => {},
  };

  it.each([
    ['Cadastre on', known('buildings', 'cadastre')],
    ['unknown', { state: 'unknown' } as TenantFeatureState],
    ['no provider', null],
  ])('is drawn (%s)', async (_label, features) => {
    await mount(features, createElement(FileHeaderActions, props));
    expect(hrefs()).toContain(`${BASE}/map`);
  });

  it.each([
    ['Cadastre off', known('buildings')],
    ['still loading', { state: 'loading' } as TenantFeatureState],
  ])('is not drawn (%s), and the properties link stays', async (_label, features) => {
    await mount(features, createElement(FileHeaderActions, props));
    expect(hrefs()).not.toContain(`${BASE}/map`);
    expect(hrefs()).toContain(`${BASE}/citizens/c1/properties`);
  });
});
