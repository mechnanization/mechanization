import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { ClaimForm } from '@/components/admin/claim-form';
import { ToastProvider } from '@/components/ui/toast';

/*
  «إصدار مطالبة», rendered on the server, in both languages (BF-30, R12).

  Written first, against the wizard as it was before the one-flow rebuild, so the
  fee kind's first paint can be compared byte for byte afterwards. A server render
  sees the first step and the frame around it (the stepper, the actions) and
  nothing that happens after a click; `claim-flow-dom.test.ts` mounts the flow and
  drives it. The expected HTML is not committed, only its length and SHA-256, in
  `lib/__fixtures__/claim-form-render.json`. When one differs:

    CLAIM_FORM_DUMP=<dir> pnpm --filter @mechanization/frontend test -- claim-form-render

  writes every page as one tag per line, to diff against a dump from the commit
  before; and when the markup changed on purpose,

    UPDATE_CLAIM_FORM_RENDER=1 pnpm --filter @mechanization/frontend test -- claim-form-render

  rewrites the fixture. `useId`'s numbers are renamed by first appearance.
*/

vi.mock('next/navigation', () => ({
  useParams: () => ({ tenant: 't', locale: 'ar', adminPath: 'a' }),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
  usePathname: () => '/t/ar/a/fees/new',
  useSearchParams: () => new URLSearchParams(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'claim-form-render.json');
const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};

interface Scenario {
  locale: 'ar' | 'en';
  props?: Record<string, unknown>;
}

const SCENARIOS: Record<string, Scenario> = {
  'fee-first-step-ar': { locale: 'ar' },
  'fee-first-step-en': { locale: 'en' },
  'fee-refused-issue-ar': { locale: 'ar', props: { error: 'تعذّر الإصدار', submitting: false } },
  // The charge kind (BF-30): two steps, its fields in one row of questions.
  'charge-first-step-ar': { locale: 'ar', props: { kind: 'charge' } },
  'charge-first-step-en': { locale: 'en', props: { kind: 'charge' } },
  'charge-refused-issue-en': { locale: 'en', props: { kind: 'charge', error: 'The charge could not be recorded.' } },
};

/** `useId` numbers renamed by first appearance, so moving a component does not change the page. */
function normalise(html: string): string {
  const seen = new Map<string, string>();
  return html.replace(/:[Rr][0-9a-z]+:/g, (id) => {
    if (!seen.has(id)) seen.set(id, `:id${seen.size}:`);
    return seen.get(id)!;
  });
}

function render(scenario: Scenario): string {
  return normalise(
    renderToStaticMarkup(
      // A fresh client each time: the fee's picker reads «أنواع الرسوم», which a server render never answers, so it draws its skeleton.
      createElement(QueryClientProvider, { client: new QueryClient() }, createElement(NextIntlClientProvider, {
        locale: scenario.locale,
        messages: messages[scenario.locale],
        children: createElement(ToastProvider, null, createElement(ClaimForm, {
          kind: 'fee',
          tenant: 't',
          base: '/t/ar/a',
          token: 'tok',
          submitting: false,
          error: null,
          onSubmit: async () => {},
          backHref: '/t/ar/a/fees',
          locale: scenario.locale,
          ...scenario.props,
        })),
      })),
    ),
  );
}

const fingerprint = (html: string) => ({ length: html.length, sha256: createHash('sha256').update(html).digest('hex') });

const observed: Record<string, { length: number; sha256: string }> = {};

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
  if (process.env.UPDATE_CLAIM_FORM_RENDER) {
    const sorted = Object.fromEntries(Object.entries(observed).sort(([a], [b]) => a.localeCompare(b)));
    mkdirSync(join(__dirname, '__fixtures__'), { recursive: true });
    writeFileSync(FIXTURE, JSON.stringify(sorted, null, 2) + '\n');
  }
});

describe('the claim form’s first paint', () => {
  const expected: Record<string, { length: number; sha256: string }> = process.env.UPDATE_CLAIM_FORM_RENDER
    ? {}
    : JSON.parse(readFileSync(FIXTURE, 'utf8'));

  it.each(Object.keys(SCENARIOS))('%s is the page it was', (name) => {
    const html = render(SCENARIOS[name]!);
    observed[name] = fingerprint(html);

    const dump = process.env.CLAIM_FORM_DUMP;
    if (dump) {
      mkdirSync(dump, { recursive: true });
      writeFileSync(join(dump, `${name}.html`), html.replace(/></g, '>\n<'));
    }

    if (process.env.UPDATE_CLAIM_FORM_RENDER) return;
    expect(observed[name], `${name}: set CLAIM_FORM_DUMP=<dir> to write the page and diff it`).toEqual(expected[name]);
  });

  it('each page is rendered twice the same, so a difference is a change and not noise', () => {
    for (const name of Object.keys(SCENARIOS)) expect(render(SCENARIOS[name]!)).toBe(render(SCENARIOS[name]!));
  });

  it('the charge asks for its four fields and the fee’s first step for none of them', () => {
    const charge = render(SCENARIOS['charge-first-step-en']!);
    for (const id of ['charge-citizen', 'charge-title', 'charge-amount', 'charge-due']) expect(charge, id).toContain(`id="${id}"`);
    const fee = render(SCENARIOS['fee-first-step-en']!);
    for (const id of ['charge-citizen', 'charge-title', 'charge-amount', 'charge-due']) expect(fee, id).not.toContain(`id="${id}"`);
    for (const id of ['fee-title', 'fee-amount', 'fee-due']) expect(charge, id).not.toContain(`id="${id}"`);
  });

  it.each([
    ['fee-first-step-en', 'en'],
    ['fee-first-step-ar', 'ar'],
  ] as const)('%s says what a flat fee is counted on, and draws no control for the units’ statuses', (name, locale) => {
    const html = render(SCENARIOS[name]!);
    expect(html).toContain(messages[locale].fees.issueForm.readout.count.flat);
    // The bearer is not asked under FLAT, so neither its cards nor its sentence are on the page.
    expect(html).not.toContain('data-readout="nature"');
    expect(html).not.toContain('name="fee-bearer"');
  });

  it('a charge walks two steps and a fee three, on the stepper', () => {
    const steps = (html: string) => (html.match(/aria-current|<li /g) ?? []).length;
    expect(steps(render(SCENARIOS['charge-first-step-en']!))).toBeLessThan(steps(render(SCENARIOS['fee-first-step-en']!)));
  });

  it.each(['charge-first-step-en', 'charge-refused-issue-en'])('%s says nothing in Arabic on /en/', (name) => {
    expect(render(SCENARIOS[name]!)).not.toMatch(/[؀-ۿ]/);
  });
});
