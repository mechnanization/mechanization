import { allocationOrder, planAllocation, type AllocatableCharge } from './charge-allocation';

/**
 * How a payment is spread over a bill's charges (BF-13, decision S3): fees
 * before penalties, the oldest period first, then the first raised; in cents.
 */
const charge = (id: string, extra: Partial<AllocatableCharge> = {}): AllocatableCharge => ({
  id,
  kind: 'PERIODIC',
  periodKey: '2027',
  raisedAt: new Date('2027-01-01T00:00:00Z'),
  amount: 100,
  paid: 0,
  ...extra,
});

describe('allocationOrder', () => {
  it('puts every fee before every penalty, then the oldest period, then the first raised, then the id', () => {
    const charges = [
      charge('penalty-old', { kind: 'LATE_PENALTY', periodKey: '2025' }),
      charge('fee-2027-late', { raisedAt: new Date('2027-06-01T00:00:00Z') }),
      charge('fee-2026', { periodKey: '2026' }),
      charge('b-fee-2027'),
      charge('a-fee-2027'),
    ];
    expect([...charges].sort(allocationOrder).map((row) => row.id)).toEqual([
      'fee-2026',
      'a-fee-2027',
      'b-fee-2027',
      'fee-2027-late',
      'penalty-old',
    ]);
  });
});

describe('planAllocation', () => {
  it('fills each charge in order and leaves the rest of the last one open', () => {
    const plan = planAllocation([charge('later', { periodKey: '2027' }), charge('older', { periodKey: '2026' })], 130, 0.5);
    expect(plan).toEqual([
      { chargeId: 'older', amount: 100 },
      { chargeId: 'later', amount: 30 },
    ]);
  });

  it('skips what is already paid and takes only what is left on a part-paid charge', () => {
    const plan = planAllocation(
      [charge('done', { periodKey: '2025', paid: 100 }), charge('half', { periodKey: '2026', paid: 40 }), charge('next')],
      80,
      0.5,
    );
    expect(plan).toEqual([
      { chargeId: 'half', amount: 60 },
      { chargeId: 'next', amount: 20 },
    ]);
  });

  it('pays the fee before an older penalty', () => {
    const plan = planAllocation(
      [charge('penalty', { kind: 'LATE_PENALTY', periodKey: '2025', amount: 10 }), charge('fee', { amount: 50 })],
      55,
      0.5,
    );
    expect(plan).toEqual([
      { chargeId: 'fee', amount: 50 },
      { chargeId: 'penalty', amount: 5 },
    ]);
  });

  it('works in cents, so parts of a pound add up to the payment exactly', () => {
    const plan = planAllocation([charge('a', { amount: 33.33 }), charge('b', { amount: 33.33 }), charge('c', { amount: 33.34 })], 100, 0.5);
    expect(plan.map((row) => row.amount)).toEqual([33.33, 33.33, 33.34]);
    expect(Math.round(plan.reduce((sum, row) => sum + row.amount * 100, 0))).toBe(10_000);
  });

  it('gives a remainder within the tolerance to the last charge paid, so the allocations still sum to the payment', () => {
    expect(planAllocation([charge('only', { amount: 100 })], 100.4, 0.5)).toEqual([{ chargeId: 'only', amount: 100.4 }]);
  });

  it('throws rather than write a payment the charges cannot hold', () => {
    expect(() => planAllocation([charge('only', { amount: 100 })], 101, 0.5)).toThrow(/not the sum of its charges/);
    expect(() => planAllocation([charge('paid', { paid: 100 })], 0.2, 0.5)).toThrow(/not the sum of its charges/);
  });
});
