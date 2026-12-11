// @vitest-environment jsdom
import { act, createElement } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import {
  DesktopActionBar,
  MobileActionBar,
  type ActionBarProps,
} from '@/components/admin/citizen-form/action-bars';
import en from '../messages/en.json';
import ar from '../messages/ar.json';

/*
  The citizen form's two action bars (FX-06, D3-682), mounted on their own.

  Phone: at most two buttons and the ⋯ menu — «التالي» (and «السابق» after the first step), the save in its place on
  the last step — with quick save, «خانات غير مؤكَّدة» and «إلغاء» in the menu. Laptop: «السابق», «التالي» and the
  flag count at the start, «إلغاء», «حفظ سريع» and the save at the end. A save closed by a duplicate refusal says why
  in words beside it (CTL-8), tied to the control by `aria-describedby`.

  `lib/citizen-form-dom.test.ts` drives the same bars through the whole form; the layout (heights, the bar's room at
  the bottom of the page) is the browser's and is not seen here.
*/
// Testing Library (D3-686): `render` wraps the mount in `act`. Vitest runs with `globals` off, so unmount by hand.
afterEach(cleanup);

type Callbacks = Pick<ActionBarProps, 'onBack' | 'onNext' | 'onCancel' | 'onOpenUnverified' | 'onQuickSave' | 'onSave'>;

function props(patch: Partial<ActionBarProps> = {}): ActionBarProps & { [K in keyof Callbacks]: ReturnType<typeof vi.fn> } {
  return {
    mode: 'create',
    offline: false,
    submitting: false,
    error: null,
    wizardIndex: 0,
    isLastStep: false,
    flagCount: 0,
    refusedAsDuplicate: false,
    refusedReason: 'This person already has a file',
    onBack: vi.fn(),
    onNext: vi.fn(),
    onCancel: vi.fn(),
    onOpenUnverified: vi.fn(),
    onQuickSave: vi.fn(),
    onSave: vi.fn(),
    ...patch,
  } as never;
}

function mount(bar: 'phone' | 'laptop', given: ActionBarProps, locale: 'en' | 'ar' = 'en'): HTMLElement {
  const element = createElement(bar === 'phone' ? MobileActionBar : DesktopActionBar, given);
  return render(
    createElement(NextIntlClientProvider, { locale, messages: (locale === 'en' ? en : ar) as never, children: element }),
  ).container;
}

const buttons = (root: ParentNode) => [...root.querySelectorAll<HTMLButtonElement>('button')];
/** A button's words, or `[its name]` when it is named by `aria-label` (the ⋯ trigger, whose badge is for the eye). */
const names = (root: ParentNode) =>
  buttons(root).map((button) =>
    button.hasAttribute('aria-label') ? `[${button.getAttribute('aria-label')}]` : button.textContent?.trim(),
  );
const named = (root: ParentNode, text: string) => {
  const found = buttons(root).find((button) => button.textContent?.trim() === text);
  expect(found, `a button reading «${text}»`).toBeTruthy();
  return found!;
};
const trigger = (root: ParentNode) => root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;

