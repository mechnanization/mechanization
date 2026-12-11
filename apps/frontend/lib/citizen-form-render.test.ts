import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { CitizenForm } from '@/components/admin/citizen-form';
import { Field, FieldFlagProvider } from '@/components/ui/field';
import { emptyCitizen, type CitizenFormValues, type PropertyDraft } from '@/lib/citizen-form-values';

/*
  The citizen form, rendered on the server, for each kind of file (GOD-22, phase 2).

  This file has no DOM (`citizen-form-dom.test.ts` mounts the form in jsdom and
  checks what it does; this one checks what it draws). What a server render does give is the HTML of the first paint, and the form
  keeps every step's page in it (the ones not shown are `hidden`), together with
  the step bar and both action bars. So a refactor that only moves markup into
  other files can be checked byte for byte: render before, render after, compare.

  What this does NOT see: effects (they do not run on the server), anything that
  happens after a click, and the five dialogs, which are closed on first paint.
  Those are the parts a move can break without this test noticing; the pure
  helpers have their own tests (`citizen-form-logic.test.ts`) and the rest is read
  in review and tried on staging.

  The expected HTML is not committed — ten pages of it would be most of a megabyte.
  What is committed is each page's length and SHA-256, in
  `lib/__fixtures__/citizen-form-render.json`. When one differs:

    CITIZEN_FORM_DUMP=<dir> pnpm --filter @mechanization/frontend test -- citizen-form-render

  writes every page as one tag per line, to diff against a dump from the commit
  before; and when the markup changed on purpose,

    UPDATE_CITIZEN_FORM_RENDER=1 pnpm --filter @mechanization/frontend test -- citizen-form-render

  rewrites the fixture. Rendered with the date fixed and `useId`'s numbers renamed
  by first appearance, so neither a clock nor where a component sits changes it.
*/

vi.mock('next/navigation', () => ({
  useParams: () => ({ tenant: 't', locale: 'ar', adminPath: 'a' }),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
  usePathname: () => '/t/ar/a/citizens/new',
  useSearchParams: () => new URLSearchParams(),
}));

const FIXTURE = join(__dirname, '__fixtures__', 'citizen-form-render.json');
const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};

const card = (patch: Record<string, unknown>): PropertyDraft => patch as PropertyDraft;
const record = (patch: Partial<CitizenFormValues> = {}): CitizenFormValues => ({ ...emptyCitizen(), ...patch });

interface Scenario {
  locale: 'ar' | 'en';
  mode: 'create' | 'edit';
  values: CitizenFormValues;
  props?: Record<string, unknown>;
}

/** One page per kind of file, a record with every kind of card, and the form's other states. */
const SCENARIOS: Record<string, Scenario> = {
  'household-create-ar': { locale: 'ar', mode: 'create', values: record() },
  'household-create-en': { locale: 'en', mode: 'create', values: record() },
  'non-resident-owner-ar': { locale: 'ar', mode: 'create', values: record({ residence: 'NON_RESIDENT_OWNER' }) },
  'estate-ar': { locale: 'ar', mode: 'create', values: record({ residence: 'ESTATE' }) },
  'institution-ar': { locale: 'ar', mode: 'create', values: record({ residence: 'INSTITUTION' }) },
  'household-with-cards-edit-ar': {
    locale: 'ar',
    mode: 'edit',
    values: record({
      personal: { isLebanese: true, firstName: 'Amal', lastName: 'Haddad', gender: 'FEMALE' },
      contact: { phone: '71123456', whatsappSameAsPhone: true, hasNoPhone: false },
      properties: [
        card({ propertyType: 'HOUSE', occupancyType: 'OWNER', neighborhood: 'Old Town', propertyNumber: '12' }),
        card({
          propertyType: 'BUILDING',
          occupancyType: 'OWNER',
          neighborhood: 'Old Town',
          propertyNumber: '12',
          units: [{ unitType: 'APARTMENT' }, { unitType: 'SHOP' }],
        }),
        card({ propertyType: 'HOUSE', occupancyType: 'TENANT', neighborhood: 'New Town', landlordName: 'Z' }),
      ],
      flags: new Map([
        ['personal.motherName', 'not known'],
        ['properties.0.neighborhood', 'unsure'],
      ]),
    }),
    props: { citizenId: 'citizen-1', token: 'tok', canMerge: true, canOverrideDuplicates: true, canAnswerLandlord: true },
  },
  // A move the officer applied on this form: the line saying so, with «تراجع».
  'non-resident-moved-edit-ar': {
    locale: 'ar',
    mode: 'edit',
    values: record({
      residence: 'NON_RESIDENT_OWNER',
      personal: { firstName: 'Amal', lastName: 'Haddad', residencePlace: 'Beirut' },
      residenceMove: { movedOn: '2026-11-01', reason: 'moved out of town' },
    }),
    props: { citizenId: 'citizen-2' },
  },
  'estate-death-edit-ar': {
    locale: 'ar',
    mode: 'edit',
    values: record({
      residence: 'ESTATE',
      personal: { firstName: 'Amal', middleName: 'K', lastName: 'Haddad' },
      residenceMove: { movedOn: '2026-10-20', reason: 'died' },
    }),
    props: { citizenId: 'citizen-3' },
  },
  // «لا يملك رقم هاتف» on a file that had a number: the note under the phone box.
  'household-no-phone-edit-ar': {
    locale: 'ar',
    mode: 'edit',
    values: record({
      personal: { isLebanese: true, firstName: 'Amal', lastName: 'Haddad' },
      contact: { phone: '71123456', hasNoPhone: true, whatsappSameAsPhone: true },
    }),
    props: { citizenId: 'citizen-4' },
  },
  'household-offline-saving-ar': {
    locale: 'ar',
    mode: 'create',
    values: record(),
    props: { offline: true, submitting: true, error: 'تعذّر الحفظ' },
  },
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
      createElement(
        NextIntlClientProvider,
        {
          locale: scenario.locale,
          messages: messages[scenario.locale],
          children: createElement(CitizenForm, {
            tenant: 't',
            config: {
              slug: 't',
              name: 't',
              nameAr: 't',
              enabledPropertyTypes: ['BUILDING', 'HOUSE', 'LAND', 'TENT'],
              requiredDocuments: [],
              branding: {},
            },
            mode: scenario.mode,
            initial: scenario.values,
            submitting: false,
            error: null,
            onSubmit() {},
            onCancel() {},
            locale: scenario.locale,
            canAnswerLandlord: false,
            ...scenario.props,
          }),
        },
      ),
    ),
  );
}

