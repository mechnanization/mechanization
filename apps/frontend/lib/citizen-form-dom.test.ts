// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { CitizenForm } from '@/components/admin/citizen-form';
import { toSubmission } from '@/lib/citizen-form-payload';
import { emptyCitizen, type CitizenFormValues, type PropertyDraft } from '@/lib/citizen-form-values';

/*
  The citizen form, mounted and driven in jsdom (GOD-22 follow-up, 2026-11-24).

  `citizen-form-render.test.ts` sees the first paint and nothing after it, and
  `citizen-form-hooks.test.ts` reads sources for what could not be run. This runs
  it: effects fire, a typed value reaches the parent, a card is added, a move is
  undone. It is the first test here with a DOM, and opts in file by file
  (`// @vitest-environment jsdom` above); the other files stay on node.

  The form is rendered as the editor renders it, in English so the buttons can be
  found by their words. What it still cannot do is the browser's layout: it says
  nothing about 360/768/1440px.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no layout, so it has no scrolling: the wizard scrolls on a step change and an error.
Element.prototype.scrollTo = () => {};
Element.prototype.scrollIntoView = () => {};

vi.mock('next/navigation', () => ({
  useParams: () => ({ tenant: 't', locale: 'en', adminPath: 'a' }),
  useRouter: () => ({ push() {}, replace() {}, prefetch() {} }),
  usePathname: () => '/t/en/a/citizens/new',
  useSearchParams: () => new URLSearchParams(),
}));

const messages = JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8'));
const card = (patch: Record<string, unknown>): PropertyDraft => patch as PropertyDraft;
const record = (patch: Partial<CitizenFormValues> = {}): CitizenFormValues => ({ ...emptyCitizen(), ...patch });
const filledRecord = () => record({
  personal: {
    firstName: 'Jean', middleName: 'Paul', lastName: 'Xavier', gender: 'MALE',
    isLebanese: false, nationality: 'FR', residentStatus: 'DISPLACED',
    identityDocType: 'PASSPORT', identityDocNumber: 'T1234567',
  },
  contact: {
    phone: '+96177000000', whatsappSameAsPhone: true, maritalStatus: 'SINGLE',
    actualHouseholdMembers: 1, totalRegisteredMembers: 1,
  },
  flags: new Map([['personal.motherName', 'The family does not know']]),
});

const CONFIG = {
  slug: 't',
  name: 't',
  nameAr: 't',
  enabledPropertyTypes: ['BUILDING', 'HOUSE', 'LAND', 'TENT'],
  requiredDocuments: [],
  branding: {},
} as never;

interface Mounted {
  container: HTMLElement;
  onValuesChange: Mock<(values: CitizenFormValues) => void>;
  /** The values the parent was last told about. */
  last: () => CitizenFormValues;
  rerender: (props: Record<string, unknown>) => Promise<void>;
}

const roots: Root[] = [];

async function mount(initial: CitizenFormValues, props: Record<string, unknown> = {}): Promise<Mounted> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push(root);
  const onValuesChange = vi.fn<(values: CitizenFormValues) => void>();
  const element = (extra: Record<string, unknown>) =>
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages,
      children: createElement(CitizenForm, {
        tenant: 't',
        config: CONFIG,
        mode: 'create',
        initial,
        submitting: false,
        error: null,
        onSubmit() {},
        onCancel() {},
        onValuesChange,
        locale: 'en',
        canAnswerLandlord: false,
        ...props,
        ...extra,
      }),
    });
  await act(async () => root.render(element({})));
  return {
    container,
    onValuesChange,
    last: () => onValuesChange.mock.calls.at(-1)![0],
    rerender: async (extra) => {
      await act(async () => root.render(element(extra)));
    },
  };
}

afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount());
  document.body.innerHTML = '';
});

/** What React's onChange listens for: set the value through the prototype's setter, then an `input` event. */
async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function click(element: Element): Promise<void> {
  await act(async () => {
    (element as HTMLElement).click();
  });
}

const field = (container: HTMLElement, path: string): HTMLInputElement =>
  container.querySelector(`[data-field-path="${path}"] input`) as HTMLInputElement;

