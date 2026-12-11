// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  ApiRequestError,
  confirmLandlordLink,
  dismissLandlordLink,
  getLandlordLink,
  getLandlordLinks,
  getLandlordLinkSummary,
  restoreLandlordLink,
  unlinkLandlord,
  type LandlordProposal,
} from '@/lib/api-client';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LandlordProposalCard } from '@/components/admin/landlord-proposal-card';
import { LandlordProposalResolved } from '@/components/admin/landlord-resolutions';
import LandlordLinksPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/landlord-links/page';
import LandlordLinkPage from '@/app/[tenant]/[locale]/[adminPath]/(protected)/citizens/landlord-links/[propertyEntryId]/page';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  PAGE-08 (cleanup sprint, 2026-12-02), part 4: the net under «روابط المالكين» (`citizens/landlord-links`), «فحص الرابط»
  (`citizens/landlord-links/[propertyEntryId]`) and the decision card both draw (`components/admin/landlord-proposal-card.tsx`,
  whose `card` layout the citizen form's prompt draws), written against the old code. It mounts them in both languages
  and reads them whole — every word, then every aria-label, placeholder and title, in document order — for a claim of
  every kind: ready to link on its number; a shared line the name does not settle, one of its people found by a
  relative's number; found by the name alone, beside a person a link cannot reach; found by the property; and one
  blocked. As the manager and as a viewer; the queue's row confirmation; linking on «فحص الرابط» and undoing it; «لا أحد
  منهم»; a claim no longer open and reads that failed. `lib/__fixtures__/page-08-owner-links.json` holds what it said:

    UPDATE_PAGE_08_OWNER_LINKS=1 pnpm --filter @mechanization/frontend test -- page-08-owner-links
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, use: (resolved: { __value: unknown }) => resolved.__value };
});
const nav = vi.hoisted(() => {
  const push = vi.fn();
  const replace = vi.fn();
  return { push, replace, router: { push, replace, back: () => {}, prefetch: () => {} }, locale: 'ar' };
});
vi.mock('next/navigation', () => ({
  useRouter: () => nav.router,
  useParams: () => ({ tenant: 't', locale: nav.locale, adminPath: 'a' }),
  usePathname: () => `/t/${nav.locale}/a/citizens/landlord-links`,
  useSearchParams: () => new URLSearchParams(),
}));
const MANAGER = { token: 'tok', user: { id: 'me', role: 'SUPER_ADMIN', name: 'Rima' } };
const VIEWER = { token: 'tok', user: { id: 'me', role: 'VIEWER', name: 'Rima' } };
const session = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/use-staff-session', () => ({ useStaffSession: () => session.value }));
vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  clearSession: vi.fn(),
}));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  getLandlordLinks: vi.fn(),
  getLandlordLinkSummary: vi.fn(),
  getLandlordLink: vi.fn(),
  confirmLandlordLink: vi.fn(),
  dismissLandlordLink: vi.fn(),
  unlinkLandlord: vi.fn(),
  restoreLandlordLink: vi.fn(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'page-08-owner-links.json');
const UPDATE = Boolean(process.env.UPDATE_PAGE_08_OWNER_LINKS);
const expected: Record<string, string> = UPDATE ? {} : JSON.parse(readFileSync(FIXTURE, 'utf8'));
const observed: Record<string, string> = {};
const LOCALES = ['ar', 'en'] as const;

const person = (patch: Record<string, unknown>) => ({
  id: 'k0',
  name: 'جورج حداد',
  fatherName: 'إلياس',
  motherName: 'ماري',
  phone: '03111222',
  referenceNumber: 'BZR-2610-AAAAAA',
  residence: 'RESIDENT',
  registeredAt: '2026-10-01T10:00:00.000Z',
  matchedBy: 'PHONE',
  outcome: 'NEW_CARD',
  blocked: null,
  ...patch,
});
const claim = (patch: Record<string, unknown>) =>
  ({
    propertyEntryId: 'e0',
    occupancyType: 'TENANT',
    propertyType: 'BUILDING',
    landlordName: 'جورج حداد',
    landlordPhone: '03111222',
    propertyNumber: '12',
    buildingName: 'مبنى النور',
    buildingId: 'b1',
    buildingCode: 'X-12-A',
    units: [{ unitId: 'u1', unitCode: 'X-12-A-01' }],
    linkedUnitCount: 0,
    filedAt: '2026-09-01T10:00:00.000Z',
    filedBy: { registrationId: 'r1', referenceNumber: 'REG-2609-0001', citizenId: 'c1', name: 'هدى صالح' },
    blocked: null,
    candidates: [person({ id: 'k1' })],
    ...patch,
  }) as unknown as LandlordProposal;

