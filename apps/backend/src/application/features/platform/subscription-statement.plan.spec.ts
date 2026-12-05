import {
  type LedgerEntry,
  type PlanVersion,
  centsOf,
  charges,
  paymentRefusal,
  statementOf,
  versionOn,
} from './subscription-statement.plan';

/**
 * The derived statement (docs/platform-admin-plan.md §3.8, §3.9, §12.1; decisions P10–P12):
 * the version in force, the anchor day clamped, prices that change mid-cycle, models
 * that change, reversals, currencies kept apart, paid-through and overdue.
 */
let created = 0;
function plan(overrides: Partial<PlanVersion> & Pick<PlanVersion, 'effectiveFrom'>): PlanVersion {
  return {
    id: `plan-${++created}`,
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, created)),
    paymentModel: 'RECURRING_ONLY',
    cycle: 'MONTHLY',
    currency: 'USD',
    setupFeeCents: 0,
    recurringCents: 10_000,
    ...overrides,
  };
}
const paid = (amountCents: number, receivedOn: string, currency = 'USD'): LedgerEntry => ({ kind: 'PAYMENT', amountCents, currency, receivedOn });
const reversed = (amountCents: number, receivedOn: string, currency = 'USD'): LedgerEntry => ({ kind: 'REVERSAL', amountCents, currency, receivedOn });

/** The first `count` due dates the plans make. */
function dueDates(plans: PlanVersion[], count: number): string[] {
  const days: string[] = [];
  for (const charge of charges(plans)) {
    if (days.length === count) break;
    days.push(`${charge.kind === 'SETUP' ? 'setup ' : ''}${charge.dueOn}`);
  }
  return days;
}