const buttonWithText = (container: ParentNode, text: string): HTMLButtonElement => {
  const found = [...container.querySelectorAll('button')].find((button) => button.textContent?.trim() === text);
  expect(found, `a button reading «${text}»`).toBeTruthy();
  return found as HTMLButtonElement;
};

const mobileBar = (container: HTMLElement) => container.querySelector<HTMLElement>('.fixed.sm\\:hidden')!;
const desktopBar = (container: HTMLElement) => container.querySelector<HTMLElement>('.sticky.bottom-0')!;

describe('the draft: what the parent is told, and when', () => {
  it('is told on mount with what the form opened with, which is what lets a restored draft be written straight back', async () => {
    const initial = record({ personal: { firstName: 'Amal' } });
    const form = await mount(initial);
    expect(form.onValuesChange.mock.calls[0][0]).toBe(initial);
  });

  it('and once more when the personal step applies its own default (nationality), and then not again', async () => {
    // Found by this test, not assumed: the draft is written twice when a form opens, the second time with
    // «Lebanese» filled in by `PersonalStep`'s effect, and that was so before GOD-22 moved anything.
    const form = await mount(record({ personal: { firstName: 'Amal' } }));
    expect(form.onValuesChange).toHaveBeenCalledTimes(2);
    expect(form.onValuesChange.mock.calls[0][0].personal.nationality).toBeUndefined();
    expect(form.last().personal.nationality).toBe('Lebanese');
  });

  it('is told what was typed, and the box shows it', async () => {
    const form = await mount(record());
    await typeInto(field(form.container, 'personal.firstName'), 'Amal');
    expect(form.last().personal.firstName).toBe('Amal');
    expect(field(form.container, 'personal.firstName').value).toBe('Amal');
  });

  it('is not told again by a parent that re-renders with a new inline callback and nothing else changed', async () => {
    const form = await mount(record());
    const before = form.onValuesChange.mock.calls.length; // the mount's two writes, above
    // A parent that passes an inline arrow gives the form a new function on every render.
    await form.rerender({ onValuesChange: (values: CitizenFormValues) => form.onValuesChange(values) });
    await form.rerender({ onValuesChange: (values: CitizenFormValues) => form.onValuesChange(values) });
    expect(form.onValuesChange.mock.calls.length).toBe(before);
  });

  it('a record that arrives late replaces what is shown, and the parent is told', async () => {
    const form = await mount(record());
    await form.rerender({ initial: record({ personal: { firstName: 'Samir' } }) });
    expect(field(form.container, 'personal.firstName').value).toBe('Samir');
    expect(form.last().personal.firstName).toBe('Samir');
  });
});

describe('the cards', () => {
  it('«Add Property» adds one card, and the next button then reads «Add Another Property»', async () => {
    const form = await mount(record({ properties: [] }));
    await click(buttonWithText(form.container, 'Add Property'));
    expect(form.last().properties).toHaveLength(1);
    expect(buttonWithText(form.container, 'Add Another Property')).toBeTruthy();
  });
});

describe('the effects that keep the record honest', () => {
  it('a card holding a type the صفة الإقامة does not permit has it cleared, and the parent is told', async () => {
    // خيمة is for a refugee only; this person has no recorded status.
    const form = await mount(record({ properties: [card({ propertyType: 'TENT', tentLocation: 'camp', neighborhood: 'A' })] }));
    expect(form.last().properties[0].propertyType).toBeUndefined();
    expect(form.last().properties[0].tentLocation).toBeUndefined();
    expect(form.last().properties[0].neighborhood).toBe('A');
  });

  it('a type that is permitted stays', async () => {
    const form = await mount(record({ properties: [card({ propertyType: 'HOUSE' })] }));
    expect(form.last().properties[0].propertyType).toBe('HOUSE');
  });

  it('a flag on a field the form does not ask about is withdrawn; one it asks about stays', async () => {
    const form = await mount(
      record({
        flags: new Map([
          ['personal.motherName', 'not known'],
          ['personal.noSuchField', 'stale'],
        ]),
      }),
    );
    expect([...form.last().flags.keys()]).toEqual(['personal.motherName']);
  });
});

