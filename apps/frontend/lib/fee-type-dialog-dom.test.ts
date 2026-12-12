// @vitest-environment jsdom
import { act, Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { FeeTypeView } from '@mechanization/shared-schemas';
import { ApiRequestError } from '@/lib/api-client';
import { FeeTypeDialog } from '@/components/admin/fee-types/fee-type-dialog';
import en from '../messages/en.json';

/*
  «أنواع الرسوم»'s dialog (0127, BF-28): what it sends. A new type leaves an empty text out and sends the
  defaults the server would assume; an edit sends null for a cleared text; and a type a notice was issued
  for never sends a frequency (S5), the select shown fixed with the reason under it.

  The three selects are stood in for (Radix lists do not open in jsdom); each stand-in is found by the id of
  its trigger, so a test can pick a value and read whether it is disabled.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('@sentry/nextjs', () => ({ captureException: () => {} }));
(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

const api = vi.hoisted(() => ({ createFeeType: vi.fn(), updateFeeType: vi.fn() }));
vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  createFeeType: api.createFeeType,
  updateFeeType: api.updateFeeType,
}));

const selects = vi.hoisted(() => new Map<string, { disabled: boolean; onValueChange: (value: string) => void }>());
vi.mock('@/components/ui/select', async () => {
  const { createElement: h } = await import('react');
  return {
    Select: ({ onValueChange, disabled, children }: { onValueChange: (value: string) => void; disabled?: boolean; children: ReactNode }) => {
      const trigger = Children.toArray(children).find((child) => isValidElement<{ id?: string }>(child) && child.props.id);
      const id = isValidElement<{ id?: string }>(trigger) ? trigger.props.id : undefined;
      if (id) selects.set(id, { disabled: Boolean(disabled), onValueChange });
      return h('div', null, children);
    },
    SelectTrigger: ({ id, children }: { id?: string; children: ReactNode }) => h('span', { id }, children),
    SelectValue: () => null,
    SelectContent: () => null,
    SelectItem: () => null,
  };
});

const TENANT = 't1';
const TYPE: FeeTypeView = {
  id: '11111111-1111-4111-8111-111111111111',
  nameAr: 'رسم النظافة',
  nameEn: 'Cleaning fee',
  legalBasis: 'القانون 60/1988',
  frequency: 'ANNUALLY',
  defaultBearer: 'OCCUPANT',
  defaultBasis: 'PER_UNIT',
  lateFeeApplies: true,
  revenueArticle: '12/3',
  isSystem: false,
  isActive: true,
  sortOrder: 30,
  noticeCount: 0,
};

let container: HTMLDivElement;
let root: Root;
let closed: number;

const element = (editing: FeeTypeView | null): ReactElement =>
  createElement(NextIntlClientProvider, {
    locale: 'en',
    messages: en as never,
    children: createElement(QueryClientProvider, {
      client: new QueryClient(),
      children: createElement(FeeTypeDialog, {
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

async function mount(editing: FeeTypeView | null): Promise<void> {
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
async function pick(id: string, value: string): Promise<void> {
  await act(async () => selects.get(id)!.onValueChange(value));
}
async function submit(): Promise<void> {
  await act(async () => node<HTMLButtonElement>('button[type="submit"]')!.click());
}
const body = (call: ReturnType<typeof vi.fn>) => call.mock.calls[0]?.[2] as Record<string, unknown>;
const updateBody = (call: ReturnType<typeof vi.fn>) => call.mock.calls[0]?.[3] as Record<string, unknown>;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  closed = 0;
  selects.clear();
  api.createFeeType.mockReset().mockResolvedValue(TYPE);
  api.updateFeeType.mockReset().mockResolvedValue(TYPE);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe('adding a fee type', () => {
  it('sends the name with the defaults, an empty text left out, and closes', async () => {
    await mount(null);
    await type('fee-type-name', 'رسم ترخيص');
    await submit();
    expect(api.createFeeType).toHaveBeenCalledTimes(1);
    const sent = body(api.createFeeType);
    expect(sent).toMatchObject({
      nameAr: 'رسم ترخيص',
      frequency: 'ANNUALLY',
      defaultBearer: 'OCCUPANT',
      defaultBasis: null,
      lateFeeApplies: true,
      sortOrder: 100,
    });
    // What goes on the wire: an empty text is left out of the JSON.
    const wire = JSON.parse(JSON.stringify(sent)) as Record<string, unknown>;
    expect(wire).not.toHaveProperty('nameEn');
    expect(wire).not.toHaveProperty('legalBasis');
    expect(closed).toBe(1);
  });

  it('sends what was picked', async () => {
    await mount(null);
    await type('fee-type-name', 'رسم إنشاء الأرصفة');
    await pick('fee-type-frequency', 'ONCE');
    await pick('fee-type-bearer', 'OWNER');
    await pick('fee-type-basis', 'PER_AREA');
    await submit();
    expect(body(api.createFeeType)).toMatchObject({ frequency: 'ONCE', defaultBearer: 'OWNER', defaultBasis: 'PER_AREA' });
  });

  it('asks for a name before anything is sent', async () => {
    await mount(null);
    await submit();
    expect(api.createFeeType).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(en.feeTypes.nameRequired);
  });

  it('shows the server’s refusal and stays open', async () => {
    api.createFeeType.mockRejectedValue(new ApiRequestError(409, { code: 'FEE_TYPE_NAME_TAKEN', message: 'Another fee type is already called “x”' }));
    await mount(null);
    await type('fee-type-name', 'رسم');
    await submit();
    expect(node('[role="alert"]')?.textContent).toContain('Another fee type');
    expect(closed).toBe(0);
  });
});

describe('editing a fee type', () => {
  it('sends null for a text cleared, and the frequency while no notice names the type', async () => {
    await mount(TYPE);
    expect(selects.get('fee-type-frequency')!.disabled).toBe(false);
    await type('fee-type-name-en', '');
    await pick('fee-type-frequency', 'MONTHLY');
    await submit();
    expect(api.updateFeeType.mock.calls[0]?.[2]).toBe(TYPE.id);
    expect(updateBody(api.updateFeeType)).toMatchObject({ nameEn: null, frequency: 'MONTHLY', legalBasis: 'القانون 60/1988' });
  });

  it('fixes the frequency of a type a notice was issued for, and never sends it', async () => {
    await mount({ ...TYPE, noticeCount: 3 });
    expect(selects.get('fee-type-frequency')!.disabled).toBe(true);
    expect(document.body.textContent).toContain('3 notices were issued for this type, so its frequency is fixed.');
    await type('fee-type-order', '5');
    await submit();
    expect(updateBody(api.updateFeeType)).not.toHaveProperty('frequency');
    expect(updateBody(api.updateFeeType)).toMatchObject({ sortOrder: 5 });
  });
});
