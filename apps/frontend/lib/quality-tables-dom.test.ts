// @vitest-environment jsdom
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectorPayoutItem, InspectorProfileResponse } from '@mechanization/shared-schemas';
import type { OfficerQuality as OfficerQualityRow } from '@/lib/quality-api';
import { OfficerQuality } from '@/components/admin/quality/officer-quality';
import { PayoutsTable, SurveyBreakdownTable, SurveyLogTable } from '@/components/admin/inspector/earnings-tables';
import { BASE, PATH, TENANT, field, openScreen, type Screen } from './quality-review-harness';

/*
  «حسب الموظف» and «أرباحي والمسح الميداني» drawn as tables (the product owner's request, 2026-11-30):
  one row per officer, per filing, per payout, each fact in its column. Read from the table's copy of each row
  (`field`), as a reviewer at a desk sees it.
*/
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@sentry/nextjs', () => ({ captureException: () => {} }));
const api = vi.hoisted(() => ({ getOfficerQuality: vi.fn() }));
vi.mock('@/lib/quality-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/quality-api')>()),
  ...api,
}));
vi.mock('next/navigation', async () => (await import('./quality-review-harness')).navigationStandIn);

const officer = (over: Partial<OfficerQualityRow> = {}): OfficerQualityRow => ({
  id: 'a1111111-1111-4111-8111-111111111111',
  name: 'Rima Haddad',
  role: 'FIELD_INSPECTOR',
  isActive: true,
  filed: 141,
  flaggedRecords: 11,
  buildingsCreated: 0,
  buildingsWithoutPin: 0,
  reviews: { approved: 4, returned: 19, waitingOnOfficer: 15 },
  checks: { done: 3, differs: 0, differsRate: 0 },
  findings: { open: 3, duplicateCitizens: 3, landlordPhoneCopies: 0, nearDuplicateBuildings: 0, statusContradictions: 0 },
  acknowledgedDuplicateBuildings: { count: 0, nearestMetres: null },
  ...over,
});

let screen: Screen;
const table = () => field<HTMLTableElement>(screen, 'table');
const headings = () => [...(table()?.querySelectorAll('th') ?? [])].map((node) => node.textContent?.trim());
const rows = () => [...(table()?.querySelectorAll('tbody tr') ?? [])];
const cells = (row: Element) => [...row.querySelectorAll('td')].map((node) => node.textContent?.trim());

beforeEach(() => {
  api.getOfficerQuality.mockReset();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  window.history.replaceState(null, '', PATH);
  screen = openScreen();
});
afterEach(() => screen.close());

describe('«حسب الموظف» as a table', () => {
  it('puts every officer on a row and each figure under its heading', async () => {
    api.getOfficerQuality.mockResolvedValue({
      officers: [
        officer(),
        officer({
          id: 'b2222222-2222-4222-8222-222222222222',
          name: 'Zeinab Faqih',
          filed: 247,
          checks: { done: 4, differs: 1, differsRate: 25 },
          reviews: { approved: 0, returned: 21, waitingOnOfficer: 17 },
          findings: { open: 66, duplicateCitizens: 2, landlordPhoneCopies: 1, nearDuplicateBuildings: 0, statusContradictions: 0 },
          buildingsCreated: 333,
          buildingsWithoutPin: 4,
        }),
      ],
    });
    await screen.mount(createElement(OfficerQuality, { tenant: TENANT, base: BASE, locale: 'en', token: 'tok' }));

    expect(headings()).toEqual([
      'Officer',
      'Records filed',
      'Re-checks that differed',
      'Sent back for correction',
      'Open findings',
      'Records with unverified fields',
      'Buildings created',
    ]);
    expect(rows()).toHaveLength(2);
    expect(cells(rows()[0]!)).toEqual(['Rima HaddadField Inspector', '141', '0%0 of 3', '1915 still waiting', '33 duplicate', '118%', '0']);
    expect(cells(rows()[1]!)).toEqual([
      'Zeinab FaqihField Inspector',
      '247',
      '25%1 of 4',
      '2117 still waiting',
      '662 duplicate · 1 phone',
      '114%',
      '3334 without an entrance pin',
    ]);
  });

  it('says when an officer has had no re-check, rather than a rate of nothing', async () => {
    api.getOfficerQuality.mockResolvedValue({ officers: [officer({ checks: { done: 0, differs: 0, differsRate: null } })] });
    await screen.mount(createElement(OfficerQuality, { tenant: TENANT, base: BASE, locale: 'en', token: 'tok' }));
    expect(cells(rows()[0]!)[2]).toBe('—no check done yet');
  });

  it('marks a re-check rate of 30% or more, and a disabled account', async () => {
    api.getOfficerQuality.mockResolvedValue({
      officers: [officer({ isActive: false, checks: { done: 10, differs: 3, differsRate: 30 } })],
    });
    await screen.mount(createElement(OfficerQuality, { tenant: TENANT, base: BASE, locale: 'en', token: 'tok' }));
    const rate = rows()[0]!.querySelectorAll('td')[2]!.querySelector('p')!;
    expect(rate.textContent).toBe('30%');
    expect(rate.className).toContain('text-warning');
    expect(cells(rows()[0]!)[0]).toContain('Disabled');
  });

  it('has one officer’s row alone on their own page, with nothing to search', async () => {
    api.getOfficerQuality.mockResolvedValue({ officers: [officer()] });
    await screen.mount(
      createElement(OfficerQuality, { tenant: TENANT, base: BASE, locale: 'ar', token: 'tok', officerId: officer().id }),
      'ar',
    );
    expect(api.getOfficerQuality.mock.calls.at(-1)![2]).toEqual({ officerId: officer().id });
    expect(rows()).toHaveLength(1);
    expect(headings()[0]).toBe('الموظف');
    expect(screen.container.querySelector('input[type="search"], [role="searchbox"]')).toBeNull();
  });

  it('offers a retry when the figures cannot be read', async () => {
    api.getOfficerQuality.mockRejectedValueOnce(new Error('network')).mockResolvedValue({ officers: [officer()] });
    await screen.mount(createElement(OfficerQuality, { tenant: TENANT, base: BASE, locale: 'en', token: 'tok' }));
    expect(screen.container.textContent).toContain('Could not load the figures.');
    expect(table()).toBeNull();
  });
});

