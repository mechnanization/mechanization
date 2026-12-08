import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { BillChargeLine, PriorHolderDebt } from '@mechanization/shared-schemas';
import { ApiRequestError } from '@/lib/api/core';
import { clearanceBlockersOf } from '@/lib/clearance-blockers';
import { writableCharges } from '@/lib/charge-write-off';
import { BillChargeLines } from '@/components/bill-charge-lines';
import { PriorHolderDebtList } from '@/components/prior-holder-debts';

/*
  BF-14 part 3: the screens of a bill's charges. A bill's lines (`BillChargeLines`), the debts a previous holder
  left on a flat (`PriorHolderDebtList`) — named on the staff file, never on the portal (O2) — and the bills a
  refused «براءة ذمة» names (`clearanceBlockersOf`).
*/
vi.mock('next/navigation', () => ({ usePathname: () => '/t/ar/x' }));

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};

function text(locale: 'ar' | 'en', element: ReactElement): string {
  const html = renderToStaticMarkup(
    createElement(NextIntlClientProvider, { locale, timeZone: 'Asia/Beirut', messages: messages[locale], children: element }),
  );
  // Tags become spaces; a list separator keeps to the word before it, as it reads on screen.
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ ([,،])/g, '$1').trim();
}

function charge(over: Partial<BillChargeLine>): BillChargeLine {
  return {
    chargeId: 'c1',
    kind: 'PERIODIC',
    status: 'OPEN',
    periodKey: '2027',
    unitCode: 'B1-0101',
    propertyNumber: '1234',
    units: [],
    part: { numerator: 1, denominator: 1 },
    penaltyOfChargeId: null,
    penalty: null,
    amount: 100_000,
    paid: 0,
    owed: 100_000,
    ...over,
  };
}

function debt(over: Partial<PriorHolderDebt>): PriorHolderDebt {
  return {
    chargeId: 'd1',
    kind: 'PERIODIC',
    periodKey: '2026',
    billId: 'bill-1',
    invoiceNumber: 'INV-2601-0007',
    title: 'رسم القيمة التأجيرية',
    unitId: 'u1',
    unitCode: 'B1-0101',
    propertyNumber: '1234',
    owed: 40_000,
    currency: 'LBP',
    liable: null,
    ...over,
  };
}

describe('BillChargeLines', () => {
  it('draws nothing for a bill with no charges, so every row may mount it', () => {
    expect(text('ar', createElement(BillChargeLines, { charges: [] }))).toBe('');
    expect(text('ar', createElement(BillChargeLines, { charges: undefined }))).toBe('');
  });

  it("names a unit charge's place, period and part, and what a part payment left", () => {
    const line = text(
      'ar',
      createElement(BillChargeLines, {
        charges: [charge({ part: { numerator: 1, denominator: 2 }, amount: 50_000, paid: 20_000, owed: 30_000 })],
      }),
    );
    expect(line).toContain('وحدة B1-0101');
    expect(line).toContain('عقار 1234');
    expect(line).toContain('فترة 2027');
    expect(line).toContain('حصة 1/2');
    expect(line).toContain('50,000');
    expect(line).toContain('المتبقي 30,000');
    // The period's own fee carries no chip; only another kind does.
    expect(line).not.toContain('رسم الفترة');
  });

  it('chips a late penalty, says a paid charge as paid, and lists a person-level charge’s units', () => {
    const lines = text(
      'en',
      createElement(BillChargeLines, {
        charges: [
          charge({ chargeId: 'p', kind: 'LATE_PENALTY', amount: 2_000, owed: 2_000, penaltyOfChargeId: 'c1' }),
          charge({ chargeId: 'paid', status: 'PAID', paid: 100_000, owed: 0 }),
          charge({
            chargeId: 'flat',
            unitCode: null,
            propertyNumber: null,
            units: [
              { propertyNumber: '1234', unitCode: 'B1-0101' },
              { propertyNumber: '88', unitCode: null },
            ],
          }),
        ],
      }),
    );
    expect(lines).toContain('Late penalty');
    expect(lines).toContain('Paid');
    expect(lines).toContain('2 units: Unit B1-0101 · Property 1234, Property 88');
  });
});

