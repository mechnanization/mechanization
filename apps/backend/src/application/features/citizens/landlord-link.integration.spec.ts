import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { adminUpdateCitizenSubmissionSchema } from '@mechanization/shared-schemas';
import type { CreateFeeNotice } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaCaseRepository } from '../../../infrastructure/repositories/case.repository';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { ConflictError, ValidationError } from '../../../domain/errors/domain-error';
import { CasesService } from '../cases/cases.service';
import { BuildingsService } from '../buildings/buildings.service';
import { CensusSyncService } from '../buildings/census-sync.service';
import { CitizensService } from './citizens.service';
import { LandlordLinkService, readFootprint } from './landlord-link.service';
import { feeServices } from '../fees/fee-services.testing';
import type { FeeNoticesService } from '../fees/fee-notices.service';
import { OccupancyWritesService } from '../buildings/occupancy-writes.service';
import { UnitsService } from '../buildings/units.service';
import { UnitVisitsService } from '../buildings/unit-visits.service';
import { CitizenDuplicatesService } from './citizen-duplicates.service';
import { LandlordUnlinkService } from './landlord-unlink.service';
import { LandlordLinkQueueService } from './landlord-link-queue.service';

/**
 * Owner links against a real Postgres — what a link writes, and that undoing
 * it removes exactly that.
 *
 * ## Why this suite exists
 *
 * A link writes into somebody else's records: an `OWNER` occupancy, a unit row
 * on the owner's card, sometimes the card itself, a case closed on the flat —
 * six tables, through three services, in one transaction. The promise that
 * «إلغاء الربط» reverts all of it and nothing else is only true if a database
 * says so. A stub would let a revert delete the wrong row and still pass.
 *
 * Every test starts from what happens in the field: a tenant filed first,
 * naming a number; the owner registered later on it.
 *
 * Set `TEST_DATABASE_URL` to run it; CI always does. Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_landlord_link_spec';

const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

/** «03 123456», as `internationalPhone` stores it. */
const OWNER_PHONE_TYPED = '03 123456';

