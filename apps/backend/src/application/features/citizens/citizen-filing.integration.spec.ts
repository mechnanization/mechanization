import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  adminCreateCitizenSubmissionSchema,
  adminUpdateCitizenSubmissionSchema,
  type ImportRow,
} from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { ConflictError } from '../../../domain/errors/domain-error';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { PrismaCaseRepository } from '../../../infrastructure/repositories/case.repository';
import { PrismaParcelRepository } from '../../../infrastructure/repositories/parcel.repository';
import { PrismaRegistrationRepository } from '../../../infrastructure/repositories/registration.repository';
import { AuditService } from '../audit/audit.service';
import { BuildingsService } from '../buildings/buildings.service';
import { CensusSyncService } from '../buildings/census-sync.service';
import { CasesService } from '../cases/cases.service';
import { RegistrationService } from '../registration/registration.service';
import { CitizensService } from './citizens.service';
import { LandlordLinkService } from './landlord-link.service';
import { OccupancyWritesService } from '../buildings/occupancy-writes.service';
import { UnitVisitsService } from '../buildings/unit-visits.service';
import { LandlordLinkQueueService } from './landlord-link-queue.service';
import { LandlordUnlinkService } from './landlord-unlink.service';
import { CitizenDuplicatesService } from './citizen-duplicates.service';
import { CitizenImportService } from './citizen-import.service';
import { CarryForwardService } from './carry-forward.service';

