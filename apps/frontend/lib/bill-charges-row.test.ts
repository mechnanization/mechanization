import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import type { Row } from '@tanstack/react-table';
import type { BillChargeLine } from '@mechanization/shared-schemas';
import type { AdminPaymentItem } from '@/lib/api-client';
import { BillChargesToggle, canOpenCharges, renderBillCharges } from '@/components/admin/fees/bill-charges-row';

/*
  BF-14, the registers: a row of «الرسوم والمدفوعات» and of «سجل العمليات» opens onto its bill's lines when the page's bill came
  with charges, and offers nothing to open when it did not (raised before 0129, an «ARR-» bill, a request's fee).
*/
vi.mock('next/navigation', () => ({ usePathname: () => '/t/ar/x' }));

const messages = {
  ar: JSON.parse(readFileSync(join(__dirname, '../messages/ar.json'), 'utf8')),
  en: JSON.parse(readFileSync(join(__dirname, '../messages/en.json'), 'utf8')),
};

const html = (locale: 'ar' | 'en', element: ReactElement) =>
  renderToStaticMarkup(createElement(NextIntlClientProvider, { locale, timeZone: 'Asia/Beirut', messages: messages[locale], children: element }));

const line = (over: Partial<BillChargeLine> = {}): BillChargeLine => ({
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
});

const rowOf = (charges: BillChargeLine[] | undefined, open = false) =>
  ({ original: { id: 'p1', charges } as AdminPaymentItem, getIsExpanded: () => open, toggleExpanded: vi.fn() }) as unknown as Row<AdminPaymentItem>;

describe('a register row opening onto its bill’s charges', () => {
  it('opens only a bill that has charges', () => {
    expect(canOpenCharges(rowOf([line()]))).toBe(true);
    expect(canOpenCharges(rowOf([]))).toBe(false);
    // An older API, or one bill's own read, sends none.
    expect(canOpenCharges(rowOf(undefined))).toBe(false);
  });

  it.each([
    ['en', 'Bill lines (2)'],
    ['ar', 'بنود الفاتورة (2)'],
  ] as const)('offers a button with the number of lines, closed to start with, in %s', (locale, label) => {
    const markup = html(locale, createElement(BillChargesToggle, { row: rowOf([line(), line({ chargeId: 'c2', unitCode: 'B1-0102' })]) }));
    expect(markup).toContain(label);
    expect(markup).toContain('aria-expanded="false"');
  });

  it('says it is open when the row is', () => {
    expect(html('en', createElement(BillChargesToggle, { row: rowOf([line()], true) }))).toContain('aria-expanded="true"');
  });

  it('draws nothing for a bill with no charges', () => {
    expect(html('en', createElement(BillChargesToggle, { row: rowOf([]) }))).toBe('');
  });

  it('draws the lines under the open row, each unit with its amount', () => {
    const markup = html('en', renderBillCharges(rowOf([line(), line({ chargeId: 'c2', unitCode: 'B1-0102', propertyNumber: '1234' })])));
    expect(markup).toContain('B1-0101');
    expect(markup).toContain('B1-0102');
    expect(markup.match(/<li/g)).toHaveLength(2);
  });
});
