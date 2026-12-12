// @vitest-environment jsdom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BuildingUnitMatrixView } from '@/components/admin/building-unit-matrix-view';
import { AfterTenancyQuestion } from '@/components/admin/after-tenancy-question';
import { VacanciesWorklist } from '@/components/admin/worklists/vacancies-worklist';
import { cellBadge, surveyStatusLabel } from '@/components/admin/building-unit-forms';
import { ToastProvider } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { TenantFeaturesProvider } from '@/lib/tenant-features';
import { getLabels } from '@mechanization/shared-schemas';
import en from '../messages/en.json';
import ar from '../messages/ar.json';

/*
  FX-25 (D3-702, D-5, D8c): a field inspector «يبلّغ عن شغور»; a report reads «بانتظار تأكيد البلدية» with its reporter;
  SUPER_ADMIN, ADMINISTRATIVE_OFFICER and COLLECTOR confirm it in place, keeping the reporter's day; «مشاهد فقط» sees no
  action. The server decides report or confirmation from the token (FX-24); these hold that the screen says the same.
*/
const STATE = vi.hoisted(() => ({ role: 'SUPER_ADMIN', vacancy: 'none' as 'none' | 'report' | 'confirmed' }));
const ROUTER = vi.hoisted(() => ({ push: () => undefined, replace: () => undefined, back: () => undefined }));
const UNIT_TYPES_QUERY = vi.hoisted(() => ({ data: [] as never[] }));
const API = vi.hoisted(() => ({
  confirmVacancy: vi.fn(),
  getVacanciesToConfirm: vi.fn(),
}));

const THIS_YEAR = `${new Date().getFullYear()}-01-02T09:00:00.000Z`;

const vacancyRow = (report: boolean) => ({
  id: 'vac-1',
  unitId: 'unit-1',
  basis: 'FIELD_INSPECTION',
  observedAt: THIS_YEAR,
  notes: 'Locked, no meter reading',
  confirmedById: 'staff-9',
  confirmedByName: 'Sami Inspector',
  awaitingConfirmation: report,
  approvedById: null,
  approvedByName: null,
  approvedAt: null,
  previousUnitStatus: null,
  previousSurveyStatus: null,
  endedAt: null,
  endReason: null,
  endNotes: null,
  endedById: null,
  endedByName: null,
  createdAt: THIS_YEAR,
});

const unitOf = () => ({
  id: 'unit-1',
  buildingId: 'b-1',
  floor: 2,
  sequence: 1,
  startCol: 1,
  endCol: 2,
  unitCode: 'U02',
  postedNumber: null,
  unitType: 'APARTMENT',
  unitTypeId: null,
  side: null,
  unitArea: 120,
  unitStatus: STATE.vacancy === 'none' ? null : 'VACANT',
  surveyStatus: STATE.vacancy === 'none' ? 'NOT_SURVEYED' : 'VACANT_CONFIRMED',
  levels: 1,
  notes: null,
  createdAt: '2026-09-10T08:00:00.000Z',
  updatedAt: '2026-09-10T08:00:00.000Z',
  occupants: [],
  visits: [],
  visitCount: 1,
  vacancies: STATE.vacancy === 'none' ? [] : [vacancyRow(STATE.vacancy === 'report')],
});

const buildingOf = () => ({
  id: 'b-1',
  parcelNumber: '9101',
  codeSuffix: '101',
  code: 'BLD-101',
  name: null,
  postedNumber: null,
  structureType: 'RESIDENTIAL_BUILDING',
  lifecycleStatus: 'IN_USE',
  latitude: 33.8,
  longitude: 35.5,
  floorsCount: 3,
  basementsCount: 0,
  unitsTotal: 1,
  unitsSurveyed: 1,
  notes: null,
  zoneCode: null,
  zoneName: null,
  units: [unitOf()],
});

vi.mock('next/navigation', () => ({
  useRouter: () => ROUTER,
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ tenant: 'albazourieh', locale: 'en', adminPath: 'admin-portal' }),
}));
vi.mock('@/lib/use-staff-session', async (original) => ({
  ...(await original<typeof import('@/lib/use-staff-session')>()),
  useStaffSession: () => ({ token: 'token', user: { id: 'staff-1', role: STATE.role } }),
  useStaffRole: () => STATE.role,
}));
vi.mock('@/lib/unit-types', async (original) => ({
  ...(await original<typeof import('@/lib/unit-types')>()),
  useUnitTypes: () => UNIT_TYPES_QUERY,
}));
vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<typeof import('@/lib/api-client')>()),
  getBuilding: vi.fn(async () => buildingOf()),
  getBuildingDamage: vi.fn(async () => ({ current: null, history: [] })),
  confirmVacancy: API.confirmVacancy,
  getVacanciesToConfirm: API.getVacanciesToConfirm,
}));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  API.confirmVacancy.mockReset();
  API.getVacanciesToConfirm.mockReset();
});