/**
 * Filing on a citizen's file against a real Postgres: what a save, a new
 * filing and an import are refused with, and that a refusal writes nothing.
 * Wired like the application, down to the registration repository, because
 * the refusals under test come from the database (a unique index) or from
 * the write path's own reads. Synthetic people only.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_citizen_filing_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('filing on a citizen file', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let citizens: CitizensService;
  let imports: CitizenImportService;
  let officerId: string;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-cf', tenantSlug: 'cf', schemaName: SCHEMA, prisma: db }, work);
  const actor = () => ({ id: officerId, role: 'ADMINISTRATIVE_OFFICER' as const });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const events = new EventEmitter2();
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    events.on('citizen.changed', (payload) => audit.onCitizenChanged(payload));
    events.on('building.changed', (payload) => audit.onBuildingChanged(payload));

    const tenants = { resolve: async () => ({ allowsPropertyType: () => true, referencePrefix: 'CF' }) };
    const parcels = new PrismaParcelRepository(context);
    const cases = new CasesService(
      new PrismaCaseRepository(context),
      { findById: async () => ({ id: officerId, kind: 'STAFF' }) } as never,
      events,
    );
    const buildings = new BuildingsService(context, events);
    const unitVisits = new UnitVisitsService(context, cases, events, buildings);
    const occupancyWrites = new OccupancyWritesService(context, cases, events, buildings, unitVisits);
    const links = new LandlordLinkService(context, occupancyWrites, events, audit);
    const duplicates = new CitizenDuplicatesService(context);
    citizens = new CitizensService(
      context,
      new RegistrationService(new PrismaRegistrationRepository(context), parcels, tenants as never, events, new CarryForwardService(audit), context),
      tenants as never,
      parcels,
      new CensusSyncService(context, cases, events),
      links,
      events,
      audit,
      new LandlordLinkQueueService(context, links),
      new LandlordUnlinkService(context, links),
      duplicates,
    );
    imports = new CitizenImportService(citizens, duplicates, context);

    officerId = randomUUID();
    await db.user.create({
      data: {
        id: officerId,
        kind: 'STAFF',
        tenantSlug: 'cf',
        email: `officer-${officerId}@cf.gov.lb`,
        firstName: 'موظف',
        lastName: 'البلدية',
        role: 'ADMINISTRATIVE_OFFICER' as const,
      },
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  /** A citizen with a file (one filing, no cards) — what the edit form opens. */
  const fileOf = async (over: Record<string, unknown> = {}) => {
    const id = randomUUID();
    await db.user.create({
      data: {
        id,
        kind: 'CITIZEN',
        tenantSlug: 'cf',
        firstName: 'سامي',
        middleName: 'علي',
        lastName: `تجربة${randomUUID().slice(0, 4)}`,
        referenceNumber: `CF-${randomUUID().slice(0, 10)}`,
        ...over,
      },
    });
    await db.registration.create({ data: { citizenId: id, referenceNumber: `CF-R-${randomUUID().slice(0, 10)}` } });
    return id;
  };

  const thrown = async (work: Promise<unknown>): Promise<unknown> => {
    try {
      await work;
    } catch (error) {
      return error;
    }
    throw new Error('expected a refusal, but the call resolved');
  };

  it('saves «مغترب» on a non-resident file and reads it back; a save that does not carry it changes nothing (0138)', async () => {
    type Person = { firstName: string; lastName: string; phone: string };
    const nonResident = ({ phone, ...name }: Person, livesAbroad?: boolean | null) => ({
      residence: 'NON_RESIDENT_OWNER',
      personal: { ...name, residencePlace: 'ساحل العاج', livesAbroad },
      contact: { phone, whatsappSameAsPhone: true },
      properties: [{ occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: '88', landType: 'AGRICULTURAL', unitArea: '300', shares: '2400' }],
      flags: [],
    });
    const filed = async (who: Person, livesAbroad?: boolean) =>
      (
        await within(() =>
          citizens.create({ tenantSlug: 'cf', payload: adminCreateCitizenSubmissionSchema.parse(nonResident(who, livesAbroad)), actor: actor() }),
        )
      ).citizenId;
    const readBack = async (citizenId: string) => (await within(() => citizens.getEditable(citizenId))).personal.livesAbroad;
    const save = async (citizenId: string, who: Person, livesAbroad?: boolean | null) => {
      const cards = await db.propertyEntry.findMany({ where: { registration: { citizenId } }, select: { id: true } });
      const edit = nonResident(who, livesAbroad);
      await within(() =>
        citizens.update({
          tenantSlug: 'cf',
          citizenId,
          payload: adminUpdateCitizenSubmissionSchema.parse({ ...edit, properties: edit.properties.map((card, i) => ({ ...card, id: cards[i]!.id })) }),
          actor: actor(),
        }),
      );
      return readBack(citizenId);
    };

    const emigrant: Person = { firstName: 'نزار', lastName: 'الخياط', phone: '+225 07 12 34 56 78' };
    const abroad = await filed(emigrant, true);
    expect(await readBack(abroad)).toBe(true);
    expect(await save(abroad, emigrant)).toBe(true);
    expect(await save(abroad, emigrant, false)).toBe(false);

    const other: Person = { firstName: 'وليد', lastName: 'المنصور', phone: '+49 1512 3456789' };
    const neverAsked = await filed(other);
    expect(await readBack(neverAsked)).toBeNull();
    expect(await save(neverAsked, other)).toBeNull();
    // The form sends back the null it was given.
    expect(await save(neverAsked, other, null)).toBeNull();
  });

  describe('the import’s dry run asks the duplicate question the import will', () => {
    /** A household with a house, as a register typed up from paper has it. */
    const houseRow = (over: Partial<ImportRow>): ImportRow => ({
      firstName: 'علي',
      middleName: 'حسين',
      lastName: 'سرحان',
      motherName: 'فاطمة سرور',
      gender: 'ذكر',
      isLebanese: 'نعم',
      nationality: 'لبناني',
      residentStatus: 'من سكان الضيعة',
      civilRecordNumber: '12',
      maritalStatus: 'متزوج',
      phone: '03123456',
      totalRegisteredMembers: '5',
      actualHouseholdMembers: '5',
      occupancyType: 'مالك',
      neighborhood: 'الحي الشرقي',
      propertyNumber: '1024',
      propertyType: 'منزل',
      buildingName: 'منزل العائلة',
      unitArea: '180',
      ...over,
    });
    /** A Lebanese mobile no other test uses: typed, and as `lebanesePhone` stores it. */
    const mobile = () => {
      const digits = String(100_000 + Math.floor(Math.random() * 899_999));
      return { typed: `03${digits}`, stored: `+9613${digits}` };
    };
    const onFile = (data: Record<string, unknown>) =>
      db.user.create({
        data: {
          id: randomUUID(),
          kind: 'CITIZEN',
          tenantSlug: 'cf',
          referenceNumber: `CF-${randomUUID().slice(0, 10)}`,
          gender: 'MALE',
          isLebanese: true,
          ...data,
        } as never,
      });
    const importRows = (rows: ImportRow[], dryRun: boolean) =>
      within(() => imports.importMany({ tenantSlug: 'cf', rows, startRow: 2, dryRun, actor: actor() }));

    it('fails a row that is certainly somebody on file, by code, as the import would', async () => {
      const phone = mobile();
      await onFile({
        firstName: 'علي',
        middleName: 'حسين',
        lastName: 'دبوق',
        motherName: 'فاطمة سرور',
        phone: phone.stored,
      });
      const row = houseRow({ lastName: 'دبوق', phone: phone.typed });
      const before = await db.user.count({ where: { kind: 'CITIZEN' } });

      const preview = await importRows([row], true);
      expect(preview).toMatchObject({ dryRun: true, created: 0, failed: 1 });
      expect(preview.results[0]).toMatchObject({ row: 2, ok: false, code: 'CITIZEN_DUPLICATE_BLOCKED' });
      expect(preview.results[0]!.params?.name).toContain('علي حسين دبوق');
      // The words are the screen's: no English log line rides along.
      expect(preview.results[0]!.error).toBeUndefined();
      expect(await db.user.count({ where: { kind: 'CITIZEN' } })).toBe(before);

      const imported = await importRows([row], false);
      expect(imported.results[0]).toMatchObject({ ok: false, code: 'CITIZEN_DUPLICATE_BLOCKED' });
      expect(await db.user.count({ where: { kind: 'CITIZEN' } })).toBe(before);
    });

    it('passes a row that only resembles somebody, and says whom', async () => {
      // The same three names, the father's compared: asked about, never refused.
      await onFile({ firstName: 'حسن', middleName: 'محمود', lastName: 'شرارة', phone: mobile().stored });

      const preview = await importRows(
        [houseRow({ firstName: 'حسن', middleName: 'محمود', lastName: 'شرارة', phone: mobile().typed })],
        true,
      );

      expect(preview).toMatchObject({ created: 1, failed: 0 });
      expect(preview.results[0]).toMatchObject({ ok: true, possibleDuplicateOf: ['حسن محمود شرارة'] });
    });

    it('says nothing about a row that resembles nobody', async () => {
      const preview = await importRows(
        [houseRow({ firstName: 'وسيم', middleName: 'كامل', lastName: 'بزي', phone: mobile().typed })],
        true,
      );

      expect(preview.results[0]).toEqual({ row: 2, ok: true, name: 'وسيم بزي' });
    });
  });

  describe('an archived file takes no new filing', () => {
    const foreigner = (lastName: string, identityDocNumber: string) => ({
      firstName: 'Jean',
      middleName: 'Paul',
      lastName,
      motherName: 'Marie',
      gender: 'MALE',
      isLebanese: false,
      nationality: 'FR',
      residentStatus: 'DISPLACED',
      identityDocNumber,
    });
    const contact = {
      phone: '+96177000000',
      whatsappSameAsPhone: true,
      maritalStatus: 'SINGLE',
      actualHouseholdMembers: 1,
      totalRegisteredMembers: 1,
    };
    const land = {
      occupancyType: 'OWNER',
      propertyType: 'LAND',
      propertyNumber: '77',
      landType: 'AGRICULTURAL',
      unitArea: '500',
      shares: '2400',
    };

    it('refuses a new filing that would join the same person’s archived file, and writes nothing', async () => {
      const number = `P${randomUUID().slice(0, 8).toUpperCase()}`;
      // Letters only: a name refuses digits.
      const lastName = `Archived${Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('')}`;
      const holder = randomUUID();
      await db.user.create({
        data: {
          id: holder,
          kind: 'CITIZEN',
          tenantSlug: 'cf',
          firstName: 'Jean',
          middleName: 'Paul',
          lastName,
          isLebanese: false,
          identityDocType: 'PASSPORT',
          identityDocNumber: number,
          isActive: false,
          referenceNumber: `CF-${randomUUID().slice(0, 10)}`,
        },
      });
      const before = await db.registration.count();
      const people = await db.user.count({ where: { kind: 'CITIZEN' } });

      const refusal = await thrown(
        within(() =>
          citizens.create({
            tenantSlug: 'cf',
            payload: adminCreateCitizenSubmissionSchema.parse({
              personal: foreigner(lastName, number),
              contact,
              flags: [],
              properties: [land],
            }),
            actor: actor(),
          }),
        ),
      );

      expect(refusal).toBeInstanceOf(ConflictError);
      expect((refusal as ConflictError).code).toBe('CITIZEN_FILE_ARCHIVED');
      expect((refusal as ConflictError).details).toEqual({ citizenId: holder });
      expect(await db.registration.count()).toBe(before);
      expect(await db.user.count({ where: { kind: 'CITIZEN' } })).toBe(people);
    });

    it('refuses a save that would mint the first filing on an archived file', async () => {
      const archived = randomUUID();
      await db.user.create({
        data: {
          id: archived,
          kind: 'CITIZEN',
          tenantSlug: 'cf',
          firstName: 'Jean',
          middleName: 'Paul',
          lastName: 'Archived',
          isLebanese: false,
          isActive: false,
          referenceNumber: `CF-${randomUUID().slice(0, 10)}`,
        },
      });

      const refusal = await thrown(
        within(() =>
          citizens.update({
            tenantSlug: 'cf',
            citizenId: archived,
            payload: adminUpdateCitizenSubmissionSchema.parse({
              personal: foreigner('Archived', ''),
              contact,
              flags: [],
              properties: [land],
            }),
            actor: actor(),
          }),
        ),
      );

      expect(refusal).toBeInstanceOf(ConflictError);
      expect((refusal as ConflictError).code).toBe('CITIZEN_FILE_ARCHIVED');
      expect((refusal as ConflictError).details).toEqual({ citizenId: archived });
      expect(await db.registration.count({ where: { citizenId: archived } })).toBe(0);
    });
  });

  describe('a filing attached to a file carries the earlier filing’s open cards (BF-62)', () => {
    const letters = () => Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
    const personal = (lastName: string, identityDocNumber: string) => ({
      firstName: 'Jean',
      middleName: 'Paul',
      lastName,
      motherName: 'Marie',
      gender: 'MALE',
      isLebanese: false,
      nationality: 'FR',
      residentStatus: 'DISPLACED',
      identityDocNumber,
    });
    const contact = {
      phone: '+96177000000',
      whatsappSameAsPhone: true,
      maritalStatus: 'SINGLE',
      actualHouseholdMembers: 1,
      totalRegisteredMembers: 1,
    };

    /** A person on file with one earlier filing, holding the cards given. */
    const holderWith = async (cards: Array<Record<string, unknown>>) => {
      const number = `P${randomUUID().slice(0, 8).toUpperCase()}`;
      const lastName = `Attach${letters()}`;
      const holder = randomUUID();
      await db.user.create({
        data: {
          id: holder,
          kind: 'CITIZEN',
          tenantSlug: 'cf',
          firstName: 'Jean',
          middleName: 'Paul',
          lastName,
          isLebanese: false,
          identityDocType: 'PASSPORT',
          identityDocNumber: number,
          referenceNumber: `CF-${randomUUID().slice(0, 10)}`,
        },
      });
      const earlier = await db.registration.create({
        data: { citizenId: holder, referenceNumber: `CF-R-${randomUUID().slice(0, 10)}`, submittedAt: new Date('2026-01-10T09:00:00Z') },
      });
      const ids: string[] = [];
      for (const card of cards) {
        const created = await db.propertyEntry.create({ data: { registrationId: earlier.id, ...card } as never });
        ids.push(created.id);
      }
      return { holder, number, lastName, earlierId: earlier.id, cardIds: ids };
    };

    /** A one-unit house the census knows, for a منزل card to name. */
    const house = async () => {
      const suffix = randomUUID().slice(0, 4);
      const parcel = `9${Math.floor(Math.random() * 9000) + 1000}`;
      const building = await db.building.create({
        data: { parcelNumber: parcel, codeSuffix: suffix, code: `${parcel}-${suffix}`, structureType: 'INDEPENDENT_HOUSE' as never, unitsTotal: 1 },
      });
      await db.unit.create({
        data: { buildingId: building.id, floor: 0, sequence: 1, unitCode: `${parcel}-${suffix}-1`, unitType: 'APARTMENT' as never },
      });
      return { buildingId: building.id, parcel };
    };
    const houseCard = (buildingId: string, parcel: string, occupancyType: string) => ({
      occupancyType,
      propertyType: 'HOUSE',
      propertyNumber: parcel,
      buildingId,
      unitArea: '120',
      ...(occupancyType === 'TENANT' ? { landlordName: 'Owner Someone', landlordPhone: '+96170111222' } : {}),
    });

    const file = (lastName: string, number: string, properties: unknown[]) =>
      within(() =>
        citizens.create({
          tenantSlug: 'cf',
          payload: adminCreateCitizenSubmissionSchema.parse({ personal: personal(lastName, number), contact, flags: [], properties }),
          actor: actor(),
        }),
      );

    it('moves a card the new filing does not restate onto it, keeping who filed it, and audits the move', async () => {
      const { holder, number, lastName, earlierId, cardIds } = await holderWith([
        { occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: '88', landType: 'AGRICULTURAL', unitArea: 300 },
      ]);

      const filed = await file(lastName, number, [
        { occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: '77', landType: 'AGRICULTURAL', unitArea: '500', shares: '2400' },
      ]);

      expect(filed.identity).toBe('ATTACHED');
      expect(filed.citizenId).toBe(holder);
      const moved = await db.propertyEntry.findUniqueOrThrow({ where: { id: cardIds[0]! } });
      expect(moved).toMatchObject({ registrationId: filed.registrationId, filedRegistrationId: earlierId, endedAt: null });
      const onNew = await db.propertyEntry.findMany({ where: { registrationId: filed.registrationId, endedAt: null } });
      expect(onNew.map((card) => card.propertyNumber).sort()).toEqual(['77', '88']);

      const rows = await db.auditLogEntry.findMany({ where: { entityId: holder, action: 'CARDS_CARRIED_FORWARD' } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.after).toMatchObject({ registrationId: filed.registrationId, movedCardIds: [cardIds[0]], endedRowIds: [], endedCardIds: [] });
      expect(rows[0]!.actorId).toBe(officerId);
      // Ids and counts only: no name or number on the row.
      expect(JSON.stringify(rows[0]!.after)).not.toContain(number);
      expect(JSON.stringify(rows[0]!.after)).not.toContain(lastName);
    });

    it('keeps the new filing’s copy of a house restated in the same role, and ends the earlier one «سُجِّل خطأً»', async () => {
      const { buildingId, parcel } = await house();
      const { number, lastName, cardIds } = await holderWith([
        { occupancyType: 'OWNER', propertyType: 'HOUSE', propertyNumber: parcel, buildingId, unitArea: 120 },
      ]);

      const filed = await file(lastName, number, [houseCard(buildingId, parcel, 'OWNER')]);

      expect(filed.identity).toBe('ATTACHED');
      const earlierCopy = await db.propertyEntry.findUniqueOrThrow({ where: { id: cardIds[0]! } });
      expect(earlierCopy.endedAt).not.toBeNull();
      expect(earlierCopy.endReason).toBe('RECORDED_IN_ERROR');
      const current = await db.propertyEntry.findMany({ where: { buildingId, endedAt: null } });
      expect(current.map((card) => card.registrationId)).toEqual([filed.registrationId]);
    });

    it('refuses a filing that holds a house as tenant where the earlier filing holds it as owner, and writes nothing', async () => {
      const { buildingId, parcel } = await house();
      const { holder, number, lastName, earlierId, cardIds } = await holderWith([
        { occupancyType: 'OWNER', propertyType: 'HOUSE', propertyNumber: parcel, buildingId, unitArea: 120 },
      ]);
      const registrations = await db.registration.count({ where: { citizenId: holder } });

      const refusal = await thrown(file(lastName, number, [houseCard(buildingId, parcel, 'TENANT')]));

      expect(refusal).toBeInstanceOf(ConflictError);
      expect((refusal as ConflictError).code).toBe('FILING_EARLIER_CARDS_CONFLICT');
      expect((refusal as ConflictError).params).toMatchObject({ reason: 'ROLE', hasLabel: 'yes' });
      expect(await db.registration.count({ where: { citizenId: holder } })).toBe(registrations);
      expect(await db.propertyEntry.findUniqueOrThrow({ where: { id: cardIds[0]! } })).toMatchObject({
        registrationId: earlierId,
        endedAt: null,
      });
      expect(await db.auditLogEntry.count({ where: { entityId: holder, action: 'CARDS_CARRIED_FORWARD' } })).toBe(0);
    });

    it('leaves the ordinary second filing alone when the earlier one holds no open card', async () => {
      const { holder, number, lastName } = await holderWith([]);
      const filed = await file(lastName, number, [
        { occupancyType: 'OWNER', propertyType: 'LAND', propertyNumber: '66', landType: 'AGRICULTURAL', unitArea: '200', shares: '2400' },
      ]);
      expect(filed.identity).toBe('ATTACHED');
      expect(await db.auditLogEntry.count({ where: { entityId: holder, action: 'CARDS_CARRIED_FORWARD' } })).toBe(0);
    });
  });

  describe('a card’s unit types come from the census’s list (BF-23)', () => {
    const letters = () => Array.from({ length: 6 }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
    const person = () => ({
      firstName: 'Jean',
      middleName: 'Paul',
      lastName: `Typed${letters()}`,
      motherName: 'Marie',
      gender: 'MALE',
      isLebanese: false,
      nationality: 'FR',
      residentStatus: 'DISPLACED',
      identityDocNumber: `T${randomUUID().slice(0, 8).toUpperCase()}`,
    });
    const contact = {
      phone: '+96177000000',
      whatsappSameAsPhone: true,
      maritalStatus: 'SINGLE',
      actualHouseholdMembers: 1,
      totalRegisteredMembers: 1,
    };
    const typeNamed = (nameAr: string) => db.unitTypeEntry.findUniqueOrThrow({ where: { nameAr } });
    const line = (floor: string, typed: { unitType: string; unitTypeId?: string }) => ({
      ...typed,
      floor,
      unitArea: '90',
      unitStatus: 'OWNER_OCCUPIED',
    });
    const building = (units: unknown[]) => ({
      occupancyType: 'OWNER',
      propertyType: 'BUILDING',
      propertyNumber: `7${Math.floor(Math.random() * 90000) + 10000}`,
      units,
    });
    const file = (personal: ReturnType<typeof person>, properties: unknown[]) =>
      within(() =>
        citizens.create({
          tenantSlug: 'cf',
          payload: adminCreateCitizenSubmissionSchema.parse({ personal, contact, flags: [], properties }),
          actor: actor(),
        }),
      );
    const linesOf = (registrationId: string) =>
      db.buildingUnit.findMany({
        where: { propertyEntry: { registrationId } },
        orderBy: { floor: 'asc' },
        select: { id: true, propertyEntryId: true, floor: true, unitType: true, unitTypeId: true },
      });

    it('files a مسجد, a صيدلية and a type added today, each line’s base its type’s whatever base was sent', async () => {
      const mosque = await typeNamed('مسجد');
      const pharmacy = await typeNamed('صيدلية');
      const today = await db.unitTypeEntry.create({ data: { nameAr: `قاعة ${letters()}`, baseType: 'OFFICE' as never } });

      const filed = await file(person(), [
        building([
          // The base sent beside a type is not believed: the type decides it.
          line('0', { unitType: 'APARTMENT', unitTypeId: mosque.id }),
          line('1', { unitType: 'SHOP', unitTypeId: pharmacy.id }),
          line('2', { unitType: 'GARAGE', unitTypeId: today.id }),
          // A base alone, as an older client or a queued offline save sends it: its system type.
          line('3', { unitType: 'APARTMENT' }),
        ]),
      ]);

      const apartment = await db.unitTypeEntry.findFirstOrThrow({ where: { isSystem: true, baseType: 'APARTMENT' as never } });
      expect((await linesOf(filed.registrationId)).map((row) => [row.floor, row.unitType, row.unitTypeId])).toEqual([
        ['0', mosque.baseType, mosque.id],
        ['1', pharmacy.baseType, pharmacy.id],
        ['2', 'OFFICE', today.id],
        ['3', 'APARTMENT', apartment.id],
      ]);
    });

    it('refuses a switched-off type on a new line, and keeps it on a line that already has it', async () => {
      const retired = await db.unitTypeEntry.create({ data: { nameAr: `مخزن ${letters()}`, baseType: 'WAREHOUSE' as never } });
      const personal = person();
      const filed = await file(personal, [building([line('0', { unitType: 'WAREHOUSE', unitTypeId: retired.id })])]);
      await db.unitTypeEntry.update({ where: { id: retired.id }, data: { isActive: false } });

      await expect(file(person(), [building([line('0', { unitType: 'WAREHOUSE', unitTypeId: retired.id })])])).rejects.toMatchObject({
        code: 'UNIT_TYPE_INACTIVE',
      });

      // The file's own line is saved again with its type: kept, beside a new line on another type.
      const [stored] = await linesOf(filed.registrationId);
      const card = await db.propertyEntry.findUniqueOrThrow({ where: { id: stored!.propertyEntryId } });
      await within(() =>
        citizens.update({
          tenantSlug: 'cf',
          citizenId: filed.citizenId,
          payload: adminUpdateCitizenSubmissionSchema.parse({
            personal,
            contact,
            flags: [],
            properties: [
              {
                id: card.id,
                occupancyType: 'OWNER',
                propertyType: 'BUILDING',
                propertyNumber: card.propertyNumber,
                units: [
                  { id: stored!.id, ...line('0', { unitType: 'WAREHOUSE', unitTypeId: retired.id }) },
                  line('1', { unitType: 'OFFICE' }),
                ],
              },
            ],
          }),
          actor: actor(),
        }),
      );
      const after = await linesOf(filed.registrationId);
      expect(after.map((row) => [row.floor, row.unitTypeId === retired.id])).toEqual([
        ['0', true],
        ['1', false],
      ]);
      expect(after[1]!.unitType).toBe('OFFICE');
    });

    it('gives a line linked to a census unit that unit’s type, and refuses a house typed as something else', async () => {
      const school = await typeNamed('مدرسة');
      const parcel = `6${Math.floor(Math.random() * 90000) + 10000}`;
      const structure = await db.building.create({
        data: { parcelNumber: parcel, codeSuffix: 'A', code: `${parcel}-A`, structureType: 'MIXED_USE' as never, unitsTotal: 1 },
      });
      const unit = await db.unit.create({
        data: { buildingId: structure.id, floor: 0, sequence: 1, unitCode: '0001', unitType: school.baseType as never, unitTypeId: school.id },
      });

      const filed = await file(person(), [
        { ...building([{ ...line('0', { unitType: 'APARTMENT' }), unitId: unit.id }]), propertyNumber: parcel, buildingId: structure.id },
      ]);
      expect((await linesOf(filed.registrationId)).map((row) => [row.unitType, row.unitTypeId])).toEqual([[school.baseType, school.id]]);

      const mosque = await typeNamed('مسجد');
      await expect(
        file(person(), [
          { occupancyType: 'OWNER', propertyType: 'HOUSE', propertyNumber: '5555', unitArea: '150', unitStatus: 'OWNER_OCCUPIED', unitTypeId: mosque.id },
        ]),
      ).rejects.toMatchObject({ code: 'PROPERTY_HOUSE_TYPE_ONLY' });
    });

    it('reads a type’s name in the import’s «نوع الوحدة» column', async () => {
      const mosque = await typeNamed('مسجد');
      const result = await within(() =>
        imports.importMany({
          tenantSlug: 'cf',
          rows: [
            {
              firstName: 'كامل',
              middleName: 'حسين',
              lastName: `نوع${letters()}`,
              motherName: 'زينب',
              gender: 'ذكر',
              isLebanese: 'نعم',
              nationality: 'لبناني',
              residentStatus: 'من سكان الضيعة',
              civilRecordNumber: '31',
              maritalStatus: 'متزوج',
              phone: `03${String(100_000 + Math.floor(Math.random() * 899_999))}`,
              totalRegisteredMembers: '3',
              actualHouseholdMembers: '3',
              occupancyType: 'مالك',
              propertyNumber: `8${Math.floor(Math.random() * 90000) + 10000}`,
              propertyType: 'مبنى',
              unitType: 'مسجد',
              unitFloor: '0',
              unitArea: '200',
            },
          ],
          startRow: 2,
          dryRun: false,
          actor: actor(),
        }),
      );
      expect(result.results[0]).toMatchObject({ ok: true });
      const citizenId = (result.results[0] as { citizenId?: string }).citizenId;
      const lines = await db.buildingUnit.findMany({
        where: citizenId ? { propertyEntry: { registration: { citizenId } } } : { unitTypeId: mosque.id, floor: '0', unitArea: 200 },
        select: { unitType: true, unitTypeId: true },
      });
      expect(lines).toContainEqual({ unitType: mosque.baseType, unitTypeId: mosque.id });
    });
  });

  describe('saving a file with a passport number another file holds', () => {
    const foreignerEdit = (identityDocNumber: string) =>
      adminUpdateCitizenSubmissionSchema.parse({
        personal: {
          firstName: 'Jean',
          middleName: 'Paul',
          lastName: 'Test',
          motherName: 'Marie',
          gender: 'MALE',
          isLebanese: false,
          nationality: 'FR',
          residentStatus: 'DISPLACED',
          identityDocNumber,
        },
        contact: {
          phone: '+96177000000',
          whatsappSameAsPhone: true,
          maritalStatus: 'SINGLE',
          actualHouseholdMembers: 1,
          totalRegisteredMembers: 1,
        },
        flags: [],
        properties: [],
      });

    it('is refused by code, naming nobody, and writes nothing', async () => {
      const number = `P${randomUUID().slice(0, 8).toUpperCase()}`;
      await fileOf({
        firstName: 'Holder',
        lastName: 'Somebody',
        isLebanese: false,
        identityDocType: 'PASSPORT',
        identityDocNumber: number,
      });
      const editing = await fileOf({ firstName: 'Jean', lastName: 'Test', isLebanese: false });

      const refusal = await thrown(
        within(() =>
          citizens.update({ tenantSlug: 'cf', citizenId: editing, payload: foreignerEdit(number), actor: actor() }),
        ),
      );

      expect(refusal).toBeInstanceOf(ConflictError);
      const conflict = refusal as ConflictError;
      expect(conflict.code).toBe('CITIZEN_IDENTITY_DOC_TAKEN');
      expect(conflict.params).toBeUndefined();
      expect(conflict.details).toBeUndefined();
      expect(conflict.message).not.toMatch(/Holder|Somebody/);
      expect(await db.user.findUniqueOrThrow({ where: { id: editing } })).toMatchObject({
        identityDocNumber: null,
        firstName: 'Jean',
      });
    });
  });
});