describeIfDb('LandlordLinkService', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let buildings: BuildingsService;
  let unitsService: UnitsService;
  let unitVisits: UnitVisitsService;
  let occupancyWrites: OccupancyWritesService;
  let census: CensusSyncService;
  let links: LandlordLinkService;
  let unlinks: LandlordUnlinkService;
  let linkQueue: LandlordLinkQueueService;
  let citizens: CitizensService;
  let duplicates: CitizenDuplicatesService;
  let feeNotices: FeeNoticesService;
  let officerId: string;

  const actor = () => ({ id: officerId, role: 'SUPER_ADMIN' as const });

  /**
   * Every service call runs inside a tenant scope, as a request does — which is
   * what lets `LandlordLinkService` re-enter it with a transaction client and
   * have `BuildingsService` write through that transaction.
   */
  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run(
      { tenantId: 'tenant-links', tenantSlug: 'links', schemaName: SCHEMA, prisma: db },
      work,
    );

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const events = new EventEmitter2();
    /*
      The real audit subscriber, wired the way Nest wires it.

      A link's writes emit `building.changed` from *inside* its transaction.
      The subscriber queues its row until the transaction commits — see
      `runInTenantTransaction` — so these prove the audit row is written for a
      link that committed and never for one that rolled back, rather than being
      sent to an already-closed transaction and lost.
    */
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    events.on('building.changed', (payload) => audit.onBuildingChanged(payload));
    events.on('citizen.changed', (payload) => audit.onCitizenChanged(payload));

    const cases = new CasesService(
      new PrismaCaseRepository(context),
      { findById: async () => ({ id: officerId, kind: 'CITIZEN' }) } as never,
      events,
    );
    buildings = new BuildingsService(context, events);
    unitsService = new UnitsService(context, events, buildings);
    unitVisits = new UnitVisitsService(context, cases, events, buildings);
    occupancyWrites = new OccupancyWritesService(context, cases, events, buildings, unitVisits);
    census = new CensusSyncService(context, cases, events);
    links = new LandlordLinkService(
      context,
      occupancyWrites,
      events,
      new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never),
    );
    unlinks = new LandlordUnlinkService(context, links);
    linkQueue = new LandlordLinkQueueService(context, links);
    duplicates = new CitizenDuplicatesService(context);
    citizens = new CitizensService(
      context,
      {} as never,
      {
        resolve: async () => ({ allowsPropertyType: () => true, referencePrefix: 'LNK' }),
      } as never,
      { findManyByNumber: async () => new Map(), count: async () => 0 } as never,
      census,
      links,
      events,
      new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never),
      linkQueue,
      unlinks,
      duplicates,
    );
    ({ feeNotices } = feeServices(
      context,
      events,
      {} as never,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as never,
      {} as never,
      // AuditService: these tests never reach a payment.
      {} as never,
    ));

    officerId = randomUUID();
    await db.user.create({
      data: {
        id: officerId,
        kind: 'STAFF',
        tenantSlug: 'links',
        email: `officer-${officerId}@links.gov.lb`,
        firstName: 'موظف',
        lastName: 'البلدية',
        role: 'SUPER_ADMIN' as const,
      },
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  // ─────────────────────────────  Fixtures  ─────────────────────────────

  /** Numbers are unique per test, so no test can match another's claims. */
  const freshPhone = () => {
    const digits = String(Math.floor(1_000_000 + Math.random() * 8_999_999));
    return { typed: `71 ${digits.slice(0, 3)} ${digits.slice(3, 6)}`, stored: `+96171${digits.slice(0, 6)}` };
  };

  const citizen = async (firstName: string, phone: string | null, over: Record<string, unknown> = {}) => {
    const id = randomUUID();
    await db.user.create({
      data: {
        id,
        kind: 'CITIZEN',
        tenantSlug: 'links',
        firstName,
        middleName: 'علي',
        lastName: 'نصرالله',
        phone,
        ...over,
      },
    });
    return id;
  };

  /** A citizen with a file and nothing on it yet — an owner, registered. */
  const ownerWithFile = async (phone: string) => {
    const id = await citizen('ابراهيم', phone);
    const registration = await db.registration.create({
      data: { citizenId: id, referenceNumber: `REF-${randomUUID().slice(0, 10)}` },
      select: { id: true },
    });
    return { id, registrationId: registration.id };
  };

  const surveyedBlock = async (parcelNumber: string, unitsPerFloor = 3) =>
    within(async () => {
      const { building } = await buildings.create(
        {
          parcelNumber,
          structureType: 'RESIDENTIAL_BUILDING',
          lifecycleStatus: 'IN_USE',
          floorsCount: 1,
        },
        actor(),
      );
      const { units } = await unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor, unitType: 'APARTMENT' },
        actor(),
      );
      return { building, units };
    });

  /**
   * A مستأجر filing: the card naming the landlord's number and the flats, and
   * the census sync the registration path runs after it — so the tenant is in
   * the flat on the matrix exactly as a real filing leaves them.
   */
  const tenantFiling = async (input: {
    /** Null — the occupant did not know it. */
    landlordPhone: string | null;
    parcelNumber: string;
    buildingId: string | null;
    unitIds: string[];
    landlordName?: string | null;
    occupancyType?: 'TENANT' | 'FREE_OCCUPANT';
  }) => {
    const tenantPhone = freshPhone();
    const tenantId = await citizen('مستأجر', tenantPhone.stored);
    const registration = await db.registration.create({
      data: {
        citizenId: tenantId,
        referenceNumber: `REF-${randomUUID().slice(0, 10)}`,
        properties: {
          create: {
            occupancyType: input.occupancyType ?? 'TENANT',
            landlordName: input.landlordName === undefined ? 'ibrahim hashem nasrallah' : input.landlordName,
            landlordPhone: input.landlordPhone,
            propertyType: 'BUILDING',
            neighborhood: 'الحي الشرقي',
            propertyNumber: input.parcelNumber,
            buildingName: 'بيت ابراهيم نصرالله',
            buildingId: input.buildingId,
            units: {
              create: input.unitIds.map((unitId) => ({
                unitType: 'APARTMENT',
                floor: '0',
                unitArea: 95,
                unitId,
              })),
            },
          },
        },
      },
      select: { id: true, properties: { select: { id: true } } },
    });

    await within(() =>
      census.syncRegistration({ registrationId: registration.id, citizenId: tenantId, actor: actor() }),
    );

    return {
      tenantId,
      tenantPhone,
      registrationId: registration.id,
      entryId: registration.properties[0]!.id,
    };
  };

  const ownerSpells = (citizenId: string) =>
    db.unitOccupancy.findMany({ where: { citizenId, role: 'OWNER' }, orderBy: { createdAt: 'asc' } });

  const ownerCards = (citizenId: string) =>
    db.propertyEntry.findMany({
      where: { registration: { citizenId } },
      include: { units: true },
      orderBy: { createdAt: 'asc' },
    });

  /** Lets the audit subscriber's writes for events emitted after commit land. */
  const settleAudit = () => new Promise((resolve) => setTimeout(resolve, 300));

  const auditRows = (buildingId: string, action: string, citizenId: string) =>
    db.auditLogEntry.count({
      where: {
        entityType: 'Building',
        entityId: buildingId,
        action,
        after: { path: ['citizenId'], equals: citizenId },
      },
    });

  /** What an owner-borne, per-unit fee would charge this citizen. */
  const ownerBill = async (citizenId: string): Promise<number> => {
    const notice = {
      title: `رسم ${randomUUID().slice(0, 8)}`,
      amount: 1000,
      basis: 'PER_UNIT',
      bearer: 'OWNER',
      frequency: 'ONCE',
      targetType: 'INDIVIDUAL_CITIZEN',
      targetCitizenId: citizenId,
      dueDate: '2026-12-31',
    } as CreateFeeNotice;
    try {
      const issued = await within(() => feeNotices.issue(notice, actor()));
      const invoice = await db.citizenPayment.findFirst({
        where: { citizenId, feeNoticeId: issued.noticeId },
      });
      return Number(invoice?.amount ?? 0);
    } catch {
      return 0;
    }
  };

  // ────────────────  The owner who registers after the tenant  ────────────────

  it('finds the owner who registered months after their tenant, by the number alone', async () => {
    const { units, building } = await surveyedBlock('LNK-1');
    const phone = freshPhone();
    const { entryId, registrationId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-1',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    // Nobody is registered on the number yet: nothing to offer, nothing stored.
    expect(await within(() => linkQueue.claimsFiledBy(registrationId))).toEqual([]);

    const owner = await ownerWithFile(phone.stored);

    // The save of the owner's file asks, scoped to their numbers.
    const naming = await within(() => linkQueue.claimsNaming(owner.id));
    expect(naming).toHaveLength(1);
    expect(naming[0]).toMatchObject({
      propertyEntryId: entryId,
      blocked: null,
      units: [{ unitId: units[0]!.id }],
    });
    expect(naming[0]!.candidates).toEqual([
      expect.objectContaining({ id: owner.id, outcome: 'NEW_CARD', blocked: null }),
    ]);

    // And the queue shows it to whoever opens it, whenever they do.
    const queue = await within(() => linkQueue.proposals({ limit: 100, offset: 0 }));
    expect(queue.items.map((item) => item.propertyEntryId)).toContain(entryId);
  });

  it('offers an elderly owner by the relative’s number they are reached on — never preselected — and links on the form’s answer', async () => {
    /*
      «لا يملك رقم هاتف» + «رقم للتواصل» (0069): the father owns the flat and
      has no phone; his tenant knows only the son's number. Matching the
      number alone finds the son, who owns nothing — the father is reachable
      only through the number the register knows is his relative's.
    */
    const { units, building } = await surveyedBlock('LNK-CONTACT');
    const son = freshPhone();
    const sonId = await citizen('ابن', son.stored);
    const fatherId = await citizen('أب', null, { hasNoPhone: true, contactPhone: son.stored });
    await db.registration.create({
      data: { citizenId: fatherId, referenceNumber: `REF-${randomUUID().slice(0, 10)}` },
    });

    // The form's lookup: both, and says which number is whose.
    const offered = await within(() => linkQueue.candidatesFor(son.typed));
    expect(Object.fromEntries(offered.map((candidate) => [candidate.id, candidate.matchedBy]))).toEqual({
      [sonId]: 'PHONE',
      [fatherId]: 'CONTACT',
    });

    const { entryId, registrationId } = await tenantFiling({
      landlordPhone: son.stored,
      parcelNumber: 'LNK-CONTACT',
      buildingId: building.id,
      unitIds: [units[0]!.id],
      landlordName: null,
    });

    // The queue's match offers the father too, as a relative's number.
    const [proposal] = await within(() => linkQueue.claimsFiledBy(registrationId));
    expect(proposal).toBeDefined();
    expect(Object.fromEntries(proposal!.candidates.map((candidate) => [candidate.id, candidate.matchedBy]))).toEqual({
      [sonId]: 'PHONE',
      [fatherId]: 'CONTACT',
    });

    // The backward direction: the father's own save is asked about the card.
    expect((await within(() => linkQueue.claimsNaming(fatherId))).map((item) => item.propertyEntryId)).toContain(entryId);

    // «نعم، هو المالك» pressed on the form for the father is applied, not dropped.
    const applied = await within(() =>
      links.applyAgreements({
        filed: [proposal!],
        agreements: [{ phone: son.stored, citizenId: fatherId }],
        actor: actor(),
      }),
    );
    expect(applied.linked).toBe(1);
    expect(applied.remaining).toEqual([]);
    expect((await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } })).landlordCitizenId).toBe(fatherId);
  });

  // ─────────────────────────────  Confirming  ─────────────────────────────

  it('puts the flat on the owner’s file and bill, and records exactly what it wrote', async () => {
    const { units, building } = await surveyedBlock('LNK-2');
    const phone = freshPhone();
    const { entryId, tenantId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-2',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);

    expect(await ownerBill(owner.id)).toBe(0);

    const result = await within(() =>
      links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }),
    );
    expect(result).toMatchObject({ linked: true, unitsClaimed: 1, ownerCardCreated: true });

    const [spell] = await ownerSpells(owner.id);
    expect(spell).toMatchObject({ unitId: units[0]!.id, toDate: null });

    const [card] = await ownerCards(owner.id);
    expect(card).toMatchObject({ occupancyType: 'OWNER', buildingId: building.id });
    expect(card!.units.map((row) => row.unitId)).toEqual([units[0]!.id]);
    expect(card!.landlordLinkMint).toMatchObject({ sourceEntryId: entryId, ownerId: owner.id });

    const tenantCard = await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } });
    // The tenant's own words are kept; the link is what every screen shows.
    expect(tenantCard.landlordName).toBe('ibrahim hashem nasrallah');
    expect(tenantCard.landlordCitizenId).toBe(owner.id);
    const footprint = readFootprint(tenantCard.landlordLinkFootprint, owner.id)!;
    expect(footprint.units).toEqual([
      expect.objectContaining({
        unitId: units[0]!.id,
        occupancyId: spell!.id,
        row: expect.objectContaining({ propertyEntryId: card!.id }),
      }),
    ]);
    expect(footprint.mintedCardIds).toEqual([card!.id]);

    // The tenant is untouched on the matrix.
    const tenantSpell = await db.unitOccupancy.findFirstOrThrow({
      where: { citizenId: tenantId, unitId: units[0]!.id },
    });
    expect(tenantSpell.toDate).toBeNull();

    // The whole point: the owner is now billed for the flat.
    expect(await ownerBill(owner.id)).toBe(1000);

    // And the trail says so: the occupancy, written inside the transaction, and
    // the link, written after it.
    await settleAudit();
    expect(await auditRows(building.id, 'OCCUPANCY_RECORDED', owner.id)).toBe(1);
    expect(
      await db.auditLogEntry.count({
        where: { entityType: 'User', entityId: owner.id, action: 'LANDLORD_LINKED' },
      }),
    ).toBe(1);
  });

  it('shows the owner’s registered name on the tenant’s file while the link stands', async () => {
    const { units, building } = await surveyedBlock('LNK-3');
    const phone = freshPhone();
    const { entryId, tenantId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-3',
      buildingId: building.id,
      unitIds: [units[0]!.id],
      landlordName: 'ابو علي',
    });
    const owner = await ownerWithFile(phone.stored);
    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));

    const profiles = new (await import('../reporting/citizen-profile.service')).CitizenProfileService(
      context,
      { get: async () => null, set: async () => undefined } as never,
      { getOrThrow: () => 60 } as never,
    );
    const profile = await within(() => profiles.getCitizenProfile(tenantId));
    const card = profile!.registrations[0]!.properties[0]!;
    expect(card.landlordName).toBe('ابراهيم علي نصرالله');
    expect(card.landlordNameAsTyped).toBe('ابو علي');

    const ownerProfile = await within(() => profiles.getCitizenProfile(owner.id));
    expect(ownerProfile!.landlordOf).toEqual([
      expect.objectContaining({ propertyEntryId: entryId, tenant: expect.objectContaining({ id: tenantId }) }),
    ]);
  });

  it('tells a report from a confirmation on the file’s property card (D-5, D8c, FX-25)', async () => {
    // A report is never shown as «مؤكَّد»: the profile carries `awaitingConfirmation` for the card to word it.
    const { units, building } = await surveyedBlock('LNK-D5');
    const { tenantId } = await tenantFiling({
      landlordPhone: freshPhone().stored,
      parcelNumber: 'LNK-D5',
      buildingId: building.id,
      unitIds: [units[0]!.id, units[1]!.id],
    });
    await db.unitVacancyConfirmation.create({
      data: { unitId: units[0]!.id, basis: 'FIELD_INSPECTION', confirmedById: officerId, awaitingConfirmation: true },
    });
    await db.unitVacancyConfirmation.create({
      data: { unitId: units[1]!.id, basis: 'FIELD_INSPECTION', confirmedById: officerId },
    });

    const profiles = new (await import('../reporting/citizen-profile.service')).CitizenProfileService(
      context,
      { get: async () => null, set: async () => undefined } as never,
      { getOrThrow: () => 60 } as never,
    );
    const profile = await within(() => profiles.getCitizenProfile(tenantId));
    const byUnit = new Map(
      profile!.registrations[0]!.properties[0]!.units.map((unit) => [unit.unitId, unit.vacancy]),
    );
    expect(byUnit.get(units[0]!.id)).toMatchObject({ awaitingConfirmation: true });
    expect(byUnit.get(units[1]!.id)).toMatchObject({ awaitingConfirmation: false });
  });

  it('refuses a second clerk confirming a different person on a linked card', async () => {
    const { units, building } = await surveyedBlock('LNK-4');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-4',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const father = await ownerWithFile(phone.stored);
    const son = await ownerWithFile(phone.stored);

    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: father.id, actor: actor() }));
    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: son.id, actor: actor() })),
    ).rejects.toBeInstanceOf(ConflictError);

    expect(await ownerSpells(son.id)).toEqual([]);
  });

  it('writes nothing at all when the second flat of a link fails', async () => {
    /*
      One transaction: before it, a failure on flat 2 left the link and flat 1
      committed and flat 2 missing, with nothing recording which.
    */
    const { units, building } = await surveyedBlock('LNK-ATOM');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-ATOM',
      buildingId: building.id,
      unitIds: [units[0]!.id, units[1]!.id],
    });
    const owner = await ownerWithFile(phone.stored);

    const real = occupancyWrites.recordOccupancy.bind(occupancyWrites);
    const spy = jest
      .spyOn(occupancyWrites, 'recordOccupancy')
      .mockImplementationOnce((input, who) => real(input, who))
      .mockImplementationOnce(async () => {
        throw new Error('connection reset');
      });

    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() })),
    ).rejects.toThrow('connection reset');
    spy.mockRestore();

    expect(await ownerSpells(owner.id)).toEqual([]);
    expect(await ownerCards(owner.id)).toEqual([]);
    const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } });
    expect(card).toMatchObject({ landlordCitizenId: null, landlordLinkFootprint: null });

    // No trail of an occupancy that never happened.
    await settleAudit();
    expect(await auditRows(building.id, 'OCCUPANCY_RECORDED', owner.id)).toBe(0);
  });

  it('lets two clerks confirm the same card at once without writing it twice', async () => {
    const { units, building } = await surveyedBlock('LNK-RACE');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-RACE',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);

    const outcomes = await Promise.allSettled([
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() })),
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() })),
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled' && outcome.value.linked)).toHaveLength(1);
    expect(await ownerSpells(owner.id)).toHaveLength(1);
    expect(await ownerCards(owner.id)).toHaveLength(1);
  });

  it('files a tenanted منزل on the owner as «مؤجرة», and removes it on undo', async () => {
    /*
      A منزل bills its single unit from its own columns: a card left saying
      nothing reads as "nobody was asked", and the owner would be charged the
      occupancy fee the tenant already pays.
    */
    const { building } = await within(() =>
      buildings.create(
        { parcelNumber: 'LNK-HOUSE', structureType: 'INDEPENDENT_HOUSE', lifecycleStatus: 'IN_USE', floorsCount: 1 },
        actor(),
      ),
    );
    const onlyUnit = await db.unit.findFirst({ where: { buildingId: building.id } });
    const unitId =
      onlyUnit?.id ??
      (
        await within(() =>
          unitsService.generateUnits(
            building.id,
            { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
            actor(),
          ),
        )
      ).units[0]!.id;

    const phone = freshPhone();
    const tenantId = await citizen('مستأجر', freshPhone().stored);
    const registration = await db.registration.create({
      data: {
        citizenId: tenantId,
        referenceNumber: `REF-${randomUUID().slice(0, 10)}`,
        properties: {
          create: {
            occupancyType: 'TENANT',
            landlordName: 'مالك البيت',
            landlordPhone: phone.stored,
            propertyType: 'HOUSE',
            neighborhood: 'الحي الشرقي',
            propertyNumber: 'LNK-HOUSE',
            buildingId: building.id,
            unitType: 'APARTMENT',
            unitArea: 110,
          },
        },
      },
      select: { id: true, properties: { select: { id: true } } },
    });
    await within(() =>
      census.syncRegistration({ registrationId: registration.id, citizenId: tenantId, actor: actor() }),
    );
    const entryId = registration.properties[0]!.id;
    const owner = await ownerWithFile(phone.stored);

    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    const [card] = await ownerCards(owner.id);
    expect(card).toMatchObject({ propertyType: 'HOUSE', occupancyType: 'OWNER', unitStatus: 'RENTED' });
    expect((await ownerSpells(owner.id))[0]).toMatchObject({ unitId, toDate: null });

    const undone = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(undone).toMatchObject({ cardsRemoved: 1, occupanciesEnded: 1, kept: [] });
    expect(await ownerCards(owner.id)).toEqual([]);
  });

  it('keeps the card a link minted when the owner has filed a municipal request on it (0092)', async () => {
    /*
      A منزل bills its single unit from its own columns: a card left saying
      nothing reads as "nobody was asked", and the owner would be charged the
      occupancy fee the tenant already pays.
    */
    const { building } = await within(() =>
      buildings.create(
        { parcelNumber: 'LNK-HOUSE-REQ', structureType: 'INDEPENDENT_HOUSE', lifecycleStatus: 'IN_USE', floorsCount: 1 },
        actor(),
      ),
    );
    const onlyUnit = await db.unit.findFirst({ where: { buildingId: building.id } });
    const unitId =
      onlyUnit?.id ??
      (
        await within(() =>
          unitsService.generateUnits(
            building.id,
            { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
            actor(),
          ),
        )
      ).units[0]!.id;

    const phone = freshPhone();
    const tenantId = await citizen('مستأجر', freshPhone().stored);
    const registration = await db.registration.create({
      data: {
        citizenId: tenantId,
        referenceNumber: `REF-${randomUUID().slice(0, 10)}`,
        properties: {
          create: {
            occupancyType: 'TENANT',
            landlordName: 'مالك البيت',
            landlordPhone: phone.stored,
            propertyType: 'HOUSE',
            neighborhood: 'الحي الشرقي',
            propertyNumber: 'LNK-HOUSE-REQ',
            buildingId: building.id,
            unitType: 'APARTMENT',
            unitArea: 110,
          },
        },
      },
      select: { id: true, properties: { select: { id: true } } },
    });
    await within(() =>
      census.syncRegistration({ registrationId: registration.id, citizenId: tenantId, actor: actor() }),
    );
    const entryId = registration.properties[0]!.id;
    const owner = await ownerWithFile(phone.stored);

    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    const [card] = await ownerCards(owner.id);
    expect(card).toMatchObject({ propertyType: 'HOUSE', occupancyType: 'OWNER', unitStatus: 'RENTED' });
    expect((await ownerSpells(owner.id))[0]).toMatchObject({ unitId, toDate: null });

    // The owner asks for a paper on the card the link minted; the request's key keeps the card (RESTRICT).
    await db.citizenRequest.create({
      data: {
        requestNumber: `REQ-${randomUUID().slice(0, 8)}`,
        citizenId: owner.id,
        channel: 'ONLINE',
        requestType: 'RESIDENCY',
        applicantCapacity: 'OWNER',
        propertyEntryId: card!.id,
        clientRequestId: randomUUID(),
      },
    });

    // Before this the undo deleted the card and the key answered with an unmapped 500.
    const undone = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(undone).toMatchObject({ cardsRemoved: 0, kept: [{ unitCode: null, reason: 'HAS_REQUESTS', propertyEntryId: card!.id }] });
    expect(await ownerCards(owner.id)).toHaveLength(1);
  });

  it('reopens a case the link closed, when the link is undone', async () => {
    const { units, building } = await surveyedBlock('LNK-CASE');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-CASE',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    const opened = await db.case.create({
      data: {
        notes: 'المالك غير معروف',
        propertyNumber: 'LNK-CASE',
        buildingId: building.id,
        unitId: units[0]!.id,
        createdById: officerId,
      },
    });

    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    expect((await db.case.findUniqueOrThrow({ where: { id: opened.id } })).status).toBe('RESOLVED');

    const undone = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(undone.casesReopened).toBe(1);
    expect(await db.case.findUniqueOrThrow({ where: { id: opened.id } })).toMatchObject({
      status: 'OPEN',
      resolvedCitizenId: null,
      resolvedAt: null,
    });
  });

  // ─────────────────────────────  Blocks  ─────────────────────────────

  it('refuses a card that is not on a surveyed building, writing nothing', async () => {
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-5',
      buildingId: null,
      unitIds: [],
    });
    const owner = await ownerWithFile(phone.stored);

    const [proposal] = await within(() => linkQueue.claimsNaming(owner.id));
    expect(proposal!.blocked?.code).toBe('NOT_ON_SURVEY');
    // ERR-04: the block's words are a code the message files hold, and the refusal the press gets is the same.
    expect(proposal!.blocked?.refusal).toEqual({
      code: 'LANDLORD_LINK_NOT_ON_SURVEY',
      params: { hasUnit: 'no', unitCode: '', hasOwners: 'no', owners: '' },
    });

    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() })),
    ).rejects.toBeInstanceOf(ConflictError);

    const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } });
    expect(card.landlordCitizenId).toBeNull();
    expect(await ownerCards(owner.id)).toEqual([]);
  });

  it('refuses an owner whose own card for the parcel is not linked — it would bill twice', async () => {
    const { units, building } = await surveyedBlock('LNK-6');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-6',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    await db.propertyEntry.create({
      data: {
        registrationId: owner.registrationId,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        propertyNumber: 'LNK-6',
        buildingId: null,
        units: { create: [{ unitType: 'APARTMENT', floor: '0', unitArea: 95 }] },
      },
    });

    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() })),
    ).rejects.toMatchObject({ code: 'LANDLORD_LINK_OWNER_CARD_UNLINKED', details: { block: { code: 'OWNER_CARD_UNLINKED' } } });
    expect(await ownerSpells(owner.id)).toEqual([]);
  });

  // ─────────────────────────────  Undoing  ─────────────────────────────

  it('undoes a link exactly: the spell ended, the card it created removed, the claim back on the queue', async () => {
    const { units, building } = await surveyedBlock('LNK-7');
    const phone = freshPhone();
    const { entryId, tenantId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-7',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));

    const preview = await within(() => unlinks.unlinkPreview(entryId));
    expect(preview).toMatchObject({ linked: true, legacy: false, cardsCreated: 1 });

    const result = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(result).toMatchObject({
      unlinked: true,
      legacy: false,
      occupanciesEnded: 1,
      rowsRemoved: 1,
      cardsRemoved: 1,
      kept: [],
    });

    // Ended, never deleted — the history is the point (D2).
    const [spell] = await ownerSpells(owner.id);
    expect(spell!.toDate).not.toBeNull();
    expect(spell!.endReason).toBe('RECORDED_IN_ERROR');
    expect(await ownerCards(owner.id)).toEqual([]);

    const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } });
    expect(card).toMatchObject({ landlordCitizenId: null, landlordLinkFootprint: null });
    expect(card.landlordName).toBe('ibrahim hashem nasrallah');

    // The tenant is still in the flat, and the flat is still «مؤجرة».
    const tenantSpell = await db.unitOccupancy.findFirstOrThrow({
      where: { citizenId: tenantId, unitId: units[0]!.id },
    });
    expect(tenantSpell.toDate).toBeNull();
    expect((await db.unit.findUniqueOrThrow({ where: { id: units[0]!.id } })).unitStatus).toBe('RENTED');

    const [again] = await within(() => linkQueue.claimsNaming(owner.id));
    expect(again!.propertyEntryId).toBe(entryId);
    expect(await ownerBill(owner.id)).toBe(0);
  });

  it('adds to an ownership card the owner already filed, and removes only that row', async () => {
    const { units, building } = await surveyedBlock('LNK-8');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-8',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    const own = await db.propertyEntry.create({
      data: {
        registrationId: owner.registrationId,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        propertyNumber: 'LNK-8',
        buildingId: building.id,
        units: { create: [{ unitType: 'APARTMENT', floor: '0', unitArea: 120, unitId: units[1]!.id }] },
      },
    });

    const [proposal] = await within(() => linkQueue.claimsNaming(owner.id));
    expect(proposal!.candidates[0]!.outcome).toBe('ADDED_TO_CARD');

    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    let [card] = await ownerCards(owner.id);
    expect(card!.id).toBe(own.id);
    expect(card!.units.map((row) => row.unitId).sort()).toEqual([units[0]!.id, units[1]!.id].sort());

    const result = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(result).toMatchObject({ rowsRemoved: 1, cardsRemoved: 0, occupanciesEnded: 1 });

    [card] = await ownerCards(owner.id);
    expect(card!.units.map((row) => row.unitId)).toEqual([units[1]!.id]);
    expect(Number(card!.units[0]!.unitArea)).toBe(120);
  });

  it('keeps a row a person has edited since, with its spell, and says so', async () => {
    const { units, building } = await surveyedBlock('LNK-9');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-9',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));

    const [card] = await ownerCards(owner.id);
    await db.buildingUnit.update({ where: { id: card!.units[0]!.id }, data: { unitArea: 140 } });

    const result = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(result.kept).toEqual([expect.objectContaining({ reason: 'EDITED' })]);
    expect(result.occupanciesEnded).toBe(0);

    const [spell] = await ownerSpells(owner.id);
    expect(spell!.toDate).toBeNull();
    expect((await ownerCards(owner.id))[0]!.units).toHaveLength(1);
  });

  it('keeps what two co-tenants’ links share until the last of them is undone', async () => {
    const { units, building } = await surveyedBlock('LNK-10');
    const phone = freshPhone();
    const first = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-10',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const second = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-10',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);

    await within(() => links.confirm({ propertyEntryId: first.entryId, citizenId: owner.id, actor: actor() }));
    await within(() => links.confirm({ propertyEntryId: second.entryId, citizenId: owner.id, actor: actor() }));
    expect(await ownerSpells(owner.id)).toHaveLength(1);

    const undoFirst = await within(() => unlinks.unlink({ propertyEntryId: first.entryId, actor: actor() }));
    expect(undoFirst.kept).toEqual([expect.objectContaining({ reason: 'SHARED' })]);
    expect((await ownerSpells(owner.id))[0]!.toDate).toBeNull();
    expect(await ownerCards(owner.id)).toHaveLength(1);

    // The shared rows now belong to the second link's footprint…
    const secondCard = await db.propertyEntry.findUniqueOrThrow({ where: { id: second.entryId } });
    const footprint = readFootprint(secondCard.landlordLinkFootprint, owner.id)!;
    expect(footprint.units[0]!.occupancyId).not.toBeNull();

    // …so undoing it removes them.
    const undoSecond = await within(() => unlinks.unlink({ propertyEntryId: second.entryId, actor: actor() }));
    expect(undoSecond).toMatchObject({ occupanciesEnded: 1, cardsRemoved: 1 });
    expect((await ownerSpells(owner.id))[0]!.toDate).not.toBeNull();
    expect(await ownerCards(owner.id)).toEqual([]);
  });

  it('removes a created card without moving the flags on the cards after it', async () => {
    const { units, building } = await surveyedBlock('LNK-11');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-11',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));

    // A card the owner's officer added afterwards, with a «غير مؤكَّد» on it.
    await db.propertyEntry.create({
      data: {
        registrationId: owner.registrationId,
        occupancyType: 'OWNER',
        propertyType: 'LAND',
        propertyNumber: 'LNK-11-LAND',
        unitArea: 300,
      },
    });
    await db.registration.update({
      where: { id: owner.registrationId },
      data: { flaggedFields: [{ path: 'properties.1.neighborhood', reason: 'غير معروف بعد', kind: 'UNESTABLISHED' }] },
    });

    const result = await within(() => unlinks.unlink({ propertyEntryId: entryId, actor: actor() }));
    expect(result.cardsRemoved).toBe(1);

    const registration = await db.registration.findUniqueOrThrow({ where: { id: owner.registrationId } });
    expect(registration.flaggedFields).toEqual([
      { path: 'properties.0.neighborhood', reason: 'غير معروف بعد', kind: 'UNESTABLISHED' },
    ]);
  });

  // ─────────────────────────────  Dismissals  ─────────────────────────────

  it('rejects the people shown, not the number — whoever registers later is still offered', async () => {
    const { units, building } = await surveyedBlock('LNK-12');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-12',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const father = await ownerWithFile(phone.stored);
    const son = await ownerWithFile(phone.stored);

    const offered = async () =>
      (await within(() => linkQueue.proposals({ limit: 100, offset: 0 }))).items
        .find((item) => item.propertyEntryId === entryId)
        ?.candidates.map((candidate) => candidate.id)
        .sort() ?? [];

    expect(await offered()).toEqual([father.id, son.id].sort());

    await within(() => links.dismiss({ propertyEntryId: entryId, candidateIds: [son.id], actor: actor() }));
    expect(await offered()).toEqual([father.id]);

    const realOwner = await ownerWithFile(phone.stored);
    expect(await offered()).toEqual([father.id, realOwner.id].sort());

    await within(() => links.undismiss({ propertyEntryId: entryId, candidateIds: [son.id], actor: actor() }));
    expect(await offered()).toEqual([father.id, son.id, realOwner.id].sort());
  });

  it('reads a dismissal from before per-person answers as rejecting only who existed then', async () => {
    const { units, building } = await surveyedBlock('LNK-13');
    const phone = freshPhone();
    const { entryId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-13',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const shown = await ownerWithFile(phone.stored);
    await db.propertyEntry.update({
      where: { id: entryId },
      data: { landlordLinkDismissedAt: new Date(Date.now() + 1000) },
    });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    const later = await ownerWithFile(phone.stored);

    const offered = async () =>
      (await within(() => linkQueue.claimsNaming(later.id)))
        .find((item) => item.propertyEntryId === entryId)
        ?.candidates.map((candidate) => candidate.id) ?? [];

    expect(await offered()).toEqual([later.id]);

    // Adding to the old dismissal must not bring back the person it hid.
    await within(() => links.dismiss({ propertyEntryId: entryId, candidateIds: [later.id], actor: actor() }));
    const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } });
    expect([...card.landlordLinkDismissedIds].sort()).toEqual([shown.id, later.id].sort());
    expect(await within(() => linkQueue.claimsNaming(shown.id))).toEqual([]);
  });

  // ─────────────────────────────  By name  ─────────────────────────────

  it('offers the owner a card names by name when its number is not theirs, and links on it', async () => {
    /*
      بسام حبيب نسر, 2026-09-15: registered, and named on five cards in his own
      building with a number that was not his. A distinctive name here so no
      other test's owners answer to it.
    */
    const { units, building } = await surveyedBlock('LNK-NAME');
    const ownerId = await citizen('وسيم', freshPhone().stored, { middleName: 'خليل', lastName: 'قصير' });
    await db.registration.create({
      data: { citizenId: ownerId, referenceNumber: `REF-${randomUUID().slice(0, 10)}` },
    });
    const { entryId } = await tenantFiling({
      landlordPhone: freshPhone().stored,
      landlordName: 'وسيم  قصير',
      parcelNumber: 'LNK-NAME',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    const queued = (await within(() => linkQueue.proposals({ limit: 100, offset: 0 }))).items.find(
      (item) => item.propertyEntryId === entryId,
    );
    expect(queued?.candidates.map((candidate) => [candidate.id, candidate.matchedBy])).toEqual([
      [ownerId, 'NAME'],
    ]);

    // The owner's own save finds it from the other side, with no number to go on.
    expect((await within(() => linkQueue.claimsNaming(ownerId))).map((item) => item.propertyEntryId)).toContain(
      entryId,
    );

    const result = await within(() => links.confirm({ propertyEntryId: entryId, citizenId: ownerId, actor: actor() }));
    expect(result.linked).toBe(true);
    await settleAudit();
    const audit = await db.auditLogEntry.findFirst({
      where: { action: 'LANDLORD_LINKED', entityId: ownerId },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.after).toMatchObject({ matchedBy: 'NAME' });
  });

  it('reads «ورثة المرحوم X» typed by a tenant as X, and shows the estate as the heirs (0076)', async () => {
    const { units, building } = await surveyedBlock('LNK-ESTATE');
    const ownerId = await citizen('نزار', freshPhone().stored, { lastName: 'عاقوري' });
    await db.user.update({ where: { id: ownerId }, data: { residence: 'ESTATE' as never } });
    await db.registration.create({
      data: { citizenId: ownerId, referenceNumber: `REF-${randomUUID().slice(0, 10)}` },
    });
    const { entryId } = await tenantFiling({
      landlordPhone: freshPhone().stored,
      landlordName: 'ورثة المرحوم نزار عاقوري',
      parcelNumber: 'LNK-ESTATE',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    expect(await offeredOn(entryId)).toEqual([[ownerId, 'NAME']]);
    // The estate is shown as the heirs everywhere a name is read.
    const queued = (await within(() => linkQueue.proposals({ limit: 100, offset: 0 }))).items.find(
      (item) => item.propertyEntryId === entryId,
    );
    expect(queued?.candidates[0]?.name).toBe('ورثة المرحوم نزار علي عاقوري');

  });

  // ─────────────────────────────  By the property  ─────────────────────────────

  /** An ownership card on the building, naming these flats — none for a whole-building card. */
  const ownershipCard = (
    owner: { registrationId: string },
    building: { id: string },
    parcelNumber: string,
    unitIds: readonly string[],
  ) =>
    db.propertyEntry.create({
      data: {
        registrationId: owner.registrationId,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        neighborhood: 'الحي الشرقي',
        propertyNumber: parcelNumber,
        buildingId: building.id,
        units: {
          create: unitIds.map((unitId) => ({ unitType: 'APARTMENT' as const, floor: '0', unitArea: 95, unitId })),
        },
      },
    });

  /** Who the queue offers on one card, and how it found each — `[]` when the card is not on it. */
  const offeredOn = async (entryId: string) =>
    ((await within(() => linkQueue.proposal(entryId)))?.candidates ?? [])
      .map((candidate) => [candidate.id, candidate.matchedBy])
      .sort();

  it('offers the property’s registered owner when the occupant knew neither name nor number, and links on it', async () => {
    const { units, building } = await surveyedBlock('LNK-PROP');
    const owner = await ownerWithFile(freshPhone().stored);
    // Their ownership card names the occupant's own flat.
    await ownershipCard(owner, building, 'LNK-PROP', [units[0]!.id]);

    // A free occupant in a relative's flat: no name, no number.
    const { entryId } = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      occupancyType: 'FREE_OCCUPANT',
      parcelNumber: 'LNK-PROP',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    // A tenant who gave a number that is nobody's: the number is the evidence, not the building.
    const withNumber = await tenantFiling({
      landlordPhone: freshPhone().stored,
      landlordName: null,
      parcelNumber: 'LNK-PROP',
      buildingId: building.id,
      unitIds: [units[2]!.id],
    });

    const queue = (await within(() => linkQueue.proposals({ limit: 500, offset: 0 }))).items;
    expect(
      queue.find((item) => item.propertyEntryId === entryId)?.candidates.map((candidate) => [candidate.id, candidate.matchedBy]),
    ).toEqual([[owner.id, 'PROPERTY']]);
    expect(queue.find((item) => item.propertyEntryId === withNumber.entryId)).toBeUndefined();

    // The owner's side finds it too, with nothing typed to go on.
    expect((await within(() => linkQueue.claimsNaming(owner.id))).map((item) => item.propertyEntryId)).toContain(entryId);

    // Somebody who owns nothing here may not be asserted as the owner.
    const stranger = await ownerWithFile(freshPhone().stored);
    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: stranger.id, actor: actor() })),
    ).rejects.toThrow();

    const result = await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    expect(result.linked).toBe(true);
    await settleAudit();
    const audit = await db.auditLogEntry.findFirst({
      where: { action: 'LANDLORD_LINKED', entityId: owner.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.after).toMatchObject({ matchedBy: 'PROPERTY' });
  });

  it('does not offer the owners of other flats to the tenant of a flat nobody is recorded as owning', async () => {
    /*
      Issue #80: a block where each owner filed their own flat. Every owner on
      the building used to be offered to the tenant of the un-owned flat, and
      confirming one added that flat to their card and their bill.
    */
    const { units, building } = await surveyedBlock('LNK-PROP-MULTI');
    const ownerOf0 = await ownerWithFile(freshPhone().stored);
    await ownershipCard(ownerOf0, building, 'LNK-PROP-MULTI', [units[0]!.id]);
    const ownerOf1 = await ownerWithFile(freshPhone().stored);
    await ownershipCard(ownerOf1, building, 'LNK-PROP-MULTI', [units[1]!.id]);
    /*
      A card naming no flat, from somebody the census records as the owner of
      flat 1: a row-less card claims the flats its holder holds, so it is about
      flat 1, not the whole building.
    */
    const coOwnerOf1 = await ownerWithFile(freshPhone().stored);
    await ownershipCard(coOwnerOf1, building, 'LNK-PROP-MULTI', []);
    await db.unitOccupancy.create({ data: { unitId: units[1]!.id, citizenId: coOwnerOf1.id, role: 'OWNER' } });

    const inFlat2 = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      parcelNumber: 'LNK-PROP-MULTI',
      buildingId: building.id,
      unitIds: [units[2]!.id],
    });
    const inFlat0 = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      parcelNumber: 'LNK-PROP-MULTI',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    expect(await offeredOn(inFlat2.entryId)).toEqual([]);
    expect(await offeredOn(inFlat0.entryId)).toEqual([[ownerOf0.id, 'PROPERTY']]);
    for (const owner of [ownerOf0, ownerOf1, coOwnerOf1]) {
      expect(
        (await within(() => linkQueue.claimsNaming(owner.id))).map((item) => item.propertyEntryId),
      ).not.toContain(inFlat2.entryId);
    }

    // And `confirm` accepts exactly what the queue offers: nobody, on flat 2.
    for (const owner of [ownerOf0, ownerOf1, coOwnerOf1]) {
      await expect(
        within(() => links.confirm({ propertyEntryId: inFlat2.entryId, citizenId: owner.id, actor: actor() })),
      ).rejects.toBeInstanceOf(ValidationError);
    }
    expect(await db.unitOccupancy.count({ where: { unitId: units[2]!.id, role: 'OWNER' } })).toBe(0);
    expect(
      await db.buildingUnit.count({
        where: { unitId: units[2]!.id, propertyEntry: { occupancyType: 'OWNER' } },
      }),
    ).toBe(0);
  });

  it('offers a whole-building owner — an ownership card naming no flat — and links on it', async () => {
    const { units, building } = await surveyedBlock('LNK-PROP-WHOLE');
    const owner = await ownerWithFile(freshPhone().stored);
    const card = await ownershipCard(owner, building, 'LNK-PROP-WHOLE', []);
    const { entryId } = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      parcelNumber: 'LNK-PROP-WHOLE',
      buildingId: building.id,
      unitIds: [units[1]!.id],
    });

    expect(await offeredOn(entryId)).toEqual([[owner.id, 'PROPERTY']]);

    const result = await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    expect(result).toMatchObject({ linked: true, outcome: 'ALREADY_ON_FILE', ownerCardCreated: false });
    expect((await ownerSpells(owner.id)).map((spell) => spell.unitId)).toEqual([units[1]!.id]);
    expect((await ownerCards(owner.id)).map((row) => row.id)).toEqual([card.id]);
  });

  it('offers the flat’s owner again once the namesake the card named is rejected', async () => {
    /*
      A name that is somebody's is the evidence, so it hides the property match
      — until «لا أحد منهم» rejects that somebody. It used to hide it for good,
      and the card left the queue with the flat's real owner never offered.
    */
    const { units, building } = await surveyedBlock('LNK-PROP-NAMESAKE');
    const namesakeId = await citizen('رامز', freshPhone().stored, { middleName: 'فؤاد', lastName: 'شمعون' });
    await db.registration.create({
      data: { citizenId: namesakeId, referenceNumber: `REF-${randomUUID().slice(0, 10)}` },
    });
    const owner = await ownerWithFile(freshPhone().stored);
    await ownershipCard(owner, building, 'LNK-PROP-NAMESAKE', [units[0]!.id]);
    const { entryId } = await tenantFiling({
      landlordPhone: null,
      landlordName: 'رامز شمعون',
      parcelNumber: 'LNK-PROP-NAMESAKE',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    expect(await offeredOn(entryId)).toEqual([[namesakeId, 'NAME']]);
    // While the name stands, the property is not the evidence: `confirm` agrees.
    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() })),
    ).rejects.toBeInstanceOf(ValidationError);

    await within(() => links.dismiss({ propertyEntryId: entryId, candidateIds: [namesakeId], actor: actor() }));
    expect(await offeredOn(entryId)).toEqual([[owner.id, 'PROPERTY']]);
    expect((await within(() => linkQueue.claimsNaming(owner.id))).map((item) => item.propertyEntryId)).toContain(
      entryId,
    );

    const result = await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    expect(result.linked).toBe(true);
  });

  it('stops hiding the building’s owner once the flat’s recorded owner is rejected or deactivated', async () => {
    /*
      The flat's recorded owner is the answer, and the building's other
      ownership cards yield to them — but only to one that can still be
      offered. Rejecting them with «لا أحد منهم» used to hide everyone and drop
      the card from the queue; now the whole-building owner surfaces, carrying
      the block that tells the clerk the flat's record names somebody else.
    */
    const { units, building } = await surveyedBlock('LNK-PROP-REJECTED');
    const recorded = await ownerWithFile(freshPhone().stored);
    await db.unitOccupancy.create({ data: { unitId: units[0]!.id, citizenId: recorded.id, role: 'OWNER' } });
    const wholeOwner = await ownerWithFile(freshPhone().stored);
    await ownershipCard(wholeOwner, building, 'LNK-PROP-REJECTED', []);
    const { entryId } = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      parcelNumber: 'LNK-PROP-REJECTED',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    // While the flat's own owner stands, the building's others are noise.
    expect(await offeredOn(entryId)).toEqual([[recorded.id, 'PROPERTY']]);

    await within(() => links.dismiss({ propertyEntryId: entryId, candidateIds: [recorded.id], actor: actor() }));
    expect(await offeredOn(entryId)).toEqual([[wholeOwner.id, 'PROPERTY']]);
    const candidate = (await within(() => linkQueue.proposal(entryId)))?.candidates.find((c) => c.id === wholeOwner.id);
    expect(candidate?.blocked?.code).toBe('UNIT_OWNED_BY_OTHER');
    expect(candidate?.blocked?.refusal).toMatchObject({
      code: 'LANDLORD_LINK_UNIT_OWNED_BY_OTHER',
      params: { hasUnit: 'yes', hasOwners: 'yes' },
    });

    // Offered with the reason, and still not linkable over the flat's record: nothing is written.
    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: wholeOwner.id, actor: actor() })),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(await db.unitOccupancy.count({ where: { unitId: units[0]!.id, citizenId: wholeOwner.id } })).toBe(0);

    // A deactivated file is not an owner the queue can offer either, so it hides nobody.
    const { units: units2, building: building2 } = await surveyedBlock('LNK-PROP-INACTIVE');
    const inactive = await ownerWithFile(freshPhone().stored);
    await db.unitOccupancy.create({ data: { unitId: units2[0]!.id, citizenId: inactive.id, role: 'OWNER' } });
    await db.user.update({ where: { id: inactive.id }, data: { isActive: false } });
    const wholeOwner2 = await ownerWithFile(freshPhone().stored);
    await ownershipCard(wholeOwner2, building2, 'LNK-PROP-INACTIVE', []);
    const second = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      parcelNumber: 'LNK-PROP-INACTIVE',
      buildingId: building2.id,
      unitIds: [units2[0]!.id],
    });
    expect(await offeredOn(second.entryId)).toEqual([[wholeOwner2.id, 'PROPERTY']]);
  });

  it('keeps the building’s other owners hidden while any of the flat’s recorded owners can still be offered', async () => {
    // Two recorded co-owners of the flat; one also holds a whole-building card. A third owns the whole building.
    const { units, building } = await surveyedBlock('LNK-PROP-COOWN');
    const coOwnerA = await ownerWithFile(freshPhone().stored);
    const coOwnerB = await ownerWithFile(freshPhone().stored);
    for (const owner of [coOwnerA, coOwnerB]) {
      await db.unitOccupancy.create({ data: { unitId: units[0]!.id, citizenId: owner.id, role: 'OWNER' } });
    }
    await ownershipCard(coOwnerA, building, 'LNK-PROP-COOWN', []);
    const wholeOwner = await ownerWithFile(freshPhone().stored);
    await ownershipCard(wholeOwner, building, 'LNK-PROP-COOWN', []);
    const { entryId } = await tenantFiling({
      landlordPhone: null,
      landlordName: null,
      parcelNumber: 'LNK-PROP-COOWN',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });

    // Found by the flat and by the building, coOwnerA is still one candidate.
    expect(await offeredOn(entryId)).toEqual(
      [[coOwnerA.id, 'PROPERTY'], [coOwnerB.id, 'PROPERTY']].sort(),
    );

    // Rejecting one co-owner leaves the other standing, so the building's owner stays hidden.
    await within(() => links.dismiss({ propertyEntryId: entryId, candidateIds: [coOwnerA.id], actor: actor() }));
    expect(await offeredOn(entryId)).toEqual([[coOwnerB.id, 'PROPERTY']]);
    await expect(
      within(() => links.confirm({ propertyEntryId: entryId, citizenId: wholeOwner.id, actor: actor() })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.unitOccupancy.count({ where: { unitId: units[0]!.id, citizenId: wholeOwner.id } })).toBe(0);
  });

  it('does not let a card that names its own filer hide the flat’s owner', async () => {
    // The occupant typed their own name where the landlord's goes — evidence of nobody.
    const { units, building } = await surveyedBlock('LNK-PROP-SELF');
    const owner = await ownerWithFile(freshPhone().stored);
    await ownershipCard(owner, building, 'LNK-PROP-SELF', [units[0]!.id]);
    const { entryId, tenantId } = await tenantFiling({
      landlordPhone: null,
      landlordName: 'قيصرون نصرالله',
      parcelNumber: 'LNK-PROP-SELF',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    await db.user.update({ where: { id: tenantId }, data: { firstName: 'قيصرون' } });

    expect(await offeredOn(entryId)).toEqual([[owner.id, 'PROPERTY']]);
    const result = await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));
    expect(result.linked).toBe(true);
  });

  // ─────────────────────────────  «هل هو مسجَّل مسبقاً؟»  ─────────────────────────────

  it('finds the same person by folded name and the same officer’s recent phone, against real rows', async () => {
    const phone = freshPhone();
    const existingId = await citizen('عبد الحسن', phone.stored, { middleName: 'ابراهيم', lastName: 'حدرج' });
    await db.registration.create({
      data: {
        citizenId: existingId,
        referenceNumber: `REF-${randomUUID().slice(0, 10)}`,
        createdById: officerId,
      },
    });

    // «عبدالحسن» with no space — the spelling the 2026-09-15 scan missed.
    const same = await within(() =>
      duplicates.reviewDuplicates(
        {
          personal: { firstName: 'عبدالحسن', middleName: 'ابراهيم', lastName: 'حدرج' },
          contact: {},
          properties: [],
        } as never,
        { id: officerId },
      ),
    );
    expect(same.possibleDuplicates.map((row) => row.id)).toContain(existingId);

    // A different person on the number this officer filed minutes ago.
    const otherPerson = await within(() =>
      duplicates.reviewDuplicates(
        {
          personal: { firstName: 'نور', middleName: 'حسين', lastName: 'عياش' },
          contact: { phone: phone.stored },
          properties: [{ occupancyType: 'FREE_OCCUPANT', landlordPhone: phone.stored, landlordName: 'عبد الحسن حدرج' }],
        } as never,
        { id: officerId },
      ),
    );
    expect(otherPerson.possibleDuplicates).toEqual([]);
    expect(otherPerson.phoneOwners.map((row) => row.id)).toEqual([existingId]);
    expect(otherPerson.landlordPhoneCards).toEqual([
      { index: 0, landlordName: 'عبد الحسن حدرج', field: 'phone' },
    ]);

    // Another officer, the same number: a household line, not a question.
    const elsewhere = await within(() =>
      duplicates.reviewDuplicates(
        {
          personal: { firstName: 'نور', middleName: 'حسين', lastName: 'عياش' },
          contact: { phone: phone.stored },
          properties: [],
        } as never,
        { id: randomUUID() },
      ),
    );
    expect(elsewhere.phoneOwners).toEqual([]);
  });

  // ─────────────────────────────  Following the card  ─────────────────────────────

  it('moves the owner with the tenant’s corrected flat', async () => {
    const { units, building } = await surveyedBlock('LNK-14');
    const phone = freshPhone();
    const { entryId, registrationId, tenantId } = await tenantFiling({
      landlordPhone: phone.stored,
      parcelNumber: 'LNK-14',
      buildingId: building.id,
      unitIds: [units[0]!.id],
    });
    const owner = await ownerWithFile(phone.stored);
    await within(() => links.confirm({ propertyEntryId: entryId, citizenId: owner.id, actor: actor() }));

    // The officer corrects flat 1 to flat 2 on the tenant's card.
    await db.buildingUnit.updateMany({ where: { propertyEntryId: entryId }, data: { unitId: units[1]!.id } });
    await within(() => census.syncRegistration({ registrationId, citizenId: tenantId, actor: actor() }));

    const result = await within(() => links.reconcileRegistration(registrationId, actor()));
    expect(result).toEqual({ updated: 1, blocked: [] });

    const spells = await ownerSpells(owner.id);
    expect(spells.find((row) => row.unitId === units[0]!.id)?.toDate).not.toBeNull();
    expect(spells.find((row) => row.unitId === units[1]!.id)?.toDate).toBeNull();

    const [card] = await ownerCards(owner.id);
    expect(card!.units.map((row) => row.unitId)).toEqual([units[1]!.id]);

    const footprint = readFootprint(
      (await db.propertyEntry.findUniqueOrThrow({ where: { id: entryId } })).landlordLinkFootprint,
      owner.id,
    )!;
    expect(footprint.units.map((unit) => unit.unitId)).toEqual([units[1]!.id]);
  });

  // ─────────────────────────────  The tenant’s edit form  ─────────────────────────────

  describe('saving the tenant’s file', () => {
    const payloadFor = async (tenantId: string, cards: Array<Record<string, unknown>>) => {
      const tenant = await db.user.findUniqueOrThrow({ where: { id: tenantId } });
      return adminUpdateCitizenSubmissionSchema.parse({
        personal: {
          firstName: tenant.firstName,
          middleName: 'علي',
          lastName: tenant.lastName,
          motherName: 'فاطمة خليل',
          gender: 'MALE',
          civilRecordNumber: '7',
          nationality: 'لبناني',
          isLebanese: true,
          residentStatus: 'VILLAGE_RESIDENT',
        },
        contact: {
          maritalStatus: 'MARRIED',
          phone: tenant.phone,
          whatsappSameAsPhone: true,
          actualHouseholdMembers: '4',
        },
        properties: cards,
        flags: [],
      });
    };

    const cardFor = (entryId: string, buildingId: string, unitId: string, over: Record<string, unknown> = {}) => ({
      id: entryId,
      occupancyType: 'TENANT',
      landlordName: 'اسم آخر تماماً',
      landlordPhone: OWNER_PHONE_TYPED,
      propertyType: 'BUILDING',
      neighborhood: 'الحي الشرقي',
      propertyNumber: 'LNK-UPD',
      buildingName: 'بيت ابراهيم نصرالله',
      buildingId,
      units: [{ unitType: 'APARTMENT', floor: '0', unitArea: '95', unitId }],
      ...over,
    });

    const linkedTenant = async () => {
      const { units, building } = await surveyedBlock(`LNK-UPD-${randomUUID().slice(0, 4)}`);
      /*
        A number unique to this test, typed the way an officer types it and
        stored the way the schema normalises it.
      */
      const phone = freshPhone();
      const filing = await tenantFiling({
        landlordPhone: phone.stored,
        parcelNumber: 'LNK-UPD',
        buildingId: building.id,
        unitIds: [units[0]!.id],
      });
      const owner = await ownerWithFile(phone.stored);
      await within(() =>
        links.confirm({ propertyEntryId: filing.entryId, citizenId: owner.id, actor: actor() }),
      );
      return { ...filing, owner, phone, building, units };
    };

    it('keeps the tenant’s words and the link when a stale form sends another name', async () => {
      const linked = await linkedTenant();
      const payload = await payloadFor(linked.tenantId, [
        cardFor(linked.entryId, linked.building.id, linked.units[0]!.id, { landlordPhone: linked.phone.typed }),
      ]);

      await within(() =>
        citizens.update({ tenantSlug: 'links', citizenId: linked.tenantId, payload, actor: actor() }),
      );

      const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: linked.entryId } });
      expect(card.landlordName).toBe('ibrahim hashem nasrallah');
      expect(card.landlordCitizenId).toBe(linked.owner.id);
      expect((await ownerSpells(linked.owner.id))[0]!.toDate).toBeNull();
    });

    it('stores an estate owner’s own name when the form sends the name it was shown (0076)', async () => {
      const { units, building } = await surveyedBlock(`LNK-EST-${randomUUID().slice(0, 4)}`);
      const filing = await tenantFiling({
        landlordPhone: null,
        landlordName: 'مالك لا يعرف اسمه',
        occupancyType: 'FREE_OCCUPANT',
        parcelNumber: 'LNK-UPD',
        buildingId: building.id,
        unitIds: [units[0]!.id],
      });
      const estateId = await citizen('نزار', freshPhone().stored, { lastName: 'عاقوري', residence: 'ESTATE' });
      /*
        What the form sent: the matrix row's display name (no middle name),
        copied by the sole-owner prefill into the card, with the agreement.
      */
      const payload = await payloadFor(filing.tenantId, [
        cardFor(filing.entryId, building.id, units[0]!.id, {
          occupancyType: 'FREE_OCCUPANT',
          landlordPhone: undefined,
          landlordName: 'ورثة المرحوم نزار عاقوري',
          landlordCitizenId: estateId,
        }),
      ]);

      await within(() =>
        citizens.update({ tenantSlug: 'links', citizenId: filing.tenantId, payload, actor: actor() }),
      );

      const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: filing.entryId } });
      expect(card.landlordName).toBe('نزار علي عاقوري');
    });

    it('never stores «ورثة المرحوم» a tenant card was sent with, linked or not (0076)', async () => {
      const { units, building } = await surveyedBlock(`LNK-EST-${randomUUID().slice(0, 4)}`);
      const filing = await tenantFiling({
        landlordPhone: null,
        landlordName: 'مالك لا يعرف اسمه',
        occupancyType: 'FREE_OCCUPANT',
        parcelNumber: 'LNK-UPD',
        buildingId: building.id,
        unitIds: [units[0]!.id],
      });
      const payload = await payloadFor(filing.tenantId, [
        cardFor(filing.entryId, building.id, units[0]!.id, {
          occupancyType: 'FREE_OCCUPANT',
          landlordPhone: undefined,
          landlordName: 'ورثة المرحوم سليم داغر',
        }),
      ]);

      await within(() =>
        citizens.update({ tenantSlug: 'links', citizenId: filing.tenantId, payload, actor: actor() }),
      );

      const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: filing.entryId } });
      expect(card.landlordName).toBe('سليم داغر');
    });

    it('undoes the link, and what it wrote, when the number is corrected', async () => {
      const linked = await linkedTenant();
      const corrected = freshPhone();
      const payload = await payloadFor(linked.tenantId, [
        cardFor(linked.entryId, linked.building.id, linked.units[0]!.id, { landlordPhone: corrected.typed }),
      ]);

      const saved = await within(() =>
        citizens.update({ tenantSlug: 'links', citizenId: linked.tenantId, payload, actor: actor() }),
      );
      expect(saved.landlordLinkChanges.unlinked).toHaveLength(1);

      const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: linked.entryId } });
      expect(card).toMatchObject({
        landlordCitizenId: null,
        landlordLinkFootprint: null,
        landlordPhone: corrected.stored,
      });
      expect((await ownerSpells(linked.owner.id))[0]!.toDate).not.toBeNull();
      expect(await ownerCards(linked.owner.id)).toEqual([]);
    });

    it('undoes the link, and what it wrote, when the card is removed from the file', async () => {
      const linked = await linkedTenant();
      const payload = await payloadFor(linked.tenantId, []);

      await within(() =>
        citizens.update({ tenantSlug: 'links', citizenId: linked.tenantId, payload, actor: actor() }),
      );

      expect(await db.propertyEntry.findUnique({ where: { id: linked.entryId } })).toBeNull();
      expect((await ownerSpells(linked.owner.id))[0]!.toDate).not.toBeNull();
      expect(await ownerCards(linked.owner.id)).toEqual([]);
    });

    it('records an unlink by save on the owner’s file as well as the tenant’s, once each', async () => {
      const unlinkRows = (citizenId: string) =>
        db.auditLogEntry.findMany({ where: { action: 'LANDLORD_UNLINKED', entityId: citizenId } });

      // The number corrected on a card that stays …
      const corrected = await linkedTenant();
      await within(async () =>
        citizens.update({
          tenantSlug: 'links',
          citizenId: corrected.tenantId,
          payload: await payloadFor(corrected.tenantId, [
            cardFor(corrected.entryId, corrected.building.id, corrected.units[0]!.id, {
              landlordPhone: freshPhone().typed,
            }),
          ]),
          actor: actor(),
        }),
      );
      // … and a linked card taken off the file.
      const removed = await linkedTenant();
      await within(async () =>
        citizens.update({
          tenantSlug: 'links',
          citizenId: removed.tenantId,
          payload: await payloadFor(removed.tenantId, []),
          actor: actor(),
        }),
      );

      for (const linked of [corrected, removed]) {
        const owner = await unlinkRows(linked.owner.id);
        const tenant = await unlinkRows(linked.tenantId);
        expect(owner).toHaveLength(1);
        expect(tenant).toHaveLength(1);
        expect(owner[0]).toMatchObject({
          actorId: officerId,
          after: expect.objectContaining({ propertyEntryId: linked.entryId, via: 'CITIZEN_UPDATED' }),
        });
        expect(tenant[0]!.after).toMatchObject({ propertyEntryId: linked.entryId, ownerId: linked.owner.id });
      }
    });

    it('refuses a save from a form opened before somebody else saved the file', async () => {
      /*
        2026-09-16: two officers on one registration for 45 minutes, each save
        replacing the other's. The second save now says who got there first.
      */
      const linked = await linkedTenant();
      const opened = await within(() => citizens.getEditable(linked.tenantId, officerId));
      const payload = await payloadFor(linked.tenantId, [
        cardFor(linked.entryId, linked.building.id, linked.units[0]!.id, { landlordPhone: linked.phone.typed }),
      ]);

      // A colleague saves first, from their own freshly opened form.
      const first = await within(() =>
        citizens.update({
          tenantSlug: 'links',
          citizenId: linked.tenantId,
          payload: { ...payload, expectedVersion: opened.version },
          actor: actor(),
        }),
      );
      expect(first.version).not.toBe(opened.version);
      await settleAudit();

      const stale = within(() =>
        citizens.update({
          tenantSlug: 'links',
          citizenId: linked.tenantId,
          payload: { ...payload, expectedVersion: opened.version },
          actor: actor(),
        }),
      );
      await expect(stale).rejects.toBeInstanceOf(ConflictError);
      await expect(stale).rejects.toMatchObject({
        details: { staleEdit: { version: first.version, lastEditedBy: 'موظف البلدية' } },
      });

      // «احفظ واستبدل» — the current version goes through.
      await expect(
        within(() =>
          citizens.update({
            tenantSlug: 'links',
            citizenId: linked.tenantId,
            payload: { ...payload, expectedVersion: first.version },
            actor: actor(),
          }),
        ),
      ).resolves.toMatchObject({ updated: true });
    });

    it('does not name a reviewer as the last person to edit the file', async () => {
      /*
        A return is logged against the citizen but changes nothing on the file.
        Counted as an edit, the officer opening the record to fix it was told
        the reviewer had changed it.
      */
      const linked = await linkedTenant();
      const payload = await payloadFor(linked.tenantId, [
        cardFor(linked.entryId, linked.building.id, linked.units[0]!.id, { landlordPhone: linked.phone.typed }),
      ]);
      await within(() =>
        citizens.update({ tenantSlug: 'links', citizenId: linked.tenantId, payload, actor: actor() }),
      );
      await settleAudit();

      const reviewerId = randomUUID();
      await db.user.create({
        data: {
          id: reviewerId,
          kind: 'STAFF',
          tenantSlug: 'links',
          email: `reviewer-${reviewerId}@links.gov.lb`,
          firstName: 'مدقق',
          lastName: 'الجودة',
          role: 'AUDITOR' as const,
        },
      });
      await db.auditLogEntry.create({
        data: {
          actorId: reviewerId,
          actorType: 'STAFF',
          actorRole: 'AUDITOR',
          action: 'RECORD_RETURNED',
          entityType: 'User',
          entityId: linked.tenantId,
        },
      });

      const opened = await within(() => citizens.getEditable(linked.tenantId, reviewerId));
      expect(opened.lastStaffEdit).toMatchObject({ name: 'موظف البلدية', byViewer: false });
    });
  });
});
