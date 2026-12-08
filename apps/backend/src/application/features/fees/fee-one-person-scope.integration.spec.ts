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
import type { FeesService } from './fees.service';
import type { RecurringBillingService } from './recurring-billing.service';

/**
 * A notice to one named person, charging some of what he holds (BF-25), against a real tenant schema: his shops, or the units
 * picked one by one. The preview, the issue and the nightly run read the same scope.
 *
 * The town, synthetic: «هو» holds an office and two shops in one building, as a non-resident owner (his kind of file is no
 * filter on a notice to him); «غيره» holds a shop of his own in the same building.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_fee_one_person_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;
const RATE = 100_000;

describeIfDb('a notice to one person narrowed to some of what he holds (BF-25)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let fees: FeesService;
  let feeNotices: FeeNoticesService;
  let recurringBilling: RecurringBillingService;
  const officerId = randomUUID();
  const actor = { id: officerId, role: 'ACCOUNTANT' as const };
  const he = randomUUID();
  const other = randomUUID();
  const units = { office: '', shopA: '', shopB: '', othersShop: '' };

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-op', tenantSlug: 'op', schemaName: SCHEMA, prisma: db }, work);

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    ({ fees, feeNotices, recurringBilling } = feeServices(
      context,
      new EventEmitter2(),
      {} as never,
      { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined), invalidatePrefix: jest.fn().mockResolvedValue(undefined) } as never,
      {} as never,
      {} as never,
    ));

    await db.user.create({
      data: { id: officerId, kind: 'STAFF', tenantSlug: 'op', email: `accountant-${officerId}@op.gov.lb`, firstName: 'سارة', lastName: 'المحاسبة', role: 'ACCOUNTANT' as never },
    });

    const building = await db.building.create({
      data: { parcelNumber: '70', codeSuffix: 'A', code: 'A1-70-A', structureType: 'MIXED_USE' as never, floorsCount: 1, createdById: officerId },
    });
    const unit = (code: string, sequence: number, unitType: string) =>
      db.unit.create({
        data: {
          buildingId: building.id,
          unitCode: code,
          floor: 0,
          sequence,
          unitType: unitType as never,
          unitArea: 50,
          unitStatus: 'OWNER_OCCUPIED' as never,
          surveyStatus: 'COMPLETE' as never,
        },
      });
    units.office = (await unit('0001', 1, 'OFFICE')).id;
    units.shopA = (await unit('0002', 2, 'SHOP')).id;
    units.shopB = (await unit('0003', 3, 'SHOP')).id;
    units.othersShop = (await unit('0004', 4, 'SHOP')).id;

    const holder = async (citizenId: string, residence: string, held: Array<{ id: string; unitType: string }>) => {
      await db.user.create({
        data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'op', firstName: 'مالك', lastName: 'الاختبار', residence: residence as never },
      });
      const registration = await db.registration.create({
        data: { citizenId, referenceNumber: `OP-${randomUUID()}`, createdById: officerId },
      });
      const entry = await db.propertyEntry.create({
        data: {
          registrationId: registration.id,
          occupancyType: 'OWNER' as never,
          propertyType: 'BUILDING' as never,
          buildingId: building.id,
          propertyNumber: '70',
        },
      });
      for (const unitHeld of held) {
        await db.buildingUnit.create({
          data: { propertyEntryId: entry.id, unitId: unitHeld.id, unitType: unitHeld.unitType as never, unitArea: 50, unitStatus: 'OWNER_OCCUPIED' as never },
        });
        await db.unitOccupancy.create({
          data: { unitId: unitHeld.id, citizenId, role: 'OWNER' as never, registrationId: registration.id },
        });
      }
    };
    await holder(he, 'NON_RESIDENT_OWNER', [
      { id: units.office, unitType: 'OFFICE' },
      { id: units.shopA, unitType: 'SHOP' },
      { id: units.shopB, unitType: 'SHOP' },
    ]);
    await holder(other, 'RESIDENT', [{ id: units.othersShop, unitType: 'SHOP' }]);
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
    targetType: 'INDIVIDUAL_CITIZEN',
    targetCitizenId: he,
    dueDate: '2026-03-31',
  };
  const aimedAt = (over: Partial<FeeNoticePreviewInput>): FeeNoticePreviewInput => ({ ...base, title: `رسم ${randomUUID().slice(0, 8)}`, ...over });
  const otherFees = async () => (await db.feeNotice.findMany({ where: { isActive: true }, select: { id: true } })).map((notice) => notice.id);
  const issue = async (input: FeeNoticePreviewInput, key = randomUUID()) => {
    const acknowledgedDuplicates = await otherFees();
    return within(() => feeNotices.issue({ ...input, clientRequestId: key, acknowledgedDuplicates } as CreateFeeNotice, actor));
  };
  const chargedUnits = async (noticeId: string, periodKey = '2026') =>
    (await db.feeCharge.findMany({ where: { feeNoticeId: noticeId, periodKey, status: { not: 'CANCELLED' } }, select: { unitId: true } }))
      .map((charge) => charge.unitId)
      .sort();
  const billTotal = async (noticeId: string, periodKey = '2026') =>
    Number((await db.citizenPayment.aggregate({ where: { feeNoticeId: noticeId, periodKey }, _sum: { amount: true } }))._sum.amount ?? 0);

  /** The preview, the issue, then the next year's run: the three must charge the same units for the same money. */
  async function chargedBy(input: FeeNoticePreviewInput) {
    const preview = await within(() => feeNotices.previewNotice(input));
    const issued = await issue(input);
    const first = await chargedUnits(issued.noticeId);
    expect(await billTotal(issued.noticeId)).toBe(preview.expectedRevenue);
    await within(() => recurringBilling.runRecurringBilling(new Date('2027-04-10T09:00:00.000Z')));
    expect(await chargedUnits(issued.noticeId, '2027')).toEqual(first);
    return { first, issued };
  }

  it('lists the units he holds for choosing among them, each by the id a notice names it by, and none of another person’s (BF-32)', async () => {
    const listed = await within(() => fees.chargeableUnitsOf(he, '2026-03-31'));
    expect(listed.map((unit) => unit.id).sort()).toEqual([units.office, units.shopA, units.shopB].sort());
    expect(listed.find((unit) => unit.id === units.shopA)).toMatchObject({
      unitCode: '0002',
      propertyNumber: '70',
      unitType: 'SHOP',
      area: 50,
      capacity: 'OWNER',
      state: 'OWNER_OCCUPIED',
    });
    // Whatever the list offers, a notice to him accepts.
    const issued = await issue(aimedAt({ unitIds: listed.map((unit) => unit.id) }));
    expect(await chargedUnits(issued.noticeId)).toEqual(listed.map((unit) => unit.id).sort());
    await expect(within(() => fees.chargeableUnitsOf(randomUUID(), '2026-03-31'))).rejects.toMatchObject({ code: 'CITIZEN_NOT_FOUND' });
  });

  it('charges all he holds when the notice narrows nothing, and never another person’s unit', async () => {
    const { first } = await chargedBy(aimedAt({}));
    expect(first).toEqual([units.office, units.shopA, units.shopB].sort());
  });

  it('charges only his shops on «محل», and not the shop of the person beside him', async () => {
    const { first, issued } = await chargedBy(aimedAt({ targetCategory: 'SHOP' }));
    expect(first).toEqual([units.shopA, units.shopB].sort());
    expect(await billTotal(issued.noticeId)).toBe(2 * RATE);
  });

  it('charges the two units chosen, whatever kind they are', async () => {
    const { first } = await chargedBy(aimedAt({ unitIds: [units.office, units.shopB] }));
    expect(first).toEqual([units.office, units.shopB].sort());
  });

  it('charges the units that are both chosen and of the kind', async () => {
    const { first } = await chargedBy(aimedAt({ targetCategory: 'SHOP', unitIds: [units.office, units.shopA] }));
    expect(first).toEqual([units.shopA]);
  });

  it('ignores the kind of file: a notice to one person is not filtered by residence', async () => {
    const { first } = await chargedBy(aimedAt({ unitIds: [units.shopA], residences: ['RESIDENT'] }));
    expect(first).toEqual([units.shopA]);
  });

  it('charges a FLAT amount once for the units chosen, each way of choosing them (BF-21)', async () => {
    for (const over of [{ unitIds: [units.shopA, units.shopB] }, { targetCategory: 'SHOP' as const }]) {
      const issued = await issue(aimedAt({ basis: 'FLAT', amount: 50_000, ...over }));
      expect(await billTotal(issued.noticeId)).toBe(50_000);
      expect(await db.citizenPayment.count({ where: { feeNoticeId: issued.noticeId } })).toBe(1);
    }
  });

  it('refuses a unit he does not hold, in the preview and the issue, and writes nothing', async () => {
    const before = await db.feeNotice.count();
    for (const unitIds of [[units.othersShop], [units.shopA, units.othersShop], [randomUUID()]]) {
      const input = aimedAt({ unitIds });
      await expect(within(() => feeNotices.previewNotice(input))).rejects.toMatchObject({ code: 'UNIT_NOT_HELD_BY_CITIZEN' });
      await expect(issue(input)).rejects.toMatchObject({ code: 'UNIT_NOT_HELD_BY_CITIZEN' });
    }
    expect(await db.feeNotice.count()).toBe(before);
  });

  it('stores the units lower-cased, lists them, and keeps a notice that chose none free of the key', async () => {
    const chosen = await issue(aimedAt({ unitIds: [units.shopA.toUpperCase()], targetCategory: 'SHOP' }));
    const stored = await db.feeNotice.findUniqueOrThrow({ where: { id: chosen.noticeId }, select: { scope: true } });
    expect(stored.scope).toEqual({ unitIds: [units.shopA] });
    const whole = await issue(aimedAt({}));
    expect((await db.feeNotice.findUniqueOrThrow({ where: { id: whole.noticeId }, select: { scope: true } })).scope).toBeNull();
    const listed = await within(() => feeNotices.listNotices({ limit: 200, offset: 0 }));
    expect(listed.items.find((item) => item.id === chosen.noticeId)).toMatchObject({ targetUnitIds: [units.shopA], targetCategories: ['SHOP'] });
    expect(listed.items.find((item) => item.id === whole.noticeId)).toMatchObject({ targetUnitIds: null });
  });

  it('answers a retry of the same notice from the first, and refuses the key for another set of units', async () => {
    const key = randomUUID();
    const first = aimedAt({ unitIds: [units.shopA, units.shopB] });
    await issue(first, key);
    await expect(issue({ ...first, unitIds: [units.shopB, units.shopA] }, key)).resolves.toMatchObject({ replayed: true });
    await expect(issue({ ...first, unitIds: [units.shopA] }, key)).rejects.toMatchObject({ code: 'FEE_NOTICE_REQUEST_REUSED' });
  });

  it('calls two notices to the same person duplicates only when they charge a unit in common', async () => {
    const one = await issue(aimedAt({ unitIds: [units.shopA], frequency: 'MONTHLY', dueDate: '2026-05-31' }));
    const monthly = (over: Partial<FeeNoticePreviewInput>) => aimedAt({ frequency: 'MONTHLY', dueDate: '2026-05-31', ...over });
    const apart = await within(() => feeNotices.previewNotice(monthly({ unitIds: [units.shopB] })));
    expect(apart.duplicates.map((duplicate) => duplicate.id)).not.toContain(one.noticeId);
    const together = await within(() => feeNotices.previewNotice(monthly({ unitIds: [units.shopA, units.shopB] })));
    expect(together.duplicates.map((duplicate) => duplicate.id)).toContain(one.noticeId);
    const whole = await within(() => feeNotices.previewNotice(monthly({})));
    expect(whole.duplicates.map((duplicate) => duplicate.id)).toContain(one.noticeId);
  });

  it('stops charging a unit he no longer holds in the next period, and charges the rest (D14)', async () => {
    const issued = await issue(aimedAt({ unitIds: [units.shopA, units.shopB], title: `بيع ${randomUUID().slice(0, 8)}` }));
    expect(await chargedUnits(issued.noticeId)).toEqual([units.shopA, units.shopB].sort());
    // He sells shop B before the next period: his claim on it ends, and so does the card line that billed it.
    await db.unitOccupancy.updateMany({ where: { unitId: units.shopB, citizenId: he }, data: { toDate: new Date('2026-06-01') } });
    await db.buildingUnit.deleteMany({ where: { unitId: units.shopB } });
    await within(() => recurringBilling.runRecurringBilling(new Date('2028-04-10T09:00:00.000Z')));
    expect(await chargedUnits(issued.noticeId, '2028')).toEqual([units.shopA]);
  });
});
