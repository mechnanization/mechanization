import { describe, expect, it } from 'vitest';
import { claimsVacancyRelief, unprovenVacancy, vacancyConfirmationLapsed, vacancyProvenFor } from './index';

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
    });
  });

  it('holds «شاغرة» on the owner’s word alone', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT' }), '2026-03-01')).toEqual({ status: 'VACANT', confirmedYear: null });
  });

  it('asks the same proof of «قيد الإنجاز»', () => {
    expect(unprovenVacancy(facts({ current: 'UNDER_CONSTRUCTION' }), '2026-03-01')).toEqual({
      status: 'UNDER_CONSTRUCTION',
      confirmedYear: null,
    });
  });

  it('reads an owner’s card while the unit has no answer, as billing does', () => {
    expect(unprovenVacancy(facts({ ownerStatements: ['VACANT'] }), '2026-03-01')).toEqual({ status: 'VACANT', confirmedYear: null });
  });

  it('asks nothing of a flat someone lives in, or one that claims no relief', () => {
    expect(unprovenVacancy(facts({ current: 'VACANT', liveRoles: ['TENANT'] }), '2026-03-01')).toBeNull();
    expect(unprovenVacancy(facts({ current: 'OWNER_OCCUPIED' }), '2026-03-01')).toBeNull();
    expect(unprovenVacancy(facts({ current: 'SEASONAL' }), '2026-03-01')).toBeNull();
    expect(unprovenVacancy(facts(), '2026-03-01')).toBeNull();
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