const vacant = (unitCode: string) => ({
  code: 'LANDLORD_LINK_UNIT_VACANT',
  refusal: { code: 'LANDLORD_LINK_UNIT_VACANT', params: { hasUnit: 'yes', unitCode } },
  message: `الوحدة ${unitCode} شاغرة بحسب السجل (نص الخادم)`,
  unitCode,
});
const READY = claim({ propertyEntryId: 'e1' });
const SEVERAL = claim({
  propertyEntryId: 'e2',
  landlordName: 'سامي',
  landlordPhone: '70444555',
  units: [
    { unitId: 'u2', unitCode: 'X-12-A-02' },
    { unitId: 'u3', unitCode: 'X-12-A-03' },
  ],
  candidates: [
    person({ id: 'k2', name: 'كمال نصر', phone: '70444555', outcome: 'ADDED_TO_CARD' }),
    person({ id: 'k3', name: 'جميل نصر', phone: '70444555', fatherName: null, outcome: 'ALREADY_ON_FILE', registeredAt: null }),
    person({ id: 'k4', name: 'وداد نصر', phone: null, matchedBy: 'CONTACT', outcome: 'NEW_CARD', referenceNumber: null }),
  ],
});
const BY_NAME = claim({
  propertyEntryId: 'e3',
  landlordName: 'جورج حداد',
  landlordPhone: '76000111',
  candidates: [
    person({ id: 'k5', matchedBy: 'NAME', phone: '03999888', outcome: 'OCCUPANCY_ONLY' }),
    person({ id: 'k6', name: 'جورج الحداد', matchedBy: 'NAME', phone: null, blocked: vacant('X-12-A-01') }),
  ],
});
const BY_PROPERTY = claim({
  propertyEntryId: 'e4',
  occupancyType: 'FREE_OCCUPANT',
  landlordName: null,
  landlordPhone: null,
  buildingCode: null,
  buildingName: null,
  units: [],
  candidates: [person({ id: 'k7', name: 'Georges Haddad', matchedBy: 'PROPERTY', phone: null, outcome: null })],
});
const BLOCKED = claim({ propertyEntryId: 'e5', filedBy: null, blocked: vacant('X-12-A-05') });
const QUEUE = [READY, SEVERAL, BY_NAME, BY_PROPERTY, BLOCKED];
const byId = new Map(QUEUE.map((proposal) => [proposal.propertyEntryId, proposal]));

let container: HTMLDivElement;
let root: Root;

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function render(locale: 'ar' | 'en', child: ReactElement): Promise<QueryClient> {
  nav.locale = locale;
  document.documentElement.lang = locale;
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
          createElement(ToastProvider, null, createElement(TooltipProvider, null, child)),
        ),
      }),
    );
  });
  await settle();
  return client;
}
const params = (locale: string, extra: Record<string, string> = {}) =>
  Object.assign(Promise.resolve({}), { __value: { tenant: 't', locale, adminPath: 'a', ...extra } }) as never;
const mountQueue = (locale: 'ar' | 'en') => render(locale, createElement(LandlordLinksPage, { params: params(locale) }));
const mountClaim = (locale: 'ar' | 'en', id: string) =>
  render(locale, createElement(LandlordLinkPage, { params: params(locale, { propertyEntryId: id }) }));

