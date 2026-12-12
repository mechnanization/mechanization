import { randomUUID } from 'node:crypto';
import {
  DAMAGE_LEVEL,
  isUninhabitableReading,
  logVisitSchema,
  municipalToday,
  type CreateBuildingInput,
} from '@mechanization/shared-schemas';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { uninhabitableUnitIds } from './habitability';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { inTenantScope } from '../../../infrastructure/context/in-tenant-scope.testing';
import { CasesService } from '../cases/cases.service';
import { ConflictError } from '../../common/exceptions';
import { PrismaCaseRepository } from '../../../infrastructure/repositories/case.repository';
import { BuildingsService } from './buildings.service';
import { DamageService } from './damage.service';
import { OccupancyWritesService } from './occupancy-writes.service';
import { UnitsService } from './units.service';
import { UnitVisitsService } from './unit-visits.service';
import { unitsUnderReview } from './unit-status';
import { StaffActor } from '../../common/actor';

/**
 * The census, against a real Postgres.
 *
 * Three of its guarantees do not exist anywhere but the database, so a mocked
 * client cannot say anything about them:
 *
 *  - **Suffix allocation under concurrency.** Two officers standing on the same
 *    parcel with no signal both mint a provisional `A`; on sync the second has
 *    to become `B`. "Read the taken suffixes, pick the next, insert" is a
 *    read-then-write, and without the advisory lock two concurrent syncs
 *    interleave into the same answer. There is no concurrency to interleave in
 *    a unit test.
 *
 *  - **The unit-count trigger.** `unitsTotal`/`unitsSurveyed` are maintained by
 *    `sync_building_unit_counts` in migration 0030 and by nothing in this
 *    codebase, so "the counts are right" is a claim until a real INSERT
 *    updates them.
 *
 *  - **Auto-resolve on occupancy.** The case, the unit and the occupancy are
 *    three tables and the rule spans all of them.
 *
 * Set `TEST_DATABASE_URL` to run it; CI always does.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_census_spec';

const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

/**
 * Jest's 5-second default is a budget for a local socket. This suite talks to
 * whatever `TEST_DATABASE_URL` points at — in practice a hosted Postgres a
 * couple of hundred milliseconds away — and a single test here does a dozen
 * round trips. The tests are not slow; the network is.
 */
jest.setTimeout(60_000);

