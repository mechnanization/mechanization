import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Client } from 'pg';
import {
  FEATURE_KEYS,
  PAYMENT_METHOD,
  REQUEST_STATUS,
  DAMAGE_LEVEL,
  UNIT_STATUS,
  UNIT_STATUS_NOT_STATED,
  municipalToday,
  type StaffRole,
} from '@mechanization/shared-schemas';
import type { RedisCacheService } from '../../../../infrastructure/cache/redis-cache.service';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { DashboardController } from '../../../../presentation/controllers/dashboard.controller';
import { BuildingsService } from '../../buildings/buildings.service';
import { ReportingService, type DashboardAnalytics } from '../reporting.service';
import { DashboardFixture, FIXTURE_SECRETS } from './dashboard-fixture.testing';
import { DashboardStatsService } from './dashboard-stats.service';
import { dashboardStatsParts, dashboardStatsService } from './dashboard-stats-service.testing';
import { visitGrid } from './visit-grid';

/**
 * The dashboard's newer statistics against a real Postgres (docs/dashboard-statistics.md):
 * every breakdown adds up to the total beside it, the durations are the ones worked out by
 * hand, and nothing about a person is in the answer or reaches a role it is not for.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

const SCHEMA = 'tenant_dashboard_stats_spec';
const EMPTY_SCHEMA = 'tenant_dashboard_stats_empty_spec';

/** Redis's behaviour in memory: what goes in comes back as a JSON copy. */
function memoryCache() {
  const store = new Map<string, string>();
  return {
    store,
    get: jest.fn(async (key: string) => (store.has(key) ? JSON.parse(store.get(key)!) : null)),
    set: jest.fn(async (key: string, value: unknown) => void store.set(key, JSON.stringify(value))),
  };
}

const sum = (values: Iterable<number | undefined>) => [...values].reduce<number>((total, value) => total + (value ?? 0), 0);

