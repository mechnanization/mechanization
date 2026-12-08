import { describe, expect, it } from 'vitest';
import type { FeeTypeRevenue } from '@mechanization/shared-schemas';
import { feeTypeRevenueRows } from '@/lib/fee-type-revenue';

/*
  BF-78: «الرسوم حسب النوع». The lines keep the server's order, name a type by the page's words, and end with the
  bills that carry no charge only when there are some, so the lines add up to the town's figures.
*/
const words = {
  name: (row: { nameAr: string | null }) => row.nameAr ?? 'بلا نوع',
  withoutCharges: 'فواتير بلا بنود',
  withoutChargesHint: 'قبل البنود',
  article: (article: string) => `البند ${article}`,
};

const revenue = (bills: number): FeeTypeRevenue => ({
  byType: [
    { feeTypeId: 't1', nameAr: 'رسم القيمة التأجيرية', nameEn: null, revenueArticle: '7101', charges: 3, charged: 900, collected: 300, writtenOff: 100, owed: 500 },
    { feeTypeId: null, nameAr: null, nameEn: null, revenueArticle: null, charges: 1, charged: 50, collected: 0, writtenOff: 0, owed: 50 },
  ],
  withoutCharges: { bills, charged: bills ? 400 : 0, collected: bills ? 100 : 0, writtenOff: 0, owed: bills ? 300 : 0 },
});

describe('the lines of «الرسوم حسب النوع»', () => {
  it('lists each type, the typeless charges, then the bills with no charge', () => {
    const lines = feeTypeRevenueRows(revenue(2), words);
    expect(lines.map((line) => [line.id, line.name, line.hint])).toEqual([
      ['t1', 'رسم القيمة التأجيرية', 'البند 7101'],
      ['untyped', 'بلا نوع', null],
      ['without-charges', 'فواتير بلا بنود', 'قبل البنود'],
    ]);
    const sum = (key: 'charged' | 'collected' | 'writtenOff' | 'owed') => lines.reduce((total, line) => total + line[key], 0);
    expect(sum('charged')).toBe(sum('collected') + sum('writtenOff') + sum('owed'));
  });

  it('leaves out the bills line when there are none, and shows nothing before the read answers', () => {
    expect(feeTypeRevenueRows(revenue(0), words).map((line) => line.id)).toEqual(['t1', 'untyped']);
    expect(feeTypeRevenueRows(undefined, words)).toEqual([]);
  });
});
