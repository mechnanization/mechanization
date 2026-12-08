import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { BillChargeLine } from '@mechanization/shared-schemas';
import { receiptChargeRows } from '@/lib/receipt-charge-rows';
import { ReceiptChargeLines } from '@/components/admin/payment-receipt';

/*
  BF-14 part 4: «تفصيل الفاتورة» on the printed receipt — the bill's charges, one row each, in Arabic on
  every screen (the receipt is the municipality's own Arabic document), and nothing for a bill with no
  charges. Both facsimiles mount it: the drawn one inside its financial section, the scanned one under the
  scan, outside the frame its overlays are placed in.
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
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/ ([,،:])/g, '$1').trim();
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

describe('receiptChargeRows', () => {
  it('has no row for a bill with no charges', () => {
    expect(receiptChargeRows(undefined)).toEqual([]);
    expect(receiptChargeRows(null)).toEqual([]);
    expect(receiptChargeRows([])).toEqual([]);
  });

  it("names a unit charge's place and period, and no kind for the period's own fee", () => {
    expect(receiptChargeRows([charge({})])).toEqual([
      {
        key: 'c1',
        kind: null,
        place: { unitCode: 'B1-0101', propertyNumber: '1234' },
        units: [],
        period: '2027',
        part: null,
        amount: 100_000,
        remaining: null,
        status: null,
        penaltyNote: null,
      },
    ]);
  });

  it('says a shared part, what a part payment left, and a charge that is no longer owed', () => {
    const [shared, paid, writtenOff] = receiptChargeRows([
      charge({ chargeId: 'a', part: { numerator: 2, denominator: 3 }, amount: 60_000, paid: 20_000, owed: 40_000 }),
      charge({ chargeId: 'b', kind: 'SUPPLEMENTARY', status: 'PAID', paid: 100_000, owed: 0 }),
      charge({ chargeId: 'c', kind: 'LATE_PENALTY', status: 'WRITTEN_OFF', paid: 0, owed: 0 }),
    ]);
    expect(shared).toMatchObject({ part: '2/3', remaining: 40_000, status: null });
    expect(paid).toMatchObject({ kind: 'رسم تكميلي', remaining: null, status: 'مسدَّد' });
    expect(writtenOff).toMatchObject({ kind: 'غرامة تأخير', remaining: null, status: 'مشطوب' });
  });

  it("lists a person-level charge's units instead of one place", () => {
    const [row] = receiptChargeRows([
      charge({
        unitCode: null,
        propertyNumber: null,
        units: [
          { unitCode: 'B1-0101', propertyNumber: '1234' },
          { unitCode: 'B1-0102', propertyNumber: '1234' },
        ],
      }),
    ]);
    expect(row?.place).toBeNull();
    expect(row?.units).toEqual([
      { unitCode: 'B1-0101', propertyNumber: '1234' },
      { unitCode: 'B1-0102', propertyNumber: '1234' },
    ]);
  });
});

describe('ReceiptChargeLines', () => {
  const lines = [
    charge({ part: { numerator: 1, denominator: 2 }, amount: 50_000, paid: 20_000, owed: 30_000 }),
    charge({ chargeId: 'c2', kind: 'SUPPLEMENTARY', periodKey: '2027', unitCode: 'B1-0201', propertyNumber: '1240' }),
  ];

  it('prints nothing for a bill with no charges', () => {
    expect(text('ar', createElement(ReceiptChargeLines, { payment: { charges: [], currency: 'LBP' } }))).toBe('');
    expect(text('ar', createElement(ReceiptChargeLines, { payment: { charges: undefined, currency: 'LBP' } }))).toBe('');
  });

  it('prints each charge in Arabic, whatever the screen’s language', () => {
    const ar = text('ar', createElement(ReceiptChargeLines, { payment: { charges: lines, currency: 'LBP' } }));
    expect(ar).toBe(
      'تفصيل الفاتورة ' +
        'وحدة B1-0101 · عقار 1234 فترة 2027 حصة 1/2 50,000 ل.ل المتبقي 30,000 ل.ل ' +
        'رسم تكميلي وحدة B1-0201 · عقار 1240 فترة 2027 100,000 ل.ل',
    );
    expect(text('en', createElement(ReceiptChargeLines, { payment: { charges: lines, currency: 'LBP' } }))).toBe(ar);
  });

  it('prints a late penalty with its months and whether it still grows, in Arabic on every screen', () => {
    const penalty = charge({
      chargeId: 'p1',
      kind: 'LATE_PENALTY',
      amount: 4_000,
      owed: 4_000,
      penaltyOfChargeId: 'c1',
      penalty: { months: 2, ratePercent: 2, deadline: '2027-03-01', frozen: false },
    });
    const ar = text('ar', createElement(ReceiptChargeLines, { payment: { charges: [penalty], currency: 'LBP' } }));
    expect(ar).toContain('غرامة تأخير');
    expect(ar).toContain('تأخير شهران بنسبة 2% عن كل شهر · ما زالت تزداد');
    expect(text('en', createElement(ReceiptChargeLines, { payment: { charges: [penalty], currency: 'LBP' } }))).toBe(ar);
    const frozen = text('ar', createElement(ReceiptChargeLines, { payment: { charges: [{ ...penalty, penalty: { ...penalty.penalty!, frozen: true } }], currency: 'LBP' } }));
    expect(frozen).toContain('متوقفة: لن تزداد');
  });

  it("prints a dollar bill's charges in dollars", () => {
    const usd = text('ar', createElement(ReceiptChargeLines, { payment: { charges: [charge({ amount: 25, owed: 25 })], currency: 'USD' } }));
    expect(usd).toContain('25 $');
    expect(usd).not.toContain('ل.ل');
  });

  it('names a person-level charge’s units, joined as a list', () => {
    const units = text(
      'ar',
      createElement(ReceiptChargeLines, {
        payment: {
          charges: [
            charge({
              unitCode: null,
              propertyNumber: null,
              units: [
                { unitCode: 'B1-0101', propertyNumber: '1234' },
                { unitCode: 'B1-0102', propertyNumber: '1234' },
              ],
            }),
          ],
          currency: 'LBP',
        },
      }),
    );
    expect(units).toContain('وحدتان: وحدة B1-0101 · عقار 1234، وحدة B1-0102 · عقار 1234');
  });

  it('is mounted by both facsimiles, the scanned one outside its overlays’ frame', () => {
    const source = readFileSync(join(__dirname, '../components/admin/payment-receipt.tsx'), 'utf8');
    const drawn = source.slice(source.indexOf('function DrawnFacsimile('), source.indexOf('interface ImageField'));
    const scanned = source.slice(source.indexOf('function ImageFacsimile('), source.indexOf('function CheckboxItem('));
    expect(drawn).toContain('<ReceiptChargeLines payment={payment} />');
    expect(scanned).toMatch(/<\/div>\s*<ReceiptChargeLines payment=\{payment\}/);
  });
});