/** Radix opens its menu on a pointer press or on Enter; jsdom has no pointer events worth the name. */
async function openMenu(root: ParentNode): Promise<HTMLElement[]> {
  await act(async () => {
    trigger(root).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  return [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')];
}
const itemTexts = (items: HTMLElement[]) => items.map((item) => item.textContent?.trim());

async function press(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click();
  });
}

/** The text of the element `aria-describedby` points at, if it is in the page. */
const description = (element: Element) => {
  const id = element.getAttribute('aria-describedby');
  return id ? document.getElementById(id)?.textContent?.trim() : undefined;
};

describe('the phone’s bar', () => {
  it('shows «Next» and the menu on the first step, with no way back', () => {
    const root = mount('phone', props());
    expect(names(root)).toEqual(['Next', '[More actions]']);
  });

  it('adds «Back» from the second step on', () => {
    const root = mount('phone', props({ wizardIndex: 1 }));
    expect(names(root)).toEqual(['Back', 'Next', '[More actions]']);
  });

  it.each([
    ['a new file', { mode: 'create' as const }, 'Save & Create'],
    ['a correction', { mode: 'edit' as const }, 'Save'],
    ['no connection', { mode: 'create' as const, offline: true }, 'Save'],
  ])('puts the save where «Next» was on the last step (%s)', (_label, patch, save) => {
    const root = mount('phone', props({ wizardIndex: 2, isLastStep: true, ...patch }));
    expect(names(root)).toEqual(['Back', save, '[More actions]']);
  });

  it('never draws more than two buttons beside the menu', () => {
    for (const [wizardIndex, isLastStep] of [[0, false], [1, false], [2, true]] as const) {
      const root = mount('phone', props({ wizardIndex, isLastStep, flagCount: 4 }));
      expect(buttons(root).filter((button) => button !== trigger(root)).length).toBeLessThanOrEqual(2);
      cleanup();
    }
  });

  it('calls each of its own buttons once', async () => {
    const given = props({ wizardIndex: 1 });
    const root = mount('phone', given);
    await press(named(root, 'Back'));
    await press(named(root, 'Next'));
    expect(given.onBack).toHaveBeenCalledTimes(1);
    expect(given.onNext).toHaveBeenCalledTimes(1);
    cleanup();

    const last = props({ wizardIndex: 2, isLastStep: true });
    await press(named(mount('phone', last), 'Save & Create'));
    expect(last.onSave).toHaveBeenCalledTimes(1);
    expect(last.onNext).not.toHaveBeenCalled();
  });

  it('names the menu with the flag count and shows the count on it, to the eye only', () => {
    const none = mount('phone', props());
    expect(trigger(none).getAttribute('aria-label')).toBe('More actions');
    expect(trigger(none).textContent?.trim()).toBe('');
    cleanup();

    const one = mount('phone', props({ flagCount: 1 }));
    expect(trigger(one).getAttribute('aria-label')).toBe('More actions, 1 unverified field');
    cleanup();

    const three = mount('phone', props({ flagCount: 3 }));
    expect(trigger(three).getAttribute('aria-label')).toBe('More actions, 3 unverified fields');
    const badge = trigger(three).querySelector('[aria-hidden="true"]:not(svg)');
    expect(badge?.textContent).toBe('3');
  });

  it('holds quick save, the flag count and cancel, in that order, each called once', async () => {
    for (const [index, callback] of [[0, 'onQuickSave'], [1, 'onOpenUnverified'], [2, 'onCancel']] as const) {
      const given = props({ flagCount: 2 });
      const root = mount('phone', given);
      const items = await openMenu(root);
      expect(itemTexts(items)).toEqual(['Quick save', 'Unverified fields · 2', 'Cancel']);
      await press(items[index]);
      expect(given[callback]).toHaveBeenCalledTimes(1);
      for (const other of ['onQuickSave', 'onOpenUnverified', 'onCancel', 'onSave'] as const) {
        if (other !== callback) expect(given[other]).not.toHaveBeenCalled();
      }
      expect(document.body.querySelectorAll('[role="menuitem"]')).toHaveLength(0); // the menu closed
      cleanup();
    }
  });

  it('closes the save and quick save on a duplicate refusal, and says why beside each', async () => {
    const given = props({ wizardIndex: 2, isLastStep: true, refusedAsDuplicate: true });
    const root = mount('phone', given);
    const save = named(root, 'Save & Create');
    expect(save.disabled).toBe(true);
    expect(description(save)).toBe('This person already has a file');
    expect(root.textContent).toContain('This person already has a file');

    const [quick] = await openMenu(root);
    expect(quick.getAttribute('aria-disabled')).toBe('true');
    expect(description(quick)).toBe('This person already has a file');
    // The reason sits outside the dimmed item, so it is read at full strength.
    expect(quick.contains(document.getElementById(quick.getAttribute('aria-describedby')!))).toBe(false);
    await press(quick);
    expect(given.onQuickSave).not.toHaveBeenCalled();
  });

  it('closes both saves while one is under way, with no refusal to explain', async () => {
    const root = mount('phone', props({ wizardIndex: 2, isLastStep: true, submitting: true }));
    const save = named(root, 'Save & Create');
    expect(save.disabled).toBe(true);
    expect(save.hasAttribute('aria-describedby')).toBe(false);
    const [quick] = await openMenu(root);
    expect(quick.getAttribute('aria-disabled')).toBe('true');
    expect(quick.hasAttribute('aria-describedby')).toBe(false);
  });

  it('reads in Arabic', async () => {
    const root = mount('phone', props({ wizardIndex: 1, flagCount: 2 }), 'ar');
    expect(names(root)).toEqual(['السابق', 'التالي', '[إجراءات أخرى، خانات غير مؤكَّدة: 2]']);
    expect(itemTexts(await openMenu(root))).toEqual(['حفظ سريع', 'خانات غير مؤكَّدة · 2', 'إلغاء']);
    cleanup();

    expect(names(mount('phone', props({ wizardIndex: 2, isLastStep: true }), 'ar'))).toEqual([
      'السابق',
      'حفظ وإنشاء',
      '[إجراءات أخرى]',
    ]);
  });
});

describe('both bars’ arrows', () => {
  // As the rest of the app draws them: drawn for English and turned in Arabic by `rtl:rotate-180`. Until FX-06 this
  // bar had them the other way round, so «Back» pointed forward in both languages (seen in the browser).
  it.each(['phone', 'laptop'] as const)('point «Back» back and «Next» forward (%s)', (bar) => {
    const root = mount(bar, props({ wizardIndex: 1 }));
    const icon = (text: string) => named(root, text).querySelector('svg')!.getAttribute('class') ?? '';
    expect(icon('Back')).toMatch(/\blucide-arrow-left\b.*\brtl:rotate-180\b/);
    expect(icon('Next')).toMatch(/\blucide-arrow-right\b.*\brtl:rotate-180\b/);
  });
});

describe('the laptop’s bar', () => {
  it('puts the wizard’s moves and the flag count first, then cancel, quick save and the save', () => {
    const root = mount('laptop', props({ wizardIndex: 1, flagCount: 1 }));
    expect(names(root)).toEqual(['Back', 'Next', 'Unverified fields · 1', 'Cancel', 'Quick save', 'Save & Create']);
  });

  it('keeps «Back» on the first step, closed, and drops «Next» on the last', () => {
    const first = mount('laptop', props());
    expect(named(first, 'Back').disabled).toBe(true);
    cleanup();

    const last = mount('laptop', props({ wizardIndex: 2, isLastStep: true }));
    expect(names(last)).toEqual(['Back', 'Unverified fields · 0', 'Cancel', 'Quick save', 'Save & Create']);
    expect(named(last, 'Back').disabled).toBe(false);
  });

  it.each([
    ['a new file', {}, 'Save & Create', 'New citizen registration'],
    ['a correction', { mode: 'edit' as const }, 'Save Changes', 'Editing citizen record'],
    [
      'no connection',
      { offline: true },
      'Save on This Device',
      'Offline — this record will be stored on this device and synced automatically',
    ],
  ])('names the save and the status for %s', (_label, patch, save, status) => {
    const root = mount('laptop', props(patch));
    expect(names(root).at(-1)).toBe(save);
    expect(root.textContent).toContain(status);
  });

  it('calls each button once', async () => {
    const given = props({ wizardIndex: 1 });
    const root = mount('laptop', given);
    for (const [text, callback] of [
      ['Back', 'onBack'],
      ['Next', 'onNext'],
      ['Unverified fields · 0', 'onOpenUnverified'],
      ['Cancel', 'onCancel'],
      ['Quick save', 'onQuickSave'],
      ['Save & Create', 'onSave'],
    ] as const) {
      await press(named(root, text));
      expect(given[callback], text).toHaveBeenCalledTimes(1);
    }
  });

  it('closes both saves on a duplicate refusal and says why in their place of the bar', async () => {
    const given = props({ refusedAsDuplicate: true });
    const root = mount('laptop', given);
    for (const text of ['Quick save', 'Save & Create']) {
      const button = named(root, text);
      expect(button.disabled, text).toBe(true);
      expect(description(button), text).toBe('This person already has a file');
    }
    expect(root.textContent).not.toContain('New citizen registration'); // the reason takes the status line’s place
    expect(named(root, 'Cancel').disabled).toBe(false);
    await press(named(root, 'Cancel'));
    expect(given.onCancel).toHaveBeenCalledTimes(1);
  });

  it('shows the server’s failure above its buttons', () => {
    const root = mount('laptop', props({ error: 'The server refused the save' }));
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('The server refused the save');
  });

  it('reads in Arabic', () => {
    expect(names(mount('laptop', props({ wizardIndex: 1, mode: 'edit', flagCount: 3 }), 'ar'))).toEqual([
      'السابق',
      'التالي',
      'خانات غير مؤكَّدة · 3',
      'إلغاء',
      'حفظ سريع',
      'حفظ التعديلات',
    ]);
  });
});