const fingerprint = (html: string) => ({ length: html.length, sha256: createHash('sha256').update(html).digest('hex') });

const observed: Record<string, { length: number; sha256: string }> = {};

it('renders the flagged Field with its reason and Undo control', () => {
  const path = 'personal.motherName';
  const html = renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages: messages.en,
      children: createElement(FieldFlagProvider, {
        value: {
          locale: 'en',
          flags: new Map([[path, 'The family does not know']]),
          unverified: new Map(),
          set() {},
          clear() {},
        },
        children: createElement(Field, {
          label: 'Mother’s name',
          htmlFor: 'mother-name',
          path,
          children: createElement('input', { id: 'mother-name' }),
        }),
      }),
    }),
  );

  expect(normalise(html).replace(/></g, '>\n<')).toMatchInlineSnapshot(`
    "<div class="space-y-1.5" data-field-path="personal.motherName">
    <div class="flex items-baseline justify-between gap-2">
    <label class="sm:text-sm peer-disabled:cursor-not-allowed peer-disabled:opacity-70 flex items-baseline gap-1.5 text-xs font-medium text-foreground/90" for="mother-name">
    <span>Mother’s name</span>
    <span class="text-xs font-normal text-muted-foreground">(optional)</span>
    </label>
    </div>
    <div class="flex items-center gap-2">
    <div class="flex-1 min-w-0">
    <input id=":id0:" placeholder="Why is this missing? (required)..." class="flex h-10 w-full rounded-md border border-destructive/50 bg-background px-3 py-2 text-base sm:text-xs coarse:min-h-touch text-foreground placeholder:text-destructive/60 outline-none ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive/40 focus-visible:ring-offset-2" value="The family does not know"/>
    </div>
    <button type="button" title="Undo unverified status" class="inline-flex h-10 shrink-0 items-center justify-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors select-none coarse:min-h-touch coarse:min-w-touch border border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20">
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-x size-3.5 shrink-0" aria-hidden="true">
    <path d="M18 6 6 18">
    </path>
    <path d="m6 6 12 12">
    </path>
    </svg>
    <span>Undo</span>
    </button>
    </div>
    </div>"
  `);
});

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T12:00:00Z'));
});

afterAll(() => {
  vi.useRealTimers();
  if (process.env.UPDATE_CITIZEN_FORM_RENDER) {
    const sorted = Object.fromEntries(Object.entries(observed).sort(([a], [b]) => a.localeCompare(b)));
    mkdirSync(join(__dirname, '__fixtures__'), { recursive: true });
    writeFileSync(FIXTURE, JSON.stringify(sorted, null, 2) + '\n');
  }
});

describe('the citizen form’s first paint', () => {
  const expected: Record<string, { length: number; sha256: string }> = process.env.UPDATE_CITIZEN_FORM_RENDER
    ? {}
    : JSON.parse(readFileSync(FIXTURE, 'utf8'));

  it.each(Object.keys(SCENARIOS))('%s is the page it was', (name) => {
    const html = render(SCENARIOS[name]);
    observed[name] = fingerprint(html);

    const dump = process.env.CITIZEN_FORM_DUMP;
    if (dump) {
      mkdirSync(dump, { recursive: true });
      writeFileSync(join(dump, `${name}.html`), html.replace(/></g, '>\n<'));
    }

    if (process.env.UPDATE_CITIZEN_FORM_RENDER) return;
    expect(observed[name], `${name}: set CITIZEN_FORM_DUMP=<dir> to write the page and diff it`).toEqual(expected[name]);
  });

  it('each page is rendered twice the same, so a difference is a change and not noise', () => {
    for (const name of Object.keys(SCENARIOS)) expect(render(SCENARIOS[name])).toBe(render(SCENARIOS[name]));
  });

  it('every kind of file has its own page, and each shows the three steps', () => {
    for (const name of ['household-create-ar', 'non-resident-owner-ar', 'estate-ar', 'institution-ar']) {
      const html = render(SCENARIOS[name]);
      for (const id of ['personal', 'contact', 'properties']) expect(html, `${name} ${id}`).toContain(`id="${id}"`);
    }
    const pages = new Set(['household-create-ar', 'non-resident-owner-ar', 'estate-ar', 'institution-ar'].map((n) => render(SCENARIOS[n])));
    expect(pages.size).toBe(4);
  });

  it('the page with cards shows each of its three', () => {
    const html = render(SCENARIOS['household-with-cards-edit-ar']);
    expect(html).toContain('value="Amal"');
    // each card's own fields, the building's two flats, and the tenant's landlord block
    for (const path of [
      'properties.0.propertyNumber',
      'properties.1.units.0.unitStatus',
      'properties.1.units.1.unitStatus',
      'properties.2.landlordName',
      'properties.2.landlordPhone',
    ]) {
      expect(html, path).toContain(`data-field-path="${path}"`);
    }
    // a flagged field shows the reason the officer gave
    expect(html).toContain('value="not known"');
  });
});