/** Every word on the page, then every aria-label, placeholder and title, in document order. */
function read(): string {
  const attributes = [...document.body.querySelectorAll('[placeholder], [aria-label], [title]')]
    .flatMap((node) => [node.getAttribute('placeholder'), node.getAttribute('aria-label'), node.getAttribute('title')])
    .filter((value): value is string => Boolean(value));
  const words = (document.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  return `${words} ‖ ${attributes.join(' | ')}`;
}
function check(name: string): void {
  observed[name] = read();
  if (UPDATE) return;
  expect(observed[name], name).toBe(expected[name]);
}
const buttonStarting = (words: string) =>
  [...document.body.querySelectorAll('button')].find((node) => node.textContent?.trim().startsWith(words)) ?? null;
async function press(node: Element | null | undefined): Promise<void> {
  if (!node) throw new Error('nothing to press');
  await act(async () => (node as HTMLElement).click());
  await settle();
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  session.value = MANAGER;
  vi.mocked(getLandlordLinks).mockReset().mockResolvedValue({ items: QUEUE, total: QUEUE.length } as never);
  vi.mocked(getLandlordLinkSummary).mockReset().mockResolvedValue({ units: 3, owners: 2 } as never);
  vi.mocked(getLandlordLink)
    .mockReset()
    .mockImplementation(async (_tenant, _token, id) => {
      const found = byId.get(id);
      if (!found) throw new ApiRequestError(404, { code: 'NOT_FOUND', message: 'x' } as never);
      return found;
    });
  vi.mocked(confirmLandlordLink).mockReset().mockResolvedValue({} as never);
  vi.mocked(dismissLandlordLink).mockReset().mockResolvedValue({} as never);
  vi.mocked(unlinkLandlord).mockReset().mockResolvedValue({ kept: [] } as never);
  vi.mocked(restoreLandlordLink).mockReset().mockResolvedValue({} as never);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});
afterAll(() => {
  if (!UPDATE) return;
  const sorted = Object.fromEntries(Object.entries(observed).sort(([a], [b]) => a.localeCompare(b)));
  mkdirSync(join(__dirname, '__fixtures__'), { recursive: true });
  writeFileSync(FIXTURE, JSON.stringify(sorted, null, 2) + '\n');
});

describe('the owner links, in both languages (the net)', () => {
  for (const locale of LOCALES) {
    const words = locale === 'en' ? { link: 'Link', none: 'None of them', undo: 'Undo' } : { link: 'ربط', none: 'لا أحد منهم', undo: 'تراجع' };

    it(`the queue, as the manager, with a row's link confirmed, in ${locale}`, async () => {
      await mountQueue(locale);
      check(`queue-manager-${locale}`);
      const linkable = [...document.body.querySelectorAll('button')].find(
        (node) => node.textContent?.trim() === words.link && !node.hasAttribute('disabled'),
      );
      await press(linkable);
      check(`queue-confirm-${locale}`);
      await press(
        [...document.body.querySelectorAll('[role="alertdialog"] button, [role="dialog"] button')].find(
          (node) => node.textContent?.trim() === words.link,
        ),
      );
      expect(confirmLandlordLink).toHaveBeenCalledWith('t', 'tok', 'e1', 'k1');
      check(`queue-linked-${locale}`);
    });

    it(`the queue, as a viewer, in ${locale}`, async () => {
      session.value = VIEWER;
      await mountQueue(locale);
      check(`queue-viewer-${locale}`);
    });

    it(`an empty queue, and one that failed, in ${locale}`, async () => {
      vi.mocked(getLandlordLinks).mockResolvedValue({ items: [], total: 0 } as never);
      vi.mocked(getLandlordLinkSummary).mockResolvedValue({ units: 0, owners: 0 } as never);
      await mountQueue(locale);
      check(`queue-empty-${locale}`);
      act(() => root.unmount());
      root = createRoot(container);
      vi.mocked(getLandlordLinks).mockRejectedValue(new Error('boom'));
      await mountQueue(locale);
      check(`queue-failed-${locale}`);
    });

    for (const proposal of QUEUE) {
      it(`«فحص الرابط» for ${proposal.propertyEntryId}, as the manager, in ${locale}`, async () => {
        await mountClaim(locale, proposal.propertyEntryId);
        check(`claim-${proposal.propertyEntryId}-${locale}`);
      });
    }

    it(`«فحص الرابط», as a viewer, in ${locale}`, async () => {
      session.value = VIEWER;
      await mountClaim(locale, 'e2');
      check(`claim-viewer-${locale}`);
    });

    it(`linking on «فحص الرابط», then undoing it, in ${locale}`, async () => {
      await mountClaim(locale, 'e1');
      await press(buttonStarting(locale === 'en' ? 'Link ' : 'ربط '));
      expect(confirmLandlordLink).toHaveBeenCalledWith('t', 'tok', 'e1', 'k1');
      check(`claim-linked-${locale}`);
      await press(
        [...document.body.querySelectorAll('[role="status"] button')].find((node) => node.textContent?.trim() === words.undo),
      );
      expect(unlinkLandlord).toHaveBeenCalledWith('t', 'tok', 'e1');
      check(`claim-undone-${locale}`);
    });

    it(`«لا أحد منهم», in ${locale}`, async () => {
      await mountClaim(locale, 'e2');
      await press(buttonStarting(words.none));
      expect(dismissLandlordLink).toHaveBeenCalledWith('t', 'tok', 'e2', ['k2', 'k3', 'k4']);
      check(`claim-dismissed-${locale}`);
    });

    it(`a claim no longer open, and one that failed, in ${locale}`, async () => {
      await mountClaim(locale, 'gone');
      check(`claim-gone-${locale}`);
      act(() => root.unmount());
      root = createRoot(container);
      vi.mocked(getLandlordLink).mockRejectedValue(new Error('boom'));
      await mountClaim(locale, 'e1');
      check(`claim-failed-${locale}`);
    });

    it(`the card in a list, every kind of claim, as the manager and as a viewer, in ${locale}`, async () => {
      const cards = (canAnswer: boolean) =>
        createElement(
          'div',
          null,
          ...QUEUE.map((proposal) =>
            createElement(LandlordProposalCard, {
              key: proposal.propertyEntryId,
              tenant: 't',
              token: 'tok',
              proposal,
              citizenHref: (id: string) => `/t/${locale}/a/citizens/${id}`,
              onResolved: () => {},
              locale,
              canAnswer,
            }),
          ),
          createElement(LandlordProposalResolved, {
            resolution: { kind: 'linked', propertyEntryId: 'e1', ownerName: 'جورج حداد', candidateIds: ['k1'] },
            onUndo: () => {},
            undoing: false,
          }),
          createElement(LandlordProposalResolved, {
            resolution: { kind: 'dismissed', propertyEntryId: 'e2', ownerName: null, candidateIds: ['k2'] },
            onUndo: () => {},
            undoing: false,
          }),
        );
      await render(locale, cards(true));
      check(`cards-manager-${locale}`);
      act(() => root.unmount());
      root = createRoot(container);
      await render(locale, cards(false));
      check(`cards-viewer-${locale}`);
    });
  }
});

