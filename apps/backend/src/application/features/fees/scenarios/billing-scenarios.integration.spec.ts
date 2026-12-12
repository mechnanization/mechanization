import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { isOverdueOn, municipalToday, type CreateFeeNotice, type FeeMatrixBracket } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import type { RedisCacheService } from '../../../../infrastructure/cache/redis-cache.service';
import type { WhishGateway } from '../../../../domain/interfaces/whish-gateway.interface';
import type { AuditService } from '../../audit/audit.service';
import type { PaymentLedgerService } from '../payment-ledger.service';
import { feeServices, feeServicesInTenantScope } from '../fee-services.testing';
import { expectBills, invariantBreaches, type Harness } from './expect-bills.testing';
import { buildTown, extendTown } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * The billing scenario harness (BF-03): one synthetic town, every notice run
 * through the preview, the issue and the recurring run, every bill checked
 * against the expected figures and the invariants. README.md beside this file
 * says how to add a household and a case.
 *
 * The expected figures are worked out by hand from the documented rules
 * (apps/backend/CLAUDE.md «Co-owner billing», «Units on several levels»,
 * «Units exempt from fees», «من يشمل الإشعار», the review hold, D5/D8/D10/D11 of
 * docs/fees-system-rearchitecture-specification.md), never copied from what the
 * engine printed. Where today's engine breaks a rule a sprint ticket already
 * fixes, the case is `it.failing` naming the ticket: it turns red the day the
 * fix lands, and is then made an ordinary case.
 *
 * Runs only against a throwaway Postgres 17 (`TEST_DATABASE_URL`, refused for
 * the local dev database or a remote host: `throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_billing_scenarios_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

/** Bracket tables are whole pounds per unit; these are round to read. */
const bracket = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'minArea' | 'maxArea' | 'amount'>) =>
  ({ labelAr: `الفئة ${row.code}`, unitTypes: ['APARTMENT'], levels: 1, ...row }) as FeeMatrixBracket;

describeIfDb('billing scenarios on the test town', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let harness: Harness;

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);

    const context = new TenantContextService();
    const scope = { tenantId: 'tenant-town', tenantSlug: 'town', schemaName: SCHEMA, prisma: db };
    const { feeNotices, recurringBilling } = feeServicesInTenantScope(
      feeServices(
        context,
        { emit: jest.fn() } as unknown as EventEmitter2,
        {} as WhishGateway,
        {
          get: jest.fn().mockResolvedValue(null),
          set: jest.fn().mockResolvedValue(undefined),
          invalidatePrefix: jest.fn().mockResolvedValue(undefined),
        } as unknown as RedisCacheService,
        {} as PaymentLedgerService,
        // The issue writes its Tier 1 row through the trail; nothing here reads it back.
        { recordInTransaction: jest.fn(), record: jest.fn() } as unknown as AuditService,
      ),
      context,
      scope,
    );
    harness = { db, feeNotices, recurringBilling, town: await buildTown(db, 'town') };
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  // ───────────────  The whole town, one notice at a time  ───────────────

  it('PER_UNIT, borne by the occupant, on built property: who pays for each flat', async () => {
    await expectBills(
      harness,
      { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, targetType: 'BUILDING_CATEGORY', targetCategories: ['BUILDING', 'HOUSE'] },
      {
        own: {
          H01: 100_000, // in his own flat
          H03: 100_000, // the tenant, not his landlord H02
          H05: 100_000, // the free occupant, not the owner H04
          H06: 100_000, // a seasonal home is its owner's to pay
          H10: 180_000, // a duplex: two levels at the default factor 1.8
          H11: 50_000, // co-owners, equal: half each
          H12: 50_000,
          H13: 75_000, // co-owners by أسهم: 1800 and 600 of 2400
          H14: 25_000,
          H15: 100_000, // «مالك مسؤول» pays the whole flat; H16 nothing
          H23: 100_000, // the buyer; the seller H22's card ended
          H26: 100_000, // a shop its owner runs
          H27: 100_000, // a school, held by an institution: only a FLAT notice spares institutions
          H29: 100_000, // the pharmacy's tenant
          H32: 100_000, // the tenant of an estate's flat
          H33: 100_000, // a non-resident owner's seasonal home
          H34: 100_000, // a house through its census unit, one storey
          H35: 100_000, // a house known only from its card
          H39: 100_000, // a shop known only from its card
        },
        // Not billed: vacant (H07 confirmed in 2026; H08 on the owner's word, held as BF-2A's unproven relief),
        // under construction (H09, held likewise), uninhabitable (H17),
        // held under review (H18: the owner's card says «مؤجرة» and nobody rents it), let or lent (H02, H04,
        // H28, H31), a mosque exempt from fees (H30), a tenant who left (H24) and an owner of a vacant flat (H25).
        unassessable: ['H38'], // a building the census has not counted
      },
    );
  });

  it('PER_AREA, borne by the owner, on built property: every owned square metre, in parts', async () => {
    await expectBills(
      harness,
      { basis: 'PER_AREA', bearer: 'OWNER', amount: 1_000, targetType: 'BUILDING_CATEGORY', targetCategories: ['BUILDING', 'HOUSE'] },
      {
        own: {
          H01: 120_000,
          H02: 100_000, // the landlord pays an owner-borne fee on the flat he lets
          H04: 90_000,
          H06: 110_000,
          H07: 95_000, // vacant: an owner-borne fee charges every state
          H08: 95_000,
          H09: 130_000,
          H10: 150_000, // a duplex's area is the whole home's
          H11: 50_000,
          H12: 50_000,
          H13: 75_000,
          H14: 25_000,
          H15: 100_000,
          // The review hold stops a flat's occupancy fee only (UNIT_UNDER_REVIEW): an owner-borne fee is the owner's.
          H18: 85_000,
          H23: 100_000,
          H25: 100_000,
          H26: 40_000,
          H27: 300_000,
          H28: 50_000,
          H31: 100_000, // an estate owns, and pays what an owner pays
          H33: 100_000,
          H34: 180_000,
          H35: 150_000,
          H39: 30_000,
        },
        unassessable: ['H38'],
      },
    );
  });

  it('FLAT to everyone: each person once, never an estate, an institution or a closed file', async () => {
    const everyone = [
      'H01', 'H02', 'H03', 'H04', 'H05', 'H06', 'H07', 'H08', 'H09', 'H10', 'H11', 'H12', 'H13', 'H14', 'H15',
      'H16', 'H17', 'H18', 'H19', 'H20', 'H21', 'H22', 'H23', 'H24', 'H25', 'H26', 'H28', 'H29', 'H32', 'H33',
      'H34', 'H35', 'H36', 'H37', 'H38', 'H39',
    ];
    await expectBills(
      harness,
      { basis: 'FLAT', bearer: 'OCCUPANT', amount: 50_000, targetType: 'ALL_CITIZENS' },
      { own: Object.fromEntries(everyone.map((key) => [key, 50_000])) },
    );
  });

  it('TIERED_AREA on buildings: each flat its bracket, co-owned flats in parts (D16)', async () => {
    const table = [
      bracket({ code: 'A', minArea: 0, maxArea: 100, amount: 1_000_000 }),
      bracket({ code: 'B', minArea: 100, maxArea: null, amount: 1_500_000 }),
      bracket({ code: 'D2', levels: 2, minArea: 0, maxArea: null, amount: 2_500_000 }),
      bracket({ code: 'S', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 3_000_000 }),
    ];
    await expectBills(
      harness,
      { basis: 'TIERED_AREA', bearer: 'OCCUPANT', amount: 0, targetType: 'BUILDING_CATEGORY', targetCategories: ['BUILDING'], matrixBrackets: table },
      {
        own: {
          H01: 1_500_000, // 120 m²: B
          H03: 1_500_000, // 100 m², on the boundary: the upper bracket
          H05: 1_000_000, // 90 m²: A
          H06: 1_500_000,
          H10: 2_500_000, // the duplex's own scale
          // Co-owners pay parts of the bracket under every basis (D16, reversing D5's one shared bill).
          H11: 750_000,
          H12: 750_000,
          H13: 1_125_000, // أسهم 1800 of 2400
          H14: 375_000,
          H15: 1_500_000, // «مالك مسؤول» pays the whole flat; H16 nothing
          H23: 1_500_000,
          H26: 3_000_000,
          H29: 3_000_000, // a pharmacy is billed on its base, a shop
          H32: 1_500_000,
          H33: 1_500_000,
          H39: 3_000_000,
        },
        // The school (H27) is an office no bracket names: outside the notice, counted, not charged (D11).
        unassessable: ['H38'],
      },
    );
  });

  it('one named person: the duplex owner alone', async () => {
    await expectBills(
      harness,
      { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H10' },
      { own: { H10: 180_000 } },
    );
  });

  it('holds vacancy relief nobody proved for the year, and lets off only a flat confirmed empty that year (BF-2A, D8)', async () => {
    await extendTown(harness.town, {
      households: [{ key: 'G4-OWNER', firstName: 'جميل', lastName: 'صعب' }],
      buildings: [
        {
          key: 'G4',
          parcel: '904',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            // Confirmed at 00:30 on 1 January in Beirut (22:30 UTC the day before): 2026's, proven.
            { key: 'g4-a', unitType: 'APARTMENT', area: 80, status: 'VACANT', owners: [{ household: 'G4-OWNER' }], vacancyConfirmed: '2025-12-31T22:30:00.000Z' },
            // Confirmed at 23:30 on 31 December in Beirut: 2025's, lapsed on the night it was made.
            { key: 'g4-b', unitType: 'APARTMENT', area: 80, status: 'VACANT', owners: [{ household: 'G4-OWNER' }], vacancyConfirmed: '2025-12-31T21:30:00.000Z' },
            // The owner's word alone.
            { key: 'g4-c', unitType: 'APARTMENT', area: 80, status: 'VACANT', owners: [{ household: 'G4-OWNER' }] },
            // «قيد الإنجاز» needs the same proof (the user's decision of 2026-12-03).
            { key: 'g4-d', unitType: 'APARTMENT', area: 80, status: 'UNDER_CONSTRUCTION', owners: [{ household: 'G4-OWNER' }] },
            { key: 'g4-e', unitType: 'APARTMENT', area: 80, status: 'OWNER_OCCUPIED', owners: [{ household: 'G4-OWNER' }] },
          ],
        },
      ],
      // A house no census unit backs, stated «شاغرة»: nothing can prove it (the user's decision of 2026-12-03).
      cardOnly: [{ key: 'g4-house', household: 'G4-OWNER', propertyType: 'HOUSE', parcel: '905', zone: 'Z2', unitType: 'INDEPENDENT_HOUSE', area: 120, status: 'VACANT' }],
    });
    const notice = (over: { unitStates?: string[] } = {}) =>
      ({
        title: 'رسم الإشغال',
        amount: 100_000,
        basis: 'PER_UNIT',
        bearer: 'OCCUPANT',
        frequency: 'ANNUALLY',
        targetType: 'INDIVIDUAL_CITIZEN',
        targetCitizenId: harness.town.citizen('G4-OWNER'),
        dueDate: '2026-03-31',
        ...over,
      }) as unknown as Parameters<typeof harness.feeNotices.previewNotice>[0];

    // An occupancy fee: the lived-in flat is billed; the proven vacancy is out of scope; the rest are held.
    const occupancy = await harness.feeNotices.previewNotice(notice());
    expect(occupancy).toMatchObject({ billedCitizens: 1, expectedRevenue: 100_000 });
    expect(occupancy.notCharged).toMatchObject({ heldUnits: 4, outOfScopeUnits: 1, outOfScopeByState: { VACANT: 1 } });

    // A notice that charges empty units gives no relief, so nothing is held: all six to their owner.
    const everyState = ['OWNER_OCCUPIED', 'RENTED', 'FREE_OCCUPIED', 'SEASONAL', 'VACANT', 'UNDER_CONSTRUCTION'];
    const charged = await harness.feeNotices.previewNotice(notice({ unitStates: everyState }));
    expect(charged).toMatchObject({ billedCitizens: 1, expectedRevenue: 600_000 });
    expect(charged.notCharged).toMatchObject({ heldUnits: 0, outOfScopeUnits: 0 });

    // 2027: even the confirmation of 1 January 2026 has lapsed, and the flat is held until confirmed again.
    const nextYear = await harness.feeNotices.previewNotice({ ...notice(), dueDate: '2027-03-31' });
    expect(nextYear.notCharged).toMatchObject({ heldUnits: 5, outOfScopeUnits: 0 });
  });

  it('holds a flat an inspector reported empty until the office confirms it, whatever its year; a confirmed one is let off (D-5, FX-23)', async () => {
    await extendTown(harness.town, {
      households: [{ key: 'G8-OWNER', firstName: 'رامي', lastName: 'حداد' }],
      buildings: [
        {
          key: 'G8',
          parcel: '940',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            // An inspector's report this year: «شاغرة», and its relief waits for the office.
            { key: 'g8-a', unitType: 'APARTMENT', area: 80, status: 'VACANT', owners: [{ household: 'G8-OWNER' }], vacancyReported: true },
            // Confirmed this year: let off.
            { key: 'g8-b', unitType: 'APARTMENT', area: 80, status: 'VACANT', owners: [{ household: 'G8-OWNER' }], vacancyConfirmed: true },
            { key: 'g8-c', unitType: 'APARTMENT', area: 80, status: 'OWNER_OCCUPIED', owners: [{ household: 'G8-OWNER' }] },
          ],
        },
      ],
    });
    const notice = {
      title: 'رسم الإشغال',
      amount: 100_000,
      basis: 'PER_UNIT',
      bearer: 'OCCUPANT',
      frequency: 'ANNUALLY',
      targetType: 'INDIVIDUAL_CITIZEN',
      targetCitizenId: harness.town.citizen('G8-OWNER'),
      dueDate: '2026-03-31',
    } as unknown as Parameters<typeof harness.feeNotices.previewNotice>[0];

    // The lived-in flat is billed, the confirmed one is out of scope, the reported one is held: no charge, no relief.
    const preview = await harness.feeNotices.previewNotice(notice);
    expect(preview).toMatchObject({ billedCitizens: 1, expectedRevenue: 100_000 });
    expect(preview.notCharged).toMatchObject({ heldUnits: 1, outOfScopeUnits: 1, outOfScopeByState: { VACANT: 1 } });

    // Once the office confirms the report, it is relief like any confirmation.
    await harness.db.unitVacancyConfirmation.updateMany({
      where: { unitId: harness.town.unit('g8-a'), endedAt: null },
      data: { awaitingConfirmation: false, approvedById: harness.town.clerkId, approvedAt: new Date('2026-02-01T08:00:00.000Z') },
    });
    const confirmed = await harness.feeNotices.previewNotice(notice);
    expect(confirmed).toMatchObject({ billedCitizens: 1, expectedRevenue: 100_000 });
    expect(confirmed.notCharged).toMatchObject({ heldUnits: 0, outOfScopeUnits: 2, outOfScopeByState: { VACANT: 2 } });
  });

  // ─────────  A FLAT amount aimed at a type: once per person who bears one (BF-21)  ─────────

  it('FLAT on shops, borne by the occupant: the tenant pays, not the owner who lets it (BF-21, audit finding 3b)', async () => {
    await expectBills(
      harness,
      { basis: 'FLAT', bearer: 'OCCUPANT', amount: 50_000, targetType: 'BUILDING_CATEGORY', targetCategories: ['SHOP'] },
      // H26 runs his own shop, H29 rents the pharmacy, H39 holds a shop known only from its card; H28 lets his.
      { own: { H26: 50_000, H29: 50_000, H39: 50_000 } },
    );
  });

  it('FLAT on shops, borne by the owner: the owner pays, not the tenant (BF-21)', async () => {
    await expectBills(
      harness,
      { basis: 'FLAT', bearer: 'OWNER', amount: 50_000, targetType: 'BUILDING_CATEGORY', targetCategories: ['SHOP'] },
      { own: { H26: 50_000, H28: 50_000, H39: 50_000 } },
    );
  });

  // ─────────  Gaps closed by their tickets: each was `it.failing` until it landed  ─────────

  it('holds a flat two occupants are registered in, and bills neither, while one tenant pays as ever (BF-60, audit finding 8b)', async () => {
    await extendTown(harness.town, {
      households: [
        { key: 'G1-OWNER', firstName: 'سمير', lastName: 'حيدر' },
        { key: 'G1-T1', firstName: 'كريم', lastName: 'شحادة' },
        { key: 'G1-T2', firstName: 'وسام', lastName: 'شحادة' },
        { key: 'G1-T3', firstName: 'رامي', lastName: 'زين' },
        { key: 'G1-F1', firstName: 'هدى', lastName: 'زين' },
        { key: 'G1-T4', firstName: 'فادي', lastName: 'مراد' },
      ],
      buildings: [
        {
          key: 'G1',
          parcel: '901',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            {
              // Two tenants in one clinic: each card would be charged the whole fee.
              key: 'g1-clinic',
              unitType: 'CLINIC',
              area: 70,
              status: 'RENTED',
              owners: [{ household: 'G1-OWNER' }],
              occupants: [
                { household: 'G1-T1', role: 'TENANT' },
                { household: 'G1-T2', role: 'TENANT' },
              ],
            },
            {
              // A tenant and a شاغل بتسامح: still one clinic, one occupant who pays.
              key: 'g1-clinic-b',
              unitType: 'CLINIC',
              area: 60,
              status: 'RENTED',
              owners: [{ household: 'G1-OWNER' }],
              occupants: [
                { household: 'G1-T3', role: 'TENANT' },
                { household: 'G1-F1', role: 'FREE_OCCUPANT' },
              ],
            },
            {
              // One tenant: billed as ever.
              key: 'g1-clinic-c',
              unitType: 'CLINIC',
              area: 50,
              status: 'RENTED',
              owners: [{ household: 'G1-OWNER' }],
              occupants: [{ household: 'G1-T4', role: 'TENANT' }],
            },
          ],
        },
      ],
    });
    const spec = { basis: 'PER_UNIT' as const, bearer: 'OCCUPANT' as const, amount: 100_000, categories: ['CLINIC'] };
    const { clientRequestId: _key, ...asked } = noticeInput(spec);

    // The preview is the issue's own plan: the two clinics held and counted, once each.
    const preview = await harness.feeNotices.previewNotice(asked);
    expect(preview.notCharged.heldUnits).toBe(2);
    expect(preview.billedCitizens).toBe(1);

    const bills = await issueAndRead(harness, spec);
    expect(bills.map((bill) => [harness.town.household(bill.citizenId!), Number(bill.amount)])).toEqual([['G1-T4', 100_000]]);
    expect(invariantBreaches(bills, harness.town, 'OCCUPANT', true)).toEqual([]);
  });

  it("three equal co-owners' parts add up to the whole unit's fee (BF-11, D16, audit finding 14)", async () => {
    await extendTown(harness.town, {
      households: [
        { key: 'G2-A', firstName: 'رائد', lastName: 'عمار' },
        { key: 'G2-B', firstName: 'ماهر', lastName: 'عمار' },
        { key: 'G2-C', firstName: 'شادي', lastName: 'عمار' },
      ],
      buildings: [
        {
          key: 'G2',
          parcel: '902',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            {
              key: 'g2-warehouse',
              unitType: 'WAREHOUSE',
              area: 60,
              status: 'OWNER_OCCUPIED',
              owners: [{ household: 'G2-A' }, { household: 'G2-B' }, { household: 'G2-C' }],
              ownerBillingMode: 'EQUAL',
            },
          ],
        },
      ],
    });
    const bills = await issueAndRead(harness, { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, categories: ['WAREHOUSE'] });
    // Today each third is 0.3333 of a unit × 100,000 = 33,330: 99,990 for the whole. Largest remainder gives 100,000.
    expect(bills.reduce((sum, bill) => sum + Number(bill.amount), 0)).toBe(100_000);
  });

  it('a flat sold mid-period is not charged again to its buyer that period (BF-12, D14, audit finding 2)', async () => {
    await extendTown(harness.town, {
      households: [
        { key: 'G3-SELLER', firstName: 'عادل', lastName: 'فياض' },
        { key: 'G3-BUYER', firstName: 'ناجي', lastName: 'سعد' },
      ],
      buildings: [
        {
          key: 'G3',
          parcel: '903',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 'g3-garage', unitType: 'SHOP', area: 25, status: 'OWNER_OCCUPIED', owners: [{ household: 'G3-SELLER' }] }],
        },
      ],
    });
    const { db, feeNotices, recurringBilling, town } = harness;
    // An owner-borne notice on every shop: the town's shops are billed too, and only parcel 903 is read below.
    const issued = await feeNotices.issue(
      noticeInput({ basis: 'PER_UNIT', bearer: 'OWNER', amount: 100_000, categories: ['SHOP'] }),
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    // The notice's 2027 is billed on its first night, to the seller, who holds the shop then.
    await recurringBilling.runRecurringBilling(new Date('2027-02-01T02:00:00.000Z'));
    // Sold the next morning: the seller's spell and card end, the buyer's begin.
    const soldAt = new Date('2027-02-01T10:00:00.000Z');
    const unitId = town.unit('g3-garage');
    await db.unitOccupancy.updateMany({
      where: { unitId, citizenId: town.citizen('G3-SELLER') },
      data: { toDate: soldAt, endReason: 'OWNERSHIP_TRANSFERRED' },
    });
    await db.propertyEntry.updateMany({
      where: { propertyNumber: '903', registration: { citizenId: town.citizen('G3-SELLER') } },
      data: { endedAt: soldAt, endReason: 'OWNERSHIP_TRANSFERRED' },
    });
    const buyerRegistration = await db.registration.findFirstOrThrow({
      where: { citizenId: town.citizen('G3-BUYER') },
      select: { id: true },
    });
    await db.unitOccupancy.create({ data: { unitId, citizenId: town.citizen('G3-BUYER'), role: 'OWNER', fromDate: soldAt } });
    await db.propertyEntry.create({
      data: {
        registrationId: buyerRegistration.id,
        occupancyType: 'OWNER',
        propertyType: 'BUILDING',
        propertyNumber: '903',
        units: { create: { unitType: 'SHOP', floor: '1', unitArea: 25, unitStatus: 'OWNER_OCCUPIED', unitId } },
      },
    });
    // The next night, the same period.
    await recurringBilling.runRecurringBilling(new Date('2027-02-02T02:00:00.000Z'));
    const bills = await db.citizenPayment.findMany({
      where: { feeNoticeId: issued.noticeId, periodKey: '2027' },
      select: { citizenId: true, assessment: true },
    });
    await db.feeNotice.update({ where: { id: issued.noticeId }, data: { isActive: false } });
    const charged = bills.filter((bill) =>
      ((bill.assessment as { lines?: Array<{ propertyNumber: string | null }> } | null)?.lines ?? []).some(
        (line) => line.propertyNumber === '903',
      ),
    );
    expect(charged.map((bill) => town.household(bill.citizenId!))).toEqual(['G3-SELLER']);
  });

  // ─────────  Once per fee type per period, across notices (BF-29, D6, S5)  ─────────

  it('a notice on offices after a town-wide one of the same type charges no office twice, and the preview says so (BF-29)', async () => {
    const { db, feeNotices, town } = harness;
    const type = await db.feeType.create({ data: { nameAr: `رسم تجريبي ${randomUUID().slice(0, 6)}`, frequency: 'ANNUALLY' } });
    const townWide = await feeNotices.issue(
      { ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, categories: ['BUILDING', 'HOUSE'] }), feeTypeId: type.id } as CreateFeeNotice,
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    const offices = { ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 250_000, categories: ['OFFICE'] }), feeTypeId: type.id } as CreateFeeNotice;
    const { clientRequestId: _key, ...asked } = offices;

    // The school (H27) was charged by the town-wide notice; the mosque is exempt.
    const preview = await feeNotices.previewNotice(asked);
    expect(preview.billedCitizens).toBe(0);
    expect(preview.notCharged.alreadyChargedUnits).toBe(1);
    expect(preview.chargedElsewhere).toEqual([{ noticeId: townWide.noticeId, title: expect.any(String), unitCount: 1 }]);
    await expect(feeNotices.issue(offices, { id: town.clerkId, role: 'SUPER_ADMIN' })).rejects.toMatchObject({
      code: 'FEE_NOTHING_TO_CHARGE',
      params: expect.objectContaining({ alreadyCharged: 1 }),
    });

    // Another fee type is another charge on the same unit.
    const other = await db.feeType.create({ data: { nameAr: `رسم آخر ${randomUUID().slice(0, 6)}`, frequency: 'ANNUALLY' } });
    const second = await feeNotices.issue({ ...offices, clientRequestId: randomUUID(), feeTypeId: other.id } as CreateFeeNotice, {
      id: town.clerkId,
      role: 'SUPER_ADMIN',
    });
    const school = `unit:${town.unit('b2-school')}`;
    // The town's earlier, typeless notices charged it too, each once by notice; these two are by type.
    const charges = await db.feeCharge.findMany({
      where: { unitKey: school, periodKey: '2026', status: { not: 'CANCELLED' }, feeTypeId: { in: [type.id, other.id] } },
    });
    expect(charges.map((charge) => [charge.feeTypeId, Number(charge.amount)]).sort()).toEqual(
      [
        [type.id, 100_000],
        [other.id, 250_000],
      ].sort(),
    );
    for (const id of [townWide.noticeId, second.noticeId]) await db.feeNotice.update({ where: { id }, data: { isActive: false } });
  });

  it('a bill from before 0129 of another notice of the same type charges none of its units again, unless it was cancelled (BF-78)', async () => {
    const { db, feeNotices, town } = harness;
    const type = await db.feeType.create({ data: { nameAr: `رسم سابق ${randomUUID().slice(0, 6)}`, frequency: 'ANNUALLY' } });
    // A bracket notice of the type as the build before 0129 wrote it, and its bills for the school: no charge row,
    // the census unit on the line (D8). A withdrawn one first, then one that stands.
    const legacy = await db.feeNotice.create({
      data: {
        title: 'رسم القيمة التأجيرية القديم',
        amount: 0,
        basis: 'TIERED_AREA',
        bearer: 'OCCUPANT',
        frequency: 'ANNUALLY',
        targetType: 'ALL_CITIZENS',
        dueDate: new Date('2026-03-31T00:00:00Z'),
        matrixBrackets: [bracket({ code: 'O', unitTypes: ['OFFICE'], minArea: 0, maxArea: null, amount: 300_000 })] as never,
        issuedById: town.clerkId,
        feeTypeId: type.id,
        isActive: false,
      },
    });
    const cancellation = {
      paymentStatus: 'CANCELLED',
      cancelledAt: new Date(),
      cancelledById: town.clerkId,
      cancellationReason: 'أُصدر خطأً',
    } as const;
    const legacyBill = (billSequence: number, withdrawn: boolean) =>
      db.citizenPayment.create({
        data: {
          citizenId: town.citizen('H27'),
          feeNoticeId: legacy.id,
          title: legacy.title,
          amount: 300_000,
          periodKey: '2026',
          billSequence,
          dueDate: new Date('2026-03-31T00:00:00Z'),
          ...(withdrawn ? cancellation : {}),
          assessment: {
            basis: 'TIERED_AREA',
            rate: 0,
            lines: [
              {
                propertyNumber: '202',
                propertyType: 'BUILDING',
                unitType: 'OFFICE',
                unitArea: 300,
                unitCode: 'S-1',
                unitId: town.unit('b2-school'),
                bracketCode: 'O',
              },
            ],
          },
        },
      });
    const offices = {
      ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 250_000, categories: ['OFFICE'] }),
      feeTypeId: type.id,
    } as CreateFeeNotice;
    const { clientRequestId: _key, ...asked } = offices;

    // A withdrawn bill charged nothing: the school is charged under the type as if it were not there.
    await legacyBill(1, true);
    const withdrawn = await feeNotices.previewNotice(asked);
    expect(withdrawn.billedCitizens).toBe(1);
    expect(withdrawn.chargedElsewhere).toEqual([]);

    // A bill that stands charged the school for 2026 under the type: nothing more, and the preview names its notice.
    const bill = await legacyBill(2, false);
    const standing = await feeNotices.previewNotice(asked);
    expect(standing.billedCitizens).toBe(0);
    expect(standing.notCharged.alreadyChargedUnits).toBe(1);
    expect(standing.chargedElsewhere).toEqual([{ noticeId: legacy.id, title: legacy.title, unitCount: 1 }]);
    await expect(feeNotices.issue(offices, { id: town.clerkId, role: 'SUPER_ADMIN' })).rejects.toMatchObject({
      code: 'FEE_NOTHING_TO_CHARGE',
      params: expect.objectContaining({ alreadyCharged: 1 }),
    });
    expect(await db.feeCharge.count({ where: { feeTypeId: type.id } })).toBe(0);
    // Withdrawn again, so no later case finds the school's 2026 owed twice.
    await db.citizenPayment.update({ where: { id: bill.id }, data: cancellation });
  });

  // ─────────  The recurring run: once per period, supplementary charges (BF-12)  ─────────

  it('two runs racing charge each unit once, and an issue racing a run of the same type too (BF-12)', async () => {
    const { db, feeNotices, recurringBilling, town } = harness;
    const type = await db.feeType.create({ data: { nameAr: `رسم العيادات ${randomUUID().slice(0, 6)}`, frequency: 'ANNUALLY' } });
    const first = await feeNotices.issue(
      { ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, categories: ['CLINIC'] }), feeTypeId: type.id } as CreateFeeNotice,
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    const at = new Date('2027-03-01T02:00:00.000Z');
    const second = { ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, categories: ['CLINIC'] }), feeTypeId: type.id, dueDate: '2027-02-15', acknowledgedDuplicates: [first.noticeId] } as unknown as CreateFeeNotice;
    const raced = await Promise.allSettled([
      recurringBilling.runRecurringBilling(at),
      recurringBilling.runRecurringBilling(at),
      feeNotices.issue(second, { id: town.clerkId, role: 'SUPER_ADMIN' }),
    ]);
    // The issue either charged the clinic first or found it charged: never a third outcome.
    if (raced[2].status === 'rejected') expect(raced[2].reason).toMatchObject({ code: 'FEE_NOTHING_TO_CHARGE' });
    const rows = await db.$queryRawUnsafe<Array<{ unitKey: string; n: number }>>(
      `SELECT "unitKey", count(*)::int AS n FROM "${SCHEMA}"."fee_charges"
        WHERE "feeTypeId" = $1::uuid AND "periodKey" = '2027' AND "status" <> 'CANCELLED' GROUP BY "unitKey"`,
      type.id,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => row.n !== 1)).toEqual([]);
    await db.feeNotice.updateMany({ where: { feeTypeId: type.id }, data: { isActive: false } });
  });

  it('a unit found after its period was billed gets one supplementary charge, whole or for the months left (D7, BF-12)', async () => {
    const { db, feeNotices, recurringBilling, town } = harness;
    const today = municipalToday();
    const year = today.slice(0, 4);
    const issued = await feeNotices.issue(
      { ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 120_000, categories: ['WAREHOUSE'] }), dueDate: `${year}-01-01` } as CreateFeeNotice,
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    // Found today: a warehouse surveyed late, whose owner has been in it all along, and one let today to a first tenant.
    await extendTown(town, {
      households: [
        { key: 'G5-OWNER', firstName: 'وليد', lastName: 'نصر' },
        { key: 'G5-TENANT', firstName: 'باسل', lastName: 'نصر' },
      ],
      buildings: [
        {
          key: 'G5',
          parcel: '906',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 'g5-store', unitType: 'WAREHOUSE', area: 40, status: 'OWNER_OCCUPIED', owners: [{ household: 'G5-OWNER' }] },
            {
              key: 'g5-let',
              unitType: 'WAREHOUSE',
              area: 40,
              status: 'RENTED',
              owners: [{ household: 'G5-OWNER' }],
              occupants: [{ household: 'G5-TENANT', role: 'TENANT' }],
            },
          ],
        },
      ],
    });
    // The census records a spell from the day it learns of it: both today. It knew the let warehouse since January.
    const now = new Date();
    await db.unitOccupancy.updateMany({
      where: { unitId: { in: [town.unit('g5-store'), town.unit('g5-let')] }, toDate: null },
      data: { fromDate: now },
    });
    await db.unit.update({ where: { id: town.unit('g5-let') }, data: { createdAt: new Date(`${year}-01-02T00:00:00.000Z`) } });

    await recurringBilling.runRecurringBilling(new Date());
    await recurringBilling.runRecurringBilling(new Date()); // the next night finds nothing new
    const charges = await db.feeCharge.findMany({
      where: { feeNoticeId: issued.noticeId, periodKey: year, kind: 'SUPPLEMENTARY' },
      select: { unitKey: true, liableCitizenId: true, amount: true, cause: true, monthsCharged: true, bill: { select: { billSequence: true } } },
    });
    await db.feeNotice.update({ where: { id: issued.noticeId }, data: { isActive: false } });
    const month = Number(today.slice(5, 7));
    const left = 12 - month + 1;
    expect(
      charges
        .map((charge) => ({
          who: town.household(charge.liableCitizenId),
          amount: Number(charge.amount),
          cause: charge.cause,
          months: charge.monthsCharged,
          sequence: charge.bill.billSequence,
        }))
        .sort((a, b) => a.who.localeCompare(b.who)),
    ).toEqual([
      { who: 'G5-OWNER', amount: 120_000, cause: 'BILLABLE_BEFORE_PERIOD', months: null, sequence: 1 },
      { who: 'G5-TENANT', amount: Math.round((120_000 * left) / 12), cause: 'BEGAN_IN_PERIOD', months: left, sequence: 1 },
    ]);
  });

  it('a flat read habitable again mid-period is charged the months left from that visit, not the whole period (BF-84, art. 11)', async () => {
    const { db, feeNotices, recurringBilling, town } = harness;
    const today = municipalToday();
    const year = today.slice(0, 4);
    const issued = await feeNotices.issue(
      { ...noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 120_000, categories: ['WAREHOUSE'] }), dueDate: `${year}-01-01` } as CreateFeeNotice,
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    // Two warehouses their owners have used all along. One was read «غير صالحة للسكن» last year and is read habitable
    // today (exempt on 1 January); the other is still unlivable (never billable); a third was never read at all (the town's other warehouses are billed at the issue and are not compared).
    await extendTown(town, {
      households: [
        { key: 'G6-AGAIN', firstName: 'ريم', lastName: 'نصر' },
        { key: 'G6-STILL', firstName: 'هالة', lastName: 'نصر' },
        { key: 'G6-SOUND', firstName: 'جود', lastName: 'نصر' },
      ],
      buildings: [
        {
          key: 'G6',
          parcel: '908',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 'g6-again', unitType: 'WAREHOUSE', area: 40, status: 'OWNER_OCCUPIED', owners: [{ household: 'G6-AGAIN' }], uninhabitable: true },
            { key: 'g6-still', unitType: 'WAREHOUSE', area: 40, status: 'OWNER_OCCUPIED', owners: [{ household: 'G6-STILL' }], uninhabitable: true },
            { key: 'g6-sound', unitType: 'WAREHOUSE', area: 40, status: 'OWNER_OCCUPIED', owners: [{ household: 'G6-SOUND' }] },
          ],
        },
      ],
    });
    const lastYear = new Date(`${Number(year) - 1}-06-01T08:00:00.000Z`);
    const longAgo = new Date(`${Number(year) - 1}-01-02T00:00:00.000Z`);
    const units = [town.unit('g6-again'), town.unit('g6-still'), town.unit('g6-sound')];
    // The owners' spells and the units are old: neither is what began in the period.
    await db.unitOccupancy.updateMany({ where: { unitId: { in: units }, toDate: null }, data: { fromDate: longAgo } });
    await db.unit.updateMany({ where: { id: { in: units } }, data: { createdAt: longAgo } });
    // Both unlivable readings are dated before the period began; only the first is followed by a visit.
    await db.damageAssessment.updateMany({ where: { unitId: { in: units } }, data: { assessedAt: lastYear } });
    await db.damageAssessment.create({
      data: { unitId: town.unit('g6-again'), level: 'NOT_AFFECTED', habitable: true, assessedAt: new Date(), assessedById: town.clerkId },
    });

    await recurringBilling.runRecurringBilling(new Date());
    await recurringBilling.runRecurringBilling(new Date()); // the next night finds nothing new
    const charges = await db.feeCharge.findMany({
      where: { feeNoticeId: issued.noticeId, periodKey: year, kind: 'SUPPLEMENTARY' },
      select: { kind: true, liableCitizenId: true, amount: true, cause: true, monthsCharged: true },
    });
    await db.feeNotice.update({ where: { id: issued.noticeId }, data: { isActive: false } });
    const left = 12 - Number(today.slice(5, 7)) + 1;
    expect(
      charges
        .map((charge) => ({
          who: town.household(charge.liableCitizenId),
          kind: charge.kind,
          amount: Number(charge.amount),
          cause: charge.cause,
          months: charge.monthsCharged,
        }))
        .sort((a, b) => a.who.localeCompare(b.who)),
    ).toEqual([
      // The flat released today: the months left from today's visit, the month it began counted whole.
      { who: 'G6-AGAIN', kind: 'SUPPLEMENTARY', amount: Math.round((120_000 * left) / 12), cause: 'BEGAN_IN_PERIOD', months: left },
      // Never read unlivable: found late like any flat, the whole period.
      { who: 'G6-SOUND', kind: 'SUPPLEMENTARY', amount: 120_000, cause: 'BILLABLE_BEFORE_PERIOD', months: null },
      // G6-STILL: unlivable still, charged nothing.
    ]);
  });

  it("a supplementary bill gets the period's grace from the day it is raised, never a due date already past (BF-76)", async () => {
    const { db, feeNotices, recurringBilling, town } = harness;
    // A yearly fee due 31 March: 2027's bills are raised on its first night, due 2027-03-31.
    const issued = await feeNotices.issue(
      noticeInput({ basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 80_000, categories: ['SHOP'] }),
      { id: town.clerkId, role: 'SUPER_ADMIN' },
    );
    await recurringBilling.runRecurringBilling(new Date('2027-02-01T02:00:00.000Z'));
    // A shop surveyed in the autumn, its owner in it all along: charged on the night of 10 November.
    await extendTown(town, {
      households: [{ key: 'G6-OWNER', firstName: 'نزار', lastName: 'خليل' }],
      buildings: [
        {
          key: 'G6',
          parcel: '907',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 'g6-shop', unitType: 'SHOP', area: 30, status: 'OWNER_OCCUPIED', owners: [{ household: 'G6-OWNER' }] }],
        },
      ],
    });
    await recurringBilling.runRecurringBilling(new Date('2027-11-10T02:00:00.000Z'));
    const bills = await db.citizenPayment.findMany({
      where: { feeNoticeId: issued.noticeId, periodKey: '2027' },
      select: { citizenId: true, dueDate: true, charges: { select: { kind: true } } },
    });
    await db.feeNotice.update({ where: { id: issued.noticeId }, data: { isActive: false } });

    // The period's own bills keep the period's due date.
    const periodic = bills.filter((bill) => bill.charges.every((charge) => charge.kind === 'PERIODIC'));
    expect(periodic.length).toBeGreaterThan(0);
    expect(new Set(periodic.map((bill) => bill.dueDate.toISOString()))).toEqual(new Set(['2027-03-31T00:00:00.000Z']));
    const supplementary = new Map(bills
      .filter((bill) => bill.charges.some((charge) => charge.kind === 'SUPPLEMENTARY'))
      .map((bill) => [town.household(bill.citizenId!), bill.dueDate]));
    // The buyer's occupancy began in the period, so its first run uses the supplementary due date.
    expect(supplementary.get('G3-BUYER')?.toISOString()).toBe('2027-05-01T00:00:00.000Z');
    // 10 November plus the 89 days from 1 January to 31 March.
    const laterBillDueDate = supplementary.get('G6-OWNER')!;
    expect(laterBillDueDate.toISOString()).toBe('2028-02-07T00:00:00.000Z');
    expect(isOverdueOn(laterBillDueDate, '2027-11-10')).toBe(false);
    expect(supplementary.size).toBe(2);
  });

  it('keeps the empty first assessment through a failed run and prorates late starts even without an earlier assessment (BF-12, BF-84)', async () => {
    const { db, recurringBilling, town } = harness;
    // A yearly fee of 120,000 due 31 March, aimed at a kind nobody holds on 1 January 2027: the first night bills nothing.
    const noticeData = {
      title: 'رسم موقف',
      amount: 120_000,
      basis: 'PER_UNIT',
      frequency: 'ANNUALLY',
      targetType: 'BUILDING_CATEGORY',
      targetCategory: 'GARAGE',
      dueDate: new Date('2026-03-31T00:00:00.000Z'),
      isActive: true,
    } as const;
    const notice = await db.feeNotice.create({ data: noticeData });
    const runEntry = () => db.billingRunEntry.findUniqueOrThrow({
      where: { feeNoticeId_periodKey: { feeNoticeId: notice.id, periodKey: '2027' } },
    });
    const firstAssessedOn = new Date('2027-01-01T00:00:00.000Z');
    await recurringBilling.runRecurringBilling(new Date('2027-01-01T02:00:00.000Z'));
    expect(await db.citizenPayment.count({ where: { feeNoticeId: notice.id, periodKey: '2027' } })).toBe(0);
    expect(await runEntry()).toMatchObject({ outcome: 'SKIPPED', firstAssessedOn });

    // An unreadable scope leaves the latest run failed without undoing January's completed assessment.
    await db.feeNotice.update({ where: { id: notice.id }, data: { scope: { unknownScopeKey: true } } });
    await recurringBilling.runRecurringBilling(new Date('2027-02-01T02:00:00.000Z'));
    expect(await runEntry()).toMatchObject({ outcome: 'FAILED', failureKind: 'FEE_NOTICE_SCOPE_UNREADABLE', firstAssessedOn });
    await db.feeNotice.update({ where: { id: notice.id }, data: { scope: {} } });

    // A separate typeless notice with no earlier run checks that only the known late start
    // gets a supplementary bill on that notice's first assessment.
    const firstRunNotice = await db.feeNotice.create({ data: { ...noticeData, title: 'رسم موقف آخر' } });

    // In June two garages become billable: one first occupied on 10 June, one the census only found then and its owner has had since 2025.
    await extendTown(town, {
      households: [
        { key: 'G7-NEW', firstName: 'سامي', lastName: 'حداد' },
        { key: 'G7-OLD', firstName: 'ليلى', lastName: 'حداد' },
      ],
      buildings: [
        {
          key: 'G7',
          parcel: '909',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 'g7-new', unitType: 'GARAGE', area: 20, status: 'OWNER_OCCUPIED', owners: [{ household: 'G7-NEW' }] },
            { key: 'g7-old', unitType: 'GARAGE', area: 20, status: 'OWNER_OCCUPIED', owners: [{ household: 'G7-OLD' }] },
          ],
        },
      ],
    });
    const longAgo = new Date('2025-01-02T00:00:00.000Z');
    await db.unitOccupancy.updateMany({ where: { unitId: town.unit('g7-new'), toDate: null }, data: { fromDate: new Date('2027-06-10T00:00:00.000Z') } });
    await db.unitOccupancy.updateMany({ where: { unitId: town.unit('g7-old'), toDate: null }, data: { fromDate: longAgo } });
    await db.unit.update({ where: { id: town.unit('g7-old') }, data: { createdAt: longAgo } });

    await recurringBilling.runRecurringBilling(new Date('2027-06-10T02:00:00.000Z'));
    await recurringBilling.runRecurringBilling(new Date('2027-06-10T03:00:00.000Z')); // the same night again: nothing new
    const billsFor = async (feeNoticeId: string) => {
      const bills = await db.citizenPayment.findMany({
        where: { feeNoticeId, periodKey: '2027' },
        select: { citizenId: true, amount: true, dueDate: true, billSequence: true, charges: { select: { kind: true, amount: true, cause: true, monthsCharged: true } } },
      });
      return bills.map((bill) => ({
        who: town.household(bill.citizenId!),
        amount: Number(bill.amount),
        due: bill.dueDate.toISOString(),
        sequence: bill.billSequence,
        charges: bill.charges.map((charge) => [charge.kind, Number(charge.amount), charge.cause, charge.monthsCharged]),
      })).sort((a, b) => a.who.localeCompare(b.who));
    };
    await db.feeNotice.updateMany({ where: { id: { in: [notice.id, firstRunNotice.id] } }, data: { isActive: false } });

    // Raised on 10 June, 160 days after the period's first day, and due 160 days after 31 March.
    const due = '2027-09-07T00:00:00.000Z';
    const lateStart = { who: 'G7-NEW', amount: 70_000, due, sequence: 1, charges: [['SUPPLEMENTARY', 70_000, 'BEGAN_IN_PERIOD', 7]] };
    expect(await billsFor(notice.id)).toEqual([
      lateStart,
      { who: 'G7-OLD', amount: 120_000, due, sequence: 1, charges: [['SUPPLEMENTARY', 120_000, 'BILLABLE_BEFORE_PERIOD', null]] },
    ]);
    expect(await billsFor(firstRunNotice.id)).toEqual([
      lateStart,
      { who: 'G7-OLD', amount: 120_000, due: '2027-03-31T00:00:00.000Z', sequence: 1, charges: [['PERIODIC', 120_000, null, null]] },
    ]);
  });

  it('bills nobody whose file closed between the plan and the write (BF-12, audit finding 20)', async () => {
    const { db, feeNotices, town } = harness;
    const input = { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, targetCategories: ['CLINIC'] } as const;
    const plan = await feeNotices.planNotice(input, [town.citizen('G1-T4')], '2026-01-01');
    expect(plan.bills.map((bill) => town.household(bill.citizenId))).toEqual(['G1-T4']);
    const notice = await db.feeNotice.create({
      data: { title: 'رسم', amount: 100_000, basis: 'PER_UNIT', frequency: 'ANNUALLY', targetType: 'BUILDING_CATEGORY', targetCategory: 'CLINIC', dueDate: new Date('2026-03-31'), isActive: false },
    });
    await db.user.update({ where: { id: town.citizen('G1-T4') }, data: { isActive: false } });
    try {
      const written = await db.$transaction((tx) =>
        feeNotices.writeCharges(tx as never, {
          notice: { id: notice.id, feeTypeId: null, title: 'رسم', amount: 100_000, basis: 'PER_UNIT', lateFeeApplies: true, latePenaltyPercent: 2 },
          dueDate: new Date('2026-03-31'),
          periodKey: '2026',
          issuedById: null,
          kind: 'PERIODIC',
          bills: plan.bills,
        }),
      );
      expect(written).toEqual({ bills: 0, charges: 0, units: 0 });
    } finally {
      await db.user.update({ where: { id: town.citizen('G1-T4') }, data: { isActive: true } });
    }
  });
});

/** A notice the gap cases issue directly, outside `expectBills`. */
function noticeInput(spec: {
  basis: 'PER_UNIT' | 'PER_AREA';
  bearer: 'OCCUPANT' | 'OWNER';
  amount: number;
  categories: string[];
}): CreateFeeNotice {
  return {
    clientRequestId: randomUUID(),
    title: `رسم ${randomUUID().slice(0, 8)}`,
    amount: spec.amount,
    basis: spec.basis,
    bearer: spec.bearer,
    frequency: 'ANNUALLY',
    targetType: 'BUILDING_CATEGORY',
    targetCategories: spec.categories,
    acknowledgedWarnings: [],
    dueDate: '2026-03-31',
  } as unknown as CreateFeeNotice;
}

/** Issues a category notice and reads back its first period's bills, then stops it. */
async function issueAndRead(
  harness: Harness,
  spec: { basis: 'PER_UNIT' | 'PER_AREA'; bearer: 'OCCUPANT' | 'OWNER'; amount: number; categories: string[] },
) {
  const issued = await harness.feeNotices.issue(noticeInput(spec), { id: harness.town.clerkId, role: 'SUPER_ADMIN' });
  const bills = await harness.db.citizenPayment.findMany({
    where: { feeNoticeId: issued.noticeId },
    select: { citizenId: true, unitId: true, amount: true, assessment: true, debtors: { select: { citizenId: true } } },
  });
  await harness.db.feeNotice.update({ where: { id: issued.noticeId }, data: { isActive: false } });
  return bills;
}
