import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaCaseRepository } from '../../../infrastructure/repositories/case.repository';
import { PrismaUserRepository } from '../../../infrastructure/repositories/user.repository';
import { CasesService } from '../cases/cases.service';
import { BuildingsService } from '../buildings/buildings.service';
import { CensusSyncService } from '../buildings/census-sync.service';
import { adminCreateCitizenSubmissionSchema } from '@mechanization/shared-schemas';
import { ConflictError } from '../../common/exceptions';
import { AuditService } from '../audit/audit.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { CitizenMergeService } from './citizen-merge.service';
import { CitizensService } from './citizens.service';
import { OccupancyWritesService } from '../buildings/occupancy-writes.service';
import { UnitsService } from '../buildings/units.service';
import { UnitVisitsService } from '../buildings/unit-visits.service';
import { CitizenDuplicatesService } from './citizen-duplicates.service';

/**
 * «دمج ملفين» against a real Postgres — every table a person reaches.
 *
 * One man filed twice by two officers: the kept file (officer A) records flat
 * 1; the other (officer B, later) records flats 1 and 2, a plot, two bills —
 * one of them for the same notice and period as a bill on the kept file — a
 * case, and a tenant who named him as landlord. Each test is one fact that has
 * to hold across tables after the merge, after the next edit, and after the
 * undo.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_citizen_merge_spec';

const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('CitizenMergeService', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let buildings: BuildingsService;
  let unitsService: UnitsService;
  let unitVisits: UnitVisitsService;
  let occupancyWrites: OccupancyWritesService;
  let census: CensusSyncService;
  let merges: CitizenMergeService;
  let users: PrismaUserRepository;
  let adminId: string;

  const actor = () => ({ id: adminId, role: 'SUPER_ADMIN' as const });
  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-merge', tenantSlug: 'merge', schemaName: SCHEMA, prisma: db }, work);

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const events = new EventEmitter2();
    const cases = new CasesService(
      new PrismaCaseRepository(context),
      { findById: async () => ({ id: adminId, kind: 'CITIZEN' }) } as never,
      events,
    );
    buildings = new BuildingsService(context, events);
    unitsService = new UnitsService(context, events, buildings);
    unitVisits = new UnitVisitsService(context, cases, events, buildings);
    occupancyWrites = new OccupancyWritesService(context, cases, events, buildings, unitVisits);
    census = new CensusSyncService(context, cases, events);
    merges = new CitizenMergeService(
      context,
      events,
      new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never),
    );
    users = new PrismaUserRepository(context);

    adminId = await staff('مدير', 'SUPER_ADMIN');
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  // ─────────────────────────────  Fixtures  ─────────────────────────────

  async function staff(firstName: string, role: 'SUPER_ADMIN' | 'FIELD_INSPECTOR') {
    const id = randomUUID();
    await db.user.create({
      data: { id, kind: 'STAFF', tenantSlug: 'merge', email: `${id}@merge.gov.lb`, firstName, lastName: 'موظف', role },
    });
    return id;
  }

  const citizen = async (over: Record<string, unknown>) => {
    const id = randomUUID();
    await db.user.create({
      data: {
        id,
        kind: 'CITIZEN',
        tenantSlug: 'merge',
        firstName: 'حسين',
        middleName: 'علي',
        lastName: 'وطفى',
        referenceNumber: `BZR-2609-${randomUUID().slice(0, 6).toUpperCase()}`,
        ...over,
      },
    });
    return id;
  };

  const earnings = async (officerId: string) =>
    within(async () => (await users.listStaff()).find((row) => row.id === officerId)?.totalEarnings ?? 0);

  /** The one man, filed twice. */
  async function filedTwice() {
    const officerA = await staff('أ', 'FIELD_INSPECTOR');
    const officerB = await staff('ب', 'FIELD_INSPECTOR');
    const parcel = `M-${randomUUID().slice(0, 6)}`;

    const { building, units } = await within(async () => {
      const { building } = await buildings.create(
        { parcelNumber: parcel, structureType: 'RESIDENTIAL_BUILDING', lifecycleStatus: 'IN_USE', floorsCount: 1 },
        actor(),
      );
      const { units } = await unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 3, unitType: 'APARTMENT' },
        actor(),
      );
      return { building, units: [...units].sort((a, b) => a.sequence - b.sequence) };
    });
    const [u1, u2] = [units[0]!.id, units[1]!.id];

    const keepId = await citizen({ phone: '+96176000001', motherName: null });
    const absorbId = await citizen({ middleName: 'على', phone: '+96176000001', motherName: 'كاملة كنعان' });

    const keepReg = await db.registration.create({
      data: {
        citizenId: keepId,
        referenceNumber: `R-${randomUUID().slice(0, 10)}`,
        createdById: officerA,
        submittedAt: new Date('2026-09-01T09:00:00Z'),
        status: 'REQUIRES_REVIEW',
        flaggedFields: [{ path: 'personal.motherName', kind: 'UNESTABLISHED', reason: 'لم يُعرف' }],
      },
      select: { id: true },
    });
    const keepCard = await db.propertyEntry.create({
      data: {
        registrationId: keepReg.id,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        neighborhood: 'الحي',
        propertyNumber: parcel,
        buildingId: building.id,
        createdAt: new Date('2026-09-01T09:00:00Z'),
        units: { create: [{ unitType: 'APARTMENT', floor: '0', unitArea: 100, unitStatus: 'OWNER_OCCUPIED', unitId: u1 }] },
      },
      select: { id: true },
    });
    await within(() => census.syncRegistration({ registrationId: keepReg.id, citizenId: keepId, actor: actor() }));

    const absorbReg = await db.registration.create({
      data: {
        citizenId: absorbId,
        referenceNumber: `R-${randomUUID().slice(0, 10)}`,
        createdById: officerB,
        submittedAt: new Date('2026-09-20T09:00:00Z'),
      },
      select: { id: true },
    });
    const absorbCard = await db.propertyEntry.create({
      data: {
        registrationId: absorbReg.id,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        neighborhood: 'الحي',
        propertyNumber: parcel,
        buildingId: building.id,
        createdAt: new Date('2026-09-20T09:00:00Z'),
        units: {
          create: [
            { unitType: 'APARTMENT', floor: '0', unitArea: 100, unitStatus: 'OWNER_OCCUPIED', unitId: u1, createdAt: new Date('2026-09-20T09:00:00Z') },
            { unitType: 'APARTMENT', floor: '0', unitArea: 90, unitStatus: 'RENTED', unitId: u2, createdAt: new Date('2026-09-20T09:00:01Z') },
          ],
        },
      },
      select: { id: true, units: { orderBy: { createdAt: 'asc' }, select: { id: true, unitId: true } } },
    });
    const land = await db.propertyEntry.create({
      data: {
        registrationId: absorbReg.id,
        occupancyType: 'OWNER',
        propertyType: 'LAND',
        neighborhood: 'الحي',
        propertyNumber: '777',
        createdAt: new Date('2026-09-20T09:00:02Z'),
      },
      select: { id: true },
    });
    await within(() =>
      census.syncRegistration({ registrationId: absorbReg.id, citizenId: absorbId, actor: actor(), scope: 'REGISTRATION' }),
    );

    // Bills: one per file for the same notice and period, and one only the absorbed file carries.
    const notice = async (title: string) =>
      db.feeNotice.create({
        data: { title, amount: 1000, currency: 'LBP', frequency: 'ONCE', targetType: 'ALL_CITIZENS', dueDate: new Date('2026-12-31') },
        select: { id: true },
      });
    const shared = await notice(`رسم ${randomUUID().slice(0, 6)}`);
    const own = await notice(`رسم ${randomUUID().slice(0, 6)}`);
    const bill = (citizenId: string, feeNoticeId: string) =>
      db.citizenPayment.create({
        data: { citizenId, feeNoticeId, title: 'رسم', amount: 1000, currency: 'LBP', dueDate: new Date('2026-12-31'), periodKey: '2026' },
        select: { id: true },
      });
    const keepBill = await bill(keepId, shared.id);
    const twinBill = await bill(absorbId, shared.id);
    const ownBill = await bill(absorbId, own.id);

    // A tenant who named the absorbed file as landlord, through a link.
    const tenantId = await citizen({ firstName: 'مستأجر', middleName: null, lastName: 'تجربة' });
    const tenantReg = await db.registration.create({
      data: { citizenId: tenantId, referenceNumber: `R-${randomUUID().slice(0, 10)}` },
      select: { id: true },
    });
    const tenantCard = await db.propertyEntry.create({
      data: {
        registrationId: tenantReg.id,
        occupancyType: 'TENANT',
        propertyType: 'BUILDING',
        neighborhood: 'الحي',
        propertyNumber: parcel,
        buildingId: building.id,
        landlordCitizenId: absorbId,
        landlordLinkFootprint: { v: 1, ownerId: absorbId, linkedAt: new Date().toISOString(), actorId: adminId, units: [], mintedCardIds: [] },
        landlordLinkDismissedIds: [],
      },
      select: { id: true },
    });
    const dismissed = await db.propertyEntry.create({
      data: {
        registrationId: tenantReg.id,
        occupancyType: 'TENANT',
        propertyType: 'LAND',
        neighborhood: 'الحي',
        propertyNumber: '778',
        landlordLinkDismissedIds: [absorbId],
      },
      select: { id: true },
    });
    const kase = await db.case.create({
      data: { notes: 'حالة', status: 'RESOLVED', caseType: 'GENERAL_NOTE', resolvedCitizenId: absorbId },
      select: { id: true },
    });

    return {
      officerA,
      officerB,
      u1,
      u2,
      keepId,
      absorbId,
      keepReg: keepReg.id,
      absorbReg: absorbReg.id,
      keepCard: keepCard.id,
      absorbCard: absorbCard.id,
      absorbRows: absorbCard.units,
      land: land.id,
      keepBill: keepBill.id,
      twinBill: twinBill.id,
      ownBill: ownBill.id,
      tenantCard: tenantCard.id,
      dismissed: dismissed.id,
      kase: kase.id,
    };
  }

  const mergeIt = async (f: Awaited<ReturnType<typeof filedTwice>>) => {
    const preview = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));
    const result = await within(() =>
      merges.merge({
        keepId: f.keepId,
        absorbId: f.absorbId,
        reason: 'الشخص نفسه — الاسم واسم الأم والهاتف والسجل متطابقة',
        expected: { keep: preview.keep.version, absorb: preview.absorb.version },
        tenantSlug: 'merge',
        actor: actor(),
      }),
    );
    return { preview, result };
  };

  // ─────────────────────────────  The merge  ─────────────────────────────

  it('previews what it will do, including the officer who loses a duplicate dollar', async () => {
    const f = await filedTwice();
    const preview = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));

    expect(preview.blocks).toEqual([]);
    expect(preview.newestFiling).toMatchObject({ id: f.absorbReg, from: 'absorb' });
    expect(preview.cardsMoved.map((line) => line.cardId)).toEqual([f.keepCard]);
    expect(preview.duplicates).toHaveLength(1);
    expect(preview.pay).toEqual([expect.objectContaining({ officerId: f.officerB, delta: -1 })]);
    expect(preview.billsLeftBehind.map((bill) => bill.paymentId)).toEqual([f.twinBill]);
    expect(preview.fills).toEqual(expect.arrayContaining([{ field: 'motherName', value: 'كاملة كنعان' }]));
    expect(preview.counts).toMatchObject({ registrations: 1, bills: 1, cases: 1, tenantLinks: 1, spellsEnded: 1 });
  });

  it('moves everything onto one file, keeps each officer paid for their own work, and undoes exactly', async () => {
    const f = await filedTwice();
    const before = { a: await earnings(f.officerA), b: await earnings(f.officerB) };
    expect(before).toEqual({ a: 1, b: 2 });

    await mergeIt(f);

    // The person.
    const absorbed = await db.user.findUniqueOrThrow({ where: { id: f.absorbId } });
    const kept = await db.user.findUniqueOrThrow({ where: { id: f.keepId } });
    expect(absorbed.isActive).toBe(false);
    expect(kept.motherName).toBe('كاملة كنعان');
    expect(kept.middleName).toBe('علي');

    // The trail names the other file by id. Its رقم مرجعي signs that person in,
    // so it is never written out; only the masked hint is.
    const merged = await db.auditLogEntry.findMany({
      where: { action: { in: ['CITIZEN_MERGED', 'CITIZEN_MERGED_INTO'] }, entityId: { in: [f.keepId, f.absorbId] } },
    });
    expect(merged.find((row) => row.entityId === f.keepId)?.after).toMatchObject({
      other: { id: f.absorbId, maskedReference: expect.stringMatching(/••••••$/) },
    });
    const written = JSON.stringify(merged.map((row) => row.after));
    for (const reference of [absorbed.referenceNumber, kept.referenceNumber].filter(Boolean)) {
      expect(written).not.toContain(reference);
    }

    // The file: the newest filing, carrying every current card.
    expect((await db.registration.findUniqueOrThrow({ where: { id: f.absorbReg } })).citizenId).toBe(f.keepId);
    const moved = await db.propertyEntry.findUniqueOrThrow({ where: { id: f.keepCard } });
    expect(moved).toMatchObject({ registrationId: f.absorbReg, filedRegistrationId: f.keepReg });
    const current = await db.buildingUnit.findMany({
      where: { propertyEntry: { registrationId: f.absorbReg, endedAt: null }, endedAt: null },
      select: { unitId: true },
    });
    expect(current.map((row) => row.unitId).sort()).toEqual([f.u1, f.u2].sort());
    const duplicateRow = await db.buildingUnit.findUniqueOrThrow({ where: { id: f.absorbRows[0]!.id } });
    expect(duplicateRow.endReason).toBe('RECORDED_IN_ERROR');

    // The census: one current spell per flat, all his.
    const spells = await db.unitOccupancy.findMany({ where: { citizenId: f.keepId, toDate: null } });
    expect(spells.map((spell) => spell.unitId).sort()).toEqual([f.u1, f.u2].sort());
    expect(await db.unitOccupancy.count({ where: { citizenId: f.absorbId } })).toBe(0);

    // Money, a case, a tenant's link and their «ليس هذا المالك».
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: f.ownBill } })).citizenId).toBe(f.keepId);
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: f.twinBill } })).citizenId).toBe(f.absorbId);
    expect((await db.case.findUniqueOrThrow({ where: { id: f.kase } })).resolvedCitizenId).toBe(f.keepId);
    const link = await db.propertyEntry.findUniqueOrThrow({ where: { id: f.tenantCard } });
    expect(link.landlordCitizenId).toBe(f.keepId);
    expect((link.landlordLinkFootprint as { ownerId: string }).ownerId).toBe(f.keepId);
    expect((await db.propertyEntry.findUniqueOrThrow({ where: { id: f.dismissed } })).landlordLinkDismissedIds).toEqual([f.keepId]);

    // Pay: A keeps the card that moved; B loses only the duplicate copy.
    expect({ a: await earnings(f.officerA), b: await earnings(f.officerB) }).toEqual({ a: 1, b: 1 });

    // And back.
    const { into } = await within(() => merges.mergesOf(f.absorbId));
    expect(into).not.toBeNull();
    expect((await within(() => merges.unmergePreview(into!.id))).blocks).toEqual([]);
    await within(() =>
      merges.unmerge({ mergeId: into!.id, reason: 'دُمجا خطأً — أخوان', tenantSlug: 'merge', actor: actor() }),
    );

    expect((await db.user.findUniqueOrThrow({ where: { id: f.absorbId } })).isActive).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: f.keepId } })).motherName).toBeNull();
    expect((await db.registration.findUniqueOrThrow({ where: { id: f.absorbReg } })).citizenId).toBe(f.absorbId);
    expect(await db.propertyEntry.findUniqueOrThrow({ where: { id: f.keepCard } })).toMatchObject({
      registrationId: f.keepReg,
      filedRegistrationId: null,
    });
    expect((await db.buildingUnit.findUniqueOrThrow({ where: { id: f.absorbRows[0]!.id } })).endReason).toBeNull();
    expect(await db.unitOccupancy.count({ where: { citizenId: f.absorbId, toDate: null } })).toBe(2);
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: f.ownBill } })).citizenId).toBe(f.absorbId);
    expect((await db.propertyEntry.findUniqueOrThrow({ where: { id: f.tenantCard } })).landlordCitizenId).toBe(f.absorbId);
    expect((await db.propertyEntry.findUniqueOrThrow({ where: { id: f.dismissed } })).landlordLinkDismissedIds).toEqual([f.absorbId]);
    expect((await db.registration.findUniqueOrThrow({ where: { id: f.keepReg } })).status).toBe('REQUIRES_REVIEW');
    expect({ a: await earnings(f.officerA), b: await earnings(f.officerB) }).toEqual(before);
  });

  it("survives the kept file's next edit: the census sync ends nothing it merged", async () => {
    const f = await filedTwice();
    await mergeIt(f);

    const sync = await within(() =>
      census.syncRegistration({ registrationId: f.absorbReg, citizenId: f.keepId, actor: actor() }),
    );
    expect(sync.occupanciesEnded).toBe(0);
    const spells = await db.unitOccupancy.findMany({ where: { citizenId: f.keepId, toDate: null } });
    expect(spells.map((spell) => spell.unitId).sort()).toEqual([f.u1, f.u2].sort());
  });

  it('refuses an undo once the file has changed since', async () => {
    const f = await filedTwice();
    await mergeIt(f);
    await db.propertyEntry.update({ where: { id: f.land }, data: { propertyNumber: '779' } });

    const { into } = await within(() => merges.mergesOf(f.absorbId));
    const { blocks } = await within(() => merges.unmergePreview(into!.id));
    expect(blocks.map((block) => block.code)).toEqual(['CHANGED_SINCE']);
    expect(blocks[0]!.refusal).toEqual({ code: 'UNMERGE_CHANGED_SINCE', params: {} });
    await expect(
      within(() => merges.unmerge({ mergeId: into!.id, reason: 'محاولة تراجع', tenantSlug: 'merge', actor: actor() })),
    ).rejects.toMatchObject({ code: 'UNMERGE_CHANGED_SINCE' });
  });

  it('refuses a merge whose preview has gone stale, and writes nothing', async () => {
    const f = await filedTwice();
    const preview = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));
    await db.user.update({ where: { id: f.absorbId }, data: { phone: '+96176000099' } });

    await expect(
      within(() =>
        merges.merge({
          keepId: f.keepId,
          absorbId: f.absorbId,
          reason: 'الشخص نفسه — تحقق من السجل',
          expected: { keep: preview.keep.version, absorb: preview.absorb.version },
          tenantSlug: 'merge',
          actor: actor(),
        }),
      ),
    ).rejects.toMatchObject({ code: 'MERGE_PREVIEW_STALE' });
    expect((await db.user.findUniqueOrThrow({ where: { id: f.absorbId } })).isActive).toBe(true);
    expect(await db.citizenMerge.count({ where: { absorbedId: f.absorbId } })).toBe(0);
  });

  // ─────────────────────────────  What the review found  ─────────────────────────────

  const undoOf = async (absorbedId: string) => {
    const { into } = await within(() => merges.mergesOf(absorbedId));
    return within(() => merges.unmerge({ mergeId: into!.id, reason: 'تراجع للاختبار', tenantSlug: 'merge', actor: actor() }));
  };

  it('moves the shared unit bills the absorbed person owes onto the kept file, leaves one both owe, and undoes exactly (0099)', async () => {
    const f = await filedTwice();
    const notice = await db.feeNotice.create({
      data: {
        title: `رسم القيمة التأجيرية ${randomUUID().slice(0, 6)}`,
        amount: 0,
        basis: 'TIERED_AREA',
        matrixBrackets: [{ code: 'A' }],
        frequency: 'ONCE',
        targetType: 'ALL_CITIZENS',
        dueDate: new Date('2026-12-31'),
      },
    });
    const sharedBill = (unitId: string) =>
      db.citizenPayment.create({
        data: { unitId, feeNoticeId: notice.id, title: notice.title, amount: 1_000_000, dueDate: notice.dueDate },
      });
    const owedAlone = await sharedBill(f.u1);
    const owedByBoth = await sharedBill(f.u2);
    await db.citizenPaymentDebtor.createMany({
      data: [
        { paymentId: owedAlone.id, citizenId: f.absorbId, role: 'OWNER' },
        { paymentId: owedByBoth.id, citizenId: f.absorbId, role: 'OWNER' },
        { paymentId: owedByBoth.id, citizenId: f.keepId, role: 'OWNER' },
      ],
    });
    const debtorsOf = async (paymentId: string) =>
      (await db.citizenPaymentDebtor.findMany({ where: { paymentId }, select: { citizenId: true } }))
        .map((row) => row.citizenId)
        .sort();

    await mergeIt(f);

    expect(await debtorsOf(owedAlone.id)).toEqual([f.keepId]);
    // Both were already debtors: the bill is owed either way, and the absorbed row is not the merge's to delete.
    expect(await debtorsOf(owedByBoth.id)).toEqual([f.absorbId, f.keepId].sort());

    await undoOf(f.absorbId);

    expect(await debtorsOf(owedAlone.id)).toEqual([f.absorbId]);
    expect(await debtorsOf(owedByBoth.id)).toEqual([f.absorbId, f.keepId].sort());
  });

  it('moves the unit charges with their bills, leaves a bill whose charge the kept file already holds, and undoes exactly (0129, BF-14)', async () => {
    const f = await filedTwice();
    const feeType = await db.feeType.findFirstOrThrow({ where: { isSystem: true }, select: { id: true } });
    const notice = () =>
      db.feeNotice.create({
        data: {
          title: `رسم القيمة التأجيرية ${randomUUID().slice(0, 6)}`,
          amount: 100_000,
          basis: 'PER_UNIT',
          frequency: 'ANNUALLY',
          targetType: 'ALL_CITIZENS',
          dueDate: new Date('2027-03-31'),
          feeTypeId: feeType.id,
        },
      });
    const [first, second] = [await notice(), await notice()];
    const chargedBill = async (citizenId: string, feeNoticeId: string, periodKey: string, unitId: string) => {
      const bill = await db.citizenPayment.create({
        data: { citizenId, feeNoticeId, periodKey, title: 'رسم القيمة التأجيرية', amount: 100_000, dueDate: new Date('2027-03-31') },
      });
      const charge = await db.feeCharge.create({
        data: {
          kind: 'PERIODIC',
          feeTypeId: feeType.id,
          feeNoticeId,
          periodKey,
          unitKey: `unit:${unitId}`,
          unitId,
          liableCitizenId: citizenId,
          amount: 100_000,
          billId: bill.id,
        },
      });
      return { billId: bill.id, chargeId: charge.id };
    };
    // Two duplicate files were each charged for the same flat in 2027, under two notices of one type.
    const keptOwn = await chargedBill(f.keepId, first.id, '2027', f.u1);
    const clashing = await chargedBill(f.absorbId, second.id, '2027', f.u1);
    const moving = await chargedBill(f.absorbId, second.id, '2028', f.u2);
    const liable = async (chargeId: string) =>
      (await db.feeCharge.findUniqueOrThrow({ where: { id: chargeId }, select: { liableCitizenId: true } })).liableCitizenId;
    const holder = async (billId: string) =>
      (await db.citizenPayment.findUniqueOrThrow({ where: { id: billId }, select: { citizenId: true } })).citizenId;

    const preview = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));
    // The fixture's twin bill (same notice and period) stays as before; the clashing charge's bill beside it.
    expect(preview.billsLeftBehind.map((bill) => bill.paymentId).sort()).toEqual([f.twinBill, clashing.billId].sort());

    await mergeIt(f);

    expect([await holder(moving.billId), await liable(moving.chargeId)]).toEqual([f.keepId, f.keepId]);
    // One person cannot be charged twice for one flat, type and period: that bill and its charge stay put.
    expect([await holder(clashing.billId), await liable(clashing.chargeId)]).toEqual([f.absorbId, f.absorbId]);
    expect(await liable(keptOwn.chargeId)).toBe(f.keepId);

    await undoOf(f.absorbId);

    expect([await holder(moving.billId), await liable(moving.chargeId)]).toEqual([f.absorbId, f.absorbId]);
    expect([await holder(clashing.billId), await liable(clashing.chargeId)]).toEqual([f.absorbId, f.absorbId]);
    expect(await liable(keptOwn.chargeId)).toBe(f.keepId);
  });

  // ─────────────────────────────  Credits (0131, 0133, BF-83)  ─────────────────────────────

  /** A credit on `citizenId`'s file, raised off a charge of theirs, with uses of it on that charge. */
  const creditOn = async (citizenId: string, amount: number, used: number[] = []) => {
    const bill = await db.citizenPayment.create({
      data: { citizenId, title: 'رسم القيمة التأجيرية', amount: 500_000, periodKey: '2026', dueDate: new Date('2026-03-31') },
    });
    const charge = await db.feeCharge.create({
      data: { kind: 'DIRECT', periodKey: '2026', liableCitizenId: citizenId, amount: 500_000, billId: bill.id },
    });
    const credit = await db.citizenCredit.create({
      data: {
        citizenId,
        amount,
        sourceChargeId: charge.id,
        chargeAmountBefore: 500_000 + amount,
        chargeAmountAfter: 500_000,
        reason: 'اعتراض مقبول على المساحة',
        raisedById: adminId,
      },
    });
    const uses: string[] = [];
    for (const part of used) {
      const use = await db.citizenCreditUse.create({
        data: { creditId: credit.id, kind: 'APPLIED', amount: part, chargeId: charge.id, recordedById: adminId },
      });
      uses.push(use.id);
    }
    return { creditId: credit.id, uses };
  };
  const ownerOf = async (creditId: string) =>
    (await db.citizenCredit.findUniqueOrThrow({ where: { id: creditId }, select: { citizenId: true } })).citizenId;
  const usesOf = async (creditId: string) =>
    (await db.citizenCreditUse.findMany({ where: { creditId }, select: { id: true }, orderBy: { id: 'asc' } })).map((use) => use.id);

  it('carries every credit of the absorbed file — open, part-used, spent — with its uses, and gives them back on undo', async () => {
    const f = await filedTwice();
    const open = await creditOn(f.absorbId, 40_000);
    const partUsed = await creditOn(f.absorbId, 30_000, [10_000]);
    const spent = await creditOn(f.absorbId, 20_000, [20_000]);
    const keptOwn = await creditOn(f.keepId, 5_000);

    const { preview } = await mergeIt(f);
    // What moves, and what is left of it to use: 40,000 + 20,000 + 0.
    expect(preview.creditsCarried).toEqual([{ currency: 'LBP', credits: 3, balance: 60_000 }]);
    expect(preview.blocks).toEqual([]);

    for (const credit of [open, partUsed, spent]) {
      expect(await ownerOf(credit.creditId)).toBe(f.keepId);
      expect(await usesOf(credit.creditId)).toEqual([...credit.uses].sort());
    }
    expect(await ownerOf(keptOwn.creditId)).toBe(f.keepId);
    expect(await db.citizenCredit.count({ where: { citizenId: f.absorbId } })).toBe(0);
    // The amounts, the source charge and the reason are as they were raised (0133 lets only the owner change).
    const row = await db.citizenCredit.findUniqueOrThrow({ where: { id: open.creditId } });
    expect({ amount: Number(row.amount), reason: row.reason, raisedById: row.raisedById }).toEqual({
      amount: 40_000,
      reason: 'اعتراض مقبول على المساحة',
      raisedById: adminId,
    });
    const trail = await db.auditLogEntry.findFirstOrThrow({ where: { action: 'CITIZEN_MERGED', entityId: f.keepId } });
    expect(trail.after).toMatchObject({ credits: 3 });

    await undoOf(f.absorbId);

    for (const credit of [open, partUsed, spent]) {
      expect(await ownerOf(credit.creditId)).toBe(f.absorbId);
      expect(await usesOf(credit.creditId)).toEqual([...credit.uses].sort());
    }
    expect(await ownerOf(keptOwn.creditId)).toBe(f.keepId);
  });

  it('shows no credit line when the absorbed file holds none', async () => {
    const f = await filedTwice();
    await creditOn(f.keepId, 5_000);
    const preview = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));
    expect(preview.creditsCarried).toEqual([]);
  });

  it('refuses the undo once a carried credit has been used on the kept file since', async () => {
    const f = await filedTwice();
    const carried = await creditOn(f.absorbId, 40_000);
    await mergeIt(f);
    const charge = await db.feeCharge.findFirstOrThrow({ where: { liableCitizenId: f.keepId }, select: { id: true } });
    await db.citizenCreditUse.create({
      data: { creditId: carried.creditId, kind: 'APPLIED', amount: 15_000, chargeId: charge.id, recordedById: adminId },
    });

    const { into } = await within(() => merges.mergesOf(f.absorbId));
    expect((await within(() => merges.unmergePreview(into!.id))).blocks.map((block) => block.code)).toEqual(['CHANGED_SINCE']);
    expect(await ownerOf(carried.creditId)).toBe(f.keepId);
  });

  it('refuses a merge whose absorbed file gained a credit since the preview, and writes nothing', async () => {
    const f = await filedTwice();
    const preview = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));
    const late = await creditOn(f.absorbId, 25_000);

    await expect(
      within(() =>
        merges.merge({
          keepId: f.keepId,
          absorbId: f.absorbId,
          reason: 'الشخص نفسه — تحقق من السجل',
          expected: { keep: preview.keep.version, absorb: preview.absorb.version },
          tenantSlug: 'merge',
          actor: actor(),
        }),
      ),
    ).rejects.toMatchObject({ code: 'MERGE_PREVIEW_STALE' });
    expect(await ownerOf(late.creditId)).toBe(f.absorbId);
  });

  it('takes «لا يملك رقم هاتف» onto a kept file with no answer, and gives it back on undo', async () => {
    const f = await filedTwice();
    await db.user.update({
      where: { id: f.keepId },
      data: { phone: null, whatsapp: null, hasNoPhone: false, contactPhone: null },
    });
    await db.user.update({
      where: { id: f.absorbId },
      data: { phone: null, whatsapp: null, hasNoPhone: true, contactPhone: '+96171444555' },
    });

    await mergeIt(f);
    const merged = await db.user.findUniqueOrThrow({ where: { id: f.keepId } });
    expect([merged.hasNoPhone, merged.contactPhone, merged.phone]).toEqual([true, '+96171444555', null]);

    // The undo empties what the merge filled — and «لا يملك رقم هاتف», a NOT NULL flag, goes back to false.
    await undoOf(f.absorbId);
    const restored = await db.user.findUniqueOrThrow({ where: { id: f.keepId } });
    expect([restored.hasNoPhone, restored.contactPhone]).toEqual([false, null]);
  });

  it('fills «مغترب» on a kept non-resident file that was never asked, and empties it again on undo (migration 0138)', async () => {
    const f = await filedTwice();
    await db.user.update({ where: { id: f.keepId }, data: { residence: 'NON_RESIDENT_OWNER' } });
    await db.user.update({ where: { id: f.absorbId }, data: { residence: 'NON_RESIDENT_OWNER', livesAbroad: false } });
    const stored = async () => (await db.user.findUniqueOrThrow({ where: { id: f.keepId } })).livesAbroad;

    await mergeIt(f);
    expect(await stored()).toBe(false);
    await undoOf(f.absorbId);
    expect(await stored()).toBeNull();
  });

  it('undoes a chain of merges in reverse order', async () => {
    const f = await filedTwice();
    await mergeIt(f);
    // The kept file is itself folded into a third one.
    const thirdId = await citizen({ motherName: 'كاملة كنعان', phone: '+96176000077' });
    const preview = await within(() => merges.preview({ keepId: thirdId, absorbId: f.keepId }));
    await within(() =>
      merges.merge({
        keepId: thirdId,
        absorbId: f.keepId,
        reason: 'الشخص نفسه مرة ثالثة — للاختبار',
        expected: { keep: preview.keep.version, absorb: preview.absorb.version },
        tenantSlug: 'merge',
        actor: actor(),
      }),
    );

    // The first merge waits for the second to be undone…
    const { into } = await within(() => merges.mergesOf(f.absorbId));
    const again = (await within(() => merges.unmergePreview(into!.id))).blocks;
    expect(again.map((block) => block.code)).toEqual(['MERGED_AGAIN']);
    expect(again[0]!.refusal).toMatchObject({ code: 'UNMERGE_MERGED_AGAIN', params: { name: expect.any(String) } });
    await undoOf(f.keepId);
    // …and then goes through, because an undo restores what it moved to the letter.
    expect((await within(() => merges.unmergePreview(into!.id))).blocks).toEqual([]);
    await undoOf(f.absorbId);
    expect((await db.registration.findUniqueOrThrow({ where: { id: f.absorbReg } })).citizenId).toBe(f.absorbId);
    expect((await db.user.findUniqueOrThrow({ where: { id: f.keepId } })).isActive).toBe(true);
  });

  it('moves the absorbed person’s municipal requests, but one that would be a second open request of its kind, and back on undo (migration 0092)', async () => {
    const f = await filedTwice();
    const request = (citizenId: string, requestType: 'OTHER' | 'RESIDENCY') =>
      db.citizenRequest.create({
        data: {
          requestNumber: `REQ-T-${randomUUID().slice(0, 8)}`,
          citizenId,
          channel: 'ONLINE',
          requestType,
          applicantCapacity: 'OWNER',
          clientRequestId: randomUUID(),
        },
      });
    await request(f.keepId, 'OTHER');
    const twin = await request(f.absorbId, 'OTHER');
    const own = await request(f.absorbId, 'RESIDENCY');

    await mergeIt(f);
    expect((await db.citizenRequest.findUniqueOrThrow({ where: { id: own.id } })).citizenId).toBe(f.keepId);
    // Two open «طلب عام» on one file would break the one-open index: the absorbed one stays.
    expect((await db.citizenRequest.findUniqueOrThrow({ where: { id: twin.id } })).citizenId).toBe(f.absorbId);

    await undoOf(f.absorbId);
    expect((await db.citizenRequest.findUniqueOrThrow({ where: { id: own.id } })).citizenId).toBe(f.absorbId);
  });

  it('moves the absorbed person’s violation fines, and their FINE charges, onto the kept file, and back on undo (migration 0130)', async () => {
    const f = await filedTwice();
    const type = await db.violationType.create({ data: { nameAr: `مخالفة ${randomUUID().slice(0, 6)}` }, select: { id: true } });
    const billId = (
      await db.citizenPayment.create({
        data: { citizenId: f.absorbId, title: 'غرامة', amount: 500_000, dueDate: new Date('2026-12-01T00:00:00.000Z'), invoiceNumber: `FIN-2612-${randomUUID().slice(0, 4)}` },
        select: { id: true },
      })
    ).id;
    const fine = await db.violationFine.create({
      data: {
        citizenId: f.absorbId,
        violationTypeId: type.id,
        amount: 500_000,
        referenceNumber: 'محضر 55',
        violationDate: new Date('2026-11-30T00:00:00.000Z'),
        status: 'APPROVED',
        recordedById: adminId,
        approvedById: adminId,
        approvedAt: new Date(),
        number: `FIN-2612-${randomUUID().slice(0, 4)}`,
        billId,
      },
      select: { id: true },
    });
    await db.feeCharge.create({
      data: { kind: 'FINE', periodKey: 'ONCE', liableCitizenId: f.absorbId, amount: 500_000, billId, violationFineId: fine.id, raisedById: adminId },
    });

    await mergeIt(f);
    expect((await db.violationFine.findUniqueOrThrow({ where: { id: fine.id } })).citizenId).toBe(f.keepId);
    expect((await db.feeCharge.findUniqueOrThrow({ where: { violationFineId: fine.id } })).liableCitizenId).toBe(f.keepId);
    // The fine's bill moved with the person's bills, as every bill does.
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: billId } })).citizenId).toBe(f.keepId);

    await undoOf(f.absorbId);
    expect((await db.violationFine.findUniqueOrThrow({ where: { id: fine.id } })).citizenId).toBe(f.absorbId);
    expect((await db.feeCharge.findUniqueOrThrow({ where: { violationFineId: fine.id } })).liableCitizenId).toBe(f.absorbId);
  });

  it('hands «المالك المسؤول» to the kept file, and back on undo (migration 0075)', async () => {
    const f = await filedTwice();
    // A co-owner beside the absorbed person on flat 2, and the absorbed person named to pay for both.
    const brother = await citizen({ firstName: 'شريك', middleName: null, lastName: 'تجربة' });
    await db.unitOccupancy.create({ data: { unitId: f.u2, citizenId: brother, role: 'OWNER' } });
    await db.unit.update({
      where: { id: f.u2 },
      data: { ownerBillingMode: 'RESPONSIBLE_OWNER', responsibleOwnerId: f.absorbId },
    });

    await mergeIt(f);
    // Left on the absorbed file, the flat would fall back to the equal split on its own.
    expect((await db.unit.findUniqueOrThrow({ where: { id: f.u2 } })).responsibleOwnerId).toBe(f.keepId);

    await undoOf(f.absorbId);
    const restored = await db.unit.findUniqueOrThrow({ where: { id: f.u2 } });
    expect([restored.ownerBillingMode, restored.responsibleOwnerId]).toEqual(['RESPONSIBLE_OWNER', f.absorbId]);
  });

  it('refuses the undo once the responsible owner it re-pointed has been changed since', async () => {
    const f = await filedTwice();
    const brother = await citizen({ firstName: 'شريك', middleName: null, lastName: 'تجربة' });
    await db.unitOccupancy.create({ data: { unitId: f.u2, citizenId: brother, role: 'OWNER' } });
    await db.unit.update({
      where: { id: f.u2 },
      data: { ownerBillingMode: 'RESPONSIBLE_OWNER', responsibleOwnerId: f.absorbId },
    });
    await mergeIt(f);
    // An officer names the brother instead, after the merge.
    await db.unit.update({ where: { id: f.u2 }, data: { responsibleOwnerId: brother } });

    const { into } = await within(() => merges.mergesOf(f.absorbId));
    const { blocks } = await within(() => merges.unmergePreview(into!.id));
    expect(blocks.map((block) => block.code)).toEqual(['CHANGED_SINCE']);
  });

  it('undoes only its own change to a «ليس هذا المالك» list, keeping answers given since', async () => {
    const f = await filedTwice();
    await mergeIt(f);
    const someoneElse = await citizen({ firstName: 'آخر', middleName: null, lastName: 'تجربة' });
    await db.propertyEntry.update({
      where: { id: f.dismissed },
      data: { landlordLinkDismissedIds: [f.keepId, someoneElse] },
    });
    await undoOf(f.absorbId);
    const ids = (await db.propertyEntry.findUniqueOrThrow({ where: { id: f.dismissed } })).landlordLinkDismissedIds;
    expect(ids.sort()).toEqual([f.absorbId, someoneElse].sort());
  });

  it('keeps a «غير مؤكَّد» flag on the same flat when the rows were saved in one go', async () => {
    const f = await filedTwice();
    // Rows written by one nested create share `createdAt`: the form's order among them is the database's.
    const tied = await db.propertyEntry.create({
      data: {
        registrationId: f.absorbReg,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        neighborhood: 'الحي',
        propertyNumber: 'TIED',
        units: {
          create: [
            { unitType: 'APARTMENT', floor: '1', unitArea: 80, unitId: null },
            { unitType: 'APARTMENT', floor: '2', unitArea: 90, unitId: null },
          ],
        },
      },
      select: { id: true },
    });
    const formOrder = async (registrationId: string) =>
      (
        await db.registration.findUniqueOrThrow({
          where: { id: registrationId },
          select: {
            properties: {
              where: { endedAt: null },
              orderBy: { createdAt: 'asc' },
              select: { id: true, units: { where: { endedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true } } },
            },
          },
        })
      ).properties;
    const before = await formOrder(f.absorbReg);
    const cardAt = before.findIndex((card) => card.id === tied.id);
    const target = before[cardAt]!.units[1]!.id;
    await db.registration.update({
      where: { id: f.absorbReg },
      data: { flaggedFields: [{ path: `properties.${cardAt}.units.1.unitArea`, kind: 'UNESTABLISHED', reason: 'لم تُقَس' }] },
    });

    await mergeIt(f);

    const after = await formOrder(f.absorbReg);
    const flags = (await db.registration.findUniqueOrThrow({ where: { id: f.absorbReg } })).flaggedFields as Array<{
      path: string;
    }>;
    const area = flags.find((flag) => flag.path.endsWith('.unitArea'))!;
    const [, card, unit] = /^properties\.(\d+)\.units\.(\d+)\./.exec(area.path)!;
    expect(after[Number(card)]!.units[Number(unit)]!.id).toBe(target);
  });

  it('refuses to write anything against a file folded away — the flat, reactivation, deletion', async () => {
    const f = await filedTwice();
    await mergeIt(f);
    const citizens = new CitizensService(
      context,
      {} as never,
      {} as never,
      {} as never,
      census,
      {} as never,
      new EventEmitter2(),
      new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never), {} as never, {} as never, new CitizenDuplicatesService(context),
    );
    const refusal = (work: () => Promise<unknown>) => within(work).then(() => null, (caught: unknown) => caught);

    const occupancy = await refusal(() =>
      occupancyWrites.recordOccupancy({ unitId: f.u2, citizenId: f.absorbId, role: 'OWNER' } as never, actor()),
    );
    expect((occupancy as ConflictError).details).toMatchObject({ code: 'MERGED_AWAY', survivorId: f.keepId });

    const reactivate = await refusal(() =>
      citizens.setActive({ tenantSlug: 'merge', citizenId: f.absorbId, isActive: true, actor: actor() }),
    );
    expect((reactivate as ConflictError).details).toMatchObject({ code: 'MERGED_AWAY' });

    expect((await db.user.findUniqueOrThrow({ where: { id: f.absorbId } })).isActive).toBe(false);
  });

  // ─────────────────────────────  Stopped, not asked  ─────────────────────────────

  describe('creating a file for somebody already on it', () => {
    const household = (over: Record<string, unknown> = {}) =>
      adminCreateCitizenSubmissionSchema.parse({
        residence: 'RESIDENT',
        personal: {
          firstName: 'حسين',
          middleName: 'على',
          lastName: 'وطفى',
          motherName: 'كاملة كنعان',
          gender: 'MALE',
          civilRecordNumber: '٤٠',
          nationality: 'لبناني',
          isLebanese: true,
          residentStatus: 'VILLAGE_RESIDENT',
          ...over,
        },
        contact: { maritalStatus: 'MARRIED', phone: '76 000 999', whatsappSameAsPhone: true, actualHouseholdMembers: '4' },
        properties: [],
        flags: [],
      });

    /** Both files of the pair under one family name no other test uses. */
    const isolate = async (f: Awaited<ReturnType<typeof filedTwice>>, lastName: string, mother: string) => {
      await db.user.update({ where: { id: f.keepId }, data: { lastName, motherName: mother, civilRecordNumber: '40' } });
      await db.user.update({ where: { id: f.absorbId }, data: { lastName } });
    };

    const service = (submit: jest.Mock) =>
      new CitizensService(
        context,
        { submit } as never,
        { resolve: async () => ({ allowsPropertyType: () => true, referencePrefix: 'MRG' }) } as never,
        { findManyByNumber: async () => new Map(), count: async () => 0 } as never,
        census,
        {} as never,
        new EventEmitter2(),
        new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never), {} as never, {} as never, new CitizenDuplicatesService(context),
      );

    it('refuses an officer outright — from the form and from the offline queue alike — and writes nothing', async () => {
      const f = await filedTwice();
      await isolate(f, 'عساف', 'كاملة كنعان');
      const submit = jest.fn();
      const officer = { id: f.officerA, role: 'FIELD_INSPECTOR' as const };

      for (const reviewDuplicates of [true, false]) {
        const refusal = await within(() =>
          service(submit).create({
            tenantSlug: 'merge',
            payload: {
              ...household({ lastName: 'عساف' }),
              reviewDuplicates,
              // «شخص آخر» from an officer does not get past a certain match.
              duplicateReview: { differentFrom: [f.keepId], sharedPhoneWith: [], sharedPhoneWithLandlord: false, reason: 'شخص آخر حسب قوله' },
            } as never,
            actor: officer,
          }),
        ).catch((caught: unknown) => caught);
        expect(refusal).toBeInstanceOf(ConflictError);
        expect((refusal as ConflictError).details).toMatchObject({ code: 'DUPLICATE_BLOCKED' });
        expect(refusal).toMatchObject({ code: 'CITIZEN_DUPLICATE_BLOCKED' });
      }
      expect(submit).not.toHaveBeenCalled();
    });

    it('lets an administrator file past it, naming the record as a different person', async () => {
      const f = await filedTwice();
      await isolate(f, 'حمدان', 'سعاد حمدان');
      const submit = jest.fn().mockResolvedValue({ registrationId: 'r', citizenId: 'c', referenceNumber: 'x', propertyIds: [], deduplicated: true });
      await within(() =>
        service(submit).create({
          tenantSlug: 'merge',
          payload: {
            ...household({ lastName: 'حمدان', motherName: 'سعاد حمدان' }),
            reviewDuplicates: true,
            duplicateReview: { differentFrom: [f.keepId, f.absorbId], sharedPhoneWith: [], sharedPhoneWithLandlord: false, reason: 'توأم بالاسم نفسه — تحقّق المختار' },
          } as never,
          actor: { id: adminId, role: 'SUPER_ADMIN' as const },
        }),
      ).catch(() => undefined);
      expect(submit).toHaveBeenCalledTimes(1);
    });

    it('still only asks when the mother on file is a lone first name', async () => {
      const f = await filedTwice();
      await isolate(f, 'زين الدين', 'كاملة');
      const refusal = await within(() =>
        service(jest.fn()).create({
          tenantSlug: 'merge',
          payload: { ...household({ lastName: 'زين الدين' }), reviewDuplicates: true } as never,
          actor: { id: f.officerA, role: 'FIELD_INSPECTOR' as const },
        }),
      ).catch((caught: unknown) => caught);
      expect(refusal).toBeInstanceOf(ConflictError);
      expect((refusal as ConflictError).details).not.toMatchObject({ code: 'DUPLICATE_BLOCKED' });
      expect((refusal as ConflictError).details).toHaveProperty('duplicateReview');
    });
  });

  it('refuses to fold a file into one that is itself folded away, and a second merge of the same file', async () => {
    const f = await filedTwice();
    await mergeIt(f);
    const again = await within(() => merges.preview({ keepId: f.keepId, absorbId: f.absorbId }));
    expect(again.blocks.map((block) => block.code)).toEqual(expect.arrayContaining(['INACTIVE', 'ALREADY_MERGED']));
  });
});
