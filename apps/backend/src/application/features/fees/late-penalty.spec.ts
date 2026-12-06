import {
  addMonthsToDay,
  isNonWorkingDay,
  lateMonthStarts,
  latePenaltyOf,
  paymentDeadline,
  type ChargePayment,
  type PenalisableCharge,
} from './late-penalty';

/*
  BF-42: art. 109's late penalty as the rule. Every expectation is written from the ticket's acceptance and the
  plan (§8), not from the code: due 31 January, unpaid → nothing until 31 March, 2% from 1 April, 4% from 1 May.
*/
const due = (day: string) => new Date(`${day}T00:00:00.000Z`);
const charge = (over: Partial<PenalisableCharge> = {}): PenalisableCharge => ({
  kind: 'PERIODIC',
  status: 'OPEN',
  lateFeeApplies: true,
  amount: 100_000,
  currency: 'LBP',
  dueDate: due('2027-01-31'),
  ...over,
});
const paid = (at: string, amount: number): ChargePayment => ({ at: new Date(at), amount });
const penaltyOn = (today: string, payments: ChargePayment[] = [], over: Partial<PenalisableCharge> = {}) => {
  const verdict = latePenaltyOf(charge(over), payments, today);
  if (!verdict.applies) throw new Error(`expected the penalty to apply, got ${verdict.reason}`);
  return verdict;
};

describe('the art. 107 deadline', () => {
  it('is two months after the due day', () => {
    expect(paymentDeadline('2027-01-31')).toBe('2027-03-31');
  });

  it('clamps to the month’s last day', () => {
    expect(addMonthsToDay('2026-12-31', 2)).toBe('2027-02-28');
    expect(addMonthsToDay('2027-12-31', 2)).toBe('2028-02-29');
    expect(addMonthsToDay('2027-01-31', 3)).toBe('2027-04-30');
  });

  it('moves past a Saturday or a Sunday to the next working day', () => {
    expect(isNonWorkingDay('2027-01-30')).toBe(true); // Saturday
    expect(paymentDeadline('2026-11-30')).toBe('2027-02-01'); // 30 Jan is a Saturday → Monday
    expect(isNonWorkingDay('2027-02-28')).toBe(true); // Sunday
    expect(paymentDeadline('2026-12-31')).toBe('2027-03-01'); // 28 Feb is a Sunday → Monday
    expect(isNonWorkingDay('2027-03-31')).toBe(false);
  });
});

describe('the months late, across a year', () => {
  // Due 31 January 2027: month k begins the day after the date k + 1 months after the due day.
  const table: Array<[string, number]> = [
    ['2027-03-31', 0],
    ['2027-04-01', 1],
    ['2027-04-30', 1],
    ['2027-05-01', 2],
    ['2027-06-01', 3],
    ['2027-07-01', 4],
    ['2027-08-01', 5],
    ['2027-09-01', 6],
    ['2027-10-01', 7],
    ['2027-10-31', 7],
    ['2027-11-01', 8],
    ['2027-12-01', 9],
    ['2028-01-01', 10],
    ['2028-02-01', 11],
    ['2028-02-29', 11],
    ['2028-03-01', 12],
  ];
  it.each(table)('on %s, %i month(s)', (today, months) => {
    expect(lateMonthStarts('2027-01-31', today)).toHaveLength(months);
    expect(penaltyOn(today).amount).toBe(months * 2_000);
  });

  it('counts its months from the moved deadline, and the next from the due day', () => {
    expect(lateMonthStarts('2026-11-30', '2027-02-01')).toEqual([]);
    expect(lateMonthStarts('2026-11-30', '2027-03-01')).toEqual(['2027-02-02', '2027-03-01']);
  });
});

describe('the acceptance', () => {
  it('a charge due 31 January, unpaid: nothing until 31 March, 2% from 1 April, 4% from 1 May', () => {
    expect(penaltyOn('2027-03-31').amount).toBe(0);
    expect(penaltyOn('2027-04-01').amount).toBe(2_000);
    expect(penaltyOn('2027-05-01').amount).toBe(4_000);
  });

  it('paid on 10 May, it stays at the 4% figure: never compounded, never grown', () => {
    const payments = [paid('2027-05-10T09:00:00.000Z', 100_000)];
    expect(penaltyOn('2027-05-10', payments).amount).toBe(4_000);
    expect(penaltyOn('2027-08-01', payments).amount).toBe(4_000);
    expect(penaltyOn('2028-02-01', payments).amount).toBe(4_000);
  });
});