/**
 * The schema-building hook gets its own, larger budget.
 *
 * `beforeAll` drops the spec's schema and replays the **whole migration chain**
 * — thirty-odd hand-written files — against whatever `TEST_DATABASE_URL` points
 * at, which in practice is a hosted Postgres a few hundred milliseconds away.
 * At 60s that hook fails on a slow link while every test in the suite would
 * have passed, and a suite that reports "failed to run" for a network hiccup is
 * a suite people learn to re-run rather than read.
 *
 * The per-test budget stays at 60s: an individual assertion taking a minute is
 * a real problem, and this must not hide it.
 */
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('BuildingsService', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let buildings: BuildingsService;
  let unitsService: UnitsService;
  let unitVisits: UnitVisitsService;
  let occupancyWrites: OccupancyWritesService;
  let damage: DamageService;
  /** Held at suite scope so the vacancy tests can open a حالة and read it back. */
  let cases: CasesService;
  let officerId: string;

  const actor = () => ({ id: officerId, role: 'FIELD_INSPECTOR' as const });
  /** A role in VACANCY_CONFIRM_ROLES: its «تأكيد الشغور» is relief, an inspector's a report (D-5). */
  const office = () => ({ id: officerId, role: 'ADMINISTRATIVE_OFFICER' as const });
  /** Every audit action the services emitted, in order. */
  const audited: string[] = [];

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);

    const context = {
      get prisma() {
        return db;
      },
      tenantSlug: 'census',
      /*
        Raw queries now write this into their SQL rather than leaning on
        `search_path` — see `tenant-schema-ref.ts`. Supplying it here is what
        makes these suites exercise the qualified form rather than a shape
        that only works because the test client pins one schema per connection.
      */
      schemaName: SCHEMA,
    } as unknown as TenantContextService;

    const events = new EventEmitter2();
    events.onAny((_name, payload) => {
      const action = (payload as { action?: unknown } | undefined)?.action;
      if (typeof action === 'string') audited.push(action);
    });
    cases = new CasesService(
      new PrismaCaseRepository(context),
      { findById: async () => ({ id: officerId, kind: 'CITIZEN' }) } as never,
      events,
    );

    // A real scope for the census writes, which run in `runInTenantTransaction` since audit ARCH-03.
    const scoped = new TenantContextService();
    buildings = inTenantScope(new BuildingsService(scoped, events), scoped, {
      tenantId: 'tenant-census',
      tenantSlug: 'census',
      schemaName: SCHEMA,
      prisma: db,
    });
    unitsService = inTenantScope(new UnitsService(scoped, events, buildings), scoped, {
      tenantId: 'tenant-census',
      tenantSlug: 'census',
      schemaName: SCHEMA,
      prisma: db,
    });
    unitVisits = inTenantScope(new UnitVisitsService(scoped, cases, events, buildings), scoped, {
      tenantId: 'tenant-census',
      tenantSlug: 'census',
      schemaName: SCHEMA,
      prisma: db,
    });
    occupancyWrites = inTenantScope(new OccupancyWritesService(scoped, cases, events, buildings, unitVisits), scoped, {
      tenantId: 'tenant-census',
      tenantSlug: 'census',
      schemaName: SCHEMA,
      prisma: db,
    });
    damage = new DamageService(context, events);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    /*
      The same budget as the hook that built it: this drops the schema CASCADE
      over the same link, and a teardown that times out is reported as "Test
      suite failed to run" even when every test in the file passed — which reads
      as a broken suite rather than a slow one.
    */
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  /**
   * One officer for the whole suite, and no per-test cleanup.
   *
   * Isolation comes from every test using its own parcel numbers and freshly
   * minted UUIDs — the same rule `payment-ledger.integration.spec.ts` states:
   * *"Isolation therefore comes from new rows, not from cleanup."*
   *
   * It used to wipe seven tables before each of twenty-odd tests, which is
   * upwards of a hundred and fifty round trips to a hosted database that exist
   * only to delete rows nothing was going to read. Three assertions genuinely
   * needed a clean table and each is now scoped to the rows its own test made,
   * which is a better assertion anyway: a test that only passes while it is the
   * only test in the file is one refactor away from lying.
   */
  beforeAll(async () => {
    officerId = randomUUID();
    await db.user.create({
      data: {
        id: officerId,
        kind: 'STAFF',
        tenantSlug: 'census',
        email: `officer-${officerId}@census.gov.lb`,
        firstName: 'مفتش',
        lastName: 'ميداني',
        role: 'FIELD_INSPECTOR' as const,
      },
    });
  });

  const citizen = async (firstName: string): Promise<string> => {
    const id = randomUUID();
    await db.user.create({
      data: { id, kind: 'CITIZEN', tenantSlug: 'census', firstName, lastName: 'نصرالله' },
    });
    return id;
  };

  /**
   * `buildings.create`, with the two answers every test here would otherwise
   * have to repeat.
   *
   * `CreateBuildingInput` is the schema's *output* type, so a field carrying a
   * `.default()` is required of a caller that did not go through Zod — which
   * this suite has not, because it drives the service directly. Supplying them
   * here rather than in thirty-seven object literals means the next default
   * added to the schema is one line of change, not thirty-seven.
   *
   * `acknowledgedDuplicates` is the interesting one. Most of these tests put
   * several structures on one parcel *deliberately* — that is what suffix
   * allocation is — so the duplicate guard would refuse them all, and refusing
   * them is not what any of these tests is about. It is exercised on its own,
   * with the flag left off, further down.
   */
  const createBuilding = (
    input: Omit<CreateBuildingInput, 'lifecycleStatus' | 'acknowledgedDuplicates'> &
      Partial<Pick<CreateBuildingInput, 'lifecycleStatus' | 'acknowledgedDuplicates'>>,
    by: StaffActor,
  ) => buildings.create({ lifecycleStatus: 'IN_USE', acknowledgedDuplicates: true, ...input }, by);

  /**
   * Runs a creation that is expected to be refused, and hands back the refusal.
   *
   * `.catch(e => e)` would type the result as a union of the refusal and the
   * building that was not created, and a test that has to narrow that union
   * before asserting anything is a test that would still pass if the guard
   * stopped guarding. This fails loudly when nothing is thrown.
   */
  const refusalFrom = async (run: () => Promise<unknown>): Promise<ConflictError> => {
    try {
      await run();
    } catch (error) {
      if (error instanceof ConflictError) return error;
      throw error;
    }
    throw new Error('expected the duplicate guard to refuse this creation, and it did not');
  };

  // ───────────────────────  Suffix allocation  ───────────────────────

  it('allocates A, then B, then C on one parcel', async () => {
    const a = await createBuilding({ parcelNumber: '1042', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 }, actor());
    const b = await createBuilding({ parcelNumber: '1042', structureType: 'INDEPENDENT_HOUSE', floorsCount: 1 }, actor());
    const c = await createBuilding({ parcelNumber: '1042', structureType: 'WAREHOUSE_HANGAR', floorsCount: 1 }, actor());

    expect([a, b, c].map((r) => r.building.codeSuffix)).toEqual(['A', 'B', 'C']);
    // No zone owns 1042, so the zone half renders X — a statement that the
    // parcel has not been assigned to a sector, not a blank that reads as a bug.
    expect(a.building.code).toBe('X-1042-A');
  });

  it('gives concurrent creates on one parcel distinct suffixes', async () => {
    /*
      The defect the advisory lock exists for, and the reason this file needs a
      real database.

      Six syncs arriving together on one parcel. Without the lock they read the
      same "taken" set, all compute the same next suffix, and five of them die
      on the unique index — as a 500, on records their officers were told had
      been sent.
    */
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        createBuilding(
          { parcelNumber: '2077', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
          actor(),
        ),
      ),
    );

    const suffixes = results.map((r) => r.building.codeSuffix).sort();
    expect(suffixes).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(new Set(results.map((r) => r.building.code)).size).toBe(6);
  });

  // ──────────────  فرز and the parcels a structure straddles  ──────────────

  /*
    Migration 0040's two columns, read back through a real round trip.

    Both are here rather than in the unit suite because what is being checked is
    that the column *holds what was written* — that the nullable boolean comes
    back as `null` and not as `false`, and that a Postgres `TEXT[]` with a
    `'{}'` default comes back as an empty array and not as `null`. Those are
    claims about the database, and a mocked client would echo whatever the
    service handed it.
  */
  it('keeps «not established» distinct from «not partitioned» through storage', async () => {
    const unasked = await createBuilding(
      { parcelNumber: '4001', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const answeredNo = await createBuilding(
      {
        parcelNumber: '4002',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        isPartitioned: false,
      },
      actor(),
    );
    const answeredYes = await createBuilding(
      {
        parcelNumber: '4003',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        isPartitioned: true,
      },
      actor(),
    );

    expect(unasked.building.isPartitioned).toBeNull();
    expect(answeredNo.building.isPartitioned).toBe(false);
    expect(answeredYes.building.isPartitioned).toBe(true);
  });

  it('lets a correction withdraw a فرز that was ticked by mistake', async () => {
    const created = await createBuilding(
      {
        parcelNumber: '4004',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        isPartitioned: true,
      },
      actor(),
    );

    const back = await buildings.update(created.building.id, { isPartitioned: null }, actor());

    // `null` is «غير محدد» and is storable, which is what makes the answer
    // two-way. An update that could only ever set it would leave an officer
    // unable to undo a tap.
    expect(back.isPartitioned).toBeNull();
  });

  it('stores the أقسام a فرز produced, and clears them when the فرز is withdrawn', async () => {
    /*
      The pairing, through a real round trip — because what is being checked is
      that the `TEXT[]` comes back as an array and that an update which unsets
      the flag actually empties the column rather than leaving أقسام under a
      building that no longer records a partition.
    */
    const created = await createBuilding(
      {
        parcelNumber: '4009',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        isPartitioned: true,
        partitionNumbers: ['12', '13'],
      },
      actor(),
    );
    expect(created.building.partitionNumbers).toEqual(['12', '13']);

    // Unsetting the flag alone must take the numbers with it: the PATCH says
    // nothing about them, and they are only meaningful beside a فرز.
    const withdrawn = await buildings.update(
      created.building.id,
      { isPartitioned: null },
      actor(),
    );
    expect(withdrawn.isPartitioned).toBeNull();
    expect(withdrawn.partitionNumbers).toEqual([]);
  });

  it('refuses to store أقسام under a structure with no recorded فرز', async () => {
    const created = await createBuilding(
      {
        parcelNumber: '4010',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        partitionNumbers: ['12'],
      },
      actor(),
    );

    // Dropped rather than refused — a ticked-then-cleared checkbox is a
    // correction, not a bad request. See `partitionNumbersFor`.
    expect(created.building.isPartitioned).toBeNull();
    expect(created.building.partitionNumbers).toEqual([]);
  });

  it('records the other parcels a structure stands on, never its own', async () => {
    const created = await createBuilding(
      {
        parcelNumber: '4005',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        sharedParcelNumbers: ['4006', '4005', '4007'],
      },
      actor(),
    );

    // Its own عقار is filtered out — a building that straddles itself would be
    // counted as straddling. See `sharedParcelsExcluding`.
    expect(created.building.sharedParcelNumbers).toEqual(['4006', '4007']);
  });

  it('reads a structure on one parcel back as an empty list, not a null', async () => {
    const created = await createBuilding(
      { parcelNumber: '4008', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    // The column defaults to `'{}'`, so "stands on one parcel" is an empty
    // array everywhere — there is no third state for a caller to handle.
    expect(created.building.sharedParcelNumbers).toEqual([]);
  });

  describe('a structure standing on more than one parcel', () => {
    /*
      Z-2-10-A is filed under 10 and also stands on 25. Everything that asks
      *where* a structure is has to find it from 25; everything that asks about
      the parcel it is *filed* under — its code suffix, its sector — must not.
      See `standsOnParcels`.
    */
    it('is found from a shared parcel by the ledger filter and by search', async () => {
      const straddling = await createBuilding(
        {
          parcelNumber: '9600',
          structureType: 'RESIDENTIAL_BUILDING',
          floorsCount: 1,
          sharedParcelNumbers: ['9601'],
        },
        actor(),
      );
      const unrelated = await createBuilding(
        { parcelNumber: '9602', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
        actor(),
      );

      const onShared = (await buildings.list({ parcelNumber: '9601', limit: 500 })).buildings;
      expect(onShared.map((row) => row.id)).toEqual([straddling.building.id]);

      const onOwn = (await buildings.list({ parcelNumber: '9600', limit: 500 })).buildings;
      expect(onOwn.map((row) => row.id)).toEqual([straddling.building.id]);

      const searched = (await buildings.list({ search: '9601', limit: 500 })).buildings;
      expect(searched.map((row) => row.id)).toContain(straddling.building.id);
      expect(searched.map((row) => row.id)).not.toContain(unrelated.building.id);
    });

    it('keeps the sector filter on the parcel the building is filed under', async () => {
      await db.zone.create({
        data: { name: 'قطاع المشترك', code: 'SHRD', color: '#0EA5E9', parcelNumbers: ['9611'] },
      });
      const straddling = await createBuilding(
        {
          parcelNumber: '9610',
          structureType: 'RESIDENTIAL_BUILDING',
          floorsCount: 1,
          sharedParcelNumbers: ['9611'],
        },
        actor(),
      );
      const zone = await db.zone.findFirstOrThrow({ where: { code: 'SHRD' } });

      // Its sector — and its code — come from 9610 (D13), so a sector that owns
      // only its shared parcel does not list it: one building, one dispatch list.
      const listed = await buildings.list({ zoneId: zone.id, limit: 500 });
      expect(listed.buildings.map((row) => row.id)).not.toContain(straddling.building.id);
    });

    it('is named when somebody starts a new structure on its shared parcel', async () => {
      await createBuilding(
        {
          parcelNumber: '9620',
          structureType: 'RESIDENTIAL_BUILDING',
          floorsCount: 1,
          name: 'بناية المفرق',
          sharedParcelNumbers: ['9621'],
        },
        actor(),
      );

      const refusal = await buildings
        .create(
          {
            parcelNumber: '9621',
            structureType: 'RESIDENTIAL_BUILDING',
            lifecycleStatus: 'IN_USE',
            floorsCount: 1,
          },
          actor(),
        )
        .then(
          () => null,
          (error: unknown) => error as { details: { candidates: Array<Record<string, unknown>> } },
        );

      expect(refusal).not.toBeNull();
      expect(refusal!.details.candidates).toHaveLength(1);
      expect(refusal!.details.candidates[0]).toMatchObject({
        name: 'بناية المفرق',
        ownParcelNumber: '9620',
        sharesParcel: true,
      });
      expect(await db.building.count({ where: { parcelNumber: '9621' } })).toBe(0);
    });

    it('takes no code letter from a parcel it only shares', async () => {
      const straddling = await createBuilding(
        {
          parcelNumber: '9630',
          structureType: 'RESIDENTIAL_BUILDING',
          floorsCount: 1,
          sharedParcelNumbers: ['9631'],
        },
        actor(),
      );
      // Acknowledged: a genuinely separate structure filed under 9631.
      const filedThere = await createBuilding(
        { parcelNumber: '9631', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
        actor(),
      );

      expect(straddling.building.codeSuffix).toBe('A');
      // The first structure *filed* under 9631 is its A — the neighbour covering
      // it belongs to 9630's sequence (D9).
      expect(filedThere.building.codeSuffix).toBe('A');
    });
  });

  it('does not reuse a suffix across different parcels', async () => {
    const one = await createBuilding({ parcelNumber: '10', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 }, actor());
    const two = await createBuilding({ parcelNumber: '11', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 }, actor());

    // Each parcel numbers its own structures from A. The code is what
    // distinguishes them, not the suffix.
    expect(one.building.codeSuffix).toBe('A');
    expect(two.building.codeSuffix).toBe('A');
    expect(one.building.code).not.toBe(two.building.code);
  });

  it('tells an officer when the code they were quoting changed', async () => {
    await createBuilding({ parcelNumber: '3000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 }, actor());

    // A phone that was offline showed "A"; the parcel already had one.
    const second = await createBuilding(
      { parcelNumber: '3000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1, provisionalSuffix: 'A' },
      actor(),
    );

    expect(second.building.codeSuffix).toBe('B');
    expect(second.reconciled).toBe(true);
  });

  it('answers a re-delivered offline creation with the row it already made', async () => {
    const clientSubmissionId = randomUUID();
    const input = {
      parcelNumber: '4000',
      structureType: 'RESIDENTIAL_BUILDING' as const,
      floorsCount: 1,
      clientSubmissionId,
    };

    const first = await createBuilding(input, actor());
    const retry = await createBuilding(input, actor());

    expect(retry.deduplicated).toBe(true);
    expect(retry.building.id).toBe(first.building.id);
    expect(await db.building.count({ where: { parcelNumber: '4000' } })).toBe(1);
  });

  // ─────────────────────────  The unit matrix  ─────────────────────────

  /*
    عدد الطوابق and the blueprint's range are one statement, not two.

    They were unrelated on both sides: a building declared as one storey
    accepted a range up to floor 40, generated forty floors of flats, and had
    its own `floorsCount` silently rewritten to match — so the field the officer
    had just filled in was overwritten by the field beside it, in the same save.

    Which way the disagreement is resolved depends on whether the officer stated
    both numbers. In the blueprint form they did, so it is refused; on `addUnit`
    they did not, so the count follows the unit.
  */
  it('refuses a blueprint that reaches above the building it is for', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '5010', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 2 },
      actor(),
    );

    await expect(
      unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 5, unitsPerFloor: 1, unitType: 'APARTMENT' },
        actor(),
      ),
    ).rejects.toThrow(/5[\s\S]*2|2[\s\S]*5/);

    // Refused before anything was written, not half-way through it.
    expect(await db.unit.count({ where: { buildingId: building.id } })).toBe(0);
    expect((await db.building.findUnique({ where: { id: building.id } }))?.floorsCount).toBe(2);
  });

  it('accepts a basement without counting it as a storey', async () => {
    // عدد الطوابق counts what stands above ground, so a قبو never moves the
    // ceiling and never has to be made room for.
    const { building } = await createBuilding(
      { parcelNumber: '5020', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    const result = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: -1, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );

    expect(result.created).toBe(2);
    expect(result.units.map((u) => u.unitCode)).toContain('B101');
    expect((await db.building.findUnique({ where: { id: building.id } }))?.floorsCount).toBe(1);
  });

  it('raises the floor count for a unit added on a floor the register did not know about', async () => {
    /*
      The other side of the rule. An officer standing on the fourth floor of a
      building the register calls three-storey is correcting it, and there is no
      second number in front of them to contradict — so the count follows the
      unit rather than refusing it.
    */
    const { building } = await createBuilding(
      { parcelNumber: '5030', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 2 },
      actor(),
    );

    await unitsService.addUnit(building.id, { floor: 4, unitType: 'APARTMENT' }, actor());

    expect((await db.building.findUnique({ where: { id: building.id } }))?.floorsCount).toBe(5);

    // Only ever upward: a ground-floor محل is not evidence the block got shorter.
    await unitsService.addUnit(building.id, { floor: 0, unitType: 'SHOP' }, actor());
    expect((await db.building.findUnique({ where: { id: building.id } }))?.floorsCount).toBe(5);
  });

  it('generates a matrix and lets the trigger count it', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '5000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 3 },
      actor(),
    );

    const result = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 2, unitsPerFloor: 4, unitType: 'APARTMENT' },
      actor(),
    );

    expect(result.created).toBe(12);
    expect(result.units.map((u) => u.unitCode)).toContain('0204');

    const stored = await db.building.findUnique({ where: { id: building.id } });
    // Maintained by `sync_building_unit_counts`, not by this codebase.
    expect(stored?.unitsTotal).toBe(12);
    expect(stored?.unitsSurveyed).toBe(0);
    /*
      Unchanged by the generation, which is the point.

      `generateUnits` used to *raise* `floorsCount` to cover whatever range it
      was handed — so the field the officer filled in was rewritten by the range
      beside it. It now refuses a range that does not fit instead, and the
      number here is the one the building was created with.
    */
    expect(stored?.floorsCount).toBe(3);
  });

  it('tops a matrix up rather than doubling it', async () => {
    // A re-tap on a slow connection must not invent flats.
    const { building } = await createBuilding(
      { parcelNumber: '5100', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 2 },
      actor(),
    );
    const blueprint = {
      kind: 'uniform' as const,
      fromFloor: 0,
      toFloor: 1,
      unitsPerFloor: 3,
      unitType: 'APARTMENT' as const,
    };

    await unitsService.generateUnits(building.id, blueprint, actor());
    const second = await unitsService.generateUnits(building.id, blueprint, actor());

    expect(second.created).toBe(0);
    expect(second.skipped).toBe(6);
    expect(await db.unit.count({ where: { buildingId: building.id } })).toBe(6);
  });

  it('counts a surveyed unit the moment its status changes', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '5200', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );

    await unitsService.updateUnit(units[0]!.id, { surveyStatus: 'COMPLETE' }, actor());
    expect((await db.building.findUnique({ where: { id: building.id } }))?.unitsSurveyed).toBe(1);

    // REFUSED ends a visit without producing any of the data the census
    // collects, so it does not count as surveyed — see SURVEYED_STATUS.
    await unitsService.updateUnit(units[1]!.id, { surveyStatus: 'REFUSED' }, actor());
    expect((await db.building.findUnique({ where: { id: building.id } }))?.unitsSurveyed).toBe(1);
  });

  // ─────────────────  Occupancy, and the case it closes  ─────────────────

  it('closes the open case on a unit when somebody is recorded in it', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '6000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 2 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 1, toFloor: 1, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );
    const target = units[0]!;
    const other = units[1]!;

    const logged = await db.case.create({
      data: {
        notes: 'الشقة مقفلة ولم يرد أحد',
        caseType: 'UNIT_UNREACHABLE',
        unitId: target.id,
        buildingId: building.id,
      },
    });
    const untouched = await db.case.create({
      data: { notes: 'شقة أخرى', caseType: 'UNIT_UNREACHABLE', unitId: other.id },
    });

    const citizenId = await citizen('علي');
    const result = await occupancyWrites.recordOccupancy(
      { unitId: target.id, citizenId, role: 'TENANT' },
      actor(),
    );

    expect(result.casesResolved).toBe(1);
    expect((await db.case.findUnique({ where: { id: logged.id } }))?.status).toBe('RESOLVED');
    // The flat next door is still a visit somebody has to make.
    expect((await db.case.findUnique({ where: { id: untouched.id } }))?.status).toBe('OPEN');
  });

  /*
    An archived file takes no new filing until it is restored (the owner's
    decision): an occupancy writes a card on the file, and every way a person
    lands in a flat — the matrix, a sale's buyer, an owner link — comes through
    `recordOccupancy`.
  */
  it('puts nobody whose file is archived in a flat, and writes nothing', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '6150', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const citizenId = await citizen('مؤرشف');
    await db.user.update({ where: { id: citizenId }, data: { isActive: false } });

    const refusal = await occupancyWrites
      .recordOccupancy({ unitId: units[0]!.id, citizenId, role: 'OWNER' }, actor())
      .then(() => null, (caught: unknown) => caught);

    expect(refusal).toMatchObject({ code: 'CITIZEN_FILE_ARCHIVED', details: { citizenId } });
    expect(await db.unitOccupancy.count({ where: { unitId: units[0]!.id } })).toBe(0);
    expect(await db.propertyEntry.count({ where: { registration: { citizenId } } })).toBe(0);
  });

  it('marks a unit surveyed once it has an occupant, but does not overwrite a finding', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '6100', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );

    await occupancyWrites.recordOccupancy(
      { unitId: units[0]!.id, citizenId: await citizen('حسن'), role: 'OWNER' },
      actor(),
    );
    expect((await db.unit.findUnique({ where: { id: units[0]!.id } }))?.surveyStatus).toBe(
      'COMPLETE',
    );

    // A demolished flat with an occupancy on it is a contradiction for a person
    // to resolve, not for a side effect to paper over.
    await unitsService.updateUnit(units[1]!.id, { surveyStatus: 'DEMOLISHED' }, actor());
    await occupancyWrites.recordOccupancy(
      { unitId: units[1]!.id, citizenId: await citizen('زينب'), role: 'OWNER' },
      actor(),
    );
    expect((await db.unit.findUnique({ where: { id: units[1]!.id } }))?.surveyStatus).toBe(
      'DEMOLISHED',
    );
  });

  /*
    «رفض» and «تعذّر الوصول» are attempts that got no data, and an occupant
    recorded afterwards is that data. The matrix path lifts them for the same
    reason the registration path does, and from the same shared list, so the
    screen the officer used cannot change the answer.
  */
  it.each([
    ['REFUSED', '6110'],
    ['INACCESSIBLE', '6120'],
  ] as const)(
    'marks a unit last logged %s surveyed once an occupant is recorded',
    async (outcome, parcelNumber) => {
      const { building } = await createBuilding(
        { parcelNumber, structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
        actor(),
      );
      const { units } = await unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
        actor(),
      );
      await unitVisits.logVisit({ unitId: units[0]!.id, outcome }, actor());

      await occupancyWrites.recordOccupancy(
        { unitId: units[0]!.id, citizenId: await citizen('ليلى'), role: 'OWNER' },
        actor(),
      );

      expect((await db.unit.findUnique({ where: { id: units[0]!.id } }))?.surveyStatus).toBe(
        'COMPLETE',
      );
      const stored = await db.building.findUniqueOrThrow({ where: { id: building.id } });
      expect(stored.unitsSurveyed).toBe(1);
      expect(stored.unitsTotal).toBe(1);
    },
  );

  it('keeps a previous tenant rather than overwriting them', async () => {
    // D2: a former tenant is information the municipality needs, not history to
    // discard the moment somebody else moves in.
    const { building } = await createBuilding(
      { parcelNumber: '6200', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const unitId = units[0]!.id;

    const first = await occupancyWrites.recordOccupancy(
      { unitId, citizenId: await citizen('سمير'), role: 'TENANT' },
      actor(),
    );
    await occupancyWrites.endOccupancy(first.occupancy.id, { reason: 'MOVED_OUT' }, actor());
    await occupancyWrites.recordOccupancy(
      { unitId, citizenId: await citizen('مريم'), role: 'TENANT' },
      actor(),
    );

    const all = await db.unitOccupancy.findMany({ where: { unitId } });
    expect(all).toHaveLength(2);
    expect(all.filter((o) => o.toDate === null)).toHaveLength(1);
  });

  it('corrects a role rather than recording a second tenancy', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '6300', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const unitId = units[0]!.id;
    const citizenId = await citizen('كريم');

    await occupancyWrites.recordOccupancy({ unitId, citizenId, role: 'TENANT' }, actor());
    await occupancyWrites.recordOccupancy({ unitId, citizenId, role: 'OWNER' }, actor());

    const rows = await db.unitOccupancy.findMany({ where: { unitId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.role).toBe('OWNER');
  });

  /**
   * «تأكيد الشغور», end to end: confirmed, contradicted, lifted, re-linked.
   *
   * Against a real database because the whole point is that four tables agree —
   * the confirmation, the unit's two status columns, the occupancy and the
   * partial unique index that stops two confirmations standing at once. A mock
   * can assert the calls; only Postgres can say the register ends up coherent.
   */
  describe('«تأكيد الشغور» and its undo', () => {
    const flat = async (parcelNumber: string) => {
      const { building } = await createBuilding(
        { parcelNumber, structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
        actor(),
      );
      const { units } = await unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
        actor(),
      );
      return { buildingId: building.id, unitId: units[0]!.id };
    };

    const unitOf = async (buildingId: string, unitId: string) =>
      (await buildings.get(buildingId)).units.find((row) => row.id === unitId);

    it('records the finding, its basis, and what the unit said before', async () => {
      const { buildingId, unitId } = await flat('9610');
      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('رامي'), role: 'OWNER', unitStatus: 'RENTED' },
        actor(),
      );

      await unitVisits.confirmVacancy(
        unitId,
        { basis: 'DECLARATION_FILED', notes: 'تصريح مقدَّم بتاريخ ١ أيلول' },
        actor(),
      );

      const unit = await unitOf(buildingId, unitId);
      expect(unit?.unitStatus).toBe('VACANT');
      expect(unit?.surveyStatus).toBe('VACANT_CONFIRMED');
      const [vacancy] = unit?.vacancies ?? [];
      expect(vacancy).toMatchObject({
        basis: 'DECLARATION_FILED',
        endedAt: null,
        previousUnitStatus: 'RENTED',
        confirmedByName: 'مفتش ميداني',
      });
    });

    /*
      The database is the backstop for two officers on one flat with no signal:
      the partial unique index means only one confirmation can stand, whatever
      the service's own read decided a moment earlier.
    */
    it('refuses a second standing confirmation', async () => {
      const { unitId } = await flat('9615');
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      await expect(
        unitVisits.confirmVacancy(unitId, { basis: 'OWNER_STATEMENT' }, actor()),
      ).rejects.toThrow(ConflictError);

      expect(await db.unitVacancyConfirmation.count({ where: { unitId, endedAt: null } })).toBe(1);
    });

    /*
      A confirmation counts for its calendar year (BF-2A, D8): confirming the flat
      again in a later year renews it — last year's ended as RENEWED, this
      year's standing, the first one's «before» carried so an undo still puts
      back what the flat said before any of them.
    */
    it('renews a confirmation made in an earlier calendar year', async () => {
      const { buildingId, unitId } = await flat('9616');
      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('نبيل'), role: 'OWNER', unitStatus: 'RENTED' },
        actor(),
      );
      const lastYear = new Date(Date.UTC(new Date().getUTCFullYear() - 1, 5, 1, 9));
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION', observedAt: lastYear }, actor());

      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      const rows = await db.unitVacancyConfirmation.findMany({ where: { unitId }, orderBy: { observedAt: 'asc' } });
      expect(rows.map((row) => [row.endReason, row.endedAt === null])).toEqual([
        ['RENEWED', false],
        [null, true],
      ]);
      // Both the old and the new say what the flat was before the first: «مؤجرة», not «شاغرة».
      expect(rows.map((row) => row.previousUnitStatus)).toEqual(['RENTED', 'RENTED']);
      expect((await unitOf(buildingId, unitId))?.unitStatus).toBe('VACANT');
    });

    it('still refuses a second confirmation within the same year', async () => {
      const { unitId } = await flat('9617');
      const thisYear = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1, 9));
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION', observedAt: thisYear }, office());

      await expect(unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, office())).rejects.toMatchObject({
        code: 'UNIT_VACANCY_ALREADY_CONFIRMED',
      });
      // An inspector meets the confirmation too: there is nothing left for them to report.
      await expect(unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor())).rejects.toMatchObject({
        code: 'UNIT_VACANCY_ALREADY_CONFIRMED',
      });
      expect(await db.unitVacancyConfirmation.count({ where: { unitId } })).toBe(1);
    });

    /*
      D-5 (the user's decision of 2026-12-10; FX-24): an inspector's «شاغرة» is a
      report — the flat reads empty and billing holds it — until a confirming
      role confirms it on the same route.
    */
    it('writes an inspector’s vacancy as a report: the flat reads «شاغرة», and billing holds it', async () => {
      const { buildingId, unitId } = await flat('9618');
      audited.length = 0;

      const { vacancy, casesResolved } = await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      expect(vacancy).toMatchObject({ awaitingConfirmation: true, confirmedById: officerId, approvedById: null });
      expect(casesResolved).toBe(0);
      expect(await unitOf(buildingId, unitId)).toMatchObject({ unitStatus: 'VACANT', surveyStatus: 'VACANT_CONFIRMED' });
      expect((await unitsUnderReview(db, [unitId], { judgedOn: municipalToday() })).get(unitId)?.unprovenVacancy).toMatchObject({
        awaitingConfirmation: true,
      });
      expect(audited).toContain('UNIT_VACANCY_REPORTED');
      expect(audited).not.toContain('UNIT_VACANCY_CONFIRMED');
    });

    it('confirms the report when a confirming role calls the flat empty: approver recorded, relief, one audit row', async () => {
      const { unitId } = await flat('9619');
      const reported = new Date(Date.UTC(new Date().getUTCFullYear(), 0, 2, 9));
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION', observedAt: reported }, actor());
      audited.length = 0;

      const { vacancy } = await unitVisits.confirmVacancy(unitId, { basis: 'DECLARATION_FILED' }, office());

      const rows = await db.unitVacancyConfirmation.findMany({ where: { unitId } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ awaitingConfirmation: false, approvedById: officerId, basis: 'DECLARATION_FILED', observedAt: reported, endedAt: null });
      expect(rows[0]!.approvedAt).toBeInstanceOf(Date);
      expect(vacancy).toMatchObject({ awaitingConfirmation: false, approvedByName: 'مفتش ميداني' });
      expect((await unitsUnderReview(db, [unitId], { judgedOn: municipalToday() })).get(unitId)?.unprovenVacancy ?? null).toBeNull();
      expect(audited.filter((action) => action.startsWith('UNIT_VACANCY_'))).toEqual(['UNIT_VACANCY_APPROVED']);
    });

    it('refuses an inspector’s second report on the same flat in the same year, with its own code', async () => {
      const { unitId } = await flat('9621');
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      await expect(unitVisits.confirmVacancy(unitId, { basis: 'OWNER_STATEMENT' }, actor())).rejects.toMatchObject({
        code: 'UNIT_VACANCY_ALREADY_REPORTED',
      });
      expect(await db.unitVacancyConfirmation.count({ where: { unitId } })).toBe(1);
    });

    /*
      Path 2: registering an owner whose answer is «شاغرة». The owner's statement
      follows the actor (the user's answer of 2026-12-10): relief at once from a
      confirming role, a report from an inspector.
    */
    it.each([
      ['FIELD_INSPECTOR', true],
      ['SUPER_ADMIN', false],
      ['ADMINISTRATIVE_OFFICER', false],
      ['COLLECTOR', false],
    ] as const)('records an owner’s «شاغرة» as a report or a confirmation by who saved it: %s', async (role, report) => {
      const { unitId } = await flat(`968${['FIELD_INSPECTOR', 'SUPER_ADMIN', 'ADMINISTRATIVE_OFFICER', 'COLLECTOR'].indexOf(role) + 1}`);

      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('مالك'), role: 'OWNER', unitStatus: 'VACANT' },
        { id: officerId, role },
      );

      const [row] = await db.unitVacancyConfirmation.findMany({ where: { unitId, endedAt: null } });
      expect(row).toMatchObject({ basis: 'OWNER_STATEMENT', awaitingConfirmation: report });
      const held = (await unitsUnderReview(db, [unitId], { judgedOn: municipalToday() })).get(unitId)?.unprovenVacancy ?? null;
      expect(held === null).toBe(!report);
    });

    it('puts the unit back when a report is lifted, as a confirmation is', async () => {
      const { buildingId, unitId } = await flat('9622');
      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('وسيم'), role: 'OWNER', unitStatus: 'RENTED' },
        office(),
      );
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      await unitVisits.endVacancy(unitId, { reason: 'RECORDED_IN_ERROR' }, actor());

      expect(await unitOf(buildingId, unitId)).toMatchObject({ unitStatus: 'RENTED', surveyStatus: 'COMPLETE' });
    });

    it('puts the unit back when the confirmation was recorded in error', async () => {
      const { buildingId, unitId } = await flat('9620');
      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('هدى'), role: 'OWNER', unitStatus: 'RENTED' },
        actor(),
      );
      await unitVisits.confirmVacancy(unitId, { basis: 'NEIGHBOUR_OR_CARETAKER' }, actor());

      await unitVisits.endVacancy(unitId, { reason: 'RECORDED_IN_ERROR' }, actor());

      const unit = await unitOf(buildingId, unitId);
      expect(unit?.unitStatus).toBe('RENTED');
      expect(unit?.surveyStatus).toBe('COMPLETE');
      // Closed, not deleted: the municipality called this flat empty and that
      // is part of its record either way.
      expect(unit?.vacancies?.[0]).toMatchObject({ endReason: 'RECORDED_IN_ERROR' });
      expect(await db.unitVacancyConfirmation.count({ where: { unitId } })).toBe(1);
    });

    /*
      The relink, which is the case the undo exists for: a flat confirmed empty
      in one season and let in the next. Refused without an acknowledgement so
      one officer cannot silently overwrite another's finding, and in one step
      with it — the vacancy ends, the tenancy starts, and the unit is «مؤجرة»
      rather than a tenant sitting under a «شاغرة» flag.
    */
    it('refuses to record an occupant over a standing vacancy, and says what stands', async () => {
      const { unitId } = await flat('9630');
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      await expect(
        occupancyWrites.recordOccupancy(
          { unitId, citizenId: await citizen('سلمى'), role: 'TENANT' },
          actor(),
        ),
      ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_STANDING' }));

      expect(await db.unitOccupancy.count({ where: { unitId } })).toBe(0);
    });

    it('lifts the vacancy and lets the flat when the officer confirms it', async () => {
      const { buildingId, unitId } = await flat('9640');
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('جاد'), role: 'TENANT', endsVacancy: true },
        actor(),
      );

      const unit = await unitOf(buildingId, unitId);
      expect(unit?.unitStatus).toBe('RENTED');
      expect(unit?.surveyStatus).toBe('COMPLETE');
      expect(unit?.occupants.filter((row) => row.toDate === null)).toHaveLength(1);
      expect(unit?.vacancies?.[0]).toMatchObject({ endReason: 'NO_LONGER_VACANT' });
    });

    /*
      An owner is not somebody living there (D2), so recording one asks nothing
      and the vacancy stands — which is the whole reason «تأكيد الشغور» stopped
      being refused over owners in the first place.
    */
    it('records an owner on an empty flat without touching the vacancy', async () => {
      const { buildingId, unitId } = await flat('9650');
      await unitVisits.confirmVacancy(unitId, { basis: 'OWNER_STATEMENT' }, actor());

      await occupancyWrites.recordOccupancy(
        { unitId, citizenId: await citizen('فادي'), role: 'OWNER' },
        actor(),
      );

      const unit = await unitOf(buildingId, unitId);
      expect(unit?.unitStatus).toBe('VACANT');
      expect(unit?.vacancies?.[0]?.endedAt).toBeNull();
    });

    it('refuses to edit the unit’s status out from under a standing confirmation', async () => {
      const { unitId } = await flat('9660');
      await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

      await expect(
        unitsService.updateUnit(unitId, { unitStatus: 'OWNER_OCCUPIED' }, actor()),
      ).rejects.toThrow(expect.objectContaining({ code: 'UNIT_VACANCY_CONFIRMED_EDIT' }));
    });

    it('closes the «شاغرة قيد التحقق» case the confirmation answers, and only that one', async () => {
      const { buildingId, unitId } = await flat('9670');
      const open = await cases.create(
        { notes: 'الجيران يقولون إنها فارغة', caseType: 'VACANT_UNCONFIRMED', buildingId, unitId },
        actor(),
      );
      const other = await cases.create(
        { notes: 'نزاع على الملكية', caseType: 'OWNERSHIP_DISPUTE', buildingId, unitId },
        actor(),
      );

      // An inspector's report answers nothing: the case waits for the office (D-5).
      const reported = await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());
      expect(reported.casesResolved).toBe(0);
      expect((await cases.get(open.id)).status).toBe('OPEN');

      const result = await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, office());

      expect(result.casesResolved).toBe(1);
      expect((await cases.get(open.id)).status).toBe('RESOLVED');
      expect((await cases.get(other.id)).status).toBe('OPEN');
    });
  });

  it('refuses to delete a building somebody has been surveyed in', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '6400', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    await occupancyWrites.recordOccupancy(
      { unitId: units[0]!.id, citizenId: await citizen('ندى'), role: 'OWNER' },
      actor(),
    );

    await expect(buildings.remove(building.id, actor())).rejects.toThrow();
  });

  // ──────────────────────────  Codes and zones  ──────────────────────────

  it('rewrites codes when a parcel joins a zone', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '7000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    expect(building.code).toBe('X-7000-A');

    await db.zone.create({
      data: { name: 'القطاع الشرقي', code: 'SEC-A1', parcelNumbers: ['7000'] },
    });
    const changed = await buildings.recomputeCodesForParcels(['7000']);

    expect(changed).toBe(1);
    expect((await db.building.findUnique({ where: { id: building.id } }))?.code).toBe(
      'SEC-A1-7000-A',
    );
  });

  it('survives a zone rename that would collide mid-update', async () => {
    /*
      `code` is unique, so renaming A→B while another building already holds the
      B code collides on a constraint that has nothing to do with the change
      being made. The two-phase rewrite is what makes this pass.
    */
    await db.zone.create({ data: { name: 'أ', code: 'A', parcelNumbers: ['8000'] } });
    await db.zone.create({ data: { name: 'ب', code: 'B', parcelNumbers: ['8001'] } });

    await createBuilding({ parcelNumber: '8000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 }, actor());
    await createBuilding({ parcelNumber: '8001', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 }, actor());

    // The two sectors swap their parcels — every code on both has to move.
    await db.zone.updateMany({ where: { code: 'A' }, data: { parcelNumbers: ['8001'] } });
    await db.zone.updateMany({ where: { code: 'B' }, data: { parcelNumbers: ['8000'] } });

    const changed = await buildings.recomputeCodesForParcels(['8000', '8001']);
    expect(changed).toBe(2);

    // Scoped to the two parcels this test made, so it does not depend on being
    // the only test that ever created a building.
    const codes = (
      await db.building.findMany({
        where: { parcelNumber: { in: ['8000', '8001'] } },
        orderBy: { parcelNumber: 'asc' },
      })
    ).map((b) => b.code);
    expect(codes).toEqual(['B-8000-A', 'A-8001-A']);
  });

  // ────────────────────────────  Damage  ────────────────────────────

  it('keeps the repair without losing the collapse', async () => {
    // D3: a building damaged in 2024 and repaired in 2026 is two facts, and the
    // first is what a compensation claim rests on.
    const { building } = await createBuilding(
      { parcelNumber: '9000', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    await damage.record(
      {
        buildingId: building.id,
        level: 'UNSAFE_EVACUATE',
        source: 'FIELD_VISIT',
        assessedAt: new Date('2024-10-01'),
      },
      actor(),
    );
    await damage.record(
      {
        buildingId: building.id,
        level: 'SAFE_MINOR_DAMAGE',
        source: 'FIELD_VISIT',
        assessedAt: new Date('2026-03-01'),
      },
      actor(),
    );

    expect(await damage.currentLevel(building.id)).toBe('SAFE_MINOR_DAMAGE');
    expect(await damage.history(building.id)).toHaveLength(2);
  });

  it('colours a building by the reading recorded last when two were observed the same day', async () => {
    const sameDay = new Date('2026-05-04');
    const { building } = await createBuilding(
      { parcelNumber: '9005', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );

    // The building's reading first, then its flat's, both dated the same day.
    await damage.record(
      { buildingId: building.id, level: 'SAFE_MINOR_DAMAGE', source: 'FIELD_VISIT', assessedAt: sameDay },
      actor(),
    );
    await damage.record(
      { unitId: units[0]!.id, level: 'UNSAFE_EVACUATE', source: 'FIELD_VISIT', assessedAt: sameDay },
      actor(),
    );
    expect((await buildings.currentDamageLevels([building.id])).get(building.id)).toBe('UNSAFE_EVACUATE');

    // And the other way round: a later reading on the building itself wins.
    await damage.record(
      { buildingId: building.id, level: 'NOT_AFFECTED', source: 'FIELD_VISIT', assessedAt: sameDay },
      actor(),
    );
    expect((await buildings.currentDamageLevels([building.id])).get(building.id)).toBe('NOT_AFFECTED');
  });

  // ────────────────────────  «وحدات غير ممسوحة»  ────────────────────────

  it('lists the unsurveyed, unlinked units of the buildings an officer added, and every officer’s to an admin', async () => {
    const otherId = randomUUID();
    await db.user.create({
      data: {
        id: otherId,
        kind: 'STAFF',
        tenantSlug: 'census',
        email: `other-${otherId}@census.gov.lb`,
        firstName: 'مفتش',
        lastName: 'آخر',
        role: 'FIELD_INSPECTOR' as const,
      },
    });
    const other = { id: otherId, role: 'FIELD_INSPECTOR' as const };

    const { building: mine } = await createBuilding(
      { parcelNumber: '9100', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      mine.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 3, unitType: 'APARTMENT' },
      actor(),
    );
    // Surveyed; linked to a citizen; still waiting.
    await unitsService.updateUnit(units[0]!.id, { surveyStatus: 'COMPLETE' }, actor());
    await occupancyWrites.recordOccupancy({ unitId: units[1]!.id, citizenId: await citizen('سكن'), role: 'TENANT' }, actor());
    const waiting = units[2]!;

    const { building: theirs } = await createBuilding(
      { parcelNumber: '9101', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      other,
    );
    const { units: theirUnits } = await unitsService.generateUnits(
      theirs.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      other,
    );

    const mineOnly = await buildings.unsurveyedUnits({ search: '910', limit: 100, offset: 0 }, actor());
    expect(mineOnly.items.map((row) => row.unitId)).toEqual([waiting.id]);
    expect(mineOnly.items[0]).toMatchObject({ buildingCode: mine.code, visitCount: 0, addedByName: 'مفتش ميداني' });

    const theirsOnly = await buildings.unsurveyedUnits({ search: '910', limit: 100, offset: 0 }, other);
    expect(theirsOnly.items.map((row) => row.unitId)).toEqual([theirUnits[0]!.id]);

    const admin = await buildings.unsurveyedUnits({ search: '910', limit: 100, offset: 0 }, { id: otherId, role: 'SUPER_ADMIN' as const });
    expect(admin.items.map((row) => row.unitId).sort()).toEqual([waiting.id, theirUnits[0]!.id].sort());
    expect(admin.total).toBe(2);
  });

  it('leaves off a flat a card names, a structural floor and a flat nobody can live in; shows a refused door with its booked revisit', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9300', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 3 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 5, unitType: 'APARTMENT' },
      actor(),
    );
    await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 2, toFloor: 2, unitsPerFloor: 1, unitType: 'PILOTIS' },
      actor(),
    );
    const [claimed, unlivable, vacated, refused, plain] = units.map((unit) => unit.id) as [
      string,
      string,
      string,
      string,
      string,
    ];

    // A card line names the flat: the census claim rule's explicit shape.
    const owner = await citizen('مالك');
    const registration = await db.registration.create({
      data: { citizenId: owner, referenceNumber: `REF-${randomUUID()}` },
    });
    const card = await db.propertyEntry.create({
      data: { registrationId: registration.id, occupancyType: 'OWNER', propertyType: 'BUILDING' },
    });
    await db.buildingUnit.create({ data: { propertyEntryId: card.id, unitId: claimed, unitType: 'APARTMENT' } });

    // Read «غير صالحة للسكن»: waiting for a re-inspection, not a survey.
    await damage.record({ unitId: unlivable, level: 'RESTRICTED_USE', habitable: false, source: 'FIELD_VISIT' }, actor());

    // A tenant recorded and gone: the survey answered when they were recorded.
    const { occupancy } = await occupancyWrites.recordOccupancy(
      { unitId: vacated, citizenId: await citizen('مستأجر'), role: 'TENANT' },
      actor(),
    );
    await occupancyWrites.endOccupancy(occupancy.id, { reason: 'MOVED_OUT' }, actor());

    // A refused door, already booked for a revisit.
    await unitsService.updateUnit(refused, { surveyStatus: 'REFUSED' }, actor());
    const revisit = new Date(Date.UTC(2026, 10, 20));
    await db.case.create({
      data: {
        notes: 'رفض الدخول',
        unitId: refused,
        caseType: 'ACCESS_REFUSED',
        status: 'SCHEDULED',
        scheduledRevisitAt: revisit,
      },
    });

    const page = await buildings.unsurveyedUnits({ search: '9300', limit: 100, offset: 0 }, actor());
    expect(page.items.map((row) => row.unitId).sort()).toEqual([refused, plain].sort());
    expect(page.total).toBe(2);
    expect(page.items.find((row) => row.unitId === refused)).toMatchObject({
      surveyStatus: 'REFUSED',
      openCaseType: 'ACCESS_REFUSED',
      scheduledRevisitAt: revisit,
    });

    // The same flats come back once the reasons go: the card line ends, the flat is read habitable.
    await db.buildingUnit.updateMany({ where: { unitId: claimed }, data: { endedAt: new Date() } });
    await damage.record(
      { unitId: unlivable, level: 'SAFE_MINOR_DAMAGE', habitable: true, source: 'FIELD_VISIT' },
      actor(),
    );
    const after = await buildings.unsurveyedUnits({ search: '9300', limit: 100, offset: 0 }, actor());
    expect(after.items.map((row) => row.unitId).sort()).toEqual([claimed, unlivable, refused, plain].sort());
  });

  it('lets an admin narrow a worklist to work whose officer is gone, and never widens an officer list', async () => {
    const leaverId = randomUUID();
    await db.user.create({
      data: {
        id: leaverId,
        kind: 'STAFF',
        tenantSlug: 'census',
        email: `leaver-${leaverId}@census.gov.lb`,
        firstName: 'مفتش',
        lastName: 'غادر',
        role: 'FIELD_INSPECTOR' as const,
      },
    });
    const leaver = { id: leaverId, role: 'FIELD_INSPECTOR' as const };
    const { building: left } = await createBuilding(
      { parcelNumber: '9310', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      leaver,
    );
    const { units: leftUnits } = await unitsService.generateUnits(
      left.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      leaver,
    );
    const { building: kept } = await createBuilding(
      { parcelNumber: '9311', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    await unitsService.generateUnits(
      kept.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    // Archived — «الأرشيف»: the account stays, its work has nobody to do it.
    await db.user.update({ where: { id: leaverId }, data: { isActive: false } });

    const admin = { id: officerId, role: 'ADMINISTRATIVE_OFFICER' as const };
    const orphaned = await buildings.unsurveyedUnits(
      { search: '931', owner: 'UNASSIGNED', limit: 100, offset: 0 },
      admin,
    );
    expect(orphaned.items.map((row) => row.unitId)).toEqual([leftUnits[0]!.id]);

    const byOfficer = await buildings.unsurveyedUnits(
      { search: '931', owner: leaverId, limit: 100, offset: 0 },
      admin,
    );
    expect(byOfficer.items.map((row) => row.unitId)).toEqual([leftUnits[0]!.id]);

    // An officer asking for someone else's work still gets their own.
    const officerAsking = await buildings.unsurveyedUnits(
      { search: '931', owner: leaverId, limit: 100, offset: 0 },
      actor(),
    );
    expect(officerAsking.items.length).toBeGreaterThan(0);
    expect(officerAsking.items.every((row) => row.buildingId === kept.id)).toBe(true);
  });

  it('lists what waits for a re-inspection — a structure once, a flat on its own reading — overdue first, until the next reading', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9400', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );
    const { building: whole } = await createBuilding(
      { parcelNumber: '9401', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const soon = new Date(Date.UTC(2036, 0, 10));
    const later = new Date(Date.UTC(2036, 1, 10));
    const flat = await damage.record(
      { unitId: units[0]!.id, level: 'RESTRICTED_USE', habitable: false, source: 'FIELD_VISIT', reinspectAt: later },
      actor(),
    );
    const structure = await damage.record(
      { buildingId: whole.id, level: 'TOTAL_COLLAPSE', habitable: false, source: 'FIELD_VISIT', reinspectAt: soon },
      actor(),
    );
    // Overdue: a day already gone, written straight to the table (the API refuses a past day).
    const overdueReading = await damage.record(
      { unitId: units[1]!.id, level: 'RESTRICTED_USE', habitable: false, source: 'FIELD_VISIT' },
      actor(),
    );
    await db.damageAssessment.update({
      where: { id: overdueReading.id },
      data: { reinspectAt: new Date(Date.UTC(2026, 0, 2)) },
    });

    const page = await buildings.reinspections({ search: '940', limit: 100, offset: 0 }, actor());
    expect(page.items.map((row) => [row.target, row.assessmentId])).toEqual([
      ['UNIT', overdueReading.id],
      ['BUILDING', structure.id],
      ['UNIT', flat.id],
    ]);
    expect(page.total).toBe(3);
    expect(page.overdue).toBe(1);
    expect(page.seesAll).toBe(false);
    expect(page.items[1]).toMatchObject({ buildingId: whole.id, unitId: null, reinspectAt: '2036-01-10' });

    // The next reading of a target that answers habitability takes it off, whatever it finds.
    await damage.record(
      { buildingId: whole.id, level: 'TOTAL_COLLAPSE', habitable: false, source: 'FIELD_VISIT' },
      actor(),
    );
    await damage.record(
      { unitId: units[0]!.id, level: 'NOT_AFFECTED', habitable: true, source: 'FIELD_VISIT' },
      actor(),
    );
    const after = await buildings.reinspections({ search: '940', limit: 100, offset: 0 }, actor());
    // The structure's new reading still says nobody can live there, with no day set: listed last.
    expect(after.items.map((row) => row.target)).toEqual(['UNIT', 'BUILDING']);
    expect(after.items[1]).toMatchObject({ buildingId: whole.id, reinspectAt: null });

    // Another officer's list does not show readings they did not record; an admin's does.
    const elsewhere = await buildings.reinspections(
      { search: '940', limit: 100, offset: 0 },
      { id: randomUUID(), role: 'FIELD_INSPECTOR' as const },
    );
    expect(elsewhere.total).toBe(0);
    const admin = await buildings.reinspections(
      { search: '940', limit: 100, offset: 0 },
      { id: officerId, role: 'SUPER_ADMIN' as const },
    );
    expect(admin.total).toBe(2);
    expect(admin.seesAll).toBe(true);
  });

  /*
    «شغور بحاجة إلى تأكيد» (BF-2A, D8): the flats whose vacancy relief nobody
    confirmed this calendar year — a lapsed confirmation first, then the owner's
    word alone, «قيد الإنجاز» with it — and never one confirmed this year or one
    with somebody living in it.
  */
  it('lists the vacancies to confirm this year, lapsed ones first, and drops each once confirmed', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9450', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 5, unitType: 'APARTMENT' },
      actor(),
    );
    const [lapsed, ownerWord, building_, confirmed, rented] = units.map((unit) => unit.id) as [string, string, string, string, string];
    const thisYear = new Date().getUTCFullYear();
    await unitVisits.confirmVacancy(lapsed, { basis: 'FIELD_INSPECTION', observedAt: new Date(Date.UTC(thisYear - 1, 4, 1, 9)) }, office());
    await db.unit.update({ where: { id: ownerWord }, data: { unitStatus: 'VACANT' } });
    await db.unit.update({ where: { id: building_ }, data: { unitStatus: 'UNDER_CONSTRUCTION' } });
    // Confirmed by the office: an inspector's would be a report, and stay on the list (D-5).
    await unitVisits.confirmVacancy(confirmed, { basis: 'FIELD_INSPECTION' }, office());
    await db.unit.update({ where: { id: rented }, data: { unitStatus: 'VACANT' } });
    await occupancyWrites.recordOccupancy({ unitId: rented, citizenId: await citizen('سليم'), role: 'TENANT' }, actor());

    const page = await buildings.vacanciesToConfirm({ search: '9450', limit: 100, offset: 0 }, actor());
    expect(page.items.map((row) => [row.unitId, row.unitStatus, row.lapsedOn !== null])).toEqual([
      [lapsed, 'VACANT', true],
      [ownerWord, 'VACANT', false],
      [building_, 'UNDER_CONSTRUCTION', false],
    ]);
    expect(page.items[0]!.lapsedOn).toBe(`${thisYear - 1}-05-01`);
    expect({ total: page.total, lapsed: page.lapsed, seesAll: page.seesAll }).toEqual({ total: 3, lapsed: 1, seesAll: false });

    // Renewed this year by the office: off the list.
    await unitVisits.confirmVacancy(lapsed, { basis: 'FIELD_INSPECTION' }, office());
    const after = await buildings.vacanciesToConfirm({ search: '9450', limit: 100, offset: 0 }, actor());
    expect(after.items.map((row) => row.unitId)).toEqual([ownerWord, building_]);

    // Another officer sees none of these; an admin sees them all.
    const elsewhere = await buildings.vacanciesToConfirm(
      { search: '9450', limit: 100, offset: 0 },
      { id: randomUUID(), role: 'FIELD_INSPECTOR' as const },
    );
    expect(elsewhere.total).toBe(0);
    const admin = await buildings.vacanciesToConfirm({ search: '9450', limit: 100, offset: 0 }, { id: officerId, role: 'SUPER_ADMIN' as const });
    expect({ total: admin.total, seesAll: admin.seesAll }).toEqual({ total: 2, seesAll: true });
  });

  it('keeps a «غير صالحة للسكن» reading with its re-inspection day, and the repaired reading after it', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9001', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const due = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const uninhabitable = await damage.record(
      { buildingId: building.id, level: 'RESTRICTED_USE', habitable: false, source: 'FIELD_VISIT', reinspectAt: due },
      actor(),
    );
    expect(uninhabitable.reinspectAt?.toISOString()).toBe(due.toISOString());
    expect(uninhabitable.habitable).toBe(false);
    // The structural scale is untouched: the level stays UN-Habitat's.
    expect(await damage.currentLevel(building.id)).toBe('RESTRICTED_USE');

    // The revisit after the repair is a new reading; the old one keeps its day.
    await damage.record(
      { buildingId: building.id, level: 'NOT_AFFECTED', habitable: true, source: 'FIELD_VISIT' },
      actor(),
    );
    const history = await damage.history(building.id);
    expect(history.map((row) => [row.level, row.habitable, row.reinspectAt?.toISOString() ?? null])).toEqual([
      ['NOT_AFFECTED', true, null],
      ['RESTRICTED_USE', false, due.toISOString()],
    ]);
  });

  it('refuses, in the database, the retired level, a habitable collapse and a re-inspection day on a habitable reading', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9002', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const insert = (level: string, habitable: boolean | null, reinspectAt: Date | null) =>
      db.$executeRawUnsafe(
        `INSERT INTO "${SCHEMA}".damage_assessments (id, "buildingId", level, source, habitable, "reinspectAt")
         VALUES (gen_random_uuid(), $1::uuid, $2::"${SCHEMA}"."DamageLevel", 'FIELD_VISIT', $3, $4)`,
        building.id,
        level,
        habitable,
        reinspectAt,
      );
    const later = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await expect(insert('UNINHABITABLE', false, null)).rejects.toThrow(/damage_assessments_level_not_retired/);
    await expect(insert('TOTAL_COLLAPSE', true, null)).rejects.toThrow(/damage_assessments_habitable_matches_level/);
    await expect(insert('SAFE_MINOR_DAMAGE', true, later)).rejects.toThrow(
      /damage_assessments_reinspect_needs_uninhabitable/,
    );
    await expect(insert('SAFE_MINOR_DAMAGE', false, later)).resolves.toBe(1);
  });

  it('holds a flat on its own reading or its building’s, whichever is latest', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9003', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );
    const [a, b] = [units[0]!.id, units[1]!.id];
    const S = tenantSchemaRef(SCHEMA);
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));
    const held = () => uninhabitableUnitIds(db, S, [a, b]);

    // A whole-building evacuation, recorded before the question existed: both flats.
    await damage.record(
      { buildingId: building.id, level: 'UNSAFE_EVACUATE', source: 'FIELD_VISIT', assessedAt: day(1) },
      actor(),
    );
    expect(await held()).toEqual(new Set([a, b]));

    // One flat re-read habitable later speaks for that flat alone.
    await damage.record(
      { unitId: a, level: 'SAFE_MINOR_DAMAGE', habitable: true, source: 'FIELD_VISIT', assessedAt: day(2) },
      actor(),
    );
    expect(await held()).toEqual(new Set([b]));

    // A later whole-building reading speaks for both again.
    await damage.record(
      { buildingId: building.id, level: 'NOT_AFFECTED', habitable: true, source: 'FIELD_VISIT', assessedAt: day(3) },
      actor(),
    );
    expect(await held()).toEqual(new Set());

    // A reading typed up late, about an earlier visit, does not overturn a newer one.
    await damage.record(
      { unitId: b, level: 'RESTRICTED_USE', habitable: false, source: 'FIELD_VISIT', assessedAt: day(2) },
      actor(),
    );
    expect(await held()).toEqual(new Set());
  });

  it('leaves a hold standing through a reading that judged nothing, until one that answers', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9417', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const flat = units[0]!.id;
    const held = () => uninhabitableUnitIds(db, tenantSchemaRef(SCHEMA), [flat]);
    const listed = async () =>
      (await buildings.reinspections({ search: '9417', limit: 100, offset: 0 }, actor())).items.map((row) => row.unitId);

    await damage.record({ unitId: flat, level: 'RESTRICTED_USE', habitable: false, source: 'FIELD_VISIT' }, actor());
    expect((await held()).has(flat)).toBe(true);
    expect(await listed()).toContain(flat);

    // A satellite pass over the whole building, unclassified and unanswered: it decides nothing.
    await damage.record({ buildingId: building.id, level: 'UNCLASSIFIED', source: 'SATELLITE' }, actor());
    expect((await held()).has(flat)).toBe(true);
    expect(await listed()).toContain(flat);

    // A re-inspection that reads the flat habitable ends the hold.
    await damage.record({ unitId: flat, level: 'SAFE_MINOR_DAMAGE', habitable: true, source: 'FIELD_VISIT' }, actor());
    expect((await held()).has(flat)).toBe(false);
    expect(await listed()).not.toContain(flat);
  });

  it('holds by the same rule in SQL as the screens read in TypeScript, for every level and answer', async () => {
    const combos = DAMAGE_LEVEL.flatMap((level) =>
      ([true, false, null] as const)
        // The database refuses a habitable collapse or evacuation; it cannot be stored to test.
        .filter((habitable) => !(habitable === true && (level === 'UNSAFE_EVACUATE' || level === 'TOTAL_COLLAPSE')))
        .map((habitable) => ({ level, habitable })),
    );
    const { building } = await createBuilding(
      { parcelNumber: '9004', structureType: 'RESIDENTIAL_BUILDING', floorsCount: combos.length },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: combos.length - 1, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    expect(units).toHaveLength(combos.length);
    for (const [index, combo] of combos.entries()) {
      await damage.record(
        {
          unitId: units[index]!.id,
          level: combo.level,
          source: 'FIELD_VISIT',
          ...(combo.habitable === null ? {} : { habitable: combo.habitable }),
        },
        actor(),
      );
    }

    const held = await uninhabitableUnitIds(db, tenantSchemaRef(SCHEMA), units.map((unit) => unit.id));
    for (const [index, combo] of combos.entries()) {
      expect([combo, held.has(units[index]!.id)]).toEqual([combo, isUninhabitableReading(combo)]);
    }
  });

  it('reads a unit’s damage as the building’s', async () => {
    // "Top three floors gone, ground floor shop still trading" is one structure
    // and two rows; a history showing only building-level readings would be
    // missing the half that explains it.
    const { building } = await createBuilding(
      { parcelNumber: '9100', structureType: 'MIXED_USE', floorsCount: 4 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 3, toFloor: 3, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );

    await damage.record(
      { unitId: units[0]!.id, level: 'TOTAL_COLLAPSE', source: 'FIELD_VISIT' },
      actor(),
    );

    expect(await damage.currentLevel(building.id)).toBe('TOTAL_COLLAPSE');

    // A building with no coordinates is left off the map rather than plotted at
    // (0,0) — a pin in the Gulf of Guinea is worse than one the map does not
    // yet show, and the ledger lists it either way.
    const pins = await buildings.mapPins();
    expect(pins.find((pin) => pin.id === building.id)).toBeUndefined();
  });

  it('puts the worst survey status on the map pin', async () => {
    const { building } = await createBuilding(
      {
        parcelNumber: '9200',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        latitude: 33.26,
        longitude: 35.26,
      },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 3, unitType: 'APARTMENT' },
      actor(),
    );

    await unitsService.updateUnit(units[0]!.id, { surveyStatus: 'COMPLETE' }, actor());
    await unitsService.updateUnit(units[1]!.id, { surveyStatus: 'COMPLETE' }, actor());
    await damage.record(
      { buildingId: building.id, level: 'RESTRICTED_USE', source: 'SATELLITE' },
      actor(),
    );

    const pin = (await buildings.mapPins()).find((candidate) => candidate.id === building.id);
    // Two of three surveyed, and the pin still reads NOT_SURVEYED — D11.
    expect(pin).toEqual(
      expect.objectContaining({
        surveyRollup: 'NOT_SURVEYED',
        unitsTotal: 3,
        unitsSurveyed: 2,
        worstDamageLevel: 'RESTRICTED_USE',
      }),
    );
  });
  // ────────────────────────  The census ledger  ────────────────────────

  /**
   * `list` is what the Phase 3 ledger reads, and three of its guarantees exist
   * only against a real database:
   *
   *  - the sector filter is an expansion of `Zone.parcelNumbers` into a parcel
   *    list, because a building carries no `zoneId` to filter on (D13);
   *  - the damage filter is the newest row of an append-only log, and it has to
   *    narrow `total` and the page together or the two describe different sets;
   *  - `summary` is aggregated over the whole filtered predicate, not the page.
   *
   * Each test scopes its assertions to parcels it created, so the suite stays
   * independent of whatever else is in the schema.
   */
  it('filters the ledger by sector, expanding it to that sector’s parcels', async () => {
    await db.zone.create({
      data: { name: 'قطاع السجل', code: 'LEDG', color: '#3B82F6', parcelNumbers: ['9400'] },
    });

    const inside = await createBuilding(
      { parcelNumber: '9400', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const outside = await createBuilding(
      { parcelNumber: '9401', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    const zone = await db.zone.findFirstOrThrow({ where: { code: 'LEDG' } });
    const listed = await buildings.list({ zoneId: zone.id, limit: 500 });
    const ids = listed.buildings.map((row) => row.id);

    expect(ids).toContain(inside.building.id);
    expect(ids).not.toContain(outside.building.id);
    // The sector's own name travels with the row: the ledger shows it as a
    // column, and it is resolved here rather than stored (D13).
    expect(listed.buildings.find((row) => row.id === inside.building.id)?.zoneName).toBe(
      'قطاع السجل',
    );
  });

  it('returns nothing for a sector that owns no parcels', async () => {
    await db.zone.create({
      data: { name: 'قطاع فارغ', code: 'EMPT', color: '#EF4444', parcelNumbers: [] },
    });
    const zone = await db.zone.findFirstOrThrow({ where: { code: 'EMPT' } });

    // The true answer, and the one a naive implementation gets backwards: an
    // empty parcel list must match no buildings, never all of them.
    const listed = await buildings.list({ zoneId: zone.id, limit: 500 });
    expect(listed.buildings).toHaveLength(0);
    expect(listed.total).toBe(0);
    expect(listed.summary.buildings).toBe(0);
  });

  it('composes the sector filter with an explicit parcel rather than replacing it', async () => {
    await db.zone.create({
      data: { name: 'قطاع التركيب', code: 'COMP', color: '#10B981', parcelNumbers: ['9410'] },
    });
    await createBuilding(
      { parcelNumber: '9410', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    await createBuilding(
      { parcelNumber: '9411', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const zone = await db.zone.findFirstOrThrow({ where: { code: 'COMP' } });

    const matching = await buildings.list({ zoneId: zone.id, parcelNumber: '9410', limit: 500 });
    expect(matching.total).toBe(1);

    /*
      A parcel outside the chosen sector yields nothing — the two clauses AND
      together. Assigned rather than ANDed, this would have returned parcel
      9411's building while the sector filter beside it said otherwise.
    */
    const contradictory = await buildings.list({
      zoneId: zone.id,
      parcelNumber: '9411',
      limit: 500,
    });
    expect(contradictory.total).toBe(0);
  });

  it('filters on the current damage level, and narrows total with it', async () => {
    const repaired = await createBuilding(
      { parcelNumber: '9420', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const unsafe = await createBuilding(
      { parcelNumber: '9421', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    await damage.record(
      {
        buildingId: repaired.building.id,
        level: 'UNSAFE_EVACUATE',
        source: 'FIELD_VISIT',
        assessedAt: new Date('2024-10-01'),
      },
      actor(),
    );
    await damage.record(
      {
        buildingId: repaired.building.id,
        level: 'SAFE_MINOR_DAMAGE',
        source: 'FIELD_VISIT',
        assessedAt: new Date('2026-03-01'),
      },
      actor(),
    );
    await damage.record(
      { buildingId: unsafe.building.id, level: 'UNSAFE_EVACUATE', source: 'FIELD_VISIT' },
      actor(),
    );

    const listed = await buildings.list({ damageLevel: 'UNSAFE_EVACUATE', limit: 500 });
    const ids = listed.buildings.map((row) => row.id);

    // The building repaired in 2026 keeps its 2024 row and stops matching.
    expect(ids).toContain(unsafe.building.id);
    expect(ids).not.toContain(repaired.building.id);

    /*
      `total` counts the same predicate the rows came from. Filtered after the
      page instead — which is what this did before Phase 3 — it would have
      counted every building in the schema, so a ledger showing four unsafe
      buildings would state a total in the hundreds beneath them.
    */
    expect(listed.total).toBe(listed.buildings.length);
    expect(listed.summary.buildings).toBe(listed.total);
  });

  it('carries each row’s current damage level for the ledger column', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9430', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    await damage.record(
      { buildingId: building.id, level: 'RESTRICTED_USE', source: 'OFFICIAL_REPORT' },
      actor(),
    );

    const listed = await buildings.list({ parcelNumber: '9430', limit: 10 });
    expect(listed.buildings[0]).toEqual(
      expect.objectContaining({ id: building.id, damageLevel: 'RESTRICTED_USE' }),
    );
  });

  it('summarises units and damage over the filtered set, not the page', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9440', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 3 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 2, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );
    await unitsService.updateUnit(units[0]!.id, { surveyStatus: 'COMPLETE' }, actor());
    // «شاغرة مؤكَّدة» counts as surveyed, and is now reached through the
    // confirmation rather than through a status edit — see `confirmVacancy`.
    await unitVisits.confirmVacancy(units[1]!.id, { basis: 'FIELD_INSPECTION' }, actor());
    await damage.record(
      { buildingId: building.id, level: 'TOTAL_COLLAPSE', source: 'SATELLITE' },
      actor(),
    );

    // A page of one over a filtered set of one, so the tiles and the row have
    // to agree — the property that breaks first if `summary` is ever computed
    // from `buildings` rather than from the predicate.
    const listed = await buildings.list({ parcelNumber: '9440', limit: 1 });
    expect(listed.summary).toEqual({
      buildings: 1,
      unitsTotal: 6,
      unitsSurveyed: 2,
      unitsUnsurveyed: 4,
      // Nothing excluded: this building is `IN_USE`, so every unit it has is
      // counted. Asserted rather than omitted — `toEqual` over the whole shape
      // is what makes a silently added figure fail here instead of appearing
      // unexplained on a tile.
      unitsOutOfScope: 0,
      damaged: 1,
      // No entrance pinned on this fixture, so the one building in the
      // filtered set is also the one counted here.
      withoutEntrance: 1,
    });
  });

  it('does not count an undamaged assessment as damage', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9450', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    await damage.record(
      { buildingId: building.id, level: 'SAFE_MINOR_DAMAGE', source: 'FIELD_VISIT' },
      actor(),
    );

    // Confirming that a building is fine must not make the damaged figure rise.
    const listed = await buildings.list({ parcelNumber: '9450', limit: 10 });
    expect(listed.summary.damaged).toBe(0);
    expect(listed.buildings[0]?.damageLevel).toBe('SAFE_MINOR_DAMAGE');
  });

  it('counts a unit-level assessment against its building', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9460', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );
    await damage.record(
      { unitId: units[0]!.id, level: 'UNSAFE_EVACUATE', source: 'FIELD_VISIT' },
      actor(),
    );

    // "Top three floors gone, ground floor shop still trading" is an
    // observation about the structure, so the ledger has to see it.
    const listed = await buildings.list({ parcelNumber: '9460', limit: 10 });
    expect(listed.buildings[0]?.damageLevel).toBe('UNSAFE_EVACUATE');
    expect(listed.summary.damaged).toBe(1);
  });
  // ────────────────────────────  Unit visits  ────────────────────────────

  /**
   * P4-T1's acceptance is «٣ محاولات» visible on the unit, and the count is the
   * only part of it that cannot be inferred from the unit's own row: three
   * fruitless visits and one both leave `surveyStatus = VISITED_NO_ANSWER`.
   * These check the count, the status the visit sets, and the two rules that
   * keep the pair honest.
   */
  it('counts three attempts on one unit and leaves the status at the last outcome', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9500', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const unitId = units[0]!.id;

    for (const day of ['2026-08-01', '2026-08-08', '2026-08-15']) {
      await unitVisits.logVisit(
        { unitId, outcome: 'VISITED_NO_ANSWER', visitedAt: new Date(day) },
        actor(),
      );
    }

    const detail = await buildings.get(building.id);
    const unit = detail.units.find((candidate) => candidate.id === unitId);

    expect(unit?.visitCount).toBe(3);
    expect(unit?.surveyStatus).toBe('VISITED_NO_ANSWER');
    // Newest first — the matrix panel reads top-down and the last attempt is
    // the one that decides what happens next.
    expect(unit?.visits.map((visit) => visit.visitedAt.toISOString().slice(0, 10))).toEqual([
      '2026-08-15',
      '2026-08-08',
      '2026-08-01',
    ]);
  });

  it('leaves a confirmed vacancy standing, and logs the visit anyway', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9515', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const unitId = units[0]!.id;

    await unitVisits.confirmVacancy(unitId, { basis: 'FIELD_INSPECTION' }, actor());

    /*
      A visit that finds a locked door on a flat already confirmed empty is not
      news, and must not walk the unit out of the finding — that would leave the
      confirmation standing with the unit no longer reading as vacant, which is
      the register saying two things at once. The attempt is still counted.
    */
    const result = await unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER' }, actor());
    expect(result.visitCount).toBe(1);
    expect(result.vacancyStands).toBe(true);

    const unit = (await buildings.get(building.id)).units[0];
    expect(unit?.surveyStatus).toBe('VACANT_CONFIRMED');
    expect(unit?.unitStatus).toBe('VACANT');

    // Lifting it is what lets an ordinary visit move the unit again.
    await unitVisits.endVacancy(unitId, { reason: 'RECORDED_IN_ERROR' }, actor());
    await unitVisits.logVisit({ unitId, outcome: 'COMPLETE' }, actor());
    expect((await buildings.get(building.id)).units[0]?.surveyStatus).toBe('COMPLETE');
  });

  it('moves the unit to the outcome of the visit, including out of a finding', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9510', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );
    const unitId = units[0]!.id;

    await unitVisits.logVisit({ unitId, outcome: 'REFUSED' }, actor());
    expect((await buildings.get(building.id)).units[0]?.surveyStatus).toBe('REFUSED');

    /*
      A later visit that finds somebody home overrides it, and that is the
      difference from `recordOccupancy`'s narrow lift: this is an officer
      stating a finding directly rather than a side effect of some other action,
      and a finding replaces the previous one.

      The one finding a visit cannot state this way is «شاغرة مؤكَّدة» — that
      one carries an exemption and goes through `confirmVacancy`, which asks
      what it rests on. The test above covers it.
    */
    const result = await unitVisits.logVisit({ unitId, outcome: 'COMPLETE' }, actor());
    expect(result.visitCount).toBe(2);
    expect((await buildings.get(building.id)).units[0]?.surveyStatus).toBe('COMPLETE');
  });

  it('records who made the visit and keeps it after they are gone', async () => {
    const { building } = await createBuilding(
      { parcelNumber: '9520', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );
    const { units } = await unitsService.generateUnits(
      building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
      actor(),
    );

    const leaverId = randomUUID();
    await db.user.create({
      data: {
        id: leaverId,
        kind: 'STAFF',
        tenantSlug: 'census',
        email: `leaver-${leaverId}@census.gov.lb`,
        firstName: 'موظف',
        lastName: 'سابق',
        role: 'FIELD_INSPECTOR' as const,
      },
    });

    await unitVisits.logVisit(
      { unitId: units[0]!.id, outcome: 'REFUSED', notes: 'رفض صاحب العلاقة' },
      { id: leaverId, role: 'FIELD_INSPECTOR' as const },
    );

    const visitsOf = (unitId: string) =>
      db.unitVisit.findMany({
        where: { unitId },
        include: { officer: { select: { firstName: true, lastName: true } } },
      });
    const before = await visitsOf(units[0]!.id);
    expect(before[0]).toEqual(
      expect.objectContaining({
        notes: 'رفض صاحب العلاقة',
        officer: { firstName: 'موظف', lastName: 'سابق' },
      }),
    );

    /*
      The officer leaves. The visit stays — `officerId` is `SetNull`, not
      cascade, because a visit is a thing that happened and the municipality's
      evidence that a door was tried is exactly what a resident disputing a
      notice asks to see.
    */
    await db.user.delete({ where: { id: leaverId } });

    const after = await visitsOf(units[0]!.id);
    expect(after).toHaveLength(1);
    expect(after[0]?.officerId).toBeNull();
    expect(after[0]?.outcome).toBe('REFUSED');
  });

  it('refuses a visit outcome of NOT_SURVEYED', () => {
    // Enforced by the schema rather than the service: `NOT_SURVEYED` means
    // nobody went, so a *visit* carrying it is a contradiction, and the
    // controller must never reach `logVisit` with one.
    expect(logVisitSchema.safeParse({ unitId: randomUUID(), outcome: 'NOT_SURVEYED' }).success).toBe(
      false,
    );
    expect(logVisitSchema.safeParse({ unitId: randomUUID(), outcome: 'COMPLETE' }).success).toBe(
      true,
    );
  });

  it('refuses a visit dated in the future', () => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    expect(
      logVisitSchema.safeParse({
        unitId: randomUUID(),
        outcome: 'COMPLETE',
        visitedAt: tomorrow,
      }).success,
    ).toBe(false);
  });

  // ──────────────────────  The duplicate guard (P5-T3)  ──────────────────────

  it('refuses a second structure on a parcel until the officer says it is a different one', async () => {
    await createBuilding(
      {
        parcelNumber: 'DUP-1',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        name: 'بناية النور',
        latitude: 33.26,
        longitude: 35.26,
      },
      actor(),
    );

    /*
      The failure this exists for is invisible without it: two officers walking
      one block from the street and from the alley each create a building, the
      advisory lock hands them A and B, and the census now holds one structure
      twice with nothing anywhere reading as wrong.
    */
    await expect(
      buildings.create(
        {
          parcelNumber: 'DUP-1',
          structureType: 'RESIDENTIAL_BUILDING',
          lifecycleStatus: 'IN_USE',
          floorsCount: 1,
          latitude: 33.26002,
          longitude: 35.26,
        },
        actor(),
      ),
    ).rejects.toThrow(/DUP-1/);

    expect(await db.building.count({ where: { parcelNumber: 'DUP-1' } })).toBe(1);
  });

  it('carries the structures already on the parcel back with the refusal', async () => {
    await createBuilding(
      {
        parcelNumber: 'DUP-2',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        name: 'بناية الزهراء',
        latitude: 33.26,
        longitude: 35.26,
      },
      actor(),
    );

    const refusal = await refusalFrom(() =>
      buildings.create(
        {
          parcelNumber: 'DUP-2',
          structureType: 'RESIDENTIAL_BUILDING',
          lifecycleStatus: 'IN_USE',
          floorsCount: 1,
          // Roughly 4 m away: inside the 5 m that asks «is this the same one?».
          latitude: 33.26004,
          longitude: 35.26,
        },
        actor(),
      ),
    );

    const details = refusal.details as {
      parcelNumber: string;
      candidates: Array<{ name: string | null; distanceMetres: number | null }>;
    };

    expect(details.parcelNumber).toBe('DUP-2');
    expect(details.candidates).toHaveLength(1);
    expect(details.candidates[0]?.name).toBe('بناية الزهراء');
    /*
      The distance is the whole point of sending the candidates rather than a
      count. "There is another building here" is a shrug; "there is another
      building four metres away called بناية الزهراء" is a decision.
    */
    expect(details.candidates[0]?.distanceMetres).toBe(4);
  });

  it('records a structure farther than the limit without asking', async () => {
    await createBuilding(
      { parcelNumber: 'DUP-FAR', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1, latitude: 33.26, longitude: 35.26 },
      actor(),
    );

    // Roughly 7 m away. Past the harness, which would acknowledge for the caller.
    const second = await buildings.create(
      {
        parcelNumber: 'DUP-FAR',
        structureType: 'RESIDENTIAL_BUILDING',
        lifecycleStatus: 'IN_USE',
        floorsCount: 1,
        latitude: 33.26006,
        longitude: 35.26,
      },
      actor(),
    );

    expect(second.building.codeSuffix).toBe('B');
  });

  it('reports no distance when either building has no pin', async () => {
    await createBuilding(
      { parcelNumber: 'DUP-3', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    const refusal = await refusalFrom(() =>
      buildings.create(
        {
          parcelNumber: 'DUP-3',
          structureType: 'RESIDENTIAL_BUILDING',
          lifecycleStatus: 'IN_USE',
          floorsCount: 1,
          latitude: 33.26,
          longitude: 35.26,
        },
        actor(),
      ),
    );

    const candidates = (refusal.details as { candidates: Array<{ distanceMetres: number | null }> })
      .candidates;

    /*
      Null, never 0. "We cannot tell how far apart these are" and "they are in
      the same place" are opposite findings, and the second is the one that
      would talk an officer out of recording a building that really exists.
    */
    expect(candidates[0]?.distanceMetres).toBeNull();
  });

  it('allows the second structure once it is acknowledged', async () => {
    await createBuilding(
      { parcelNumber: 'DUP-4', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
      actor(),
    );

    const second = await buildings.create(
      {
        parcelNumber: 'DUP-4',
        structureType: 'WAREHOUSE_HANGAR',
        lifecycleStatus: 'IN_USE',
        floorsCount: 1,
        acknowledgedDuplicates: true,
      },
      actor(),
    );

    // A confirmation, not a validation rule: the answer is always allowed to be
    // yes. What is not allowed is never being asked.
    expect(second.building.codeSuffix).toBe('B');
  });

  it('does not ask about the first structure on a parcel', async () => {
    const first = await buildings.create(
      {
        parcelNumber: 'DUP-5',
        structureType: 'RESIDENTIAL_BUILDING',
        lifecycleStatus: 'IN_USE',
        floorsCount: 1,
      },
      actor(),
    );

    expect(first.building.codeSuffix).toBe('A');
  });

  it('still recognises a re-delivered offline creation without acknowledgement', async () => {
    const clientSubmissionId = randomUUID();
    const input = {
      parcelNumber: 'DUP-6',
      structureType: 'RESIDENTIAL_BUILDING' as const,
      lifecycleStatus: 'IN_USE' as const,
      floorsCount: 1,
      clientSubmissionId,
    };

    const first = await buildings.create(input, actor());

    /*
      The order of the two guards matters and this is what pins it.

      Deduplication is checked *before* the duplicate prompt. Were it the other
      way round, a phone re-sending a creation it had already delivered would be
      told the parcel is occupied — by the very building it made — and an
      officer would either acknowledge it into a second structure or give up on
      a record that was already safely stored.
    */
    const retry = await buildings.create(input, actor());

    expect(retry.deduplicated).toBe(true);
    expect(retry.building.id).toBe(first.building.id);
    expect(await db.building.count({ where: { parcelNumber: 'DUP-6' } })).toBe(1);
  });

  // ─────────────────────  The lifecycle denominator (P5-T2)  ─────────────────

  it('keeps a structure that cannot hold households out of the survey figures', async () => {
    const standing = await createBuilding(
      // Two storeys, because the blueprint below fills floors 0 and 1 and
      // `generateUnits` now refuses a plan that reaches above عدد الطوابق.
      { parcelNumber: 'LIFE-1', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 2 },
      actor(),
    );
    const shell = await createBuilding(
      {
        parcelNumber: 'LIFE-2',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 2,
        lifecycleStatus: 'UNDER_CONSTRUCTION',
      },
      actor(),
    );

    await unitsService.generateUnits(
      standing.building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 1, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );
    await unitsService.generateUnits(
      shell.building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 1, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );

    const listed = await buildings.list({ parcelNumbers: ['LIFE-1', 'LIFE-2'], limit: 500 });

    // Both buildings are listed — the ledger shows what is there.
    expect(listed.summary.buildings).toBe(2);
    /*
      But only the standing one's flats are work. Counting the shell's four
      would hold «غير ممسوحة» permanently above zero and keep proposing visits
      to a building with no doors hung yet.
    */
    expect(listed.summary.unitsTotal).toBe(4);
    expect(listed.summary.unitsUnsurveyed).toBe(4);
    // Reported rather than silently dropped, so a percentage that looks too
    // good can be explained on the screen showing it.
    expect(listed.summary.unitsOutOfScope).toBe(4);
  });

  it('withholds the survey colour from a structure nobody can be inside', async () => {
    const shell = await createBuilding(
      {
        parcelNumber: 'LIFE-3',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        lifecycleStatus: 'UNDER_CONSTRUCTION',
        latitude: 33.27,
        longitude: 35.27,
      },
      actor(),
    );
    await unitsService.generateUnits(
      shell.building.id,
      { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 2, unitType: 'APARTMENT' },
      actor(),
    );

    const pins = await buildings.mapPins();
    const pin = pins.find((row) => row.id === shell.building.id);

    /*
      Its units really are `NOT_SURVEYED`, and `rollupOf` would say so — in the
      one colour on this map that means "send somebody". Null instead, so the
      map draws it in the lifecycle's muted channel.
    */
    expect(pin?.surveyRollup).toBeNull();
    expect(pin?.lifecycleStatus).toBe('UNDER_CONSTRUCTION');
  });

  it('filters the ledger by lifecycle', async () => {
    await createBuilding(
      {
        parcelNumber: 'LIFE-4',
        structureType: 'RESIDENTIAL_BUILDING',
        floorsCount: 1,
        lifecycleStatus: 'NOT_REALISED',
      },
      actor(),
    );

    const listed = await buildings.list({ lifecycleStatus: 'NOT_REALISED', limit: 500 });
    expect(listed.buildings.map((row) => row.parcelNumber)).toContain('LIFE-4');
    expect(listed.buildings.every((row) => row.lifecycleStatus === 'NOT_REALISED')).toBe(true);
  });

  // ───────────────────────  Data-quality guards (2026-09-17)  ───────────────────────

  describe('what the field errors of 2026-09-12 → 16 taught', () => {
    it('lists the structures already on a parcel nearest first', async () => {
      // Both within the limit; the third pin is past it and is not listed.
      await createBuilding(
        { parcelNumber: 'DQ-NEAR', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1, name: 'بعيد', latitude: 33.20004, longitude: 35.26 },
        actor(),
      );
      await createBuilding(
        { parcelNumber: 'DQ-NEAR', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1, name: 'خارج الحد', latitude: 33.2003, longitude: 35.26 },
        actor(),
      );
      await createBuilding(
        { parcelNumber: 'DQ-NEAR', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1, name: 'قريب', latitude: 33.20001, longitude: 35.26 },
        actor(),
      );

      const refusal = await refusalFrom(() =>
        buildings.create(
          {
            parcelNumber: 'DQ-NEAR',
            structureType: 'RESIDENTIAL_BUILDING',
            lifecycleStatus: 'IN_USE',
            floorsCount: 1,
            latitude: 33.2,
            longitude: 35.26,
          },
          actor(),
        ),
      );
      const candidates = (refusal.details as { candidates: Array<{ name: string; distanceMetres: number }> })
        .candidates;
      expect(candidates.map((row) => row.name)).toEqual(['قريب', 'بعيد']);
      expect(candidates.map((row) => row.distanceMetres)).toEqual([1, 4]);
    });

    it('asks before logging the same finding twice at one door, and lets a new finding through', async () => {
      const { building } = await createBuilding(
        { parcelNumber: 'DQ-VISIT', structureType: 'COMMERCIAL_CENTER', floorsCount: 1 },
        actor(),
      );
      const { units } = await unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'SHOP' },
        actor(),
      );
      const unitId = units[0]!.id;

      await unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', notes: 'المحل مغلق' }, actor());

      const refusal = await refusalFrom(() =>
        unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', notes: 'مغلق في وقت الزيارة' }, actor()),
      );
      expect(refusal.details).toMatchObject({ repeatVisit: { unitId, outcome: 'VISITED_NO_ANSWER' } });

      // An evening retry the officer confirms, and a different finding, both land.
      await unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', acknowledgedRepeat: true }, actor());
      const done = await unitVisits.logVisit({ unitId, outcome: 'COMPLETE' }, actor());
      expect(done.visitCount).toBe(3);

      // Somebody else's knock the same day is dispatch information, not a duplicate.
      const colleague = { id: randomUUID(), role: 'FIELD_INSPECTOR' as const };
      await db.user.create({
        data: {
          id: colleague.id,
          kind: 'STAFF',
          tenantSlug: 'census',
          email: `colleague-${colleague.id}@census.gov.lb`,
          firstName: 'زميل',
          lastName: 'ميداني',
          role: 'FIELD_INSPECTOR' as const,
        },
      });
      await expect(unitVisits.logVisit({ unitId, outcome: 'COMPLETE' }, colleague)).resolves.toBeDefined();
    });

    it('opens one follow-up case per door, and any number of notes', async () => {
      const { buildingId, unitId } = await (async () => {
        const { building } = await createBuilding(
          { parcelNumber: 'DQ-CASE', structureType: 'COMMERCIAL_CENTER', floorsCount: 1 },
          actor(),
        );
        const { units } = await unitsService.generateUnits(
          building.id,
          { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'SHOP' },
          actor(),
        );
        return { buildingId: building.id, unitId: units[0]!.id };
      })();

      await cases.create({ notes: 'مغلق', caseType: 'UNIT_UNREACHABLE', buildingId, unitId }, actor());
      await expect(
        cases.create({ notes: 'مغلق مرة ثانية', caseType: 'UNIT_UNREACHABLE', buildingId, unitId }, actor()),
      ).rejects.toBeInstanceOf(ConflictError);

      await cases.create({ notes: 'ملاحظة أولى', caseType: 'GENERAL_NOTE', buildingId, unitId }, actor());
      await expect(
        cases.create({ notes: 'ملاحظة ثانية', caseType: 'GENERAL_NOTE', buildingId, unitId }, actor()),
      ).resolves.toBeDefined();
    });

    it('refuses a building save made from a screen loaded before a colleague saved it', async () => {
      const { building } = await createBuilding(
        { parcelNumber: 'DQ-STALE', structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
        actor(),
      );
      const loadedAt = new Date(building.updatedAt).toISOString();

      const saved = await buildings.update(
        building.id,
        { lifecycleStatus: 'DERELICT', expectedUpdatedAt: loadedAt },
        actor(),
      );

      const stale = await refusalFrom(() =>
        buildings.update(building.id, { lifecycleStatus: 'IN_USE', expectedUpdatedAt: loadedAt }, actor()),
      );
      expect(stale.details).toMatchObject({ staleEdit: { updatedAt: new Date(saved.updatedAt).toISOString() } });

      await expect(
        buildings.update(
          building.id,
          { lifecycleStatus: 'IN_USE', expectedUpdatedAt: new Date(saved.updatedAt).toISOString() },
          actor(),
        ),
      ).resolves.toMatchObject({ lifecycleStatus: 'IN_USE' });
    });
  });
  // ─────────────────  Retry keys (0117, audit SUBMIT-08)  ─────────────────

  describe('a retry key on a visit, a damage reading and a case', () => {
    /** One flat on its own parcel, for one test. */
    const oneFlat = async (parcelNumber: string) => {
      const { building } = await createBuilding(
        { parcelNumber, structureType: 'RESIDENTIAL_BUILDING', floorsCount: 1 },
        actor(),
      );
      const { units } = await unitsService.generateUnits(
        building.id,
        { kind: 'uniform', fromFloor: 0, toFloor: 0, unitsPerFloor: 1, unitType: 'APARTMENT' },
        actor(),
      );
      return { buildingId: building.id, unitId: units[0]!.id };
    };

    const refusal = async (run: () => Promise<unknown>): Promise<ConflictError> => {
      try {
        await run();
      } catch (error) {
        if (error instanceof ConflictError) return error;
        throw error;
      }
      throw new Error('expected a refusal, and nothing was thrown');
    };

    it('answers a retried visit with the first one, before the repeat question is asked', async () => {
      const { unitId } = await oneFlat('9710');
      const key = randomUUID();
      const first = await unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', clientRequestId: key }, actor());
      // No acknowledgedRepeat: without the key this press is VISIT_REPEATED.
      const again = await unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', clientRequestId: key }, actor());

      expect(first.replayed).toBe(false);
      expect(again).toMatchObject({ replayed: true, visitCount: 1, visit: { id: first.visit.id } });
      await expect(db.unitVisit.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('refuses a visit key sent with another outcome', async () => {
      const { unitId } = await oneFlat('9711');
      const key = randomUUID();
      await unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', clientRequestId: key }, actor());
      const refused = await refusal(() =>
        unitVisits.logVisit({ unitId, outcome: 'INACCESSIBLE', acknowledgedRepeat: true, clientRequestId: key }, actor()),
      );
      expect(refused.code).toBe('VISIT_REQUEST_KEY_REUSED');
      await expect(db.unitVisit.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('logs one visit when two presses with one key arrive together', async () => {
      const { unitId } = await oneFlat('9712');
      const key = randomUUID();
      const results = await Promise.all(
        [0, 1].map(() =>
          unitVisits.logVisit({ unitId, outcome: 'VISITED_NO_ANSWER', acknowledgedRepeat: true, clientRequestId: key }, actor()),
        ),
      );
      expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
      expect(new Set(results.map((r) => r.visit.id)).size).toBe(1);
      await expect(db.unitVisit.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('answers a retried damage reading with the first one and appends nothing', async () => {
      const { unitId } = await oneFlat('9713');
      const key = randomUUID();
      const reading = {
        unitId,
        level: 'SAFE_MINOR_DAMAGE' as const,
        source: 'FIELD_VISIT' as const,
        observations: 'شقوق في الجدار',
        clientRequestId: key,
      };
      const first = await damage.record(reading, actor());
      const again = await damage.record(reading, actor());

      expect(first.replayed).toBe(false);
      expect(again).toMatchObject({ replayed: true, id: first.id });
      await expect(db.damageAssessment.count({ where: { unitId } })).resolves.toBe(1);

      const refused = await refusal(() => damage.record({ ...reading, level: 'NOT_AFFECTED' }, actor()));
      expect(refused.code).toBe('DAMAGE_REQUEST_KEY_REUSED');
      await expect(db.damageAssessment.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('records one damage reading when two presses with one key arrive together', async () => {
      const { buildingId } = await oneFlat('9714');
      const key = randomUUID();
      const reading = { buildingId, level: 'UNSAFE_EVACUATE' as const, source: 'FIELD_VISIT' as const, habitable: false, clientRequestId: key };
      const results = await Promise.all([damage.record(reading, actor()), damage.record(reading, actor())]);
      expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
      await expect(db.damageAssessment.count({ where: { buildingId } })).resolves.toBe(1);
    });

    it('answers a retried one-per-door case with the first, not as a second open one', async () => {
      const { unitId } = await oneFlat('9715');
      const key = randomUUID();
      const opened = { notes: 'الباب مقفل', caseType: 'UNIT_UNREACHABLE' as const, unitId, clientRequestId: key };
      const first = await cases.create(opened, actor());
      // Without the key this press is CASE_ALREADY_OPEN_ON_UNIT.
      const again = await cases.create(opened, actor());

      expect(first.replayed).toBe(false);
      expect(again).toMatchObject({ replayed: true, id: first.id });
      await expect(db.case.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('refuses a case key sent with other notes, or by another officer', async () => {
      const { unitId } = await oneFlat('9716');
      const key = randomUUID();
      await cases.create({ notes: 'لا يوجد أحد', unitId, clientRequestId: key }, actor());

      const otherNotes = await refusal(() => cases.create({ notes: 'رفض الدخول', unitId, clientRequestId: key }, actor()));
      expect(otherNotes.code).toBe('CASE_REQUEST_KEY_REUSED');
      const otherOfficer = await refusal(() =>
        cases.create({ notes: 'لا يوجد أحد', unitId, clientRequestId: key }, { id: randomUUID(), role: 'FIELD_INSPECTOR' }),
      );
      expect(otherOfficer.code).toBe('CASE_REQUEST_KEY_REUSED');
      await expect(db.case.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('opens one case when two presses with one key arrive together', async () => {
      const { unitId } = await oneFlat('9717');
      const key = randomUUID();
      const opened = { notes: 'مغلق', unitId, clientRequestId: key };
      const results = await Promise.all([cases.create(opened, actor()), cases.create(opened, actor())]);
      expect(results.map((r) => r.replayed).sort()).toEqual([false, true]);
      await expect(db.case.count({ where: { unitId } })).resolves.toBe(1);
    });

    it('still writes a row each time when no key is sent', async () => {
      const { unitId } = await oneFlat('9718');
      await damage.record({ unitId, level: 'SAFE_MINOR_DAMAGE', source: 'FIELD_VISIT' }, actor());
      await damage.record({ unitId, level: 'SAFE_MINOR_DAMAGE', source: 'FIELD_VISIT' }, actor());
      await expect(db.damageAssessment.count({ where: { unitId } })).resolves.toBe(2);
    });
  });
});
