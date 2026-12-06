import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { CreateFeeNotice, FeeNoticePreviewInput } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { feeServices } from './fee-services.testing';
import type { FeeNoticesService } from './fee-notices.service';
import type { RecurringBillingService } from './recurring-billing.service';

/**
 * A notice aimed at a place, against a real tenant schema (BF-26, D12): sectors (`Zone.parcelNumbers`) and/or a pasted list of
 * أرقام عقارات, intersecting the kinds and states. The preview, the issue and the nightly run read the same place, and a
 * sector is read as it stands each period.
 *
 * The town, synthetic. Parcel 100: a building with a rented shop (its landlord and its tenant), and an office. Parcel 200: a
 * house on a census flat. Parcel 300: land, card only. Parcel 400: a flat that is only on its owner's card. Parcel 500, in no
 * sector: a building with a shop. Parcel 600: a shop on a card typed in Arabic digits. Sector A lists 100 and 200, B lists
 * 200 and 300 (so 200 is in two), C lists 400 and 600.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_fee_place_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;
const RATE = 100_000;

describeIfDb('a notice aimed at a place (BF-26)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let feeNotices: FeeNoticesService;
  let recurringBilling: RecurringBillingService;
  const officerId = randomUUID();
  const actor = { id: officerId, role: 'ACCOUNTANT' as const };
  const people = {
    landlord: randomUUID(),
    tenant: randomUUID(),
    office: randomUUID(),
    house: randomUUID(),
    land: randomUUID(),
    cardFlat: randomUUID(),
    shop500: randomUUID(),
    arabic: randomUUID(),
  };
  const zones = { a: '', b: '', c: '' };

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-pl', tenantSlug: 'pl', schemaName: SCHEMA, prisma: db }, work);

  async function building(parcel: string, structureType: string) {
    return db.building.create({
      data: { parcelNumber: parcel, codeSuffix: 'A', code: `A1-${parcel}-A`, structureType: structureType as never, floorsCount: 1, createdById: officerId },
    });
  }
  async function unit(buildingId: string, code: string, sequence: number, unitType: string, unitStatus: string) {
    return db.unit.create({
      data: {
        buildingId,
        unitCode: code,
        floor: 0,
        sequence,
        unitType: unitType as never,
        unitArea: 50,
        unitStatus: unitStatus as never,
        surveyStatus: 'COMPLETE' as never,
      },
    });
  }
  /** A citizen with one card and its lines; a line on a census unit also gets that person's occupancy. */
  async function holder(
    citizenId: string,
    card: { propertyType: string; occupancyType: string; propertyNumber: string; buildingId?: string; unitType?: string; unitArea?: number },
    lines: Array<{ unitId: string | null; unitType: string; unitStatus: string }> = [],
  ) {
    await db.user.create({ data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'pl', firstName: 'مالك', lastName: 'الاختبار' } });
    const registration = await db.registration.create({ data: { citizenId, referenceNumber: `PL-${randomUUID()}`, createdById: officerId } });
    const entry = await db.propertyEntry.create({
      data: {
        registrationId: registration.id,
        occupancyType: card.occupancyType as never,
        propertyType: card.propertyType as never,
        propertyNumber: card.propertyNumber,
        ...(card.buildingId ? { buildingId: card.buildingId } : {}),
        ...(card.unitType ? { unitType: card.unitType as never } : {}),
        ...(card.unitArea ? { unitArea: card.unitArea } : {}),
      },
    });
    for (const line of lines) {
      await db.buildingUnit.create({
        data: { propertyEntryId: entry.id, unitId: line.unitId, unitType: line.unitType as never, unitArea: 50, unitStatus: line.unitStatus as never },
      });
      if (line.unitId) {
        await db.unitOccupancy.create({
          data: { unitId: line.unitId, citizenId, role: card.occupancyType as never, registrationId: registration.id },
        });
      }
    }
  }

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    ({ feeNotices, recurringBilling } = feeServices(
      context,
      new EventEmitter2(),
      {} as never,
      { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined), invalidatePrefix: jest.fn().mockResolvedValue(undefined) } as never,
      {} as never,
      {} as never,
    ));
    await db.user.create({
      data: { id: officerId, kind: 'STAFF', tenantSlug: 'pl', email: `accountant-${officerId}@pl.gov.lb`, firstName: 'سارة', lastName: 'المحاسبة', role: 'ACCOUNTANT' as never },
    });

    // Parcel 100: a rented shop (landlord and tenant) and an office.
    const b100 = await building('100', 'MIXED_USE');
    const shop = await unit(b100.id, '0001', 1, 'SHOP', 'RENTED');
    const office = await unit(b100.id, '0002', 2, 'OFFICE', 'OWNER_OCCUPIED');
    await holder(people.landlord, { propertyType: 'BUILDING', occupancyType: 'OWNER', propertyNumber: '100', buildingId: b100.id }, [{ unitId: shop.id, unitType: 'SHOP', unitStatus: 'RENTED' }]);
    await holder(people.tenant, { propertyType: 'BUILDING', occupancyType: 'TENANT', propertyNumber: '100', buildingId: b100.id }, [{ unitId: shop.id, unitType: 'SHOP', unitStatus: 'OWNER_OCCUPIED' }]);
    await holder(people.office, { propertyType: 'BUILDING', occupancyType: 'OWNER', propertyNumber: '100', buildingId: b100.id }, [{ unitId: office.id, unitType: 'OFFICE', unitStatus: 'OWNER_OCCUPIED' }]);

    // Parcel 200: a house, billed from its card and its census flat.
    const b200 = await building('200', 'INDEPENDENT_HOUSE');
    await db.unit.create({
      data: { buildingId: b200.id, unitCode: '0001', floor: 0, sequence: 1, unitType: 'INDEPENDENT_HOUSE' as never, unitArea: 120, unitStatus: 'OWNER_OCCUPIED' as never, surveyStatus: 'COMPLETE' as never },
    });
    await holder(people.house, { propertyType: 'HOUSE', occupancyType: 'OWNER', propertyNumber: '200', buildingId: b200.id, unitType: 'INDEPENDENT_HOUSE', unitArea: 120 });

    // Parcel 300: land, on its card alone.
    await holder(people.land, { propertyType: 'LAND', occupancyType: 'OWNER', propertyNumber: '300', unitArea: 400 });

    // Parcel 400: a flat that is only on its owner's card: no building, no census unit.
    await holder(people.cardFlat, { propertyType: 'BUILDING', occupancyType: 'OWNER', propertyNumber: '400' }, [{ unitId: null, unitType: 'SHOP', unitStatus: 'OWNER_OCCUPIED' }]);

    // Parcel 500, in no sector: a building with a shop.
    const b500 = await building('500', 'MIXED_USE');
    const shop500 = await unit(b500.id, '0001', 1, 'SHOP', 'OWNER_OCCUPIED');
    await holder(people.shop500, { propertyType: 'BUILDING', occupancyType: 'OWNER', propertyNumber: '500', buildingId: b500.id }, [{ unitId: shop500.id, unitType: 'SHOP', unitStatus: 'OWNER_OCCUPIED' }]);

    // Parcel 600: a card-only shop whose card was typed in Arabic digits.
    await holder(people.arabic, { propertyType: 'BUILDING', occupancyType: 'OWNER', propertyNumber: '٦٠٠' }, [{ unitId: null, unitType: 'SHOP', unitStatus: 'OWNER_OCCUPIED' }]);

    const zone = (name: string, code: string, parcelNumbers: string[]) => db.zone.create({ data: { name, code, parcelNumbers } });
    zones.a = (await zone('قطاع أ', 'PL-A', ['100', '200'])).id;
    zones.b = (await zone('قطاع ب', 'PL-B', ['200', '300'])).id;
    zones.c = (await zone('قطاع ج', 'PL-C', ['400', '600'])).id;
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  const base: FeeNoticePreviewInput = {
    title: 'رسم',
    amount: RATE,
    basis: 'PER_UNIT',
    bearer: 'OCCUPANT',
    frequency: 'ANNUALLY',
    targetType: 'BUILDING_CATEGORY',
    dueDate: '2026-03-31',
  };
  const aimedAt = (over: Partial<FeeNoticePreviewInput>): FeeNoticePreviewInput => ({ ...base, title: `رسم ${randomUUID().slice(0, 8)}`, ...over });
  const otherFees = async () => (await db.feeNotice.findMany({ where: { isActive: true }, select: { id: true } })).map((notice) => notice.id);
  const issue = async (input: FeeNoticePreviewInput, key = randomUUID()) => {
    const acknowledgedDuplicates = await otherFees();
    return within(() => feeNotices.issue({ ...input, clientRequestId: key, acknowledgedDuplicates } as CreateFeeNotice, actor));
  };
  const who = async (noticeId: string, periodKey = '2026') =>
    (await db.citizenPayment.findMany({ where: { feeNoticeId: noticeId, periodKey }, select: { citizenId: true } })).map((bill) => bill.citizenId).sort();
  const named = (...keys: Array<keyof typeof people>) => keys.map((key) => people[key]).sort();

  /** The preview, then the issue, then the next year's run: the three must bill the same people for the same money. */
  async function billedBy(input: FeeNoticePreviewInput) {
    const preview = await within(() => feeNotices.previewNotice(input));
    const issued = await issue(input);
    const first = await who(issued.noticeId);
    const money = (await db.citizenPayment.aggregate({ where: { feeNoticeId: issued.noticeId }, _sum: { amount: true } }))._sum.amount;
    expect(preview.billedCitizens).toBe(first.length);
    expect(Number(money ?? 0)).toBe(preview.expectedRevenue);
    await within(() => recurringBilling.runRecurringBilling(new Date('2027-04-10T09:00:00.000Z')));
    expect(await who(issued.noticeId, '2027')).toEqual(first);
    return { first, issued, preview };
  }

  it('charges exactly the units whose parcels a sector lists: a building, a house, and none outside it (acceptance 1)', async () => {
    // The shop is let: under OCCUPANT its tenant pays, not its landlord.
    expect((await billedBy(aimedAt({ zoneIds: [zones.a] }))).first).toEqual(named('tenant', 'office', 'house'));
  });

  it('reaches land and a flat that is only on its owner’s card, by the card’s رقم العقار, census or not', async () => {
    expect((await billedBy(aimedAt({ zoneIds: [zones.b] }))).first).toEqual(named('house', 'land'));
    expect((await billedBy(aimedAt({ zoneIds: [zones.c] }))).first).toEqual(named('cardFlat', 'arabic'));
  });

  it('charges a parcel in two sectors once, and a notice on both sectors their union', async () => {
    const result = await billedBy(aimedAt({ zoneIds: [zones.a, zones.b] }));
    expect(result.first).toEqual(named('tenant', 'office', 'house', 'land'));
    // The house is on parcel 200 in both sectors and is one unit, so one charge.
    const house = await db.feeCharge.count({ where: { feeNoticeId: result.issued.noticeId, periodKey: '2026', liableCitizenId: people.house } });
    expect(house).toBe(1);
  });

  it('charges the parcels pasted, and lists any parcel with nothing on it in the preview, never refusing it (acceptance 2)', async () => {
    const input = aimedAt({ propertyNumbers: ['100', '300', '999'] });
    const { first, preview } = await billedBy(input);
    expect(first).toEqual(named('tenant', 'office', 'land'));
    expect(preview.notCharged.parcelsWithNothing).toEqual(['999']);
  });

  it('reads a list typed in Arabic-Indic digits against cards typed either way', async () => {
    // «٦٠٠» is how the card was typed; «١٠٠» the building's parcel in Latin digits.
    const { first, issued } = await billedBy(aimedAt({ propertyNumbers: ['٦٠٠', '١٠٠'] }));
    expect(first).toEqual(named('tenant', 'office', 'arabic'));
    const stored = await db.feeNotice.findUniqueOrThrow({ where: { id: issued.noticeId }, select: { scope: true } });
    expect(stored.scope).toEqual({ propertyNumbers: ['600', '100'] });
  });

  it('intersects the place with the kind and the state: «محل» in a sector, rented (acceptance 3)', async () => {
    expect((await billedBy(aimedAt({ zoneIds: [zones.a], targetCategory: 'SHOP' }))).first).toEqual(named('tenant'));
    // Shops in the sector and in a pasted parcel outside it: the shop on 500 is out, the card-only ones on 400 are out.
    expect((await billedBy(aimedAt({ zoneIds: [zones.a, zones.c], propertyNumbers: ['500'], targetCategory: 'SHOP' }))).first).toEqual(
      named('tenant', 'cardFlat', 'arabic', 'shop500'),
    );
    // Rented shops of the sector, charged to the landlord by the owner's bearer: the state filter narrows within the place.
    const rented = await billedBy(aimedAt({ zoneIds: [zones.a], targetCategory: 'SHOP', unitStates: ['RENTED'], bearer: 'OWNER' }));
    expect(rented.first).toEqual(named('landlord'));
  });

  it('charges a FLAT amount once to each holder who bears a unit in the place, by the payer table (BF-21)', async () => {
    const issued = await issue(aimedAt({ zoneIds: [zones.a, zones.b], basis: 'FLAT', amount: 50_000 }));
    // The shop is let, so under OCCUPANT its tenant bears it and its landlord does not.
    expect(await who(issued.noticeId)).toEqual(named('tenant', 'office', 'house', 'land'));
    expect(Number((await db.citizenPayment.aggregate({ where: { feeNoticeId: issued.noticeId }, _sum: { amount: true } }))._sum.amount)).toBe(4 * 50_000);
  });

  it('refuses a sector that does not exist, in the preview and the issue, and writes nothing', async () => {
    const input = aimedAt({ zoneIds: [randomUUID()] });
    const before = await db.feeNotice.count();
    await expect(within(() => feeNotices.previewNotice(input))).rejects.toMatchObject({ code: 'ZONE_NOT_FOUND' });
    await expect(issue(input)).rejects.toMatchObject({ code: 'ZONE_NOT_FOUND' });
    expect(await db.feeNotice.count()).toBe(before);
  });

  it('stores the place, lists it, and a notice with none stores none', async () => {
    const placed = await issue(aimedAt({ zoneIds: [zones.a.toUpperCase()], propertyNumbers: ['300'] }));
    expect((await db.feeNotice.findUniqueOrThrow({ where: { id: placed.noticeId }, select: { scope: true } })).scope).toEqual({ zoneIds: [zones.a], propertyNumbers: ['300'] });
    const plain = await issue(aimedAt({ targetCategory: 'SHOP' }));
    expect((await db.feeNotice.findUniqueOrThrow({ where: { id: plain.noticeId }, select: { scope: true } })).scope).toBeNull();
    const listed = await within(() => feeNotices.listNotices({ limit: 200, offset: 0 }));
    expect(listed.items.find((item) => item.id === placed.noticeId)).toMatchObject({ targetZoneIds: [zones.a], targetPropertyNumbers: ['300'] });
    expect(listed.items.find((item) => item.id === plain.noticeId)).toMatchObject({ targetZoneIds: null, targetPropertyNumbers: null });
  });

  it('answers a retry from the first notice, and refuses the key for another place', async () => {
    const key = randomUUID();
    const first = aimedAt({ zoneIds: [zones.a, zones.b], propertyNumbers: ['500'] });
    await issue(first, key);
    await expect(issue({ ...first, zoneIds: [zones.b, zones.a] }, key)).resolves.toMatchObject({ replayed: true });
    await expect(issue({ ...first, zoneIds: [zones.a] }, key)).rejects.toMatchObject({ code: 'FEE_NOTICE_REQUEST_REUSED' });
    await expect(issue({ ...first, propertyNumbers: ['400'] }, key)).rejects.toMatchObject({ code: 'FEE_NOTICE_REQUEST_REUSED' });
  });

  it('calls two notices duplicates only when their places share a parcel', async () => {
    const monthly = (over: Partial<FeeNoticePreviewInput>) => aimedAt({ frequency: 'MONTHLY', dueDate: '2026-06-30', targetCategory: 'SHOP', ...over });
    const one = await issue(monthly({ zoneIds: [zones.a] }));
    const apart = await within(() => feeNotices.previewNotice(monthly({ zoneIds: [zones.c] })));
    expect(apart.duplicates.map((duplicate) => duplicate.id)).not.toContain(one.noticeId);
    const sharing = await within(() => feeNotices.previewNotice(monthly({ propertyNumbers: ['100'] })));
    expect(sharing.duplicates.map((duplicate) => duplicate.id)).toContain(one.noticeId);
    const everywhere = await within(() => feeNotices.previewNotice(monthly({})));
    expect(everywhere.duplicates.map((duplicate) => duplicate.id)).toContain(one.noticeId);
  });

  it('follows the sector as it stands each period: a parcel it gains later is billed from the next period', async () => {
    const issued = await issue(aimedAt({ zoneIds: [zones.c], targetCategory: 'SHOP', title: `يتبع القطاع ${randomUUID().slice(0, 8)}` }));
    expect(await who(issued.noticeId)).toEqual(named('cardFlat', 'arabic'));
    await db.zone.update({ where: { id: zones.c }, data: { parcelNumbers: ['400', '600', '500'] } });
    await within(() => recurringBilling.runRecurringBilling(new Date('2028-04-10T09:00:00.000Z')));
    expect(await who(issued.noticeId, '2028')).toEqual(named('cardFlat', 'arabic', 'shop500'));
    // The first period's bills stand as they were raised.
    expect(await who(issued.noticeId)).toEqual(named('cardFlat', 'arabic'));
  });

  it('bills nobody for a period once its sector is gone, instead of billing as if it listed nothing', async () => {
    const gone = (await db.zone.create({ data: { name: 'قطاع مؤقت', code: 'PL-GONE', parcelNumbers: ['400'] } })).id;
    const issued = await issue(aimedAt({ zoneIds: [gone], title: `قطاع محذوف ${randomUUID().slice(0, 8)}` }));
    expect(await who(issued.noticeId)).toEqual(named('cardFlat'));
    await db.zone.delete({ where: { id: gone } });
    await within(() => recurringBilling.runRecurringBilling(new Date('2029-04-10T09:00:00.000Z')));
    expect(await who(issued.noticeId, '2029')).toEqual([]);
  });
});
