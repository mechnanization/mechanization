import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { FeeNoticePreviewInput } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { feeServices } from './fee-services.testing';
import type { FeeNoticesService } from './fee-notices.service';

/**
 * The preview on a town the size of a municipality (BF-33's performance budget): how long each call takes on
 * `PREVIEW_SCALE` households, every one an owner with a flat of their own in a building the census has counted.
 *
 * Measured, not asserted tightly: the preview re-plans the whole notice on every call (it keeps nothing between pages),
 * so what matters is the number, which this prints and the plan records (docs/billing-charges-plan.md §5.2). The
 * assertions are a loose ceiling that only a change of order of magnitude would break.
 *
 * Runs only when both \`TEST_DATABASE_URL\` and \`PREVIEW_SCALE\` are set (a thousand households and up; 5,000 for the
 * budget), so the ordinary suite stays fast:
 *
 *   PREVIEW_SCALE=5000 TEST_DATABASE_URL=postgresql://test:test@127.0.0.1:5440/test \\
 *     npx jest --runInBand fee-preview-scale
 *
 * Never point it at a database that holds anything: it drops and rebuilds its own schema in it.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCALE = Number(process.env.PREVIEW_SCALE ?? 0);
const SCHEMA = 'tenant_fee_preview_scale_spec';
const describeIfScale = TEST_DATABASE_URL && SCALE >= 1_000 ? describe : describe.skip;

jest.setTimeout(30 * 60_000);
const UNITS_PER_BUILDING = 10;

describeIfScale(`the notice preview on ${SCALE} households`, () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let feeNotices: FeeNoticesService;
  const officerId = randomUUID();
  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-fps', tenantSlug: 'fps', schemaName: SCHEMA, prisma: db }, work);

  const timings: Record<string, number> = {};
  async function timed<T>(label: string, work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    const result = await work();
    timings[label] = Math.round(performance.now() - started);
    return result;
  }

  const notice: FeeNoticePreviewInput = {
    title: 'رسم المسقفات',
    amount: 1_000,
    basis: 'PER_AREA',
    bearer: 'OCCUPANT',
    frequency: 'ANNUALLY',
    targetType: 'ALL_CITIZENS',
    dueDate: '2026-12-31',
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    ({ feeNotices } = feeServices(
      context,
      new EventEmitter2(),
      {} as never,
      { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined), invalidatePrefix: jest.fn().mockResolvedValue(undefined) } as never,
      {} as never,
      {} as never,
    ));

    await db.user.create({
      data: { id: officerId, kind: 'STAFF', tenantSlug: 'fps', email: `officer-${officerId}@fps.gov.lb`, firstName: 'سارة', lastName: 'المحاسبة', role: 'ACCOUNTANT' as never },
    });

    // The town, written in bulk: one building per ten households, one flat each, one owner each.
    const buildingCount = Math.ceil(SCALE / UNITS_PER_BUILDING);
    const buildings = Array.from({ length: buildingCount }, (_, index) => ({
      id: randomUUID(),
      parcelNumber: String(1_000 + index),
      codeSuffix: 'A',
      code: `A1-${1_000 + index}-A`,
      structureType: 'MIXED_USE' as never,
      floorsCount: 3,
      createdById: officerId,
    }));
    await db.building.createMany({ data: buildings });

    const households = Array.from({ length: SCALE }, (_, index) => {
      const building = buildings[Math.floor(index / UNITS_PER_BUILDING)]!;
      return {
        index,
        building,
        citizenId: randomUUID(),
        registrationId: randomUUID(),
        cardId: randomUUID(),
        unitId: randomUUID(),
        area: 60 + (index % 14) * 10,
      };
    });
    const chunk = <T>(rows: T[], size = 2_000) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
    for (const rows of chunk(households)) {
      await db.user.createMany({
        data: rows.map((row) => ({ id: row.citizenId, kind: 'CITIZEN' as const, tenantSlug: 'fps', firstName: `مواطن${row.index}`, lastName: 'الاختبار' })),
      });
      await db.registration.createMany({
        data: rows.map((row) => ({ id: row.registrationId, citizenId: row.citizenId, referenceNumber: `FPS-${row.registrationId}`, createdById: officerId })),
      });
      await db.unit.createMany({
        data: rows.map((row) => ({
          id: row.unitId,
          buildingId: row.building.id,
          unitCode: String(row.index % UNITS_PER_BUILDING).padStart(4, '0'),
          floor: Math.floor((row.index % UNITS_PER_BUILDING) / 4),
          sequence: row.index % UNITS_PER_BUILDING,
          unitType: 'APARTMENT' as never,
          unitArea: row.area,
          unitStatus: 'OWNER_OCCUPIED' as never,
          surveyStatus: 'COMPLETE' as never,
        })),
      });
      await db.propertyEntry.createMany({
        data: rows.map((row) => ({
          id: row.cardId,
          registrationId: row.registrationId,
          occupancyType: 'OWNER' as never,
          propertyType: 'BUILDING' as never,
          buildingId: row.building.id,
          propertyNumber: row.building.parcelNumber,
        })),
      });
      await db.buildingUnit.createMany({
        data: rows.map((row) => ({
          propertyEntryId: row.cardId,
          unitId: row.unitId,
          unitType: 'APARTMENT' as never,
          unitArea: row.area,
          unitStatus: 'OWNER_OCCUPIED' as never,
        })),
      });
      await db.unitOccupancy.createMany({
        data: rows.map((row) => ({ unitId: row.unitId, citizenId: row.citizenId, role: 'OWNER' as never, registrationId: row.registrationId })),
      });
    }
    // A zone over the first fifth of the parcels, so the grouping by zone has something to group.
    await db.zone.create({
      data: { name: 'قطاع الاختبار', code: 'SEC-S', parcelNumbers: buildings.slice(0, Math.ceil(buildingCount / 5)).map((b) => b.parcelNumber) },
    });
  }, 30 * 60_000);

  afterAll(async () => {
    console.log(`PREVIEW SCALE ${SCALE} households (ms): ${JSON.stringify(timings)}`);
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, 120_000);

  it('previews a town-wide notice, and every figure adds up', async () => {
    const preview = await timed('previewNotice', () => within(() => feeNotices.previewNotice(notice)));
    expect(preview.people.charged).toBe(SCALE);
    expect(preview.breakdowns.byUnitType).toEqual([{ key: 'APARTMENT', units: SCALE, amount: preview.expectedRevenue }]);
    expect(preview.breakdowns.byZone.reduce((sum, row) => sum + row.amount, 0)).toBe(preview.expectedRevenue);
    expect(timings.previewNotice).toBeLessThan(120_000);
  });

  it('pages the payers, reads one payer’s charges, and lists the units left out', async () => {
    const first = await timed('previewPayers (page 1)', () => within(() => feeNotices.previewPayers({ notice, limit: 25, offset: 0 })));
    expect(first.total).toBe(SCALE);
    await timed('previewPayers (a search)', () => within(() => feeNotices.previewPayers({ notice, search: 'مواطن42', limit: 25, offset: 0 })));
    const exported = await timed('previewPayersExport', () => within(() => feeNotices.previewPayersExport({ notice })));
    expect(exported.items).toHaveLength(SCALE);
    expect(exported.total).toBe(SCALE);
    expect(exported.items[0]).toEqual(first.items[0]);
    await timed('previewPayerCharges', () => within(() => feeNotices.previewPayerCharges({ notice }, first.items[0]!.citizenId)));
    // A notice that leaves a lot out: a vacant-only notice charges none of the owner-occupied flats.
    const vacant = { ...notice, unitStates: ['VACANT'] } as FeeNoticePreviewInput;
    const left = await timed('previewLeftOut', () => within(() => feeNotices.previewLeftOut({ notice: vacant, reason: 'OUT_OF_SCOPE', limit: 25, offset: 0 })));
    expect(left.total).toBe(SCALE);
    for (const label of ['previewPayers (page 1)', 'previewPayers (a search)', 'previewPayersExport', 'previewPayerCharges', 'previewLeftOut']) {
      expect(timings[label]).toBeLessThan(120_000);
    }
  });
});
