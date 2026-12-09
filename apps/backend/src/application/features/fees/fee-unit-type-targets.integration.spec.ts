import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { CreateFeeNotice, FeeMatrixBracket, FeeNoticePreviewInput } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { feeServices } from './fee-services.testing';
import type { FeeNoticesService } from './fee-notices.service';
import type { RecurringBillingService } from './recurring-billing.service';

/**
 * Billing targets real unit types, end to end (BF-24, D1) against a real tenant schema: the preview, the issue and the
 * recurring run read the same scope, ticking a type charges units of exactly that type, and an old notice on a base keeps its
 * wide meaning.
 *
 * The town, synthetic: in one building, a mosque, an office, an office nobody typed and a school whose type was switched off;
 * a shop that is only on its owner's card; and a house whose census flat is larger than its card says. «مسجد» and «مدرسة» are
 * the default types the migrations seed (0110) on the base OFFICE, the very case R6 describes: ticking «مكاتب» billed them all.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_fee_unit_type_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('billing targets real unit types (BF-24)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let feeNotices: FeeNoticesService;
  let recurringBilling: RecurringBillingService;
  const officerId = randomUUID();
  const actor = { id: officerId, role: 'ACCOUNTANT' as const };
  const owners = {
    mosque: randomUUID(),
    office: randomUUID(),
    untyped: randomUUID(),
    school: randomUUID(),
    shop: randomUUID(),
    house: randomUUID(),
  };
  let mosqueType = '';
  let schoolType = '';
  let officeType = '';
  let shopType = '';

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-ut', tenantSlug: 'ut', schemaName: SCHEMA, prisma: db }, work);

  async function citizenWith(
    citizenId: string,
    card: { propertyType: string; buildingId: string; propertyNumber: string; unitType?: string; unitArea?: number },
    line?: { unitId: string | null; unitType: string; unitArea: number },
  ) {
    await db.user.create({ data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'ut', firstName: 'مالك', lastName: 'الاختبار' } });
    const registration = await db.registration.create({
      data: { citizenId, referenceNumber: `UT-${randomUUID()}`, createdById: officerId },
    });
    const entry = await db.propertyEntry.create({
      data: {
        registrationId: registration.id,
        occupancyType: 'OWNER' as never,
        propertyType: card.propertyType as never,
        buildingId: card.buildingId,
        propertyNumber: card.propertyNumber,
        ...(card.unitType ? { unitType: card.unitType as never } : {}),
        ...(card.unitArea ? { unitArea: card.unitArea } : {}),
      },
    });
    if (line) {
      await db.buildingUnit.create({
        data: {
          propertyEntryId: entry.id,
          unitId: line.unitId,
          unitType: line.unitType as never,
          unitArea: line.unitArea,
          unitStatus: 'OWNER_OCCUPIED' as never,
        },
      });
      if (line.unitId) {
        await db.unitOccupancy.create({
          data: { unitId: line.unitId, citizenId, role: 'OWNER' as never, registrationId: registration.id },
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
      data: { id: officerId, kind: 'STAFF', tenantSlug: 'ut', email: `accountant-${officerId}@ut.gov.lb`, firstName: 'سارة', lastName: 'المحاسبة', role: 'ACCOUNTANT' as never },
    });

    // The types the migrations seed: «مسجد» and «مدرسة» on the base OFFICE; the system types «مكتب» and «محل».
    const typeNamed = async (nameAr: string) => (await db.unitTypeEntry.findFirstOrThrow({ where: { nameAr }, select: { id: true } })).id;
    mosqueType = await typeNamed('مسجد');
    schoolType = await typeNamed('مدرسة');
    const system = await db.unitTypeEntry.findMany({ where: { isSystem: true }, select: { id: true, baseType: true } });
    officeType = system.find((type) => type.baseType === 'OFFICE')!.id;
    shopType = system.find((type) => type.baseType === 'SHOP')!.id;
    // Switched off, with a unit still holding it: it stays targetable (BF-24).
    await db.unitTypeEntry.update({ where: { id: schoolType }, data: { isActive: false } });

    const building = await db.building.create({
      data: { parcelNumber: '90', codeSuffix: 'A', code: 'A1-90-A', structureType: 'MIXED_USE' as never, floorsCount: 2, createdById: officerId },
    });
    const unit = (code: string, sequence: number, unitTypeId: string | null) =>
      db.unit.create({
        data: {
          buildingId: building.id,
          unitCode: code,
          floor: 0,
          sequence,
          unitType: 'OFFICE' as never,
          unitTypeId,
          unitArea: 50,
          unitStatus: 'OWNER_OCCUPIED' as never,
          surveyStatus: 'COMPLETE' as never,
        },
      });
    const mosque = await unit('0001', 1, mosqueType);
    const office = await unit('0002', 2, officeType);
    const untyped = await unit('0003', 3, null);
    const school = await unit('0004', 4, schoolType);

    const inBuilding = { propertyType: 'BUILDING', buildingId: building.id, propertyNumber: '90' };
    await citizenWith(owners.mosque, inBuilding, { unitId: mosque.id, unitType: 'OFFICE', unitArea: 50 });
    await citizenWith(owners.office, inBuilding, { unitId: office.id, unitType: 'OFFICE', unitArea: 50 });
    await citizenWith(owners.untyped, inBuilding, { unitId: untyped.id, unitType: 'OFFICE', unitArea: 50 });
    await citizenWith(owners.school, inBuilding, { unitId: school.id, unitType: 'OFFICE', unitArea: 50 });
    // A shop that is only on its owner's card: no census unit, no type id.
    await citizenWith(owners.shop, { ...inBuilding, propertyNumber: '91' }, { unitId: null, unitType: 'SHOP', unitArea: 30 });

    // A house on its own parcel, whose census flat measures 200 m² while its card says 120 (audit finding 9).
    const houseBuilding = await db.building.create({
      data: { parcelNumber: '92', codeSuffix: 'A', code: 'A1-92-A', structureType: 'INDEPENDENT_HOUSE' as never, floorsCount: 1, createdById: officerId },
    });
    await db.unit.create({
      data: {
        buildingId: houseBuilding.id,
        unitCode: '0001',
        floor: 0,
        sequence: 1,
        unitType: 'INDEPENDENT_HOUSE' as never,
        unitArea: 200,
        unitStatus: 'OWNER_OCCUPIED' as never,
        surveyStatus: 'COMPLETE' as never,
      },
    });
    await citizenWith(owners.house, { propertyType: 'HOUSE', buildingId: houseBuilding.id, propertyNumber: '92', unitType: 'INDEPENDENT_HOUSE', unitArea: 120 });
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
  const aimedAt = (over: Partial<FeeNoticePreviewInput>): FeeNoticePreviewInput => ({ ...base, title: `رسم ${randomUUID().slice(0, 8)}`, ...over });
  const otherFees = async () => (await db.feeNotice.findMany({ where: { isActive: true }, select: { id: true } })).map((notice) => notice.id);
  const issue = async (input: FeeNoticePreviewInput, key = randomUUID()) => {
    const acknowledgedDuplicates = await otherFees();
    return within(() => feeNotices.issue({ ...input, clientRequestId: key, acknowledgedDuplicates } as CreateFeeNotice, actor));
  };
  const who = async (noticeId: string, periodKey = '2026') =>
    (await db.citizenPayment.findMany({ where: { feeNoticeId: noticeId, periodKey }, select: { citizenId: true } }))
      .map((bill) => bill.citizenId)
      .sort();
  const named = (...keys: Array<keyof typeof owners>) => keys.map((key) => owners[key]).sort();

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
    return first;
  }

  it('charges exactly the mosques on «مسجد»: not the offices, the school or the untyped office that share its base', async () => {
    expect(await billedBy(aimedAt({ unitTypeIds: [mosqueType] }))).toEqual(named('mosque'));
  });

  it('charges no mosque on «مكتب», and charges the office nobody typed: the system type reaches its base’s untyped units', async () => {
    expect(await billedBy(aimedAt({ unitTypeIds: [officeType] }))).toEqual(named('office', 'untyped'));
  });

  it('keeps an old notice on the base OFFICE in its wide meaning: the mosque and the school too', async () => {
    expect(await billedBy(aimedAt({ targetCategory: 'OFFICE' }))).toEqual(named('mosque', 'office', 'untyped', 'school'));
  });

  it('charges a shop that is only on its owner’s card as «محل», whose type it was never given', async () => {
    expect(await billedBy(aimedAt({ unitTypeIds: [shopType] }))).toEqual(named('shop'));
  });

  it('still targets a switched-off type while a unit holds it', async () => {
    expect(await billedBy(aimedAt({ unitTypeIds: [schoolType] }))).toEqual(named('school'));
  });

  it('reaches the holders of several types, or a type beside a category', async () => {
    expect(await billedBy(aimedAt({ unitTypeIds: [mosqueType, schoolType] }))).toEqual(named('mosque', 'school'));
    expect(await billedBy(aimedAt({ targetCategories: ['SHOP'], unitTypeIds: [mosqueType] }))).toEqual(named('mosque', 'shop'));
  });

  it('refuses a type that does not exist, in the preview and the issue, and writes nothing', async () => {
    const input = aimedAt({ unitTypeIds: [randomUUID()] });
    const before = await db.feeNotice.count();
    await expect(within(() => feeNotices.previewNotice(input))).rejects.toMatchObject({ code: 'UNIT_TYPE_NOT_FOUND' });
    await expect(issue(input)).rejects.toMatchObject({ code: 'UNIT_TYPE_NOT_FOUND' });
    expect(await db.feeNotice.count()).toBe(before);
  });

  it('stores the types by id, lower-cased, and a notice with none stores none', async () => {
    const typed = await issue(aimedAt({ unitTypeIds: [mosqueType.toUpperCase()] }));
    const stored = await db.feeNotice.findUniqueOrThrow({ where: { id: typed.noticeId }, select: { scope: true } });
    expect(stored.scope).toEqual({ unitTypeIds: [mosqueType] });
    const old = await issue(aimedAt({ targetCategory: 'SHOP' }));
    expect((await db.feeNotice.findUniqueOrThrow({ where: { id: old.noticeId }, select: { scope: true } })).scope).toBeNull();
  });

  it('lists the types a notice names, beside its categories, in «إشعارات الرسوم»', async () => {
    const issued = await issue(aimedAt({ targetCategories: ['SHOP'], unitTypeIds: [mosqueType] }));
    const listed = await within(() => feeNotices.listNotices({ limit: 200, offset: 0 }));
    const row = listed.items.find((item) => item.id === issued.noticeId);
    expect(row).toMatchObject({ targetCategories: ['SHOP'], targetUnitTypeIds: [mosqueType] });
  });

  it('sees overlap by base: an old notice on «مكاتب» is a duplicate of a notice on «مسجد», and a school is not', async () => {
    const old = await issue(aimedAt({ targetCategory: 'OFFICE', frequency: 'MONTHLY', dueDate: '2026-03-31' }));
    const school = await issue(aimedAt({ unitTypeIds: [schoolType], frequency: 'MONTHLY', dueDate: '2026-03-31' }));
    const preview = await within(() =>
      feeNotices.previewNotice(aimedAt({ unitTypeIds: [mosqueType], frequency: 'MONTHLY', dueDate: '2026-03-31' })),
    );
    const ids = preview.duplicates.map((duplicate) => duplicate.id);
    expect(ids).toContain(old.noticeId);
    // Two types on one base are each exactly their own units: a school and a mosque are not the same people.
    expect(ids).not.toContain(school.noticeId);
  });

  it('answers a retry of the same notice from the first, and refuses the key for another set of types', async () => {
    const key = randomUUID();
    const first = aimedAt({ unitTypeIds: [mosqueType, schoolType] });
    await issue(first, key);
    await expect(issue({ ...first, unitTypeIds: [schoolType, mosqueType] }, key)).resolves.toMatchObject({ replayed: true });
    await expect(issue({ ...first, unitTypeIds: [mosqueType] }, key)).rejects.toMatchObject({ code: 'FEE_NOTICE_REQUEST_REUSED' });
  });

  it('prices a house by its census flat’s area, not its card’s (audit finding 9)', async () => {
    const input: FeeNoticePreviewInput = { ...base, targetType: 'ALL_CITIZENS', basis: 'PER_AREA', amount: 1_000, title: `مساحة ${randomUUID().slice(0, 8)}` };
    const issued = await issue(input);
    const bill = await db.citizenPayment.findFirstOrThrow({ where: { feeNoticeId: issued.noticeId, citizenId: owners.house }, select: { amount: true } });
    expect(Number(bill.amount)).toBe(200_000);
  });

  describe('«جدول الفئات» whose brackets name a unit type (per-type brackets)', () => {
    const bracketRow = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'amount'>): FeeMatrixBracket => ({
      labelAr: `الفئة ${row.code}`,
      unitTypes: [],
      levels: 1,
      minArea: 0,
      maxArea: null,
      ...row,
    });
    const tieredNotice = (matrixBrackets: FeeMatrixBracket[], over: Partial<FeeNoticePreviewInput> = {}): FeeNoticePreviewInput => ({
      ...base,
      title: `فئات ${randomUUID().slice(0, 8)}`,
      amount: 0,
      basis: 'TIERED_AREA',
      targetType: 'ALL_CITIZENS',
      matrixBrackets,
      ...over,
    });
    const billsOf = async (noticeId: string): Promise<Record<string, number>> =>
      Object.fromEntries(
        (await db.citizenPayment.findMany({ where: { feeNoticeId: noticeId, periodKey: '2026' }, select: { citizenId: true, amount: true } })).map((bill) => [
          bill.citizenId,
          Number(bill.amount),
        ]),
      );

    it('prices a mosque by its own bracket and every other office by «مكتب»’s, the preview, the issue and the next year’s run agreeing', async () => {
      const input = tieredNotice([
        bracketRow({ code: 'O', unitTypes: ['OFFICE'], amount: 500_000 }),
        bracketRow({ code: 'M', unitTypeIds: [mosqueType], amount: 50_000 }),
      ]);
      const preview = await within(() => feeNotices.previewNotice(input));
      const issued = await issue(input);
      const bills = await billsOf(issued.noticeId);
      // The school's type was switched off and has no bracket: it still follows its base. The untyped office is read as «مكتب».
      expect(bills).toEqual({ [owners.mosque]: 50_000, [owners.office]: 500_000, [owners.untyped]: 500_000, [owners.school]: 500_000 });
      expect(preview.expectedRevenue).toBe(Object.values(bills).reduce((sum, amount) => sum + amount, 0));
      await within(() => recurringBilling.runRecurringBilling(new Date('2027-04-10T09:00:00.000Z')));
      const next: Record<string, number> = Object.fromEntries(
        (await db.citizenPayment.findMany({ where: { feeNoticeId: issued.noticeId, periodKey: '2027' }, select: { citizenId: true, amount: true } })).map((bill) => [bill.citizenId, Number(bill.amount)]),
      );
      expect(next).toEqual(bills);
    });

    it('keeps the type ids as sent, still matches them in any case, and answers a retry from the first notice', async () => {
      const key = randomUUID();
      const input = tieredNotice([bracketRow({ code: 'M', unitTypeIds: [mosqueType.toUpperCase()], amount: 50_000 })]);
      const first = await issue(input, key);
      const stored = await db.feeNotice.findUniqueOrThrow({ where: { id: first.noticeId }, select: { matrixBrackets: true } });
      expect(stored.matrixBrackets).toMatchObject([{ code: 'M', unitTypeIds: [mosqueType.toUpperCase()] }]);
      await expect(issue(input, key)).resolves.toMatchObject({ replayed: true });
      expect(await billsOf(first.noticeId)).toEqual({ [owners.mosque]: 50_000 });
    });

    it('lists a unit no bracket names apart by its type: the municipality’s own type is its own row, a card-only shop is a shop', async () => {
      const preview = await within(() => feeNotices.previewNotice(tieredNotice([bracketRow({ code: 'M', unitTypeIds: [mosqueType], amount: 50_000 })])));
      expect(preview.outsideTable).toEqual(
        expect.arrayContaining([
          { unitType: 'OFFICE', unitTypeId: officeType, count: 1 },
          { unitType: 'OFFICE', unitTypeId: schoolType, count: 1 },
          { unitType: 'SHOP', unitTypeId: null, count: 1 },
          { unitType: 'INDEPENDENT_HOUSE', unitTypeId: null, count: 1 },
        ]),
      );
    });

    it('refuses a type that does not exist, in the preview and the issue, and writes nothing', async () => {
      const input = tieredNotice([bracketRow({ code: 'X', unitTypeIds: [randomUUID()], amount: 1_000 })]);
      const before = await db.feeNotice.count();
      await expect(within(() => feeNotices.previewNotice(input))).rejects.toMatchObject({ code: 'UNIT_TYPE_NOT_FOUND' });
      await expect(issue(input)).rejects.toMatchObject({ code: 'UNIT_TYPE_NOT_FOUND' });
      expect(await db.feeNotice.count()).toBe(before);
    });

    it('refuses a bracket for more than one level that names a type on a base that cannot span levels', async () => {
      const input = tieredNotice([bracketRow({ code: 'S2', unitTypeIds: [shopType], levels: 2, amount: 1_000 })]);
      await expect(within(() => feeNotices.previewNotice(input))).rejects.toMatchObject({ code: 'FEE_MATRIX_TYPE_SINGLE_LEVEL' });
      await expect(issue(input)).rejects.toMatchObject({ code: 'FEE_MATRIX_TYPE_SINGLE_LEVEL' });
    });
  });
});
