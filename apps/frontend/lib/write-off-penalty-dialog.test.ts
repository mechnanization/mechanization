// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { writeOffBill, writeOffCharge } from '@/lib/api-client';
import { WriteOffBillDialog } from '@/components/admin/fees/write-off-bill-dialog';
import ar from '../messages/ar.json';
import en from '../messages/en.json';

/*
  BF-44: «شطب الغرامة», the manager writing off one late penalty. The dialog is the bill's write-off dialog with a
  `charge` named and marked `penalty` (BF-79's «شطب» of one line, a penalty being one): it asks the same decision number, date and reason, says it forgives the penalty alone, and sends
  the single-charge write-off, never the bill's.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  writeOffBill: vi.fn(),
  writeOffCharge: vi.fn(),
  logApiError: vi.fn(),
}));
// The date picker is its own control with its own tests: a plain input stands in for it here.
vi.mock('@/components/ui/date-picker', () => ({
  DatePicker: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
    createElement('input', { id, value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }),
}));

let container: HTMLDivElement;
let root: Root;
const onWrittenOff = vi.fn();
const onOpenChange = vi.fn();

const messages = { ar, en };
function mount(locale: 'ar' | 'en', penalty: { chargeId: string; remaining: number } | null) {
  act(() => {
    root.render(
      createElement(NextIntlClientProvider, {
        locale,
        timeZone: 'Asia/Beirut',
        messages: messages[locale],
        children: createElement(WriteOffBillDialog, {
          open: true,
          onOpenChange,
          tenant: 't',
          token: 'tok',
          locale,
          bill: { id: 'bill-1', remaining: 106_000, paidAmount: 0, currency: 'LBP' },
          requestNumber: null,
          charge: penalty ? { chargeId: penalty.chargeId, owed: penalty.remaining, place: null, penalty: true } : null,
          onWrittenOff,
        }),
      }),
    );
  });
}

/** Types into a React-controlled field the way a person does. */
function type(selector: string, value: string) {
  const field = document.body.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  act(() => {
    setter.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

const button = (label: string) => [...document.body.querySelectorAll('button')].find((b) => b.textContent?.includes(label));

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  vi.mocked(writeOffBill).mockReset();
  vi.mocked(writeOffCharge).mockReset().mockResolvedValue({ settledRequest: null } as never);
  onWrittenOff.mockReset();
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
});

describe('«شطب الغرامة» (BF-44)', () => {
  it('says it forgives the penalty alone, in both languages, with the amount of the penalty', () => {
    mount('en', { chargeId: 'pen-1', remaining: 6_000 });
    expect(document.body.textContent).toContain('Write off the late penalty?');
    expect(document.body.textContent).toContain('what is left of the late penalty');
    expect(document.body.textContent).toContain('6,000');
    expect(document.body.textContent).not.toContain('106,000');
    act(() => root.unmount());
    root = createRoot(container);
    mount('ar', { chargeId: 'pen-1', remaining: 6_000 });
    expect(document.body.textContent).toContain('شطب غرامة التأخير؟');
    expect(document.body.textContent).toContain('ما تبقّى من غرامة التأخير');
  });

  it('stays shut until the reason, the decision and its date are given, then writes off that charge only', async () => {
    mount('en', { chargeId: 'pen-1', remaining: 6_000 });
    const confirm = () => button('Write off the penalty') as HTMLButtonElement;
    expect(confirm().disabled).toBe(true);
    type('#write-off-reason', 'Amnesty on penalties before 2027 by council decision');
    type('#write-off-decision-ref', '45/2026');
    expect(confirm().disabled).toBe(true);
    type('#write-off-decision-date', '2026-11-30');
    expect(confirm().disabled).toBe(false);

    await act(async () => {
      confirm().click();
    });
    expect(writeOffCharge).toHaveBeenCalledTimes(1);
    expect(writeOffCharge).toHaveBeenCalledWith('t', 'tok', 'pen-1', {
      reason: 'Amnesty on penalties before 2027 by council decision',
      decisionRef: '45/2026',
      decisionDate: '2026-11-30',
    });
    expect(writeOffBill).not.toHaveBeenCalled();
    expect(onWrittenOff).toHaveBeenCalledTimes(1);
  });

  it('is still the bill’s own write-off when no penalty is named', async () => {
    vi.mocked(writeOffBill).mockResolvedValue({ settledRequest: null } as never);
    mount('en', null);
    expect(document.body.textContent).toContain('Write off what is left on this bill?');
    type('#write-off-reason', 'Amnesty on fees before 2020 by council decision');
    type('#write-off-decision-ref', '45/2026');
    type('#write-off-decision-date', '2026-11-30');
    await act(async () => {
      (button('Write off what is left') as HTMLButtonElement).click();
    });
    expect(writeOffBill).toHaveBeenCalledWith('t', 'tok', 'bill-1', expect.objectContaining({ decisionRef: '45/2026' }));
    expect(writeOffCharge).not.toHaveBeenCalled();
  });
});
