import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { CreateFeeNotice, FeeMatrixBracket } from '@mechanization/shared-schemas';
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

  it('TIERED_AREA on buildings: each flat its bracket, co-owned flats as one shared bill (D5)', async () => {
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
          H23: 1_500_000,
          H26: 3_000_000,
          H29: 3_000_000, // a pharmacy is billed on its base, a shop
          H32: 1_500_000,
          H33: 1_500_000,
          H39: 3_000_000,
        },
        shared: {
          'b1-09': { amount: 1_500_000, debtors: ['H11', 'H12'] },
          'b1-10': { amount: 1_500_000, debtors: ['H13', 'H14'] },
          // «مالك مسؤول» too: one shared bill, and the responsible owner is not its only debtor (D5, confirmed 2026-10-27).
          'b1-11': { amount: 1_500_000, debtors: ['H15', 'H16'] },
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

  // ─────────  Known gaps: each red the day its sprint ticket fixes it  ─────────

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

  it.failing("three equal co-owners' parts add up to the whole unit's fee (BF-11, D16, audit finding 14)", async () => {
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

  it.failing('a flat sold mid-period is not charged again to its buyer that period (BF-12, D14, audit finding 2)', async () => {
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