describeIfDb('the dashboard statistics', () => {
  jest.setTimeout(180_000);

  let client: Client;
  let fixture: DashboardFixture;
  let empty: DashboardFixture;
  const context = new TenantContextService();
  const prisma = new Map<string, ReturnType<typeof tenantTestClient>>();

  const reportingWith = (cache: ReturnType<typeof memoryCache>, stats = dashboardStatsService(context, new EventEmitter2())) =>
    new ReportingService(
      context,
      new EventEmitter2(),
      cache as unknown as RedisCacheService,
      new ConfigService({ DASHBOARD_CACHE_TTL_SECONDS: 60 }),
      stats,
    );
  const within = <T>(schemaName: string, work: () => Promise<T>) =>
    context.run({ tenantId: 't', tenantSlug: 't', schemaName, prisma: prisma.get(schemaName)! }, work);

  let analytics: DashboardAnalytics;

  beforeAll(async () => {
    client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    empty = new DashboardFixture(client, EMPTY_SCHEMA, municipalToday());
    await empty.migrate();
    fixture = new DashboardFixture(client, SCHEMA, municipalToday());
    await fixture.migrate();
    await fixture.seed();
    for (const schema of [SCHEMA, EMPTY_SCHEMA]) prisma.set(schema, tenantTestClient(TEST_DATABASE_URL!, schema));
    analytics = await within(SCHEMA, () => reportingWith(memoryCache()).getAnalytics());
  });

  afterAll(async () => {
    for (const db of prisma.values()) await db.$disconnect();
    await fixture?.drop();
    await empty?.drop();
    await client?.end();
  });

  describe('units', () => {
    it('counts every counted unit once by status, the unrecorded ones included', () => {
      const { byStatus } = analytics.manager.units;
      expect(byStatus).toEqual({ OWNER_OCCUPIED: 1, RENTED: 2, SEASONAL: 1, VACANT: 4, NOT_STATED: 1 });
      expect(sum(Object.values(byStatus))).toBe(analytics.census.unitsTotal);
    });

    it('splits the vacant ones by what stands on record, by the Beirut year', () => {
      const { byStatus, vacancy } = analytics.manager.units;
      expect(vacancy).toEqual({ confirmed: 1, awaiting: 1, neither: 2 });
      expect(sum(Object.values(vacancy))).toBe(byStatus.VACANT);
    });

    it('counts a unit with no type under its base type', async () => {
      const { rows } = await client.query<{ id: string; isSystem: boolean; baseType: string }>(
        `SELECT id, "isSystem", "baseType" FROM "${SCHEMA}".unit_types`,
      );
      const idOf = (baseType: string, isSystem: boolean) =>
        rows.find((type) => type.baseType === baseType && type.isSystem === isSystem)!.id;
      expect(analytics.census.unitsByTypeId).toEqual({
        [idOf('APARTMENT', true)]: 7,
        [idOf('APARTMENT', false)]: 1,
        [idOf('SHOP', true)]: 1,
      });
      expect(sum(Object.values(analytics.census.unitsByTypeId))).toBe(analytics.census.unitsTotal);
    });
  });

  describe('collection', () => {
    it('adds up by due year, per currency, to the billed and collected totals', () => {
      const { byYear } = analytics.manager.collection;
      expect(byYear).toEqual([
        { year: 2020, currency: 'LBP', billed: 700, collected: 100 },
        // 800 less the 600 written off, 250 and 150.
        { year: 2025, currency: 'LBP', billed: 600, collected: 550 },
        // The cancelled 500 is not billed.
        { year: 2026, currency: 'LBP', billed: 2000, collected: 1300 },
        { year: 2026, currency: 'USD', billed: 50, collected: 20 },
      ]);
      expect(sum(byYear.map((row) => row.billed))).toBe(analytics.billedTotal);
      expect(sum(byYear.map((row) => row.collected))).toBe(analytics.collectedTotal);
    });

    it('nets a reversal out of its method, and differs from what bills were paid by the credits', () => {
      const { byMethod } = analytics.manager.collection;
      expect(byMethod).toEqual([
        { method: 'CASH', currency: 'LBP', collected: 1500 },
        { method: 'CASH', currency: 'USD', collected: 20 },
        { method: 'COLLECTOR', currency: 'LBP', collected: 200 },
        { method: 'WHISH_MONEY', currency: 'LBP', collected: 300 },
      ]);
      const raised = 150;
      const applied = 100;
      expect(sum(byMethod.map((row) => row.collected))).toBe(analytics.collectedTotal + raised - applied);
    });
  });

  it('requests: the whole wait, the office’s own part of it, and the oldest still open', () => {
    expect(analytics.manager.requests).toEqual({
      byStatus: { COMPLETED: 2, CANCELLED: 1, IN_REVIEW: 1, AWAITING_PAYMENT: 1 },
      averageTurnaroundDays: 3.5,
      averageProcessingDays: 3,
      open: 2,
      oldestOpenDays: 10,
    });
  });

  it('answers an empty municipality with zeros and no averages', async () => {
    const { census, manager } = await within(EMPTY_SCHEMA, () => reportingWith(memoryCache()).getAnalytics());
    expect(census.unitsByTypeId).toEqual({});
    expect(manager).toEqual({
      units: { byStatus: {}, vacancy: { confirmed: 0, awaiting: 0, neither: 0 }, feeExempt: 0, withoutArea: 0 },
      collection: { byYear: [], byMethod: [] },
      requests: { byStatus: {}, averageTurnaroundDays: null, averageProcessingDays: null, open: 0, oldestOpenDays: null },
      damage: { byLevel: {}, neverAssessed: 0, uninhabitableUnits: 0 },
      survey: { byZone: [], noZone: { units: 0, surveyed: 0 } },
      visits: { weeks: visitGrid(municipalToday(), new Map()), visits: 0, noAnswer: 0, registrations: 0, averagePerInspectorWeek: null },
      nonResidents: { abroad: 0, elsewhereInLebanon: 0, notAsked: 0 },
      arrears: { byYear: [] },
      treasury: { active: false },
    });
  });

  it('reads one snapshot: a unit added between two queries is in neither figure', async () => {
    const buildingId = await empty.client
      .query(`SET search_path TO "${EMPTY_SCHEMA}", public`)
      .then(() => empty.building('A'));
    class UnitAddedMidway extends DashboardStatsService {
      override async read() {
        await empty.unit(buildingId, 'RENTED');
        return super.read();
      }
    }
    const read = () => within(EMPTY_SCHEMA, () => reportingWith(memoryCache(), new UnitAddedMidway(...dashboardStatsParts(context, new EventEmitter2()))).getAnalytics());
    const first = await read();
    expect([first.census.unitsTotal, first.census.unitsByTypeId, first.manager.units.byStatus]).toEqual([0, {}, {}]);
    // The second read sees the first one's unit, so the write above did land.
    expect((await read()).manager.units.byStatus).toEqual({ RENTED: 1 });
  });

  describe('privacy', () => {
    /** Every key the section may have. A new one fails here until someone checks it cannot hold a person. */
    const ALLOWED_KEYS = new Set<string>([
      ...['units', 'byStatus', 'vacancy', 'confirmed', 'awaiting', 'neither', 'feeExempt', 'withoutArea'],
      ...['collection', 'byYear', 'byMethod', 'year', 'method', 'currency', 'billed', 'collected'],
      ...['requests', 'averageTurnaroundDays', 'averageProcessingDays', 'open', 'oldestOpenDays'],
      ...['damage', 'byLevel', 'neverAssessed', 'uninhabitableUnits'],
      ...['survey', 'byZone', 'noZone', 'code', 'name', 'units', 'surveyed'],
      ...['visits', 'weeks', 'startsOn', 'days', 'noAnswer', 'registrations', 'averagePerInspectorWeek'],
      ...['nonResidents', 'abroad', 'elsewhereInLebanon', 'notAsked'],
      ...['arrears', 'cancelled', 'writtenOff', 'owed', 'waiting'],
      ...['treasury', 'active', 'wallets', 'type', 'balance', 'heldByCollectors', 'amount', 'pendingExpenseRequests'],
      ...['byMonth', 'months', 'month', 'income', 'expenses', 'lastCount', 'date', 'expected', 'counted', 'difference'],
      ...DAMAGE_LEVEL,
      ...UNIT_STATUS,
      UNIT_STATUS_NOT_STATED,
      ...REQUEST_STATUS,
    ]);
    /** Migration 0073's four, the only wallets the fixture has beside the collector's custody. */
    const SEEDED_WALLETS = ['صندوق النقد — ليرة', 'صندوق النقد — دولار', 'حساب Whish — ليرة', 'حساب Whish — دولار'];
    const ALLOWED_TEXT = new Set<string>([
      ...[...PAYMENT_METHOD, 'LBP', 'USD', 'CASH_SAFE', 'WHISH_ACCOUNT'],
      ...visitGrid(municipalToday(), new Map()).map((week) => week.startsOn),
      municipalToday(),
      ...SEEDED_WALLETS,
    ]);
    const MONTH = /^\d{4}-\d{2}$/;

    it('has only the keys and the words it is known to have', () => {
      const keys: string[] = [];
      const text: string[] = [];
      JSON.stringify(analytics.manager, function (this: unknown, key: string, value: unknown) {
        if (key && !Array.isArray(this)) keys.push(key);
        if (typeof value === 'string') text.push(value);
        return value;
      });
      expect(keys.filter((key) => !ALLOWED_KEYS.has(key))).toEqual([]);
      expect(text.filter((word) => !ALLOWED_TEXT.has(word) && !MONTH.test(word))).toEqual([]);
    });

    it('carries no person, number or wallet from the rows it counted', () => {
      const answer = JSON.stringify(analytics);
      for (const secret of Object.values(FIXTURE_SECRETS)) expect(answer).not.toContain(secret);
    });
  });

  it('an answer cached for a manager reaches an auditor without the manager section', async () => {
    const cache = memoryCache();
    const controller = new DashboardController(reportingWith(cache), {} as BuildingsService);
    const readAs = (role: StaffRole) =>
      within(SCHEMA, () => controller.analytics([...FEATURE_KEYS], { id: 'x', role }));

    expect((await readAs('SUPER_ADMIN')).manager).toEqual(analytics.manager);
    const auditor = await readAs('AUDITOR');
    expect(cache.set).toHaveBeenCalledTimes(1);
    expect(auditor).not.toHaveProperty('manager');
    expect(auditor.census).toEqual(analytics.census);
    // And back: the auditor's read did not strip the cached copy.
    expect((await readAs('VIEWER')).manager).toEqual(analytics.manager);
  });
});
