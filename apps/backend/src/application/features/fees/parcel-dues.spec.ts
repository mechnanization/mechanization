import { parcelDuesQuerySchema, type FeeAssessment } from '@mechanization/shared-schemas';
import { clearanceBlockers, parcelChargesOf, parcelShareOf, type ParcelChargeRow } from './parcel-dues';

describe('clearanceBlockers — what a refused «براءة ذمة» names (BF-14)', () => {
  const bill = (paymentId: string, onParcel: number) => ({
    paymentId,
    citizenId: `c-${paymentId}`,
    citizenName: `اسم ${paymentId}`,
    sharedDebtorCount: null,
    title: 'رسم',
    dueDate: '2027-12-31T00:00:00.000Z',
    paymentStatus: 'UNPAID' as const,
    remaining: 500,
    onParcel,
    unitCodes: ['0101'],
    wholeBill: false,
    charges: [{ chargeId: `ch-${paymentId}`, kind: 'DIRECT' as const, periodKey: '2027', unitCode: '0101', personLevel: false, owed: onParcel }],
  });

  it('names each bill that owes on the parcel, whose it is, its part here and its charges, and nothing else', () => {
    expect(clearanceBlockers([bill('a', 300), bill('b', 0)])).toEqual([
      {
        paymentId: 'a',
        citizenId: 'c-a',
        citizenName: 'اسم a',
        title: 'رسم',
        onParcel: 300,
        charges: [{ chargeId: 'ch-a', kind: 'DIRECT', periodKey: '2027', unitCode: '0101', personLevel: false, owed: 300 }],
      },
    ]);
  });
});

/** «ما المستحق على العقار»: the part of a bill that is one parcel's, by its own lines. */

const assessment = (basis: 'PER_UNIT' | 'PER_AREA', lines: FeeAssessment['lines']): FeeAssessment => ({
  basis,
  rate: 1000,
  unitCount: lines.length,
  totalArea: 0,
  excludedUnitCount: 0,
  heldUnitCount: 0,
  uninhabitableUnitCount: 0,
  sharedUnitCount: 0,
  coOwnerPaidUnitCount: 0,
  exemptUnitCount: 0,
  outOfScopeUnitCount: 0,
  lines,
});
const line = (propertyNumber: string, unitArea: number | null, extra: Partial<FeeAssessment['lines'][number]> = {}) => ({
  propertyNumber,
  propertyType: 'BUILDING',
  unitType: 'APARTMENT',
  unitArea,
  ...extra,
});

describe('parcelShareOf', () => {
  it('is the whole bill when every line is on the parcel', () => {
    expect(parcelShareOf(assessment('PER_UNIT', [line('420', null, { unitCode: '0005' })]), '420')).toEqual({
      share: 1,
      unitCodes: ['0005'],
      wholeBill: true,
    });
  });

  it('splits a bill over two parcels by area under PER_AREA', () => {
    const part = parcelShareOf(assessment('PER_AREA', [line('420', 150), line('19', 50)]), '420');
    expect(part).toMatchObject({ share: 0.75, wholeBill: false });
  });

  it('weighs a co-owned flat by the owner’s part', () => {
    const part = parcelShareOf(
      assessment('PER_UNIT', [
        line('420', null, { ownerShare: { mode: 'EQUAL', numerator: 1, denominator: 4 } }),
        line('19', null),
      ]),
      '420',
    );
    expect(part!.share).toBeCloseTo(0.2);
  });

  it('is nothing for a bill with no line on the parcel, or no lines at all', () => {
    expect(parcelShareOf(assessment('PER_UNIT', [line('19', null)]), '420')).toBeNull();
    expect(parcelShareOf(null, '420')).toBeNull();
  });
});

describe('parcelChargesOf (BF-14)', () => {
  const charge = (id: string, owed: number, lineValue: unknown, extra: Partial<ParcelChargeRow> = {}): ParcelChargeRow => ({
    id,
    kind: 'PERIODIC',
    status: 'OPEN',
    periodKey: '2027',
    owed,
    line: lineValue,
    penaltyOfChargeId: null,
    ...extra,
  });
  const unit = (propertyNumber: string, unitCode: string) => ({ propertyNumber, unitCode, unitType: 'APARTMENT' });

  it('is what the open charges on the parcel still owe, each named, not a share of the bill', () => {
    // A TIERED line holds no amount: split by lines this bill read 50/50.
    const charges = [charge('a', 300_000, unit('420', '0101')), charge('b', 100_000, unit('99', '0201'))];
    expect(parcelChargesOf(charges, '420')).toEqual({
      onParcel: 300_000,
      unitCodes: ['0101'],
      wholeBill: false,
      charges: [{ chargeId: 'a', kind: 'PERIODIC', periodKey: '2027', unitCode: '0101', personLevel: false, owed: 300_000 }],
    });
  });

  it('is null when the parcel’s charges are paid, whatever else the bill owes', () => {
    const charges = [
      charge('a', 0, unit('420', '0101'), { status: 'PAID' }),
      charge('b', 100_000, unit('99', '0201')),
    ];
    expect(parcelChargesOf(charges, '420')).toBeNull();
  });

  it('leaves out a cancelled or written-off charge', () => {
    const charges = [
      charge('a', 50_000, unit('420', '0101'), { status: 'WRITTEN_OFF' }),
      charge('b', 70_000, unit('420', '0102'), { status: 'CANCELLED' }),
    ];
    expect(parcelChargesOf(charges, '420')).toBeNull();
  });

  it('counts a person-level charge whose units include the parcel in full', () => {
    const charges = [charge('flat', 25_000, { units: [unit('420', '0101'), unit('99', '0201')] }, { kind: 'DIRECT' })];
    expect(parcelChargesOf(charges, '420')).toEqual({
      onParcel: 25_000,
      unitCodes: ['0101'],
      wholeBill: true,
      charges: [{ chargeId: 'flat', kind: 'DIRECT', periodKey: '2027', unitCode: null, personLevel: true, owed: 25_000 }],
    });
    expect(parcelChargesOf(charges, '99')?.onParcel).toBe(25_000);
  });

  it('puts a late penalty where its charge stands, paid or not', () => {
    const charges = [
      charge('fee', 0, unit('420', '0101'), { status: 'PAID' }),
      charge('late', 10_000, null, { kind: 'LATE_PENALTY', penaltyOfChargeId: 'fee' }),
    ];
    expect(parcelChargesOf(charges, '420')).toMatchObject({
      onParcel: 10_000,
      wholeBill: true,
      charges: [{ chargeId: 'late', kind: 'LATE_PENALTY', unitCode: '0101' }],
    });
  });

  it('matches a رقم العقار typed in Arabic digits, and sums in cents', () => {
    const charges = [charge('a', 0.1, unit('٤٢٠', '0101')), charge('b', 0.2, unit('420', '0102'))];
    expect(parcelChargesOf(charges, '420')).toMatchObject({ onParcel: 0.3, wholeBill: true });
  });

  it('stands nowhere for a charge with no line, such as a fine not tied to a unit', () => {
    expect(parcelChargesOf([charge('fine', 40_000, null, { kind: 'FINE' })], '420')).toBeNull();
  });
});

describe('parcelDuesQuerySchema', () => {
  it('reads a parcel number typed on an Arabic keyboard as the bills hold it', () => {
    expect(parcelDuesQuerySchema.parse({ propertyNumber: ' ٤٢٠ ' })).toEqual({ propertyNumber: '420' });
  });
});
