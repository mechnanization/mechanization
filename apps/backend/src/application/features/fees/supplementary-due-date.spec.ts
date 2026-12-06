import { supplementaryDueDate } from './fees.service';

/*
  BF-76: a supplementary bill is due the day it is raised plus the period's own grace (the period's due date
  less its first day), never before the period's due date. Each expectation is written as the product owner
  put it — raised day + (period due − period start) — not as the code computes it.
*/
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);
const iso = (value: Date) => value.toISOString().slice(0, 10);

describe('supplementaryDueDate', () => {
  it('a yearly fee due 31 March, a unit found on 10 November: due 89 days later', () => {
    expect(iso(supplementaryDueDate(day('2027-03-31'), '2027', '2027-11-10'))).toBe('2028-02-07');
  });

  it('counts the leap day in the grace of a leap year', () => {
    // 2028-01-01 → 2028-03-31 is 90 days.
    expect(iso(supplementaryDueDate(day('2028-03-31'), '2028', '2028-10-01'))).toBe('2028-12-30');
  });

  it('raised on the period’s first day, it is due on the period’s own due date', () => {
    expect(iso(supplementaryDueDate(day('2027-03-31'), '2027', '2027-01-01'))).toBe('2027-03-31');
  });

  it('raised before the period’s due date, it is still due after it, never before', () => {
    const due = supplementaryDueDate(day('2027-03-31'), '2027', '2027-02-15');
    expect(iso(due)).toBe('2027-05-15');
    expect(due.getTime()).toBeGreaterThanOrEqual(day('2027-03-31').getTime());
  });

  it('a half-yearly fee: the grace from 1 July', () => {
    // H2 starts 2027-07-01, due 2027-08-15: 45 days; raised 2027-12-20 → 2028-02-03.
    expect(iso(supplementaryDueDate(day('2027-08-15'), '2027-H2', '2027-12-20'))).toBe('2028-02-03');
  });

  it('a monthly fee: the grace from the first of the month', () => {
    // 2027-05 starts 2027-05-01, due 2027-05-10: 9 days; raised 2027-05-25 → 2027-06-03.
    expect(iso(supplementaryDueDate(day('2027-05-10'), '2027-05', '2027-05-25'))).toBe('2027-06-03');
  });

  it('keeps the due date’s time of day', () => {
    const due = supplementaryDueDate(new Date('2027-03-31T12:00:00.000Z'), '2027', '2027-01-02');
    expect(due.toISOString()).toBe('2027-04-01T12:00:00.000Z');
  });

  it('a raised day before the period (never sent by the run) leaves the period’s due date', () => {
    expect(iso(supplementaryDueDate(day('2027-03-31'), '2027', '2026-12-31'))).toBe('2027-03-31');
  });
});