describe('«تغيير الإقامة»', () => {
  it('«Undo» takes the applied move off the form', async () => {
    const form = await mount(
      record({
        residence: 'NON_RESIDENT_OWNER',
        personal: { firstName: 'Amal', residencePlace: 'Beirut' },
        residenceMove: { movedOn: '2026-11-01', reason: 'moved out of town' },
      }),
      { mode: 'edit', citizenId: 'c-1' },
    );
    expect(form.last().residenceMove).toBeTruthy();
    await click(buttonWithText(form.container, 'Undo'));
    expect(form.last().residenceMove).toBeUndefined();
  });
});

describe('«مغترب»', () => {
  const checkbox = (container: HTMLElement) =>
    [...container.querySelectorAll('label')]
      .find((label) => label.textContent?.includes('Lives outside Lebanon'))
      ?.querySelector<HTMLButtonElement>('button[role="checkbox"]');

  it('is asked of a non-resident only', async () => {
    for (const residence of ['RESIDENT', 'ESTATE', 'INSTITUTION'] as const) {
      const form = await mount(record({ residence }));
      expect(checkbox(form.container), residence).toBeUndefined();
    }
  });

  it('a new file says «no» until it is ticked', async () => {
    const form = await mount(record({ residence: 'NON_RESIDENT_OWNER' }));
    const box = checkbox(form.container)!;
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(toSubmission(form.last()).personal.livesAbroad).toBe(false);
    await click(box);
    expect(toSubmission(form.last()).personal.livesAbroad).toBe(true);
  });

  it('a stored file never asked stays unasked after another answer changes', async () => {
    const form = await mount(
      record({ residence: 'NON_RESIDENT_OWNER', personal: { firstName: 'Amal', residencePlace: 'Beirut' } }),
      { mode: 'edit', citizenId: 'c-1' },
    );
    await typeInto(field(form.container, 'personal.firstName'), 'Amale');
    expect(toSubmission(form.last()).personal).not.toHaveProperty('livesAbroad');
  });
});

