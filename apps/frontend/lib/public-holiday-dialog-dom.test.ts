// @vitest-environment jsdom
import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { PublicHolidayView } from '@mechanization/shared-schemas';
import { ApiRequestError } from '@/lib/api-client';
import { PublicHolidayDialog } from '@/components/admin/public-holidays/public-holiday-dialog';
import en from '../messages/en.json';

/*
  «العطل الرسمية»'s dialog (0132, BF-80): what it sends. A new day leaves an empty English name out; an edit
  sends null for a cleared one; nothing is sent without a day and a name; a refusal (a day already listed) stays
  on screen. The date picker is stood in by a plain input with its id (its calendar does not open in jsdom).
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@sentry/nextjs', () => ({ captureException: () => {} }));
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const api = vi.hoisted(() => ({ createPublicHoliday: vi.fn(), updatePublicHoliday: vi.fn() }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  createPublicHoliday: api.createPublicHoliday,
  updatePublicHoliday: api.updatePublicHoliday,
}));
vi.mock('@/components/ui/date-picker', async () => {
  const { createElement: h } = await import('react');
  return {
    DatePicker: ({ id, value, onChange }: { id?: string; value: string; onChange: (value: string) => void }) =>
      h('input', { id, value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }),
  };
});

const TENANT = 't1';
const HOLIDAY: PublicHolidayView = {
  id: '22222222-2222-4222-8222-222222222222',
  day: '2027-11-22',
  nameAr: 'عيد الاستقلال',
  nameEn: 'Independence Day',
};

let container: HTMLDivElement;
let root: Root;
let closed: number;

const element = (editing: PublicHolidayView | null): ReactElement =>
  createElement(NextIntlClientProvider, {
    locale: 'en',
    messages: en as never,
    children: createElement(QueryClientProvider, {
      client: new QueryClient(),
      children: createElement(PublicHolidayDialog, {
        tenant: TENANT,
        token: 'tok',
        locale: 'en',
        editing,
        onClose: () => {
          closed += 1;
        },
      }),
    }),
  });

async function mount(editing: PublicHolidayView | null): Promise<void> {
  await act(async () => root.render(element(editing)));
}
/** The dialog renders in a portal, outside the container. */
const node = <T extends Element>(selector: string) => document.body.querySelector<T>(selector);
async function type(id: string, value: string): Promise<void> {
  const input = node<HTMLInputElement>(`#${id}`);
  if (!input) throw new Error(`no #${id}`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function submit(): Promise<void> {
  await act(async () => node<HTMLButtonElement>('button[type="submit"]')!.click());
}

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  closed = 0;
  api.createPublicHoliday.mockReset().mockResolvedValue(HOLIDAY);
  api.updatePublicHoliday.mockReset().mockResolvedValue(HOLIDAY);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('adding a public holiday', () => {
  it('sends the day and the name, an empty English name left out, and closes', async () => {
    await mount(null);
    await type('public-holiday-day', '2027-03-25');
    await type('public-holiday-name', 'عيد البشارة');
    await submit();
    expect(api.createPublicHoliday).toHaveBeenCalledTimes(1);
    const wire = JSON.parse(JSON.stringify(api.createPublicHoliday.mock.calls[0]?.[2])) as Record<string, unknown>;
    expect(wire).toEqual({ day: '2027-03-25', nameAr: 'عيد البشارة' });
    expect(closed).toBe(1);
  });

  it('asks for the day and the name before anything is sent', async () => {
    await mount(null);
    await submit();
    expect(api.createPublicHoliday).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(en.publicHolidays.dayRequired);
    expect(document.body.textContent).toContain(en.publicHolidays.nameRequired);
  });

  it('shows the server’s refusal and stays open', async () => {
    api.createPublicHoliday.mockRejectedValue(
      new ApiRequestError(409, { code: 'PUBLIC_HOLIDAY_DAY_TAKEN', message: '2027-03-25 is already on the holiday list' }),
    );
    await mount(null);
    await type('public-holiday-day', '2027-03-25');
    await type('public-holiday-name', 'عيد البشارة');
    await submit();
    expect(node('[role="alert"]')?.textContent).toContain('already on the holiday list');
    expect(closed).toBe(0);
  });
});

describe('correcting a public holiday', () => {
  it('sends null for a cleared English name, with its id', async () => {
    await mount(HOLIDAY);
    await type('public-holiday-name-en', '');
    await submit();
    expect(api.updatePublicHoliday.mock.calls[0]?.[2]).toBe(HOLIDAY.id);
    expect(api.updatePublicHoliday.mock.calls[0]?.[3]).toEqual({ day: '2027-11-22', nameAr: 'عيد الاستقلال', nameEn: null });
    expect(closed).toBe(1);
  });
});