describe('a late penalty on a bill (BF-44)', () => {
  const growing = charge({
    chargeId: 'p1',
    kind: 'LATE_PENALTY',
    amount: 4_000,
    owed: 4_000,
    penaltyOfChargeId: 'c1',
    penalty: { months: 2, ratePercent: 2, deadline: '2027-03-01', frozen: false },
  });
  const frozen = { ...growing, chargeId: 'p2', penalty: { months: 1, ratePercent: 2, deadline: '2027-03-01', frozen: true } };

  it('says its months, its rate, the last day without one, and that it still grows', () => {
    const en = text('en', createElement(BillChargeLines, { charges: [growing] }));
    expect(en).toContain('2 months late at 2% a month');
    expect(en).toContain('Last day without a penalty 2027-03-01');
    expect(en).toContain('still growing');
    const ar = text('ar', createElement(BillChargeLines, { charges: [growing] }));
    expect(ar).toContain('تأخير شهران بنسبة 2% عن كل شهر');
    expect(ar).toContain('ما زالت تزداد');
  });

  it('says a penalty that has stopped growing is frozen, in both languages', () => {
    const en = text('en', createElement(BillChargeLines, { charges: [frozen] }));
    expect(en).toContain('1 month late at 2% a month');
    expect(en).toContain('frozen: it will not grow');
    expect(en).not.toContain('still growing');
    expect(text('ar', createElement(BillChargeLines, { charges: [frozen] }))).toContain('متوقفة: لن تزداد');
  });

  it('draws nothing extra on a line that is not a penalty', () => {
    expect(text('en', createElement(BillChargeLines, { charges: [charge({})] }))).not.toContain('late at');
  });

  it('offers «شطب البند» on a penalty that still owes, through the cash page’s line action (BF-79), and not on a paid one', () => {
    // The cash page's own wiring: `writableCharges` picks the lines, `action` draws the button on them.
    const label = messages.ar.counterPayment.writeOff.chargeAction as string;
    const paidPenalty = { ...growing, chargeId: 'p3', status: 'PAID' as const, owed: 0, paid: 4_000 };
    const fee = charge({});
    const staff = (charges: BillChargeLine[]) => {
      const writable = writableCharges(charges);
      const action = (line: BillChargeLine) => (writable.has(line.chargeId) ? createElement('button', null, `${label} ${line.chargeId}`) : null);
      return text('ar', createElement(BillChargeLines, { charges, action }));
    };
    expect(staff([growing, fee])).toContain(`${label} ${growing.chargeId}`);
    expect(staff([fee, paidPenalty])).not.toContain(`${label} ${paidPenalty.chargeId}`);
    expect(text('ar', createElement(BillChargeLines, { charges: [growing, fee] }))).not.toContain(label);
  });

  it('cites the law once, on the portal only', () => {
    const portal = text('ar', createElement(BillChargeLines, { charges: [growing, frozen], explainPenalty: true }));
    expect(portal).toContain('غرامة تأخير 2% عن كل شهر وفق المادة 109 من قانون الرسوم البلدية.');
    expect(portal.split('المادة 109')).toHaveLength(2);
    expect(text('ar', createElement(BillChargeLines, { charges: [growing] }))).not.toContain('المادة 109');
    expect(text('en', createElement(BillChargeLines, { charges: [charge({})], explainPenalty: true }))).not.toContain('article 109');
    expect(text('en', createElement(BillChargeLines, { charges: [growing], explainPenalty: true }))).toContain(
      'Late penalty of 2% for each month, under article 109 of the Municipal Fees Law.',
    );
  });
});

describe('PriorHolderDebtList', () => {
  it('names who owes each debt, links its bill and sums them on the staff file', () => {
    const debts = [
      debt({ liable: { id: 'samir', name: 'سمير خليل' } }),
      debt({ chargeId: 'd2', kind: 'LATE_PENALTY', owed: 8_000, liable: { id: 'samir', name: 'سمير خليل' } }),
    ];
    const html = renderToStaticMarkup(
      createElement(NextIntlClientProvider, {
        locale: 'ar',
        timeZone: 'Asia/Beirut',
        messages: messages.ar,
        children: createElement(PriorHolderDebtList, { debts, billHref: (row) => `/bills/${row.billId}` }),
      }),
    );
    const words = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    expect(words).toContain('مستحقّة على سمير خليل');
    expect(words).toContain('غرامة تأخير');
    expect(words).toContain('INV-2601-0007');
    expect(words).toContain('المجموع 48,000');
    expect(html).toContain('href="/bills/bill-1"');
  });

  it('names nobody and links nothing on the portal, whose read carries no debtor', () => {
    const words = text('ar', createElement(PriorHolderDebtList, { debts: [debt({})] }));
    expect(words).toContain('وحدة B1-0101');
    expect(words).toContain('40,000');
    expect(words).not.toContain('مستحقّة على');
    expect(words).not.toContain('فتح الفاتورة');
    // One debt needs no total.
    expect(words).not.toContain('المجموع');
  });
});

describe('clearanceBlockersOf', () => {
  const refusal = (code: string, details?: unknown) =>
    new ApiRequestError(409, { code, kind: 'CONFLICT', message: 'x', details: details as never });

  it('reads the bills a refused clearance names', () => {
    const bills = clearanceBlockersOf(
      refusal('REQUEST_CLEARANCE_DUES_OUTSTANDING', {
        bills: [
          { paymentId: 'b1', citizenId: 'c1', citizenName: 'هالة', title: 'رسم', onParcel: 30_000, charges: [] },
          { paymentId: 'b2', title: 'no figure' },
        ],
      }),
    );
    expect(bills).toEqual([
      { paymentId: 'b1', citizenId: 'c1', citizenName: 'هالة', title: 'رسم', onParcel: 30_000, charges: [] },
    ]);
  });

  it('is null for another refusal, and for a server that sent the total alone', () => {
    expect(clearanceBlockersOf(refusal('REQUEST_NOT_FOUND', { bills: [] }))).toBeNull();
    expect(clearanceBlockersOf(refusal('REQUEST_CLEARANCE_DUES_OUTSTANDING'))).toBeNull();
    expect(clearanceBlockersOf(new Error('x'))).toBeNull();
  });
});
