import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { saveBuildingMatrixSchema } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { BuildingsService } from './buildings.service';
import { UnitsService } from './units.service';

/**
 * The building editor's save, all or nothing, against a real Postgres.
 *
 * The save used to be one request for the building and one per unit, so a
 * refused unit left the rest applied. Each test is one promise the single
 * transaction makes: everything lands together, one refusal writes nothing,
 * and a dry run leaves no trace — not even an audit row.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_matrix_save_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('UnitsService.saveMatrix', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let buildings: BuildingsService;
  let unitsService: UnitsService;
  let officerId: string;

  const actor = () => ({ id: officerId, role: 'FIELD_INSPECTOR' as const });
  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-matrix', tenantSlug: 'matrix', schemaName: SCHEMA, prisma: db }, work);
  const pause = () => new Promise((resolve) => setTimeout(resolve, 400));

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const events = new EventEmitter2();
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    events.on('building.changed', (payload) => audit.onBuildingChanged(payload));
    buildings = new BuildingsService(context, events);
    unitsService = new UnitsService(context, events, buildings);

    officerId = randomUUID();
    await db.user.create({
      data: {
        id: officerId,
        kind: 'STAFF',
        tenantSlug: 'matrix',
        email: `officer-${officerId}@matrix.gov.lb`,
        firstName: 'موظف',
        lastName: 'تجربة',
        role: 'FIELD_INSPECTOR' as const,
      },
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  /** Two floors, two flats each. */
  const building = (parcelNumber: string) =>
    within(async () => {
      const { building: created } = await buildings.create(
        { parcelNumber, structureType: 'RESIDENTIAL_BUILDING', lifecycleStatus: 'IN_USE', floorsCount: 2, acknowledgedDuplicates: true } as never,
        actor(),
      );
      await unitsService.generateUnits(
        created.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 1, unitsPerFloor: 2, unitType: 'APARTMENT' },
        actor(),
      );
      const units = await db.unit.findMany({ where: { buildingId: created.id }, orderBy: [{ floor: 'asc' }, { sequence: 'asc' }] });
      return { id: created.id, units };
    });

  const save = (id: string, body: Record<string, unknown>) =>
    within(() => unitsService.saveMatrix(id, saveBuildingMatrixSchema.parse(body), actor()));

  it('removes the top floor, retypes a flat, adds one and lowers the floor count, in one save', async () => {
    const { id, units } = await building('MX-1');
    const top = units.filter((unit) => unit.floor === 1);
    const ground = units.filter((unit) => unit.floor === 0);

    const result = await save(id, {
      building: { name: 'بناية النور', floorsCount: 1 },
      remove: top.map((unit) => unit.id),
      update: [{ id: ground[0]!.id, floor: 0, startCol: 1, endCol: 1, unitType: 'SHOP' }],
      add: [{ floor: 0, startCol: 3, endCol: 3, unitType: 'APARTMENT' }],
    });

    expect(result.dryRun).toBe(false);
    expect(result.removed.sort()).toEqual(top.map((unit) => unit.unitCode).sort());
    expect(result.added).toHaveLength(1);
    const after = await db.building.findUniqueOrThrow({ where: { id } });
    // The shrink the old editor had to send in two steps.
    expect([after.floorsCount, after.name]).toEqual([1, 'بناية النور']);
    const left = await db.unit.findMany({ where: { buildingId: id } });
    expect(left).toHaveLength(3);
    expect(left.find((unit) => unit.id === ground[0]!.id)!.unitType).toBe('SHOP');
  });

  it('writes nothing when one change is refused', async () => {
    const { id, units } = await building('MX-2');
    const lived = units[0]!;
    const citizenId = randomUUID();
    await db.user.create({ data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'matrix', firstName: 'ساكن', lastName: 'تجربة' } });
    await db.unitOccupancy.create({ data: { unitId: lived.id, citizenId, role: 'TENANT', toDate: new Date() } });
    const before = await db.building.findUniqueOrThrow({ where: { id } });

    await expect(
      save(id, {
        building: { name: 'اسم جديد' },
        remove: [lived.id],
        add: [{ floor: 1, startCol: 3, endCol: 3, unitType: 'APARTMENT' }],
      }),
    ).rejects.toThrow(new RegExp(lived.unitCode));

    // Not the name, not the new flat, not the removal.
    const after = await db.building.findUniqueOrThrow({ where: { id } });
    expect(after.name).toBe(before.name);
    expect(await db.unit.count({ where: { buildingId: id } })).toBe(4);
  });

  it('rehearses a save without writing it, or a line of audit', async () => {
    const { id, units } = await building('MX-3');
    await pause();
    const auditBefore = await db.auditLogEntry.count({ where: { entityId: id } });

    const result = await save(id, {
      building: { name: 'تجربة فقط' },
      remove: [units[3]!.id],
      add: [{ floor: 0, startCol: 3, endCol: 3, unitType: 'SHOP' }],
      dryRun: true,
    });
    await pause();

    expect(result).toMatchObject({ dryRun: true, removed: [units[3]!.unitCode] });
    expect(result.added).toHaveLength(1);
    expect(result.building.name).toBe('تجربة فقط');
    expect((await db.building.findUniqueOrThrow({ where: { id } })).name).toBeNull();
    expect(await db.unit.count({ where: { buildingId: id } })).toBe(4);
    expect(await db.auditLogEntry.count({ where: { entityId: id } })).toBe(auditBefore);
  });

  it('refuses a unit that is not this building’s, and a screen somebody saved over', async () => {
    const first = await building('MX-4');
    const other = await building('MX-5');
    await expect(save(first.id, { building: {}, remove: [other.units[0]!.id] })).rejects.toThrow(expect.objectContaining({ code: 'MATRIX_UNIT_LEFT_BUILDING' }));
    await expect(
      save(first.id, { building: { name: 'x' }, expectedUpdatedAt: new Date(Date.now() - 86_400_000).toISOString() }),
    ).rejects.toThrow(expect.objectContaining({ code: 'BUILDING_EDITED_SINCE_OPENED' }));
  });

  it('lets only one of two saves from the same screen through, even at the same moment', async () => {
    const { id } = await building('MX-6');
    const opened = (await db.building.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString();

    const results = await Promise.allSettled([
      save(id, { building: { name: 'الأول' }, expectedUpdatedAt: opened }),
      save(id, { building: { name: 'الثاني' }, expectedUpdatedAt: opened }),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const refused = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(refused.reason).toMatchObject({ code: 'BUILDING_EDITED_SINCE_OPENED' });
  });

  // ── «عدد طوابق المسكن» on a matrix save and on create (FX-10, D-6) ──

  it('adds a home on two levels, lifts the floor count to hold its top, and takes the floor above', async () => {
    const { id } = await building('MX-L1');
    await save(id, { building: {}, add: [{ floor: 1, startCol: 5, endCol: 5, unitType: 'APARTMENT', levels: 2 }] });

    const duplex = await db.unit.findFirstOrThrow({ where: { buildingId: id, startCol: 5 } });
    expect(duplex.levels).toBe(2);
    // Floors are 0-indexed: a home from 1 to 2 needs three.
    expect((await db.building.findUniqueOrThrow({ where: { id } })).floorsCount).toBe(3);
    // Floor 2, column 5 is its upper level now.
    await expect(
      save(id, { building: {}, add: [{ floor: 2, startCol: 5, endCol: 5, unitType: 'APARTMENT' }] }),
    ).rejects.toMatchObject({ code: 'UNIT_ON_UPPER_LEVEL' });
  });

  it('keeps an added unit at one level when levels is absent', async () => {
    const { id } = await building('MX-L2');
    await save(id, { building: {}, add: [{ floor: 0, startCol: 5, endCol: 5, unitType: 'APARTMENT' }] });
    expect((await db.unit.findFirstOrThrow({ where: { buildingId: id, startCol: 5 } })).levels).toBe(1);
  });

  it('refuses levels on a shop, names the unit, and writes nothing — a dry run too', async () => {
    const { id } = await building('MX-L3');
    const body = { building: { name: 'لا يُكتب' }, add: [{ floor: 0, startCol: 5, endCol: 5, unitType: 'SHOP', levels: 2 }] };
    await expect(save(id, body)).rejects.toMatchObject({ code: 'UNIT_LEVELS_NOT_DWELLING' });
    await expect(save(id, { ...body, dryRun: true })).rejects.toMatchObject({ code: 'UNIT_LEVELS_NOT_DWELLING' });
    expect(await db.unit.count({ where: { buildingId: id } })).toBe(4);
    expect((await db.building.findUniqueOrThrow({ where: { id } })).name).not.toBe('لا يُكتب');
  });

  it('changes the levels of an existing unit as PATCH units/:id does: refused over a neighbour, taken once the floor is free', async () => {
    const { id, units } = await building('MX-L4');
    const ground = units.find((unit) => unit.floor === 0)!;
    const above = units.filter((unit) => unit.floor === 1);
    const cell = { id: ground.id, floor: 0, startCol: ground.startCol ?? 1, endCol: ground.endCol ?? 1, unitType: 'APARTMENT', levels: 2 };

    await expect(save(id, { building: {}, update: [cell] })).rejects.toMatchObject({ code: 'UNIT_LEVELS_BLOCKED' });
    expect((await db.unit.findUniqueOrThrow({ where: { id: ground.id } })).levels).toBe(1);

    await save(id, { building: {}, remove: above.map((unit) => unit.id), update: [cell] });
    expect((await db.unit.findUniqueOrThrow({ where: { id: ground.id } })).levels).toBe(2);
  });

  it('leaves levels alone on an update that does not send it', async () => {
    const { id, units } = await building('MX-L5');
    const ground = units.find((unit) => unit.floor === 0)!;
    await db.unit.update({ where: { id: ground.id }, data: { levels: 1 } });
    await save(id, { building: {}, update: [{ id: ground.id, floor: 0, startCol: ground.startCol ?? 1, endCol: ground.endCol ?? 1, unitType: 'APARTMENT' }] });
    expect((await db.unit.findUniqueOrThrow({ where: { id: ground.id } })).levels).toBe(1);
  });

  it('creates a building with a house on two levels, and refuses a shop on two', async () => {
    const make = (parcelNumber: string, unitType: string, extra: Record<string, unknown> = {}) =>
      within(() =>
        buildings.create(
          {
            parcelNumber,
            structureType: 'RESIDENTIAL_BUILDING',
            lifecycleStatus: 'IN_USE',
            floorsCount: 1,
            acknowledgedDuplicates: true,
            units: [{ floor: 0, startCol: 1, endCol: 1, unitType, levels: 2, ...extra }],
          } as never,
          actor(),
        ),
      );

    const { building: created } = await make('MX-C1', 'INDEPENDENT_HOUSE');
    const house = await db.unit.findFirstOrThrow({ where: { buildingId: created.id } });
    expect(house.levels).toBe(2);
    expect((await db.building.findUniqueOrThrow({ where: { id: created.id } })).floorsCount).toBe(2);

    await expect(make('MX-C2', 'SHOP')).rejects.toMatchObject({ code: 'UNIT_LEVELS_NOT_DWELLING' });
    expect(await db.building.count({ where: { parcelNumber: 'MX-C2' } })).toBe(0);
  });

  it('refuses a created home whose upper level another inline unit sits on', async () => {
    await expect(
      within(() =>
        buildings.create(
          {
            parcelNumber: 'MX-C3',
            structureType: 'RESIDENTIAL_BUILDING',
            lifecycleStatus: 'IN_USE',
            floorsCount: 2,
            acknowledgedDuplicates: true,
            units: [
              { floor: 0, startCol: 1, endCol: 1, unitType: 'APARTMENT', levels: 2 },
              { floor: 1, startCol: 1, endCol: 1, unitType: 'APARTMENT' },
            ],
          } as never,
          actor(),
        ),
      ),
    ).rejects.toMatchObject({ code: 'UNIT_LEVELS_BLOCKED' });
    expect(await db.building.count({ where: { parcelNumber: 'MX-C3' } })).toBe(0);
  });
});
