import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { DAMAGE_LEVEL, daysBetween, municipalToday } from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { BuildingsService } from '../../buildings/buildings.service';
import { REGISTRATION_VISIT_NOTE } from '../../buildings/registration-visit';
import { ReportingService, type DashboardAnalytics } from '../reporting.service';
import { DashboardFixture } from './dashboard-fixture.testing';
import { DashboardStatsService } from './dashboard-stats.service';
import { gridStart } from './visit-grid';

/**
 * The dashboard's field-work statistics against a real Postgres (docs/dashboard-statistics.md,
 * batch 2): damage, survey by zone, visits and non-resident files. Each part is compared whole,
 * so a name, an id or a note that joined one would fail here.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const SCHEMA = 'tenant_dashboard_field_spec';

describeIfDb('the dashboard’s field-work statistics', () => {
  jest.setTimeout(180_000);

  const today = municipalToday();
  const context = new TenantContextService();
  let client: Client;
  let fixture: DashboardFixture;
  let prisma: ReturnType<typeof tenantTestClient>;
  let analytics: DashboardAnalytics;

  /** A day `offset` days from the grid's first Monday. */
  const gridDay = (offset: number) => new Date(Date.parse(gridStart(today)) + offset * 86_400_000).toISOString().slice(0, 10);

  async function seedCensus() {
    // «20» is in two zones, which the zone service refuses and the database does not.
    await fixture.put('zones', { name: 'القطاع 1', code: 'Z-1', parcelNumbers: ['10'] });
    await fixture.put('zones', { name: 'القطاع 2', code: 'Z-2', parcelNumbers: ['20'] });
    await fixture.put('zones', { name: 'القطاع 3', code: 'Z-3', parcelNumbers: ['20', '30'] });

    const acrossTwoZones = await fixture.building('A', { parcelNumber: '10', sharedParcelNumbers: ['20'] });
    const repaired = await fixture.building('B', { parcelNumber: '20' });
    const unjudged = await fixture.building('C', { parcelNumber: '20' });
    const neverAssessed = await fixture.building('D', { parcelNumber: '99' });
    const demolished = await fixture.building('E', { parcelNumber: '10', lifecycleStatus: 'DEMOLISHED' });

    const exempt = { feeExemption: 'PLACE_OF_WORSHIP', feeExemptedAt: '2026-01-01' };
    const evacuated = await fixture.unit(acrossTwoZones, 'VACANT', { surveyStatus: 'COMPLETE', unitArea: 100 });
    await fixture.unit(acrossTwoZones, 'RENTED', { surveyStatus: 'NOT_SURVEYED', ...exempt });
    await fixture.unit(repaired, 'VACANT', {
      surveyStatus: 'VACANT_CONFIRMED',
      ...exempt,
      feeExemptionValidUntil: today,
    });
    await fixture.unit(repaired, 'RENTED', {
      surveyStatus: 'DEMOLISHED',
      ...exempt,
      feeExemptionValidUntil: gridDay(0),
    });
    const held = await fixture.unit(unjudged, 'RENTED', { surveyStatus: 'REFUSED' });
    await fixture.unit(neverAssessed, 'RENTED', { surveyStatus: 'COMPLETE' });
    // Not counted: a structural level, and a unit of a demolished building.
    await fixture.unit(neverAssessed, null, { unitType: 'PILOTIS', surveyStatus: 'COMPLETE' });
    await fixture.unit(demolished, 'RENTED', { surveyStatus: 'COMPLETE', ...exempt });

    const reading = (target: { buildingId: string } | { unitId: string }, level: string, day: string, habitable: boolean | null) =>
      fixture.put('damage_assessments', { ...target, level, habitable, assessedAt: `${day}T09:00:00Z` });
    await reading({ buildingId: acrossTwoZones }, 'RESTRICTED_USE', '2026-01-01', true);
    await reading({ unitId: evacuated }, 'UNSAFE_EVACUATE', '2026-02-01', false);
    await reading({ buildingId: repaired }, 'TOTAL_COLLAPSE', '2026-01-01', false);
    await reading({ buildingId: repaired }, 'NOT_AFFECTED', '2026-02-01', true);
    // «غير مصنّف» with no answer is the current level, and does not lift what the reading before it found.
    await reading({ unitId: held }, 'RESTRICTED_USE', '2026-01-01', false);
    await reading({ unitId: held }, 'UNCLASSIFIED', '2026-02-01', null);
    await reading({ buildingId: demolished }, 'TOTAL_COLLAPSE', '2026-01-01', false);
    return evacuated;
  }

  async function seedVisits(unitId: string) {
    const inspector = (name: string) =>
      fixture.put('users', { tenantSlug: 'x', kind: 'STAFF', role: 'FIELD_INSPECTOR', firstName: name, lastName: 'تجريبي', email: `${randomUUID()}@example.test` });
    const first = await inspector('مفتّش أول');
    const second = await inspector('مفتّش ثانٍ');
    const visit = (officerId: string | null, visitedAt: string, outcome: string, row: Record<string, unknown> = {}) =>
      fixture.put('unit_visits', { unitId, officerId, visitedAt, outcome, ...row });

    // Before the grid; then 22:30 UTC the same Sunday, already its first Monday in Beirut.
    await visit(first, `${gridDay(-1)} 12:00:00`, 'VISITED_NO_ANSWER');
    await visit(first, `${gridDay(-1)} 22:30:00`, 'VISITED_NO_ANSWER');
    await visit(first, `${gridDay(2)} 10:00:00`, 'COMPLETE', { notes: 'ملاحظة' });
    await visit(first, `${gridDay(8)} 10:00:00`, 'REFUSED');
    await visit(second, `${gridDay(8)} 10:00:00`, 'VISITED_NO_ANSWER');
    // The registration's own words, typed on the visit form: its retry key says it was logged at a door.
    await visit(second, `${gridDay(8)} 11:00:00`, 'COMPLETE', { notes: REGISTRATION_VISIT_NOTE, clientRequestId: randomUUID() });
    // By an officer who has since been deleted: a visit, and nobody's average.
    await visit(null, `${gridDay(9)} 10:00:00`, 'PARTIAL');
    await visit(first, `${gridDay(10)} 10:00:00`, 'COMPLETE', { notes: REGISTRATION_VISIT_NOTE });
    await visit(second, `${today} 08:00:00`, 'COMPLETE');
  }

  async function seedNonResidents() {
    const file = (livesAbroad: boolean | null, residence = 'NON_RESIDENT_OWNER') =>
      fixture.put('users', { tenantSlug: 'x', kind: 'CITIZEN', firstName: 'ملف', lastName: 'تجريبي', residence, livesAbroad });
    const abroad = await file(true);
    const merged = await file(true);
    const separatedAgain = await file(false);
    await file(null);
    await file(null, 'RESIDENT');
    await file(null, 'ESTATE');
    const merge = (absorbedId: string, row: Record<string, unknown> = {}) =>
      fixture.put('citizen_merges', { survivorId: abroad, absorbedId, reason: 'x', footprint: '{}', ...row });
    await merge(merged);
    await merge(separatedAgain, { undoneAt: '2026-02-01', undoReason: 'x' });
  }

  beforeAll(async () => {
    client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    fixture = new DashboardFixture(client, SCHEMA, today);
    await fixture.migrate();
    await client.query('SET session_replication_role = replica');
    await seedVisits(await seedCensus());
    await seedNonResidents();
    await client.query('SET session_replication_role = DEFAULT');

    prisma = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    const events = new EventEmitter2();
    const reporting = new ReportingService(
      context,
      events,
      { get: async () => null, set: async () => undefined } as never,
      new ConfigService({ DASHBOARD_CACHE_TTL_SECONDS: 60 }),
      new DashboardStatsService(context, new BuildingsService(context, events)),
    );
    analytics = await context.run({ tenantId: 't', tenantSlug: 't', schemaName: SCHEMA, prisma }, () => reporting.getAnalytics());
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await fixture?.drop();
    await client?.end();
  });

  it('damage: every building once, at the newest reading on it or on a unit of it', () => {
    const { damage } = analytics.manager;
    expect(damage).toEqual({
      byLevel: { UNSAFE_EVACUATE: 1, NOT_AFFECTED: 1, UNCLASSIFIED: 1, TOTAL_COLLAPSE: 1 },
      neverAssessed: 1,
      // The evacuated flat, and the one a later «غير مصنّف» did not release. Not the demolished building's.
      uninhabitableUnits: 2,
    });
    const counted = Object.values(damage.byLevel).reduce((total, count) => total + count, damage.neverAssessed);
    expect(counted).toBe(analytics.census.buildings);
  });

  it('damage: the retired level cannot be stored, and is none of the levels counted', async () => {
    const { rows } = await client.query<{ id: string }>(`SELECT id FROM "${SCHEMA}".buildings LIMIT 1`);
    await expect(
      client.query(`INSERT INTO "${SCHEMA}".damage_assessments (id, "buildingId", level) VALUES ($1, $2, 'UNINHABITABLE')`, [randomUUID(), rows[0]!.id]),
    ).rejects.toThrow(/damage_assessments_level_not_retired/);
    expect(Object.keys(analytics.manager.damage.byLevel).filter((level) => !(DAMAGE_LEVEL as readonly string[]).includes(level))).toEqual([]);
  });

  it('survey: a building on two zones’ parcels counts once, and the zones add up to the census', () => {
    const { survey } = analytics.manager;
    expect(survey).toEqual({
      byZone: [
        { code: 'Z-1', name: 'القطاع 1', units: 2, surveyed: 1 },
        { code: 'Z-2', name: 'القطاع 2', units: 3, surveyed: 1 },
        { code: 'Z-3', name: 'القطاع 3', units: 0, surveyed: 0 },
      ],
      noZone: { units: 1, surveyed: 1 },
    });
    const rows = [...survey.byZone, survey.noZone];
    expect(rows.reduce((total, row) => total + row.units, 0)).toBe(analytics.census.unitsTotal);
    expect(rows.reduce((total, row) => total + row.surveyed, 0)).toBe(analytics.census.unitsSurveyed);
  });

  it('units: an exemption holds to its last day, and a unit with no area is counted whatever its survey', () => {
    expect(analytics.manager.units).toMatchObject({ feeExempt: 2, withoutArea: 5 });
  });

  it('visits: Beirut days, registrations apart, and an average over the weeks each inspector went out', () => {
    const weekday = daysBetween(gridDay(28), today);
    const thisWeek = Array.from({ length: 7 }, (_, day) => (day > weekday ? null : day === weekday ? 1 : 0));
    expect(analytics.manager.visits).toEqual({
      weeks: [
        { startsOn: gridDay(0), days: [1, 0, 1, 0, 0, 0, 0] },
        { startsOn: gridDay(7), days: [0, 3, 1, 0, 0, 0, 0] },
        { startsOn: gridDay(14), days: [0, 0, 0, 0, 0, 0, 0] },
        { startsOn: gridDay(21), days: [0, 0, 0, 0, 0, 0, 0] },
        { startsOn: gridDay(28), days: thisWeek },
      ],
      visits: 7,
      noAnswer: 2,
      registrations: 1,
      // Six visits with an inspector, over four weeks of one inspector's work.
      averagePerInspectorWeek: 1.5,
    });
  });

  it('non-resident files: by the answer, without one merged into another', () => {
    expect(analytics.manager.nonResidents).toEqual({ abroad: 1, elsewhereInLebanon: 1, notAsked: 1 });
  });
});