describe('what is unpaid, month by month', () => {
  it('a part payment lowers the months after it, not the ones before', () => {
    const verdict = penaltyOn('2027-06-01', [paid('2027-04-15T08:00:00.000Z', 40_000)]);
    expect(verdict.months).toEqual([
      { start: '2027-04-01', unpaid: 100_000 },
      { start: '2027-05-01', unpaid: 60_000 },
      { start: '2027-06-01', unpaid: 60_000 },
    ]);
    expect(verdict.amount).toBe(2_000 + 1_200 + 1_200);
  });

  it('paid before the deadline, nothing at all', () => {
    expect(penaltyOn('2027-09-01', [paid('2027-03-30T08:00:00.000Z', 100_000)]).amount).toBe(0);
  });

  it('a reversed receipt counts from the reversal on', () => {
    const payments = [paid('2027-03-15T08:00:00.000Z', 100_000), paid('2027-04-10T08:00:00.000Z', -100_000)];
    // April began paid; May began unpaid again.
    expect(penaltyOn('2027-05-01', payments).amount).toBe(2_000);
  });

  it('a charge PAID late keeps what its late months drew', () => {
    const payments = [paid('2027-04-20T08:00:00.000Z', 100_000)];
    expect(penaltyOn('2027-09-01', payments, { status: 'PAID' }).amount).toBe(2_000);
  });
});

describe('the boundary day, on the municipality’s clock', () => {
  it('summer (UTC+3): a payment before midnight of 1 April is in time, one at midnight is late', () => {
    // 1 April 2027 begins at 2027-03-31T21:00Z in Beirut.
    expect(penaltyOn('2027-04-01', [paid('2027-03-31T20:59:59.000Z', 100_000)]).amount).toBe(0);
    expect(penaltyOn('2027-04-01', [paid('2027-03-31T21:00:00.000Z', 100_000)]).amount).toBe(2_000);
  });

  it('winter (UTC+2): the same at the start of a November month', () => {
    // Due 31 Aug 2027 → 31 Oct is a Sunday → deadline Mon 1 Nov; month 1 begins 2 Nov, at 2027-11-01T22:00Z.
    expect(paymentDeadline('2027-08-31')).toBe('2027-11-01');
    const late = { dueDate: due('2027-08-31') };
    expect(penaltyOn('2027-11-02', [paid('2027-11-01T21:59:59.000Z', 100_000)], late).amount).toBe(0);
    expect(penaltyOn('2027-11-02', [paid('2027-11-01T22:00:00.000Z', 100_000)], late).amount).toBe(2_000);
  });
});

describe('rounding', () => {
  it('to whole pounds for LBP, once over the months', () => {
    expect(penaltyOn('2027-04-01', [], { amount: 33_333 }).amount).toBe(667);
    expect(penaltyOn('2027-05-01', [], { amount: 33_333 }).amount).toBe(1_333);
  });

  it('to the cent in another currency', () => {
    expect(penaltyOn('2027-04-01', [], { amount: 12.34, currency: 'USD' }).amount).toBe(0.25);
  });
});

describe('what art. 109 does not reach', () => {
  it.each([
    [{ kind: 'FINE' }, 'KIND'],
    [{ kind: 'LATE_PENALTY' }, 'KIND'],
    [{ status: 'CANCELLED' }, 'STATUS'],
    [{ status: 'WRITTEN_OFF' }, 'STATUS'],
    [{ lateFeeApplies: false }, 'FEE_TYPE_OFF'],
  ] as const)('%j → %s', (over, reason) => {
    expect(latePenaltyOf(charge(over), [], '2027-09-01')).toEqual({ applies: false, reason });
  });

  it('a supplementary and a direct charge are fees like any other', () => {
    expect(penaltyOn('2027-04-01', [], { kind: 'SUPPLEMENTARY' }).amount).toBe(2_000);
    expect(penaltyOn('2027-04-01', [], { kind: 'DIRECT' }).amount).toBe(2_000);
  });
});