const BREAKDOWN: InspectorProfileResponse['breakdown'] = {
  houses: 12,
  apartments: 30,
  buildings: 4,
  lands: 2,
  tents: 1,
  commercial: 5,
  other: 2,
  totalUnits: 56,
};

const filing = (over: Partial<InspectorProfileResponse['recentRegistrations'][number]> = {}) => ({
  registrationId: 'd0000001-0000-4000-8000-000000000000',
  citizenId: 'e0000001-0000-4000-8000-000000000000',
  citizenName: 'Ali Hassan',
  referenceNumber: 'REF-1',
  submittedAt: '2026-11-20T08:30:00Z',
  addedToOthersFile: false,
  status: 'COMPLETED',
  propertyCount: 3,
  neighborhoods: ['North', 'Centre'],
  propertyNumbers: ['498', '499'],
  propertyTypes: ['APARTMENT'],
  commissionEarned: 3,
  ...over,
});

const payout = (over: Partial<InspectorPayoutItem> = {}): InspectorPayoutItem => ({
  id: 'f0000001-0000-4000-8000-000000000000',
  amount: 50,
  currency: 'USD',
  paidAt: '2026-11-25T10:00:00Z',
  note: 'November',
  reference: 'PV-2611-0004',
  recordedByName: 'The manager',
  createdAt: '2026-11-25T10:00:00Z',
  ...over,
} as InspectorPayoutItem);

describe('«أرباحي والمسح الميداني» as tables', () => {
  it('lists what was surveyed by kind, tents and other together', async () => {
    await screen.mount(createElement(SurveyBreakdownTable, { breakdown: BREAKDOWN, locale: 'en' }));
    expect(headings()).toEqual(['Type', 'Count']);
    expect(rows().map(cells)).toEqual([
      ['Houses', '12'],
      ['Apartments', '30'],
      ['Commercial units', '5'],
      ['Buildings', '4'],
      ['Lands', '2'],
      ['Tents & other', '3'],
    ]);
  });

  it('puts each filing on a row with what it earned and a way to its file', async () => {
    await screen.mount(
      createElement(SurveyLogTable, {
        registrations: [filing(), filing({ registrationId: 'd0000002-0000-4000-8000-000000000000', status: 'REQUIRES_REVIEW', addedToOthersFile: true })],
        base: BASE,
        locale: 'en',
      }),
    );
    expect(headings()).toEqual(['Citizen', 'Reference', 'Status', 'Date', 'Neighborhoods', 'Property #', 'Units credited', 'Earned', '']);
    expect(cells(rows()[0]!).slice(0, 3)).toEqual(['Ali Hassan', 'REF-1', 'Completed']);
    expect(cells(rows()[0]!).slice(4)).toEqual(['North, Centre', '498, 499', '3', '+$3.00', 'View in registry']);
    expect(cells(rows()[1]!)[2]).toBe('Requires review');
    expect(rows()[0]!.querySelector('a')!.getAttribute('href')).toBe(`${BASE}/citizens/e0000001-0000-4000-8000-000000000000`);
  });

  it('says there is nothing yet, rather than an empty table', async () => {
    await screen.mount(createElement(SurveyLogTable, { registrations: [], base: BASE, locale: 'en' }));
    expect(table()).toBeNull();
    expect(screen.container.textContent).toContain('No registrations yet');
  });

  it('lists the payouts with their receipt, date, who recorded them and the note', async () => {
    await screen.mount(createElement(PayoutsTable, { payouts: [payout(), payout({ id: 'f0000002-0000-4000-8000-000000000000', reference: null, note: null, recordedByName: null })], locale: 'ar' }), 'ar');
    expect(headings()).toEqual(['المبلغ', 'رقم الإيصال', 'تاريخ الدفع', 'سُجّلت بواسطة', 'ملاحظات']);
    const [first, second] = rows();
    expect(cells(first!)[0]).toBe('$50.00 USD');
    expect(cells(first!)[1]).toBe('PV-2611-0004');
    expect(cells(first!).slice(3)).toEqual(['The manager', 'November']);
    expect([cells(second!)[1], ...cells(second!).slice(3)]).toEqual(['—', '—', '—']);
  });

  it('says no payout was recorded, rather than an empty table', async () => {
    await act(async () => {});
    await screen.mount(createElement(PayoutsTable, { payouts: [], locale: 'en' }));
    expect(table()).toBeNull();
    expect(screen.container.textContent).toContain('No payouts recorded');
  });
});