function providers(child: ReturnType<typeof createElement>, locale: 'en' | 'ar' = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return createElement(NextIntlClientProvider, {
    locale,
    messages: (locale === 'en' ? en : ar) as never,
    children: createElement(QueryClientProvider, {
      client,
      children: createElement(ToastProvider, {
        children: createElement(TooltipProvider, {
          children: createElement(TenantFeaturesProvider, {
            value: { state: 'known', enabled: ['buildings', 'cases', 'fees'] } as never,
            children: child,
          }),
        }),
      }),
    }),
  });
}

async function mountMatrix(role: string, vacancy: 'none' | 'report' | 'confirmed'): Promise<void> {
  STATE.role = role;
  STATE.vacancy = vacancy;
  render(
    providers(
      createElement(BuildingUnitMatrixView, {
        tenant: 'albazourieh',
        locale: 'en',
        adminPath: 'admin-portal',
        buildingId: 'b-1',
        selectedUnitId: 'unit-1',
        onSelectUnit: () => undefined,
      }),
    ),
  );
  await screen.findByText('BLD-101-U02');
}

const has = (name: string): boolean => screen.queryByRole('button', { name }) !== null;
const page = (): string => document.body.textContent ?? '';

const CONFIRMERS = ['SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER', 'COLLECTOR'] as const;