/*
  The page contract (PAGE-08 part 4). Each case fails on the code before it: a failed re-read replaced the queue's rows
  and the claim with an error, the queue carried a «تحديث» over a read that refreshes itself, «1 owned unit(s)» was
  English's only form, and a blocked person's reason was the server's Arabic sentence on every page.
*/
describe('the owner links (the contract)', () => {
  it('keeps the queue on screen when a re-read fails, and says so, with no «Refresh» of its own', async () => {
    const client = await mountQueue('en');
    expect(buttonStarting('Refresh')).toBeNull();
    vi.mocked(getLandlordLinks).mockRejectedValue(new Error('boom'));
    await act(async () => client.invalidateQueries({ queryKey: ['landlord-links', 't'] }));
    await settle();
    const text = document.body.textContent ?? '';
    expect(text).toContain('سامي');
    expect(text).toContain(en.common.refreshFailed);
  });

  it('keeps the claim on screen when a re-read fails, and says so', async () => {
    const client = await mountClaim('en', 'e2');
    vi.mocked(getLandlordLink).mockRejectedValue(new Error('boom'));
    await act(async () => client.invalidateQueries({ queryKey: ['landlord-link', 't', 'e2'] }));
    await settle();
    const text = document.body.textContent ?? '';
    expect(text).toContain('كمال نصر');
    expect(text).toContain(en.common.refreshFailed);
  });

  it('counts the unbilled units and their owners as plurals in English', async () => {
    vi.mocked(getLandlordLinkSummary).mockResolvedValue({ units: 1, owners: 1 } as never);
    await mountQueue('en');
    expect(document.body.textContent).toContain('1 owned unit across 1 owner is on no bill');
  });

  it("words a blocked person's reason in the page's language, never the server's sentence", async () => {
    await mountClaim('en', 'e3');
    const text = document.body.textContent ?? '';
    expect(text).toContain('Unit X-12-A-01 is recorded as vacant');
    expect(text).not.toContain('(نص الخادم)');
  });
});
