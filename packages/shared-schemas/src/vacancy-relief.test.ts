import { describe, expect, it } from 'vitest';
import {
  REGISTER_WRITE_ROLES,
  VACANCY_CONFIRM_ROLES,
  claimsVacancyRelief,
  settleUnitStatus,
  unprovenVacancy,
  vacancyConfirmationLapsed,
  vacancyProvenFor,
} from './index';

/**
 * Vacancy relief needs «تأكيد الشغور», and it lapses on 31 December (BF-2A,
 * decision D8 of 2026-12-01; «قيد الإنجاز» and card-only holdings decided
 * 2026-12-03). The billing hold and the census worklist read these.
 */
const facts = (over: Partial<Parameters<typeof unprovenVacancy>[0]> = {}) => ({
  current: null,
  standingVacancy: false,
  vacancyObservedOn: null,
  liveRoles: [],
  ownerStatements: [],
  ...over,
});

describe('unprovenVacancy', () => {
  it('lets off a flat confirmed empty in the year being judged', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT', standingVacancy: true, vacancyObservedOn: '2026-01-01' }), '2026-12-31')).toBeNull();
  });

  it('holds one confirmed in an earlier year, naming the year it counted for', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT', standingVacancy: true, vacancyObservedOn: '2025-12-31' }), '2026-01-01')).toEqual({
      status: 'VACANT',
      confirmedYear: 2025,
      awaitingConfirmation: false,
    });
  });

  it('holds «شاغرة» on the owner’s word alone', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT' }), '2026-03-01')).toEqual({
      status: 'VACANT',
      confirmedYear: null,
      awaitingConfirmation: false,
    });
  });

  it('asks the same proof of «قيد الإنجاز»', () => {
    expect(unprovenVacancy(facts({ current: 'UNDER_CONSTRUCTION' }), '2026-03-01')).toEqual({
      status: 'UNDER_CONSTRUCTION',
      confirmedYear: null,
      awaitingConfirmation: false,
    });
  });

  it('reads an owner’s card while the unit has no answer, as billing does', () => {
    expect(unprovenVacancy(facts({ ownerStatements: ['VACANT'] }), '2026-03-01')).toEqual({
      status: 'VACANT',
      confirmedYear: null,
      awaitingConfirmation: false,
    });
  });

  it('asks nothing of a flat someone lives in, or one that claims no relief', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT', liveRoles: ['TENANT'] }), '2026-03-01')).toBeNull();
    expect(unprovenVacancy(facts({ current: 'OWNER_OCCUPIED' }), '2026-03-01')).toBeNull();
    expect(unprovenVacancy(facts({ current: 'SEASONAL' }), '2026-03-01')).toBeNull();
    expect(unprovenVacancy(facts(), '2026-03-01')).toBeNull();
  });
});

/**
 * D-5 (the user's decision of 2026-12-10): an inspector reports a vacancy and a
 * confirming role confirms it. A report settles the flat as «شاغرة» and holds
 * its relief until it is confirmed, whatever its year.
 */
describe('a vacancy report awaiting confirmation', () => {
  const report = (vacancyObservedOn: string, over: Partial<Parameters<typeof unprovenVacancy>[0]> = {}) =>
    facts({ current: 'VACANT', standingVacancy: true, vacancyObservedOn, vacancyAwaitingConfirmation: true, ...over });

  it('holds a report made this year, flagged as awaiting', () => {
    expect(unprovenVacancy(report('2026-02-01'), '2026-03-01')).toEqual({
      status: 'VACANT',
      confirmedYear: null,
      awaitingConfirmation: true,
    });
  });

  it('holds a report from an earlier year as awaiting, not as lapsed', () => {
    expect(unprovenVacancy(report('2025-06-01'), '2026-03-01')).toEqual({
      status: 'VACANT',
      confirmedYear: null,
      awaitingConfirmation: true,
    });
  });

  it('lets off the same flat once the report is confirmed this year', () => {
    expect(unprovenVacancy(report('2026-02-01', { vacancyAwaitingConfirmation: false }), '2026-03-01')).toBeNull();
  });

  it('still lapses a confirmation from an earlier year, as before', () => {
    expect(unprovenVacancy(report('2025-06-01', { vacancyAwaitingConfirmation: false }), '2026-03-01')).toEqual({
      status: 'VACANT',
      confirmedYear: 2025,
      awaitingConfirmation: false,
    });
  });

  it('settles a reported flat as «شاغرة», and a tenant in it as the same conflict as before', () => {
    expect(settleUnitStatus(report('2026-02-01'))).toEqual({ status: 'VACANT', conflicts: [] });
    expect(settleUnitStatus(report('2026-02-01', { liveRoles: ['TENANT'] }))).toEqual({
      status: 'VACANT',
      conflicts: [{ kind: 'VACANCY_WITH_OCCUPANT' }],
    });
  });

  it('is never set on a flat with no vacancy standing', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT', vacancyAwaitingConfirmation: true }), '2026-03-01')).toEqual({
      status: 'VACANT',
      confirmedYear: null,
      awaitingConfirmation: false,
    });
  });
});

describe('who confirms a vacancy', () => {
  it('is the manager, the administrative officer and the collector, and not the inspector', () => {
    expect([...VACANCY_CONFIRM_ROLES].sort()).toEqual(['ADMINISTRATIVE_OFFICER', 'COLLECTOR', 'SUPER_ADMIN']);
    expect(VACANCY_CONFIRM_ROLES).not.toContain('FIELD_INSPECTOR');
  });

  it('writes the register, so the vacancy routes need no other set', () => {
    for (const role of VACANCY_CONFIRM_ROLES) expect(REGISTER_WRITE_ROLES).toContain(role);
  });
});

describe('the year a confirmation counts for', () => {
  it('is the calendar year of its municipal day', () => {
    expect(vacancyProvenFor('2026-01-01', '2026-12-31')).toBe(true);
    expect(vacancyProvenFor('2025-12-31', '2026-01-01')).toBe(false);
    expect(vacancyProvenFor(null, '2026-01-01')).toBe(false);
  });

  it('turns at 00:00 in Beirut, not at midnight UTC', () => {
    // 22:30 UTC on 31 December 2025 is 00:30 on 1 January 2026 in Beirut (UTC+2 in winter).
    expect(vacancyConfirmationLapsed('2025-12-31T22:30:00.000Z', '2026-06-01')).toBe(false);
    // 21:30 UTC is 23:30 the same night in Beirut: 2025's, lapsed in 2026.
    expect(vacancyConfirmationLapsed('2025-12-31T21:30:00.000Z', '2026-06-01')).toBe(true);
  });

  it('claims relief only for the two states nobody lives in', () => {
    expect(['VACANT', 'UNDER_CONSTRUCTION'].every(claimsVacancyRelief)).toBe(true);
    expect(['OWNER_OCCUPIED', 'RENTED', 'FREE_OCCUPIED', 'SEASONAL', null, undefined].some(claimsVacancyRelief)).toBe(false);
  });
});