describe('the vacancy action, by role (D8c)', () => {
  it('FIELD_INSPECTOR reports: «Report vacant», a form that says it is a report, «Send the report»', async () => {
    await mountMatrix('FIELD_INSPECTOR', 'none');
    expect(has('Confirm vacant')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Report vacant' }));
    expect(page()).toContain(en.vacancyReport.reportLead);
    expect(has('Send the report')).toBe(true);
    expect(has('Confirm vacant')).toBe(false);
  });

  for (const role of CONFIRMERS) {
    it(`${role} confirms: «Confirm vacant», and the form's button says so`, async () => {
      await mountMatrix(role, 'none');
      expect(has('Report vacant')).toBe(false);
      fireEvent.click(screen.getByRole('button', { name: 'Confirm vacant' }));
      expect(page()).not.toContain(en.vacancyReport.reportLead);
      expect(screen.getAllByRole('button', { name: 'Confirm vacant' }).length).toBe(2);
    });
  }

  it('VIEWER sees no vacancy action at all', async () => {
    await mountMatrix('VIEWER', 'none');
    expect(has('Report vacant')).toBe(false);
    expect(has('Confirm vacant')).toBe(false);
  });
});

describe('a standing report on the matrix', () => {
  for (const role of ['FIELD_INSPECTOR', 'VIEWER', ...CONFIRMERS]) {
    it(`reads «awaiting the municipality’s confirmation» with its reporter, never «confirmed», for ${role}`, async () => {
      await mountMatrix(role, 'report');
      expect(page()).toContain(en.vacancyReport.pendingTitle);
      expect(page()).toContain(en.vacancyReport.pendingLine);
      expect(page()).toMatch(/Reported by Sami Inspector on/);
      expect(page()).toContain('Vacant — awaiting confirmation');
      expect(page()).not.toMatch(/Confirmed vacant since|Confirmed Vacant/);
    });
  }

  it('gives the inspector who already reported nothing more to press', async () => {
    await mountMatrix('FIELD_INSPECTOR', 'report');
    expect(has('Report vacant')).toBe(false);
    expect(has('Confirm vacant')).toBe(false);
  });

  for (const role of CONFIRMERS) {
    it(`lets ${role} confirm it in place: the reporter's basis and notes, the reporter's day, not asked again`, async () => {
      API.confirmVacancy.mockResolvedValue({
        vacancy: { ...vacancyRow(false), approvedById: 'staff-1', approvedByName: 'Office', approvedAt: THIS_YEAR },
        unit: unitOf(),
        casesResolved: 1,
      });
      await mountMatrix(role, 'report');
      fireEvent.click(screen.getByRole('button', { name: 'Confirm vacant' }));
      expect(page()).toMatch(/Reported by Sami Inspector on .*Confirming lets the owner off the occupancy fee/);
      // The day it was seen empty is shown, not asked: the server keeps the reporter's.
      expect(document.getElementById('vacancy-observed')).toBeNull();
      expect((document.getElementById('vacancy-notes') as HTMLTextAreaElement).value).toBe('Locked, no meter reading');
      const submits = screen.getAllByRole('button', { name: 'Confirm vacant' });
      await act(async () => {
        fireEvent.click(submits[submits.length - 1]!);
      });
      expect(API.confirmVacancy).toHaveBeenCalledTimes(1);
      const body = API.confirmVacancy.mock.calls[0]![3] as Record<string, unknown>;
      expect(body).toEqual({ basis: 'FIELD_INSPECTION', notes: 'Locked, no meter reading' });
      expect(body).not.toHaveProperty('observedAt');
    });
  }

  it('says «reported» in the toast when the server wrote a report, whatever the button said', async () => {
    API.confirmVacancy.mockResolvedValue({ vacancy: vacancyRow(true), unit: unitOf(), casesResolved: 0 });
    await mountMatrix('FIELD_INSPECTOR', 'none');
    fireEvent.click(screen.getByRole('button', { name: 'Report vacant' }));
    fireEvent.click(screen.getByRole('radio', { name: getLabels('en').vacancyBasis.FIELD_INSPECTION }));
    fireEvent.change(document.getElementById('vacancy-notes')!, { target: { value: 'Locked' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send the report' }));
    });
    expect(await screen.findByText(/Unit U02 reported vacant — awaiting the municipality’s confirmation/)).toBeTruthy();
  });

  it('keeps a confirmed vacancy «Confirmed vacant since», and offers nothing over it', async () => {
    await mountMatrix('ADMINISTRATIVE_OFFICER', 'confirmed');
    expect(page()).toContain('Confirmed vacant since');
    expect(page()).not.toContain(en.vacancyReport.pendingTitle);
    expect(has('Confirm vacant')).toBe(false);
  });
});

describe('the words a report is given elsewhere', () => {
  it('a reported flat is never labelled «شاغرة مؤكدة»: the cell is amber and pending, the survey state too', () => {
    STATE.vacancy = 'report';
    const unit = unitOf() as never;
    for (const locale of ['en', 'ar'] as const) {
      const labels = getLabels(locale);
      const badge = cellBadge(unit, labels, locale === 'en');
      expect(badge.variant).toBe('soft-warning');
      expect(surveyStatusLabel(unit, labels, locale === 'en')).not.toBe(labels.surveyStatus.VACANT_CONFIRMED);
    }
    STATE.vacancy = 'confirmed';
    const confirmed = unitOf() as never;
    expect(cellBadge(confirmed, getLabels('ar'), false).variant).toBe('soft-info');
    expect(surveyStatusLabel(confirmed, getLabels('ar'), false)).toBe(getLabels('ar').surveyStatus.VACANT_CONFIRMED);
  });

  it('«Empty» after a tenancy promises an exemption only to a role that confirms', () => {
    const view = (reportsVacancy: boolean) =>
      render(
        providers(
          createElement(AfterTenancyQuestion, {
            value: {},
            onChange: () => undefined,
            reportsVacancy,
            locale: 'en',
          }),
        ),
      );
    view(true);
    expect(page()).toContain(en.vacancyReport.afterTenancy);
    expect(page()).not.toContain('which exempts the owner');
    cleanup();
    view(false);
    expect(page()).toContain('which exempts the owner');
    expect(page()).not.toContain(en.vacancyReport.afterTenancy);
  });
});

describe('«شغور بحاجة إلى تأكيد» shows a report and its reporter', () => {
  it('lists a report as awaiting confirmation, by whom and when, and counts it', async () => {
    STATE.role = 'ADMINISTRATIVE_OFFICER';
    API.getVacanciesToConfirm.mockResolvedValue({
      items: [
        {
          unitId: 'unit-1',
          unitCode: 'U02',
          floor: 2,
          unitStatus: 'VACANT',
          buildingId: 'b-1',
          buildingCode: 'BLD-101',
          buildingName: null,
          parcelNumber: '9101',
          lapsedOn: null,
          awaitingConfirmation: true,
          reportedOn: '2026-12-02',
          officerId: 'staff-9',
          officerName: 'Sami Inspector',
        },
        {
          unitId: 'unit-2',
          unitCode: 'U03',
          floor: 3,
          unitStatus: 'VACANT',
          buildingId: 'b-1',
          buildingCode: 'BLD-101',
          buildingName: null,
          parcelNumber: '9101',
          lapsedOn: '2025-05-01',
          awaitingConfirmation: false,
          reportedOn: null,
          officerId: 'staff-2',
          officerName: 'Rana Officer',
        },
      ],
      total: 2,
      lapsed: 1,
      awaiting: 1,
      seesAll: true,
    });
    render(providers(createElement(VacanciesWorklist, { tenant: 'albazourieh', locale: 'en', adminPath: 'admin-portal' })));
    await screen.findAllByText(/Reported .* — awaiting confirmation/);
    expect(page()).toContain('1 awaiting confirmation');
    expect(page()).toContain('1 lapsed');
    expect(page()).toContain('By Sami Inspector');
    expect(page()).toMatch(/— lapsed/);
  });
});