describe('the anchor day (P10)', () => {
  it('keeps a start on the 31st, clamped to each shorter month', () => {
    expect(dueDates([plan({ effectiveFrom: '2026-01-31' })], 5)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']);
  });

  it('lands on 29 February in a leap year', () => {
    expect(dueDates([plan({ effectiveFrom: '2028-01-31' })], 3)).toEqual(['2028-01-31', '2028-02-29', '2028-03-31']);
  });

  it('keeps the 29th in a non-leap year: 28 February, then 29 March', () => {
    expect(dueDates([plan({ effectiveFrom: '2026-01-29' })], 3)).toEqual(['2026-01-29', '2026-02-28', '2026-03-29']);
  });

  it('steps an annual start on 29 February to the 28th, and back to the 29th in a leap year', () => {
    expect(dueDates([plan({ effectiveFrom: '2024-02-29', cycle: 'ANNUAL' })], 5)).toEqual([
      '2024-02-29',
      '2025-02-28',
      '2026-02-28',
      '2027-02-28',
      '2028-02-29',
    ]);
  });

  it('clamps a quarterly cycle from its own start', () => {
    expect(dueDates([plan({ effectiveFrom: '2025-11-30', cycle: 'QUARTERLY' })], 4)).toEqual(['2025-11-30', '2026-02-28', '2026-05-30', '2026-08-30']);
  });

  it('ends each period the day before the next one starts', () => {
    const [first, second] = [...charges([plan({ effectiveFrom: '2026-01-31' })])];
    expect([first?.periodEnd, second?.periodEnd]).toEqual(['2026-02-27', '2026-03-30']);
  });
});

describe('the version in force', () => {
  it('is the latest effectiveFrom on or before the day; among equal dates, the one created last', () => {
    const first = plan({ effectiveFrom: '2026-01-01' });
    const mistyped = plan({ effectiveFrom: '2026-03-01', recurringCents: 99_900 });
    const corrected = plan({ effectiveFrom: '2026-03-01', recurringCents: 15_000 });
    const plans = [corrected, first, mistyped].reverse();
    expect(versionOn(plans, '2025-12-31')).toBeNull();
    expect(versionOn(plans, '2026-02-28')?.id).toBe(first.id);
    expect(versionOn(plans, '2026-03-01')?.id).toBe(corrected.id);
  });

  it('applies a price change from the next period, never to one already begun', () => {
    const plans = [plan({ effectiveFrom: '2026-01-01' }), plan({ effectiveFrom: '2026-03-15', recurringCents: 15_000 })];
    expect([...charges(plans)].slice(0, 4).map((charge) => [charge.dueOn, charge.cents])).toEqual([
      ['2026-01-01', 10_000],
      ['2026-02-01', 10_000],
      ['2026-03-01', 10_000],
      ['2026-04-01', 15_000],
    ]);
  });

  it('applies a change that takes effect on the anchor day to that very period', () => {
    const plans = [plan({ effectiveFrom: '2026-01-01' }), plan({ effectiveFrom: '2026-03-01', recurringCents: 15_000 })];
    expect([...charges(plans)].slice(2, 3).map((charge) => charge.cents)).toEqual([15_000]);
  });
});

describe('the payment model', () => {
  it('charges the setup fee once, on the start, at the start version’s amount', () => {
    const plans = [
      plan({ effectiveFrom: '2026-01-01', paymentModel: 'SETUP_AND_RECURRING', setupFeeCents: 50_000 }),
      plan({ effectiveFrom: '2026-06-01', paymentModel: 'SETUP_AND_RECURRING', setupFeeCents: 70_000 }),
    ];
    const setups = [...charges(plans)].filter((charge) => charge.kind === 'SETUP');
    expect(setups).toEqual([{ kind: 'SETUP', dueOn: '2026-01-01', periodEnd: null, currency: 'USD', cents: 50_000 }]);
  });

  it('charges no setup fee on a recurring-only plan', () => {
    expect(dueDates([plan({ effectiveFrom: '2026-01-01' })], 1)).toEqual(['2026-01-01']);
  });

  it('charges a setup-only plan once and nothing after', () => {
    const plans = [plan({ effectiveFrom: '2026-01-01', paymentModel: 'SETUP_ONLY', cycle: null, recurringCents: null, setupFeeCents: 80_000 })];
    expect([...charges(plans)].map((charge) => charge.kind)).toEqual(['SETUP']);
  });

  it('stops recurring under SETUP_ONLY, and starts again at the next anchor day under a recurring version', () => {
    const plans = [
      plan({ effectiveFrom: '2026-01-01', paymentModel: 'SETUP_AND_RECURRING', setupFeeCents: 50_000 }),
      plan({ effectiveFrom: '2026-03-01', paymentModel: 'SETUP_ONLY', cycle: null, recurringCents: null, setupFeeCents: 50_000 }),
      plan({ effectiveFrom: '2026-05-10' }),
    ];
    expect(dueDates(plans, 5)).toEqual(['setup 2026-01-01', '2026-01-01', '2026-02-01', '2026-06-01', '2026-07-01']);
  });

  it('switches the cycle from the next period', () => {
    const plans = [plan({ effectiveFrom: '2026-01-15' }), plan({ effectiveFrom: '2026-03-01', cycle: 'ANNUAL', recurringCents: 100_000 })];
    expect(dueDates(plans, 5)).toEqual(['2026-01-15', '2026-02-15', '2026-03-15', '2027-03-15', '2028-03-15']);
  });
});

describe('the statement', () => {
  const monthly = [plan({ effectiveFrom: '2026-01-01' })];

  it('counts what is due by the day, less what was paid, and dates paid-through and overdue', () => {
    const statement = statementOf(monthly, [paid(25_000, '2026-01-05')], '2026-03-15');
    expect(statement.balances).toEqual([{ currency: 'USD', dueCents: 30_000, paidCents: 25_000, balanceCents: 5_000 }]);
    expect(statement.paidThrough).toBe('2026-02-28');
    expect(statement.overdueDays).toBe(14);
  });

  it('carries credit into the periods ahead', () => {
    const statement = statementOf(monthly, [paid(50_000, '2026-01-02')], '2026-01-15');
    expect(statement.balances[0]).toMatchObject({ dueCents: 10_000, balanceCents: -40_000 });
    expect(statement.paidThrough).toBe('2026-05-31');
    expect(statement.overdueDays).toBeNull();
  });

  it('does not call a charge due today overdue', () => {
    expect(statementOf(monthly, [paid(10_000, '2026-01-01')], '2026-02-01')).toMatchObject({ paidThrough: '2026-01-31', overdueDays: null });
  });

  it('takes a reversal back out', () => {
    const statement = statementOf(monthly, [paid(30_000, '2026-01-01'), reversed(30_000, '2026-02-10')], '2026-03-01');
    expect(statement.balances[0]).toMatchObject({ paidCents: 0, balanceCents: 30_000 });
    expect(statement).toMatchObject({ paidThrough: null, overdueDays: 59 });
  });

  it('reads the ledger as it stood on the day asked about', () => {
    const entries = [paid(30_000, '2026-01-01'), reversed(30_000, '2026-02-10'), paid(10_000, '2026-04-01')];
    expect(statementOf(monthly, entries, '2026-02-05').balances[0]).toMatchObject({ dueCents: 20_000, paidCents: 30_000 });
  });

  it('holds a paid-through behind an unpaid setup fee', () => {
    const plans = [plan({ effectiveFrom: '2026-01-01', paymentModel: 'SETUP_AND_RECURRING', setupFeeCents: 50_000 })];
    expect(statementOf(plans, [paid(10_000, '2026-01-01')], '2026-01-20')).toMatchObject({ paidThrough: null, overdueDays: 19 });
  });

  it('keeps each currency its own balance, and never pays one currency’s charge with another’s money', () => {
    const plans = [plan({ effectiveFrom: '2026-01-01' }), plan({ effectiveFrom: '2026-03-01', currency: 'LBP', recurringCents: 900_000_000 })];
    const statement = statementOf(plans, [paid(20_000, '2026-01-01'), paid(500_000_000, '2026-03-01', 'LBP')], '2026-03-20');
    expect(statement.balances).toEqual([
      { currency: 'LBP', dueCents: 900_000_000, paidCents: 500_000_000, balanceCents: 400_000_000 },
      { currency: 'USD', dueCents: 20_000, paidCents: 20_000, balanceCents: 0 },
    ]);
    expect(statement).toMatchObject({ paidThrough: '2026-02-28', overdueDays: 19 });
  });

  it('is empty with no plan', () => {
    expect(statementOf([], [], '2026-01-01')).toEqual({ balances: [], paidThrough: null, overdueDays: null });
  });
});

describe('a payment', () => {
  const plans = [plan({ effectiveFrom: '2026-01-01' }), plan({ effectiveFrom: '2026-06-01', currency: 'LBP', recurringCents: 900_000_000 })];

  it('must be in the currency of the plan in force on the day it arrived', () => {
    expect(paymentRefusal(plans, { currency: 'USD', receivedOn: '2026-05-31' }, '2026-07-01')).toBeNull();
    expect(paymentRefusal(plans, { currency: 'USD', receivedOn: '2026-06-01' }, '2026-07-01')).toEqual({
      code: 'SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH',
      params: { expected: 'LBP', sent: 'USD' },
    });
  });

  it('is refused before any plan, and from the future', () => {
    expect(paymentRefusal(plans, { currency: 'USD', receivedOn: '2025-12-31' }, '2026-07-01')).toEqual({
      code: 'SUBSCRIPTION_NO_PLAN_ON_DATE',
      params: { date: '2025-12-31' },
    });
    expect(paymentRefusal(plans, { currency: 'LBP', receivedOn: '2026-07-02' }, '2026-07-01')).toEqual({ code: 'SUBSCRIPTION_RECEIVED_IN_FUTURE' });
  });
});

describe('cents', () => {
  it('reads a stored amount from its decimal string, never through a float', () => {
    expect(centsOf('12.5')).toBe(1250);
    expect(centsOf('0.05')).toBe(5);
    expect(centsOf('100')).toBe(10_000);
    expect(centsOf('999999999999.99')).toBe(99_999_999_999_999);
    expect(() => centsOf('1.234')).toThrow();
  });

  it('sums a hundred dimes to ten exactly, which floats do not', () => {
    const entries = Array.from({ length: 100 }, () => paid(centsOf('0.10'), '2026-01-01'));
    expect(statementOf([plan({ effectiveFrom: '2026-01-01', recurringCents: 1_000 })], entries, '2026-01-01').balances[0]).toMatchObject({
      paidCents: 1_000,
      balanceCents: 0,
    });
  });
});