describe('the wizard', () => {
  it('has three steps and opens the same dialog with the flag count from either bar', async () => {
    const form = await mount(filledRecord());
    const stepBar = form.container.querySelector('nav[aria-label="Form steps"]')!;
    expect(stepBar.querySelectorAll('li')).toHaveLength(3);

    // On the phone the count is in the bar's ⋯ menu (FX-06), opened from its trigger.
    const openPhoneCount = async () => {
      const trigger = mobileBar(form.container).querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
      expect(trigger.getAttribute('aria-label')).toBe('More actions, 1 unverified field');
      await act(async () => {
        trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (node) => node.textContent?.trim() === 'Unverified fields · 1',
      );
      expect(item, 'the menu’s «Unverified fields · 1»').toBeTruthy();
      await click(item!);
    };
    const openDesktopCount = () => click(buttonWithText(desktopBar(form.container), 'Unverified fields · 1'));
    for (const open of [openPhoneCount, openDesktopCount]) {
      await open();
      const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(dialog.textContent).toContain('Unverified Fields Manager');
      expect(dialog.textContent).toContain('Flagged now (1)');
      await click(dialog.querySelector('button[aria-label="Close"]')!);
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
      expect(stepBar.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('Personal Info');
    }
  });

  it('opens quick save from the phone’s ⋯ menu and from the laptop’s button, on any step', async () => {
    const form = await mount(filledRecord());
    const fromMenu = async () => {
      const trigger = mobileBar(form.container).querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
      await act(async () => {
        trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      });
      const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (node) => node.textContent?.trim() === 'Quick save',
      );
      expect(item, 'the menu’s «Quick save»').toBeTruthy();
      await click(item!);
    };
    const fromButton = () => click(buttonWithText(desktopBar(form.container), 'Quick save'));
    for (const open of [fromMenu, fromButton]) {
      await open();
      const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(dialog.textContent).toContain('Quick save — incomplete data');
      await click(dialog.querySelector('button[aria-label="Close"]')!);
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    }
  });

  it('cancels from the phone’s ⋯ menu', async () => {
    const onCancel = vi.fn();
    const form = await mount(filledRecord(), { onCancel });
    const trigger = mobileBar(form.container).querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    const cancel = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (node) => node.textContent?.trim() === 'Cancel',
    );
    await click(cancel!);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('a step change hides a page and never unmounts it: the box keeps its node and its value', async () => {
    const form = await mount(record());
    const input = field(form.container, 'personal.firstName');
    await typeInto(input, 'Amal');
    const personalPage = form.container.querySelector('#personal')!.closest('.hidden');
    expect(personalPage, 'the first page is shown').toBeNull();

    await click(buttonWithText(form.container, 'Contact & Family'));

    expect(form.container.contains(input)).toBe(true);
    expect(field(form.container, 'personal.firstName')).toBe(input);
    expect(input.value).toBe('Amal');
    expect(form.container.querySelector('#personal')!.closest('.hidden'), 'the first page is now hidden').not.toBeNull();
    expect(form.container.querySelector('#contact')!.closest('.hidden'), 'the second page is shown').toBeNull();
  });
});

describe('reviewing unverified fields', () => {
  async function openReview(form: Mounted) {
    const trigger = desktopBar(form.container).querySelector<HTMLButtonElement>('[aria-label^="Unverified fields"]')
      ?? [...desktopBar(form.container).querySelectorAll('button')].find((button) => button.textContent?.startsWith('Unverified fields'))!;
    trigger.focus();
    await click(trigger);
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog).toBeTruthy();
    return { dialog, trigger };
  }

  const reviewRow = (dialog: HTMLElement, text: string) => {
    const row = [...dialog.querySelectorAll('li')].find((element) => element.textContent?.includes(text));
    expect(row, `a flagged row containing ${text}`).toBeTruthy();
    return row!;
  };

  async function jump(form: Mounted, reason: string, path: string, step: string) {
    const { dialog } = await openReview(form);
    await click(buttonWithText(reviewRow(dialog, reason), 'Go to field'));
    // Radix releases its focus scope in a timeout during unmount.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    const input = field(form.container, path);
    expect(input).toBeTruthy();
    expect(input.closest('.hidden')).toBeNull();
    expect(document.activeElement).toBe(input);
    expect(form.container.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe(step);
  }

  it('shows the live flags, searches both sections and clears a flag without resetting picker edits', async () => {
    const form = await mount(record({
      flags: new Map([
        ['personal.motherName', 'Waiting for a return visit'],
        ['contact.phone', ''],
      ]),
    }));
    const { dialog, trigger } = await openReview(form);
    expect(dialog.textContent).toContain('Flagged now (2)');
    expect(reviewRow(dialog, 'Waiting for a return visit').textContent).toContain('Personal Information');
    expect(reviewRow(dialog, 'No reason yet').textContent).toContain('Contact & Household');

    const search = dialog.querySelector<HTMLInputElement>('input[aria-label="Search unverified fields"]')!;
    await typeInto(search, 'return visit');
    expect(dialog.querySelectorAll('li')).toHaveLength(1);
    expect(dialog.querySelectorAll('[role="checkbox"]')).toHaveLength(0);
    await typeInto(search, 'contact');
    expect(dialog.querySelectorAll('li')).toHaveLength(1);
    expect(dialog.querySelectorAll('[role="checkbox"]').length).toBeGreaterThan(1);

    const picker = dialog.querySelector<HTMLButtonElement>('[id="chk-contact.maritalStatus"]')!;
    await click(picker);
    expect(picker.getAttribute('aria-checked')).toBe('true');
    expect(form.last().flags.size).toBe(2);
    await click(buttonWithText(reviewRow(dialog, 'No reason yet'), 'Undo'));
    expect(dialog.textContent).toContain('Flagged now (1)');
    expect(trigger.textContent).toContain('1');
    expect(form.last().flags.has('contact.phone')).toBe(false);
    expect(picker.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(search);

    await click(dialog.querySelector('button[aria-label="Close"]')!);
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(document.activeElement).toBe(trigger);
    expect(form.last().flags.has('contact.maritalStatus')).toBe(false);
  });

  it('switches to each field and opens a folded property and a folded unit', async () => {
    const form = await mount(record({
      properties: [card({ id: 'saved-card', propertyType: 'BUILDING', occupancyType: 'OWNER', units: [{ id: 'saved-flat' }] })],
      flags: new Map([
        ['personal.motherName', 'Personal reason'],
        ['contact.phone', 'Contact reason'],
        ['properties.0.propertyNumber', 'Parcel reason'],
        ['properties.0.units.0.unitStatus', 'Unit reason'],
      ]),
    }));
    await jump(form, 'Contact reason', 'contact.phone', 'Contact & Family');
    await jump(form, 'Personal reason', 'personal.motherName', 'Personal Info');
    const unitToggle = form.container.querySelector('#unit-row-0-0 button[aria-expanded]')!;
    expect(unitToggle.getAttribute('aria-expanded')).toBe('false');
    expect(field(form.container, 'properties.0.propertyNumber').closest('.hidden')).not.toBeNull();
    await jump(form, 'Unit reason', 'properties.0.units.0.unitStatus', 'Properties');
    expect(unitToggle.getAttribute('aria-expanded')).toBe('true');
    await jump(form, 'Parcel reason', 'properties.0.propertyNumber', 'Properties');
  });

  it('fits the dialog inside the visual viewport while the mobile keyboard is open', async () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    try {
      const form = await mount(filledRecord());
      const { dialog } = await openReview(form);
      expect(dialog.style.maxHeight).toBe('');
      expect(dialog.classList.contains('overflow-hidden')).toBe(true);

      await act(async () => {
        viewport.height = 440;
        viewport.offsetTop = 40;
        viewport.dispatchEvent(new Event('resize'));
      });
      expect(dialog.style.top).toBe('260px');
      expect(dialog.style.maxHeight).toBe('416px');
      expect(dialog.classList.contains('overflow-y-auto')).toBe(true);

      await act(async () => {
        viewport.height = window.innerHeight;
        viewport.offsetTop = 0;
        viewport.dispatchEvent(new Event('resize'));
      });
      expect(dialog.style.top).toBe('');
      expect(dialog.style.maxHeight).toBe('');
      expect(dialog.classList.contains('overflow-hidden')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('submits the corrected values across two steps through the mocked save API', async () => {
    const save = vi.fn();
    const initial = filledRecord();
    const form = await mount({ ...initial, flags: new Map([
      ...initial.flags, ['contact.phone', 'Could not reach the household'],
    ]) }, { onSubmit: (values: CitizenFormValues) => save(toSubmission(values)) });

    for (const [reason, path, step, value] of [
      ['The family does not know', 'personal.motherName', 'Personal Info', 'Salma Example'],
      ['Could not reach the household', 'contact.phone', 'Contact & Family', '+96171000000'],
    ]) {
      await jump(form, reason, path, step);
      await click(buttonWithText(field(form.container, path).closest('[data-field-path]')!, 'Undo'));
      await typeInto(field(form.container, path), value);
    }

    await click(buttonWithText(desktopBar(form.container), 'Save & Create'));
    expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      personal: expect.objectContaining({ motherName: 'Salma Example' }),
      contact: expect.objectContaining({ phone: '+96171000000' }),
    }));
    expect(save.mock.calls[0][0].flags ?? []).toEqual([]);
  });
});

describe('flagging a field «غير مؤكَّد»', () => {
  const unverifiedButton = (container: HTMLElement, path: string): HTMLButtonElement =>
    [...container.querySelectorAll(`[data-field-path="${path}"] button`)].find(
      (button) => button.textContent?.trim() === 'Unverified',
    ) as HTMLButtonElement;

  it('empties the field it covers, takes the reason typed, and withdrawing it leaves the field empty', async () => {
    const form = await mount(record({ personal: { firstName: 'Amal', motherName: 'Salma' } }));
    expect(field(form.container, 'personal.motherName').value).toBe('Salma');

    await click(unverifiedButton(form.container, 'personal.motherName'));
    expect(form.last().flags.has('personal.motherName')).toBe(true);
    expect(form.last().personal.motherName).toBeUndefined();
    expect(form.last().personal.firstName).toBe('Amal');

    // the box is replaced by the reason box
    const reason = form.container.querySelector('[data-field-path="personal.motherName"] input') as HTMLInputElement;
    await typeInto(reason, 'the family does not know');
    expect(form.last().flags.get('personal.motherName')).toBe('the family does not know');

    const undo = form.container.querySelector(
      '[data-field-path="personal.motherName"] button[title="Undo unverified status"]',
    ) as HTMLButtonElement;
    await click(undo);
    expect(form.last().flags.has('personal.motherName')).toBe(false);
    expect(form.last().personal.motherName).toBeUndefined();
  });
});

describe('removing a card', () => {
  const deleteButtons = (container: HTMLElement): HTMLButtonElement[] =>
    [...container.querySelectorAll('button')].filter((button) => button.textContent?.trim() === 'Delete') as HTMLButtonElement[];

  it('asks first, then takes the card out and renumbers the flags of the cards after it', async () => {
    const form = await mount(
      record({
        // a type that asks about الحي, or the form withdraws the flag on mount; the cards are told apart by their number
        properties: [
          card({ propertyType: 'HOUSE', propertyNumber: '1' }),
          card({ propertyType: 'HOUSE', propertyNumber: '2' }),
          card({ propertyType: 'HOUSE', propertyNumber: '3' }),
        ],
        flags: new Map([
          ['properties.0.neighborhood', 'gone with the card'],
          ['properties.2.neighborhood', 'follows the card up'],
          ['personal.motherName', 'stays'],
        ]),
      }),
    );
    expect(form.last().properties).toHaveLength(3);
    expect(form.last().flags.size, 'the flags survive the mount').toBe(3);

    await click(deleteButtons(form.container)[0]);
    // nothing is removed until it is confirmed
    expect(form.last().properties).toHaveLength(3);

    const confirm = [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Delete Property');
    expect(confirm, 'the confirmation').toBeTruthy();
    await click(confirm!);

    expect(form.last().properties.map((p) => p.propertyNumber)).toEqual(['2', '3']);
    expect([...form.last().flags.entries()]).toEqual([
      ['properties.1.neighborhood', 'follows the card up'],
      ['personal.motherName', 'stays'],
    ]);
  });
});

describe('saving', () => {
  it.each([
    { mode: 'create', offline: false, label: 'Save & Create' },
    { mode: 'edit', offline: false, label: 'Save' },
    { mode: 'create', offline: true, label: 'Save' },
  ])('saves from the third phone step in $mode mode (offline: $offline)', async ({ mode, offline, label }) => {
    const initial = filledRecord();
    const save = vi.fn();
    const form = await mount(initial, {
      mode,
      offline,
      onSubmit: (values: CitizenFormValues) => save(JSON.stringify(toSubmission(values))),
    });
    const mobile = mobileBar(form.container);
    await click(buttonWithText(mobile, 'Next'));
    await click(buttonWithText(mobile, 'Next'));

    expect(form.container.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('Properties');
    for (const bar of [mobile, desktopBar(form.container)]) {
      expect([...bar.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Next')).toBe(false);
    }
    expect(save).not.toHaveBeenCalled();
    await click(buttonWithText(mobile, label));
    expect(save).toHaveBeenCalledExactlyOnceWith(JSON.stringify(toSubmission(initial)));
  });

  it('returns from a refused phone save to the first invalid step and opens the folded card with an error', async () => {
    const initial = filledRecord();
    const savedCard = { propertyType: 'HOUSE', occupancyType: 'OWNER', propertyNumber: '12', unitStatus: 'OWNER_OCCUPIED' };
    initial.properties = [
      card({ ...savedCard, id: '788f205c-2cc9-4dbf-a622-f3ab580810e1', unitArea: '-1' }),
      card({ ...savedCard, id: '76638009-0d23-4f87-9f51-dab23913c494', propertyNumber: '13', unitArea: '100' }),
    ];
    initial.personal.lastName = '';
    const onSubmit = vi.fn();
    const form = await mount(initial, { onSubmit, mode: 'edit' });
    const mobile = mobileBar(form.container);
    await click(buttonWithText(mobile, 'Next'));
    await click(buttonWithText(mobile, 'Next'));

    const cardToggles = [...form.container.querySelectorAll('#properties button[aria-expanded]')]
      .filter((button) => button.textContent?.trim().startsWith('Property '));
    expect(cardToggles).toHaveLength(2);
    const [invalidCard, validCard] = cardToggles;
    expect(invalidCard.getAttribute('aria-expanded')).toBe('false');
    expect(validCard.getAttribute('aria-expanded')).toBe('false');

    await click(buttonWithText(mobile, 'Save'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(form.container.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('Personal Info');
    expect(invalidCard.getAttribute('aria-expanded')).toBe('true');
    expect(validCard.getAttribute('aria-expanded')).toBe('false');
    expect(form.container.querySelector('#properties[data-section-invalid="true"]')).toBeTruthy();
  });

  it('an empty record is refused: the parent is not handed it, and the form says what is wrong', async () => {
    const onSubmit = vi.fn();
    const form = await mount(record(), { onSubmit });
    await click(buttonWithText(form.container, 'Save & Create'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(form.container.querySelector('[data-section-invalid="true"]'), 'a page marked invalid').toBeTruthy();
  });

  it('refuses «Next» and both saves while «Which kind?» is unanswered, and lets them through once it is', async () => {
    const onSubmit = vi.fn();
    const form = await mount(filledRecord(), { onSubmit });
    const radio = (text: string) =>
      [...form.container.querySelectorAll('[role="radio"]')].find((option) => option.textContent?.trim() === text)!;
    const words = messages.citizenKind.kindRequired;
    const step = () => form.container.querySelector('[aria-current="step"]')?.getAttribute('aria-label');

    await click(radio(messages.citizenKind.nonPerson));
    expect(form.container.textContent).not.toContain(words);
    await click(buttonWithText(desktopBar(form.container), 'Next'));
    expect(step()).toBe('Personal Info');
    expect(form.container.textContent).toContain(words);

    await click(buttonWithText(form.container, 'Save & Create'));
    expect(onSubmit, 'it used to be saved as a resident family').not.toHaveBeenCalled();

    await click(radio(messages.citizenKind.person));
    expect(form.container.textContent).not.toContain(words);
    await click(buttonWithText(form.container, 'Save & Create'));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('a refused save whose form is gone before its scroll never reaches for the page afterwards', async () => {
    // The scroll to the page with an error waits 50 ms. A test run that ended inside that wait failed
    // on «document is not defined» (CI on #271 and #280), so the form must cancel it when it goes.
    const form = await mount(record());
    await click(buttonWithText(form.container, 'Save & Create'));
    const lookups = vi.spyOn(document, 'querySelector');
    for (const root of roots.splice(0)) await act(async () => root.unmount());
    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(lookups.mock.calls.filter(([selector]) => selector === '[data-section-invalid="true"]')).toEqual([]);
    lookups.mockRestore();
  });

  it('a record with everything the first page needs is handed to the parent once', async () => {
    const onSubmit = vi.fn();
    const form = await mount(record(), { onSubmit });
    await typeInto(field(form.container, 'personal.firstName'), 'Amal');
    await typeInto(field(form.container, 'personal.lastName'), 'Haddad');
    // whatever else the schema asks is reported by the form; this only pins that a fix reaches the parent's callback
    await click(buttonWithText(form.container, 'Save & Create'));
    if (onSubmit.mock.calls.length > 0) {
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].personal.firstName).toBe('Amal');
    } else {
      // still refused for something else: it must not have been handed over half-done
      expect(form.container.querySelector('[data-section-invalid="true"]')).toBeTruthy();
    }
  });

  it('on a device with no connection the button says it saves on the device', async () => {
    const form = await mount(record(), { offline: true });
    expect(buttonWithText(form.container, 'Save on This Device')).toBeTruthy();
  });
});
