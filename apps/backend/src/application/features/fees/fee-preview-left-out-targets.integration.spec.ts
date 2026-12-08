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
 * «ما لا يُحتسب» for what a notice does not aim at (BF-33), through the real preview: the units a reached person holds
 * outside the place, of a kind or type not ticked, not chosen, or of a type nobody confirmed, each once under its reason.
 *
 * The town, synthetic: one person holds a shop and an office on parcel 100, an apartment on 200 and a shop on 300; the
 * office was never given a type. A second holds an untyped office alone. «مسجد» is a default type on the base OFFICE.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_fee_left_out_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('what a notice does not aim at, in the preview (BF-33)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let feeNotices: FeeNoticesService;
  const officerId = randomUUID();
  const mixed = randomUUID();
  const officeOnly = randomUUID();
  let zone = '';
  let mosqueType = '';
  const units = { shop100: '', office100: '', flat200: '', shop300: '', officeAlone: '' };

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-lo', tenantSlug: 'lo', schemaName: SCHEMA, prisma: db }, work);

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
      data: { id: officerId, kind: 'STAFF', tenantSlug: 'lo', email: `accountant-${officerId}@lo.gov.lb`, firstName: 'سارة', lastName: 'المحاسبة', role: 'ACCOUNTANT' as never },
    });
    mosqueType = (await db.unitTypeEntry.findFirstOrThrow({ where: { nameAr: 'مسجد' }, select: { id: true } })).id;

    const building = (parcel: string) =>
      db.building.create({ data: { parcelNumber: parcel, codeSuffix: 'A', code: `A1-${parcel}-A`, structureType: 'MIXED_USE' as never, floorsCount: 1, createdById: officerId } });
    const unit = (buildingId: string, code: string, sequence: number, unitType: string) =>
      db.unit.create({
        data: { buildingId, unitCode: code, floor: 0, sequence, unitType: unitType as never, unitArea: 50, unitStatus: 'OWNER_OCCUPIED' as never, surveyStatus: 'COMPLETE' as never },
      });
    const b100 = await building('100');
    const b200 = await building('200');
    const b300 = await building('300');
    const b400 = await building('400');
    units.shop100 = (await unit(b100.id, '0001', 1, 'SHOP')).id;
    units.office100 = (await unit(b100.id, '0002', 2, 'OFFICE')).id;
    units.flat200 = (await unit(b200.id, '0001', 1, 'APARTMENT')).id;
    units.shop300 = (await unit(b300.id, '0001', 1, 'SHOP')).id;
    units.officeAlone = (await unit(b400.id, '0001', 1, 'OFFICE')).id;

    const holder = async (citizenId: string, held: Array<{ buildingId: string; parcel: string; unitId: string; unitType: string }>) => {
      await db.user.create({ data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'lo', firstName: 'مالك', lastName: 'الاختبار' } });
      const registration = await db.registration.create({ data: { citizenId, referenceNumber: `LO-${randomUUID()}`, createdById: officerId } });
      for (const unitHeld of held) {
        const entry = await db.propertyEntry.create({
          data: {
            registrationId: registration.id,
            occupancyType: 'OWNER' as never,
            propertyType: 'BUILDING' as never,
            propertyNumber: unitHeld.parcel,
            buildingId: unitHeld.buildingId,
          },
        });
        await db.buildingUnit.create({
          data: { propertyEntryId: entry.id, unitId: unitHeld.unitId, unitType: unitHeld.unitType as never, unitArea: 50, unitStatus: 'OWNER_OCCUPIED' as never },
        });
        await db.unitOccupancy.create({ data: { unitId: unitHeld.unitId, citizenId, role: 'OWNER' as never, registrationId: registration.id } });
      }
    };
    await holder(mixed, [
      { buildingId: b100.id, parcel: '100', unitId: units.shop100, unitType: 'SHOP' },
      { buildingId: b100.id, parcel: '100', unitId: units.office100, unitType: 'OFFICE' },
      { buildingId: b200.id, parcel: '200', unitId: units.flat200, unitType: 'APARTMENT' },
      { buildingId: b300.id, parcel: '300', unitId: units.shop300, unitType: 'SHOP' },
    ]);
    await holder(officeOnly, [{ buildingId: b400.id, parcel: '400', unitId: units.officeAlone, unitType: 'OFFICE' }]);
    zone = (await db.zone.create({ data: { name: 'قطاع ١٠٠', code: 'LO-1', parcelNumbers: ['100'] } })).id;
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  const base: FeeNoticePreviewInput = {
    title: 'رسم',
    amount: 100_000,
    basis: 'PER_UNIT',
    bearer: 'OCCUPANT',
    frequency: 'ANNUALLY',
    targetType: 'BUILDING_CATEGORY',
    dueDate: '2026-03-31',
  };
  const preview = (over: Partial<FeeNoticePreviewInput>) => within(() => feeNotices.previewNotice({ ...base, ...over }));
  const counts = (result: Awaited<ReturnType<typeof preview>>) => Object.fromEntries(result.leftOut.map((row) => [row.reason, row.units]));

  it('lists the units outside the place, and the ones of a kind not ticked within it', async () => {
    const result = await preview({ zoneIds: [zone], targetCategory: 'SHOP' });
    expect(result.billedCitizens).toBe(1);
    // The units charged, each once, as the preview counts them (BF-34): the screen adds nothing up.
    expect(result.chargedUnits).toBe(1);
    // Outside the sector: the flat on 200 and the shop on 300. Inside it, not a shop: the office on 100.
    expect(counts(result)).toEqual({ OUTSIDE_PLACE: 2, NOT_TICKED: 1 });
  });

  it('counts the units a notice charges once each, and none under FLAT, which charges a person', async () => {
    expect((await preview({ zoneIds: [zone] })).chargedUnits).toBe(2);
    expect((await preview({})).chargedUnits).toBe(5);
    expect((await preview({ basis: 'FLAT', amount: 50_000, targetCategory: 'SHOP' })).chargedUnits).toBeNull();
  });

  it('lists each unit once under one reason, whatever the number of people who reach it', async () => {
    const result = await preview({ targetCategory: 'SHOP' });
    expect(counts(result)).toEqual({ NOT_TICKED: 2 });
    const page = await within(() => feeNotices.previewLeftOut({ notice: { ...base, targetCategory: 'SHOP' }, reason: 'NOT_TICKED', limit: 10, offset: 0 }));
    expect(page.total).toBe(2);
    expect(page.items.map((row) => row.propertyNumber).sort()).toEqual(['100', '200']);
  });

  it('reaches the holder of a unit nobody typed on a ticked custom type’s base, and says its type is unconfirmed', async () => {
    const result = await preview({ unitTypeIds: [mosqueType] });
    // Nobody is billed: no unit is typed «مسجد». Both holders are told which of their units might be.
    expect(result.billedCitizens).toBe(0);
    expect(result.targetedCitizens).toBe(2);
    expect(counts(result)).toMatchObject({ UNCONFIRMED_TYPE: 2 });
    expect(result.people.notBilledByReason).toEqual(expect.arrayContaining([{ reason: 'UNCONFIRMED_TYPE', count: 2 }]));
  });

  it('lists a person’s units the notice to him did not choose', async () => {
    const result = await preview({ targetType: 'INDIVIDUAL_CITIZEN', targetCitizenId: mixed, unitIds: [units.shop100] });
    expect(result.billedCitizens).toBe(1);
    expect(counts(result)).toEqual({ NOT_CHOSEN: 3 });
  });

  it('tells a pasted parcel nobody holds, besides the units outside the place', async () => {
    const result = await preview({ propertyNumbers: ['100', '999'] });
    expect(result.notCharged.parcelsWithNothing).toEqual(['999']);
    expect(counts(result)).toEqual({ OUTSIDE_PLACE: 2 });
  });

  it('leaves what a notice aimed at everything reports as before: nothing is left out for not being aimed at', async () => {
    const result = await preview({ targetType: 'ALL_CITIZENS' });
    expect(Object.keys(counts(result)).filter((reason) => ['NOT_TICKED', 'UNCONFIRMED_TYPE', 'OUTSIDE_PLACE', 'NOT_CHOSEN'].includes(reason))).toEqual([]);
  });
});
