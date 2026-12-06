// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import { ADJUSTMENT_REASON_MIN, type BillChargeLine } from '@mechanization/shared-schemas';
import { writeOffBill, writeOffCharge } from '@/lib/api-client';
import { WriteOffBillDialog } from '@/components/admin/fees/write-off-bill-dialog';
import {
  NO_THIRD_PARTY,
  paidByCitizenIdOf,
  thirdPartyMissing,
  thirdPartyName,
  writableCharges,
} from '@/lib/third-party-payer';
import en from '../messages/en.json';

/*
  BF-79: «شطب» of one line of a bill, and «دفعها شخص آخر».

  The rules (`lib/third-party-payer.ts`): which lines take a «شطب» of their own, and which payer a counter payment
  sends. The dialog: with a charge it writes off that charge (`writeOffCharge`), never the bill, and says what is left
  on the line. The date picker is stood in by a plain input (its calendar is its own test).
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/lib/api-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api-client')>()),
  writeOffBill: vi.fn(),
  writeOffCharge: vi.fn(),
}));
vi.mock('@/components/ui/date-picker', async () => {
  const { createElement: h } = await import('react');
  return {
    DatePicker: ({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) =>
      h('input', { id, value, onChange: (event: { target: { value: string } }) => onChange(event.target.value) }),
  };
});

function charge(over: Partial<BillChargeLine>): BillChargeLine {
  return {
    chargeId: 'ch1',
    kind: 'PERIODIC',
    status: 'OPEN',
    periodKey: '2027',
    unitCode: 'B1-0101',
    propertyNumber: '1234',
    units: [],
    part: { numerator: 1, denominator: 1 },
    penaltyOfChargeId: null,
    amount: 100_000,
    paid: 0,
    owed: 100_000,
    ...over,
  };
}

describe('which lines take a «شطب» of their own', () => {
  it('offers every open line still owing, while two or more are', () => {
    const lines = [
      charge({ chargeId: 'a' }),
      charge({ chargeId: 'b', paid: 40_000, owed: 60_000 }),
      charge({ chargeId: 'c', status: 'PAID', paid: 100_000, owed: 0 }),
      charge({ chargeId: 'd', status: 'WRITTEN_OFF', owed: 0 }),
    ];
    expect([...writableCharges(lines)]).toEqual(['a', 'b']);
  });

  it('offers none with one line left owing: that is the bill’s own «شطب»', () => {
    expect(writableCharges([charge({ chargeId: 'a' }), charge({ chargeId: 'b', status: 'PAID', owed: 0 })]).size).toBe(0);
    expect(writableCharges(null).size).toBe(0);
  });
});

describe('the payer a counter payment sends', () => {
  const sami = { id: 'c9', fullName: 'سامي', motherName: null, referenceNumber: null };

  it('sends the other person once ticked and chosen, and names them on the receipt', () => {
    const choice = { on: true, picked: sami };
    expect(paidByCitizenIdOf({ shared: false, sharedPayer: '', thirdParty: choice, billCitizenId: 'c1' })).toBe('c9');
    expect(thirdPartyName(false, choice)).toBe('سامي');
    expect(thirdPartyMissing(false, choice)).toBe(false);
  });

  it('sends nobody when unticked, or ticked with no choice yet (and then the press waits)', () => {
    expect(paidByCitizenIdOf({ shared: false, sharedPayer: '', thirdParty: NO_THIRD_PARTY, billCitizenId: 'c1' })).toBeUndefined();
    const waiting = { on: true, picked: null };
    expect(paidByCitizenIdOf({ shared: false, sharedPayer: '', thirdParty: waiting, billCitizenId: 'c1' })).toBeUndefined();
    expect(thirdPartyMissing(false, waiting)).toBe(true);
    // Unticked with a stale choice: nothing is sent, nothing printed.
    expect(paidByCitizenIdOf({ shared: false, sharedPayer: '', thirdParty: { on: false, picked: sami }, billCitizenId: 'c1' })).toBeUndefined();
    expect(thirdPartyName(false, { on: false, picked: sami })).toBeNull();
  });

  it('never sends the bill’s own citizen as someone else', () => {
    const self = { on: true, picked: { ...sami, id: 'c1' } };
    expect(paidByCitizenIdOf({ shared: false, sharedPayer: '', thirdParty: self, billCitizenId: 'c1' })).toBeUndefined();
  });

  it('on a shared unit bill, sends its chosen debtor and ignores the box', () => {
    const choice = { on: true, picked: sami };
    expect(paidByCitizenIdOf({ shared: true, sharedPayer: 'd2', thirdParty: choice, billCitizenId: null })).toBe('d2');
    expect(paidByCitizenIdOf({ shared: true, sharedPayer: '', thirdParty: choice, billCitizenId: null })).toBeUndefined();
    expect(thirdPartyMissing(true, { on: true, picked: null })).toBe(false);
    expect(thirdPartyName(true, choice)).toBeNull();
  });
});

describe('«شطب البند»: the dialog with a charge', () => {
  let container: HTMLDivElement;
  let root: Root;
  const written = vi.fn();

  beforeEach(() => {
    vi.mocked(writeOffBill).mockReset();
    vi.mocked(writeOffCharge).mockReset();
    vi.mocked(writeOffCharge).mockResolvedValue({ id: 'b1', paymentStatus: 'UNPAID', settledRequest: null } as never);
    written.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  const fill = async (id: string, value: string) => {
    const field = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!;
    await act(async () => {
      setter.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('writes off that charge, never the bill, and says what is left on the line', async () => {
    await act(async () =>
      root.render(
        createElement(NextIntlClientProvider, {
          locale: 'en',
          messages: en as never,
          children: createElement(WriteOffBillDialog, {
            open: true,
            onOpenChange: () => {},
            tenant: 't',
            token: 'tok',
            locale: 'en',
            bill: { id: 'b1', remaining: 160_000, paidAmount: 40_000, currency: 'LBP' },
            charge: { chargeId: 'ch2', owed: 60_000, place: 'Unit B1-0102' },
            requestNumber: 'REQ-1',
            onWrittenOff: written,
          }),
        }),
      ),
    );
    const text = document.body.textContent ?? '';
    expect(text).toContain(en.counterPayment.writeOff.chargeTitle);
    expect(text).toContain('Unit B1-0102');
    expect(text).toContain('60,000');
    // Writing off one line of several leaves the request waiting on the rest: its note is not shown.
    expect(text).not.toContain('REQ-1');

    await fill('write-off-reason', 'ع'.repeat(ADJUSTMENT_REASON_MIN + 2));
    await fill('write-off-decision-ref', '45/2026');
    await fill('write-off-decision-date', '2026-12-01');
    const confirm = [...document.querySelectorAll('button')].find(
      (candidate) => candidate.textContent?.trim() === en.counterPayment.writeOff.chargeConfirm,
    )!;
    await act(async () => confirm.click());

    expect(writeOffBill).not.toHaveBeenCalled();
    expect(writeOffCharge).toHaveBeenCalledWith('t', 'tok', 'ch2', {
      reason: 'ع'.repeat(ADJUSTMENT_REASON_MIN + 2),
      decisionRef: '45/2026',
      decisionDate: '2026-12-01',
    });
    expect(written).toHaveBeenCalledWith(null, expect.objectContaining({ paymentStatus: 'UNPAID' }));
  });
});
