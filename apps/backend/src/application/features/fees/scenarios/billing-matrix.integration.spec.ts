import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { FEE_PAYER_PRESETS, type FeeMatrixBracket } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import type { RedisCacheService } from '../../../../infrastructure/cache/redis-cache.service';
import type { WhishGateway } from '../../../../domain/interfaces/whish-gateway.interface';
import type { AuditService } from '../../audit/audit.service';
import type { PaymentLedgerService } from '../payment-ledger.service';
import { feeServices, feeServicesInTenantScope } from '../fee-services.testing';
import { expectBills, type Harness, type NoticeSpec } from './expect-bills.testing';
import { buildTown } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * The billing regression matrix (BF-70, D3-491), slices 1 to 4: **each basis × each payer preset**, then unit types,
 * the place and one person (slice 3) and each of them under the other bases and the kinds of file (slice 4), on the whole test town, through the preview, the issue and the recurring run
 * (`expectBills`). The cells `billing-scenarios` already holds are not repeated here; docs/billing-charges-plan.md §12
 * lists the whole grid and which suite holds each cell.
 *
 * Every figure is worked out by hand from the payer table (D3, BF-20: `unitPayer` in shared `fee.schema.ts`) and the
 * town's facts (`town.testing.ts`), never copied from the engine. What each preset is, from `FEE_PAYER_PRESETS`:
 *
 * | preset | bearer | states charged |
 * |---|---|---|
 * | الشاغل الفعلي | OCCUPANT | every occupied state |
 * | المالك | OWNER | every state |
 * | المستأجرون فقط | OCCUPANT | RENTED |
 * | الشاغلون بتسامح فقط | OCCUPANT | FREE_OCCUPIED |
 * | الوحدات الشاغرة | OWNER | VACANT, UNDER_CONSTRUCTION |
 *
 * Never charged by any cell: H17 (uninhabitable: no fee of any kind, 2026-10-07), H30 (the mosque, exempt), H40
 * (an archived file), H16 (the co-owner beside a «مالك مسؤول»), H22 and H24 (a seller and a tenant who left), and land
 * and tents (no cell here ticks them). H38's building is unsurveyed: «تعذّر احتساب رسمه» in every cell (S6).
 *
 * Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`). Synthetic people only.
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_billing_matrix_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 300_000;

const BUILT = ['BUILDING', 'HOUSE'];
/** A preset's notice: its bearer and its states, as «من يدفع» stores them (`presetPatch`). */
const preset = (name: keyof typeof FEE_PAYER_PRESETS) => ({
  bearer: FEE_PAYER_PRESETS[name].bearer,
  unitStates: [...FEE_PAYER_PRESETS[name].unitStates],
});
const bracket = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'minArea' | 'maxArea' | 'amount'>) =>
  ({ labelAr: `الفئة ${row.code}`, unitTypes: ['APARTMENT'], levels: 1, ...row }) as FeeMatrixBracket;
/**
 * The one table every TIERED_AREA cell bills by: a flat under 100 m² is A, 100 m² and up is B (the boundary is the
 * upper bracket), a duplex its own scale, a shop (the pharmacy's base included) its own.
 */
const TIERED_TABLE = [
  bracket({ code: 'A', minArea: 0, maxArea: 100, amount: 1_000_000 }),
  bracket({ code: 'B', minArea: 100, maxArea: null, amount: 1_500_000 }),
  bracket({ code: 'D2', levels: 2, minArea: 0, maxArea: null, amount: 2_500_000 }),
  bracket({ code: 'S', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 3_000_000 }),
];
const tiered = { matrixBrackets: TIERED_TABLE };

describeIfDb('the billing matrix: each basis × each payer preset (BF-70, slices 1 to 5)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let harness: Harness;
  const notice = (spec: Omit<NoticeSpec, 'targetType'>): NoticeSpec => ({ targetType: 'BUILDING_CATEGORY', ...spec });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);

    const context = new TenantContextService();
    const scope = { tenantId: 'tenant-matrix', tenantSlug: 'matrix', schemaName: SCHEMA, prisma: db };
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
        { recordInTransaction: jest.fn(), record: jest.fn() } as unknown as AuditService,
      ),
      context,
      scope,
    );
    harness = { db, feeNotices, recurringBilling, town: await buildTown(db, 'matrix') };
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  // ───────────────  PER_UNIT × the three narrow presets  ───────────────

  it('PER_UNIT × «المستأجرون فقط»: the three tenants, and no owner', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, ...preset('TENANTS_ONLY') }),
      {
        own: {
          H03: 100_000, // b1-02's tenant
          H29: 100_000, // the pharmacy's tenant
          H32: 100_000, // the tenant of the estate's flat
        },
        // Not H18: his card says «مؤجرة» with no tenant behind it, so the flat is held for review, not rented.
        unassessable: ['H38'],
      },
    );
  });

  it('PER_UNIT × «الشاغلون بتسامح فقط»: the one free occupant', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, ...preset('FREE_OCCUPANTS_ONLY') }),
      { own: { H05: 100_000 }, unassessable: ['H38'] },
    );
  });

  it('PER_UNIT × «الوحدات الشاغرة»: the owners of the empty and unfinished flats, confirmed or not', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, ...preset('VACANT_UNITS') }),
      {
        own: {
          H07: 100_000, // vacant, confirmed
          // An owner-borne fee follows the deed and holds nothing (D8 is relief from an occupancy fee only):
          H08: 100_000, // vacant on the owner's word
          H09: 100_000, // under construction
          H25: 100_000, // vacant since its tenant H24 left
        },
        unassessable: ['H38'],
      },
    );
  });

  // ───────────────  The basis × bearer cells billing-scenarios does not hold  ───────────────

  it('PER_UNIT × «المالك»: every owned unit, the duplex at its factor, co-owners in parts', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, ...preset('OWNER') }),
      {
        own: {
          H01: 100_000,
          H02: 100_000, // the landlord, on the flat he lets
          H04: 100_000, // the owner, on the flat he lends
          H06: 100_000,
          H07: 100_000,
          H08: 100_000,
          H09: 100_000,
          H10: 180_000, // a duplex: 1.8 roofs (D28)
          H11: 50_000, // equal (D16)
          H12: 50_000,
          H13: 75_000, // أسهم 1800 / 600
          H14: 25_000,
          H15: 100_000, // «مالك مسؤول»
          H18: 100_000, // the review hold stops an occupancy fee only
          H23: 100_000,
          H25: 100_000,
          H26: 100_000,
          H27: 100_000, // the school's owner, an institution: only a FLAT notice spares one
          H28: 100_000,
          H31: 100_000, // the estate owns and pays («ورثة المرحوم»)
          H33: 100_000,
          H34: 100_000, // a house, one storey
          H35: 100_000, // a house known from its card
          H39: 100_000, // a shop known from its card
        },
        unassessable: ['H38'],
      },
    );
  });

  it('PER_AREA × «الشاغل الفعلي»: who occupies each unit, by its square metres', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, ...preset('ACTUAL_OCCUPANT') }),
      {
        own: {
          H01: 120_000,
          H03: 100_000, // the tenant
          H05: 90_000, // the free occupant
          H06: 110_000, // a seasonal home is its owner's
          H10: 150_000, // a duplex's whole area
          H11: 50_000,
          H12: 50_000,
          H13: 75_000,
          H14: 25_000,
          H15: 100_000,
          H23: 100_000,
          H26: 40_000,
          H27: 300_000,
          H29: 50_000,
          H32: 100_000,
          H33: 100_000,
          H34: 180_000,
          H35: 150_000,
          H39: 30_000,
        },
        // Held or let off: H07, H08, H09, H25 (empty or unfinished), H18 (under review).
        unassessable: ['H38'],
      },
    );
  });

  it('TIERED_AREA × «المالك»: each owned flat its bracket, empty ones too, co-owners in parts', async () => {
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, targetCategories: ['BUILDING'], ...tiered, ...preset('OWNER') }),
      {
        own: {
          H01: 1_500_000, // 120 m²: B
          H02: 1_500_000, // 100 m², on the boundary: B
          H04: 1_000_000, // 90 m²: A
          H06: 1_500_000, // 110 m²
          H07: 1_000_000, // 95 m², vacant: the owner pays an owner-borne fee
          H08: 1_000_000,
          H09: 1_500_000, // 130 m², under construction
          H10: 2_500_000, // the duplex's own scale
          H11: 750_000,
          H12: 750_000,
          H13: 1_125_000,
          H14: 375_000,
          H15: 1_500_000,
          H18: 1_000_000, // 85 m²
          H23: 1_500_000,
          H25: 1_500_000, // 100 m²
          H26: 3_000_000, // a shop
          H28: 3_000_000, // the pharmacy's owner, on its base, a shop
          H31: 1_500_000,
          H33: 1_500_000,
          H39: 3_000_000,
        },
        // The school (H27) is an office no bracket names: outside the table, not charged. Houses are not ticked.
        unassessable: ['H38'],
      },
    );
  });

  // ───────────────  Slice 2: PER_AREA × the three narrow presets  ───────────────
  // The same people as PER_UNIT's narrow cells, each billed by the square metres of the unit that brings them in.

  it('PER_AREA × «المستأجرون فقط»: the three tenants by their square metres', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, ...preset('TENANTS_ONLY') }),
      {
        own: {
          H03: 100_000, // b1-02, 100 m²
          H29: 50_000, // the pharmacy, 50 m²
          H32: 100_000, // b3-01, 100 m²
        },
        // Not H18: «مؤجرة» on his card with no tenant behind it is held, as under PER_UNIT.
        unassessable: ['H38'],
      },
    );
  });

  it('PER_AREA × «الشاغلون بتسامح فقط»: the free occupant by her square metres', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, ...preset('FREE_OCCUPANTS_ONLY') }),
      { own: { H05: 90_000 /* b1-03, 90 m² */ }, unassessable: ['H38'] },
    );
  });

  it('PER_AREA × «الوحدات الشاغرة»: the owners of the empty and unfinished flats by their square metres', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, ...preset('VACANT_UNITS') }),
      {
        own: {
          H07: 95_000, // b1-05, 95 m², vacant, confirmed
          H08: 95_000, // b1-06, 95 m², vacant on the owner's word: an owner-borne fee holds nothing (D8)
          H09: 130_000, // b1-07, 130 m², under construction
          H25: 100_000, // b1-16, 100 m², vacant since its tenant H24 left
        },
        unassessable: ['H38'],
      },
    );
  });

  // ───────────────  Slice 2: TIERED_AREA × the three narrow presets  ───────────────
  // The same people again, each billed the bracket of the unit that brings them in (`TIERED_TABLE`).

  it('TIERED_AREA × «المستأجرون فقط»: each tenant the bracket of the unit he rents', async () => {
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, targetCategories: ['BUILDING'], ...tiered, ...preset('TENANTS_ONLY') }),
      {
        own: {
          H03: 1_500_000, // 100 m², on the boundary: B
          H29: 3_000_000, // the pharmacy, on its base a shop: S
          H32: 1_500_000, // 100 m²: B
        },
        unassessable: ['H38'],
      },
    );
  });

  it('TIERED_AREA × «الشاغلون بتسامح فقط»: the free occupant the bracket of the flat she is lent', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'TIERED_AREA',
        amount: 0,
        targetCategories: ['BUILDING'],
        ...tiered,
        ...preset('FREE_OCCUPANTS_ONLY'),
      }),
      { own: { H05: 1_000_000 /* 90 m²: A */ }, unassessable: ['H38'] },
    );
  });

  it('TIERED_AREA × «الوحدات الشاغرة»: the owners of the empty and unfinished flats, each its bracket', async () => {
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, targetCategories: ['BUILDING'], ...tiered, ...preset('VACANT_UNITS') }),
      {
        own: {
          H07: 1_000_000, // 95 m²: A
          H08: 1_000_000, // 95 m²: A
          H09: 1_500_000, // 130 m²: B
          H25: 1_500_000, // 100 m², on the boundary: B
        },
        unassessable: ['H38'],
      },
    );
  });

  // ───────────────  Slice 2: FLAT × the three narrow presets (BF-77)  ───────────────
  // A FLAT fee aimed at built property falls once on each person who bears at least one unit the payer table puts in
  // scope (BF-21, 2026-10-08): the same people as PER_UNIT's narrow cells, each billed the flat amount once.
  //
  // No one here is «تعذّر احتساب رسمه», H38 included: FLAT prices no unit (`charge-plan.ts`, rule 6), so the
  // unit-pricing refusals (rule 8, `UNSURVEYED`) never arise. H38's card is only judged by its state, «يشغلها المالك»,
  // which none of these presets charges.
  //
  // `it.failing` until BF-77 (#375) lands: the issue bills these people, but the stored scope drops the states under
  // FLAT, so the recurring run bills every holder of a built unit for 2027. Run against #375's backend change, all
  // three pass (2026-12-07); the day it meets this branch they turn red: make them ordinary `it`.

  it.failing('FLAT × «المستأجرون فقط»: each tenant once (BF-77)', async () => {
    await expectBills(
      harness,
      notice({ basis: 'FLAT', amount: 100_000, targetCategories: BUILT, ...preset('TENANTS_ONLY') }),
      { own: { H03: 100_000, H29: 100_000, H32: 100_000 } },
    );
  });

  it.failing('FLAT × «الشاغلون بتسامح فقط»: the free occupant once (BF-77)', async () => {
    await expectBills(
      harness,
      notice({ basis: 'FLAT', amount: 100_000, targetCategories: BUILT, ...preset('FREE_OCCUPANTS_ONLY') }),
      { own: { H05: 100_000 } },
    );
  });

  it.failing('FLAT × «الوحدات الشاغرة»: each owner of an empty or unfinished flat once (BF-77)', async () => {
    await expectBills(
      harness,
      notice({ basis: 'FLAT', amount: 100_000, targetCategories: BUILT, ...preset('VACANT_UNITS') }),
      { own: { H07: 100_000, H08: 100_000, H09: 100_000, H25: 100_000 } },
    );
  });

  // ───────────────  Slice 3: unit types, the place, one person (BF-24, BF-25, BF-26)  ───────────────
  // docs/billing-charges-plan.md §5.1. A unit's type is its own (`unitTypeId`: the school, the pharmacy, the mosque), else
  // the system type of its base, so every other unit of the town is its base's «شقة», «محل», «منزل». Ticking a type
  // charges units of exactly that type. The place (sectors and pasted أرقام عقارات, one set of parcels) intersects the
  // kinds, the types and the states. Z1 holds parcels 101, 202, 408 and 409; Z2 holds 303, 404, 405, 406 and 407.
  //
  // H38's unsurveyed building has no unit and so no type: a notice aimed at types alone does not reach it, nor does a
  // place that leaves out its parcel (408, in Z1).

  it('«نوع الوحدة» «صيدلية»: the pharmacy alone, borne by its tenant', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, unitTypeIds: [harness.town.unitType('PHARMACY')], ...preset('ACTUAL_OCCUPANT') }),
      { own: { H29: 100_000 } },
    );
  });

  it('«نوع الوحدة» «محل», the system type: the shops nobody typed, the card-only one included, and not the pharmacy', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, unitTypeIds: [harness.town.unitType({ base: 'SHOP' })], ...preset('ACTUAL_OCCUPANT') }),
      {
        own: {
          H26: 100_000, // b2-shop, its owner runs it
          H39: 100_000, // a shop known only from its card: read as its base's system type
        },
        // Not H29: the pharmacy has a type of its own, so «محل» does not name it (BF-24, exactly that type).
      },
    );
  });

  it('«نوع الوحدة» «مدرسة» and «مسجد» under «المالك»: the school; the mosque stays exempt', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'PER_UNIT',
        amount: 100_000,
        unitTypeIds: [harness.town.unitType('SCHOOL'), harness.town.unitType('MOSQUE')],
        ...preset('OWNER'),
      }),
      // H27: the institution holding the school (only a FLAT notice spares institutions). Not H30: a place of worship
      // is exempt from every fee, whichever target names it.
      { own: { H27: 100_000 } },
    );
  });

  it('TIERED_AREA × «محل»: each shop on the shop bracket', async () => {
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, unitTypeIds: [harness.town.unitType({ base: 'SHOP' })], ...tiered, ...preset('ACTUAL_OCCUPANT') }),
      { own: { H26: 3_000_000, H39: 3_000_000 } }, // 40 m² and 30 m², both S
    );
  });

  it('a sector, Z2, × built property × «الشاغل الفعلي»: only what stands on its parcels', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, zoneIds: [harness.town.zone('Z2')], ...preset('ACTUAL_OCCUPANT') }),
      {
        own: {
          H32: 100_000, // b3-01's tenant (303)
          H33: 100_000, // a seasonal home is its owner's to pay (303)
          H34: 100_000, // the house through its census unit (404)
          H35: 100_000, // the house known only from its card (405)
        },
        // Not H31 (he lets b3-01), H40 (an archived file, b3-03), H36 and H37 (land and a tent: not built property).
      },
    );
  });

  it('pasted أرقام عقارات in Arabic digits, and one nobody holds, × «المالك»: parcel 202', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, propertyNumbers: ['٢٠٢', '999'], ...preset('OWNER') }),
      {
        // «٢٠٢» is 202 in its key form (`parcelNumberKey`). 999 is no building's and no card's: listed by the preview,
        // never refused (§5.1).
        own: {
          H26: 100_000, // the shop's owner
          H27: 100_000, // the school's institution
          H28: 100_000, // the pharmacy's owner, under «المالك»
        },
        // Not H30: the mosque is exempt.
      },
    );
  });

  it('a sector plus a pasted parcel, Z1 + 303, × «المستأجرون فقط»: the place is both, intersected with the state', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'PER_UNIT',
        amount: 100_000,
        targetCategories: BUILT,
        zoneIds: [harness.town.zone('Z1')],
        propertyNumbers: ['303'],
        ...preset('TENANTS_ONLY'),
      }),
      {
        own: {
          H03: 100_000, // b1-02 (101, Z1)
          H29: 100_000, // the pharmacy (202, Z1)
          H32: 100_000, // b3-01 (303, typed beside the sector)
        },
        unassessable: ['H38'], // 408 is in Z1, and its building is unsurveyed
      },
    );
  });

  it('FLAT × a sector, Z2: each person bearing a unit there, once', async () => {
    // The occupant's own states (no preset's list), so this cell reads the place alone, not BF-77's states.
    await expectBills(
      harness,
      notice({ basis: 'FLAT', bearer: 'OCCUPANT', amount: 100_000, targetCategories: BUILT, zoneIds: [harness.town.zone('Z2')] }),
      { own: { H32: 100_000, H33: 100_000, H34: 100_000, H35: 100_000 } },
    );
  });

  it('one person, H10, and the one unit chosen: the duplex at two levels', async () => {
    await expectBills(
      harness,
      { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H10', units: ['b1-08'] },
      { own: { H10: 180_000 } }, // two levels at the default factor 1.8 (D28)
    );
  });

  it('one person, H29, narrowed to «محل»: the base category keeps its wide meaning and reaches the pharmacy he rents', async () => {
    await expectBills(
      harness,
      { basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: 100_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H29', targetCategories: ['SHOP'] },
      { own: { H29: 100_000 } },
    );
  });

  it('one person, H28, narrowed to the type «صيدلية» under «المالك»: the pharmacy he owns', async () => {
    await expectBills(
      harness,
      {
        basis: 'PER_UNIT',
        amount: 100_000,
        targetType: 'INDIVIDUAL_CITIZEN',
        targetCitizen: 'H28',
        unitTypeIds: [harness.town.unitType('PHARMACY')],
        ...preset('OWNER'),
      },
      { own: { H28: 100_000 } },
    );
  });

  // ───────────────  Slice 4: each target × the other bases, a union and its intersection, the kinds of file  ───────────────
  // Slice 3 put each target through one or two bases; here the others. A type, a place or one person prices a unit the
  // same way the whole town does: PER_AREA by its square metres, TIERED_AREA by `TIERED_TABLE`, FLAT once per person
  // who bears a unit in scope (BF-21), whatever the unit. Categories and types are one union; the place intersects it.
  //
  // `residences` («نوع الإقامة», 0100) keeps the files of the kinds ticked, so H38, a resident, drops out of the
  // unassessable list with everyone else. A FLAT notice aimed at a category reaching an estate or an institution is not
  // pinned here: the rules say a FLAT notice to everyone never reaches one, and say nothing of a FLAT on a category
  // (docs/billing-charges-plan.md §12).

  it('PER_AREA × «صيدلية»: the pharmacy\'s tenant by its square metres', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, unitTypeIds: [harness.town.unitType('PHARMACY')], ...preset('ACTUAL_OCCUPANT') }),
      { own: { H29: 50_000 } }, // 50 m²
    );
  });

  it('TIERED_AREA × «صيدلية» × «المالك»: the pharmacy\'s owner, on the shop bracket of its base', async () => {
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, unitTypeIds: [harness.town.unitType('PHARMACY')], ...tiered, ...preset('OWNER') }),
      { own: { H28: 3_000_000 } }, // S: a bracket names the base, «محل», and the pharmacy's base is a shop
    );
  });

  it('FLAT × «محل», the system type: each shopkeeper once, and not the pharmacy\'s tenant', async () => {
    // The occupant's own states (no preset's list), as slice 3's FLAT × Z2, so the cell reads the type, not BF-77's states.
    await expectBills(
      harness,
      notice({ basis: 'FLAT', bearer: 'OCCUPANT', amount: 100_000, unitTypeIds: [harness.town.unitType({ base: 'SHOP' })] }),
      { own: { H26: 100_000, H39: 100_000 } },
    );
  });

  it('a category beside a type, «منزل» + «صيدلية»: the union, the houses and the pharmacy', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'PER_UNIT',
        amount: 100_000,
        targetCategories: ['HOUSE'],
        unitTypeIds: [harness.town.unitType('PHARMACY')],
        ...preset('ACTUAL_OCCUPANT'),
      }),
      {
        own: {
          H29: 100_000, // the pharmacy's tenant (202)
          H34: 100_000, // the house through its census unit, one storey (404)
          H35: 100_000, // the house known only from its card (405)
        },
        // Not H38: his card is a «مبنى», neither a house nor a pharmacy.
      },
    );
  });

  it('the same union in a sector, «منزل» + «صيدلية» in Z2: the place intersects it, and the pharmacy is in Z1', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'PER_UNIT',
        amount: 100_000,
        targetCategories: ['HOUSE'],
        unitTypeIds: [harness.town.unitType('PHARMACY')],
        zoneIds: [harness.town.zone('Z2')],
        ...preset('ACTUAL_OCCUPANT'),
      }),
      { own: { H34: 100_000, H35: 100_000 } },
    );
  });

  it('PER_AREA × a sector, Z2, × built property: what stands on its parcels, by its square metres', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, zoneIds: [harness.town.zone('Z2')], ...preset('ACTUAL_OCCUPANT') }),
      {
        own: {
          H32: 100_000, // b3-01's tenant, 100 m² (303)
          H33: 100_000, // b3-02, seasonal, the owner's, 100 m² (303)
          H34: 180_000, // the house, 180 m² (404)
          H35: 150_000, // the house from its card, 150 m² (405)
        },
      },
    );
  });

  it('TIERED_AREA × a sector, Z1, × «المالك»: each owned flat and shop there its bracket', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'TIERED_AREA',
        amount: 0,
        targetCategories: ['BUILDING'],
        zoneIds: [harness.town.zone('Z1')],
        ...tiered,
        ...preset('OWNER'),
      }),
      {
        own: {
          // Parcel 101 (B1): slice 1's TIERED_AREA × «المالك» figures.
          H01: 1_500_000,
          H02: 1_500_000,
          H04: 1_000_000,
          H06: 1_500_000,
          H07: 1_000_000,
          H08: 1_000_000,
          H09: 1_500_000,
          H10: 2_500_000,
          H11: 750_000,
          H12: 750_000,
          H13: 1_125_000,
          H14: 375_000,
          H15: 1_500_000,
          H18: 1_000_000,
          H23: 1_500_000,
          H25: 1_500_000,
          // Parcel 202 (B2): the shop and the pharmacy on S; the school is outside the table, the mosque exempt.
          H26: 3_000_000,
          H28: 3_000_000,
          // Parcel 409: the card-only shop.
          H39: 3_000_000,
        },
        // Not H31 nor H33: parcel 303 is in Z2. H38's 408 is in Z1, and unsurveyed.
        unassessable: ['H38'],
      },
    );
  });

  it('one person, H10, under FLAT with his duplex chosen: once, the flat amount, whatever its levels', async () => {
    await expectBills(
      harness,
      { basis: 'FLAT', bearer: 'OCCUPANT', amount: 100_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H10', units: ['b1-08'] },
      { own: { H10: 100_000 } }, // FLAT prices no unit, so no level factor (rule 6)
    );
  });

  it('one person, H13, under PER_AREA: her part by أسهم of the flat\'s square metres', async () => {
    await expectBills(
      harness,
      { basis: 'PER_AREA', bearer: 'OCCUPANT', amount: 1_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H13' },
      { own: { H13: 75_000 } }, // b1-10, 100 m², أسهم 1800 of 2400 (D16)
    );
  });

  it('one person, H11, under TIERED_AREA × «المالك»: his equal half of the flat\'s bracket', async () => {
    await expectBills(
      harness,
      {
        basis: 'TIERED_AREA',
        amount: 0,
        targetType: 'INDIVIDUAL_CITIZEN',
        targetCitizen: 'H11',
        ...tiered,
        ...preset('OWNER'),
      },
      { own: { H11: 750_000 } }, // b1-09, 100 m²: B, 1,500,000, half (D16)
    );
  });

  it('«نوع الإقامة» estates and institutions × built × «المالك»: the estate and the school; the mosque stays exempt', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'PER_UNIT',
        amount: 100_000,
        targetCategories: BUILT,
        residences: ['ESTATE', 'INSTITUTION'],
        ...preset('OWNER'),
      }),
      {
        own: {
          H27: 100_000, // the school's institution
          H31: 100_000, // «ورثة المرحوم», the estate owning b3-01
        },
        // Not H30: the mosque's waqf is an institution, and its mosque is exempt.
      },
    );
  });

  it('«نوع الإقامة» «غير مقيم» × built × «الشاغل الفعلي»: the non-resident owner of a seasonal home', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'PER_UNIT',
        amount: 100_000,
        targetCategories: BUILT,
        residences: ['NON_RESIDENT_OWNER'],
        ...preset('ACTUAL_OCCUPANT'),
      }),
      { own: { H33: 100_000 } }, // b3-02, seasonal: the owner's to pay
    );
  });

  // ───────────────  Slice 5: the narrow presets under a type, a place and one person  ───────────────
  // The narrow presets' people (slices 1 and 2) are few, and each sits somewhere known: the tenants H03 (b1-02, Z1),
  // H29 (the pharmacy, Z1) and H32 (b3-01, Z2); the free occupant H05 (b1-03, Z1); the owners of the empty and
  // unfinished flats H07, H08, H09 and H25, all on parcel 101 in Z1. FLAT stays out of this slice: its narrow presets
  // are `it.failing` until BF-77.

  it('«المستأجرون فقط» × «صيدلية»: the pharmacy\'s tenant', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, unitTypeIds: [harness.town.unitType('PHARMACY')], ...preset('TENANTS_ONLY') }),
      { own: { H29: 100_000 } },
    );
  });

  it('«الوحدات الشاغرة» × «شقة», the system type: the four empty or unfinished flats nobody typed', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, unitTypeIds: [harness.town.unitType({ base: 'APARTMENT' })], ...preset('VACANT_UNITS') }),
      { own: { H07: 100_000, H08: 100_000, H09: 100_000, H25: 100_000 } },
    );
  });

  it('«الشاغلون بتسامح فقط» × «شقة»: the free occupant of b1-03', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, unitTypeIds: [harness.town.unitType({ base: 'APARTMENT' })], ...preset('FREE_OCCUPANTS_ONLY') }),
      { own: { H05: 100_000 } },
    );
  });

  it('«المستأجرون فقط» × a sector, Z2, × built property: the tenant of the estate\'s flat alone', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, zoneIds: [harness.town.zone('Z2')], ...preset('TENANTS_ONLY') }),
      { own: { H32: 100_000 } },
    );
  });

  it('TIERED_AREA × «المستأجرون فقط» × Z2: b3-01\'s tenant on its bracket', async () => {
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, targetCategories: ['BUILDING'], zoneIds: [harness.town.zone('Z2')], ...tiered, ...preset('TENANTS_ONLY') }),
      { own: { H32: 1_500_000 } }, // 100 m²: B
    );
  });

  it('«الشاغلون بتسامح فقط» × a sector, Z1, × built property: H05', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, zoneIds: [harness.town.zone('Z1')], ...preset('FREE_OCCUPANTS_ONLY') }),
      { own: { H05: 90_000 }, unassessable: ['H38'] }, // b1-03, 90 m²; H38's uncounted building stands in Z1
    );
  });

  it('«الوحدات الشاغرة» × pasted parcel 101 × built property: the four owners, and H38\'s uncounted building is on another parcel', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_UNIT', amount: 100_000, targetCategories: BUILT, propertyNumbers: ['101'], ...preset('VACANT_UNITS') }),
      { own: { H07: 100_000, H08: 100_000, H09: 100_000, H25: 100_000 } },
    );
  });

  it('one person, H03, × «المستأجرون فقط»: the flat he rents', async () => {
    await expectBills(
      harness,
      { basis: 'PER_UNIT', amount: 100_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H03', ...preset('TENANTS_ONLY') },
      { own: { H03: 100_000 } },
    );
  });

  it('one person, H05, × «الشاغلون بتسامح فقط»: the flat she is lent', async () => {
    await expectBills(
      harness,
      { basis: 'PER_UNIT', amount: 100_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H05', ...preset('FREE_OCCUPANTS_ONLY') },
      { own: { H05: 100_000 } },
    );
  });

  it('one person, H09, × «الوحدات الشاغرة» under PER_AREA: the unfinished flat by its square metres', async () => {
    await expectBills(
      harness,
      { basis: 'PER_AREA', amount: 1_000, targetType: 'INDIVIDUAL_CITIZEN', targetCitizen: 'H09', ...preset('VACANT_UNITS') },
      { own: { H09: 130_000 } }, // b1-07, 130 m²
    );
  });

  // ───────────────  Slice 5: each frequency, with a fee type and without  ───────────────
  // One audience every time, «المستأجرون فقط» on built property (H03, H29, H32), so only the period moves: issued for
  // the period holding 31 March 2026 and run for the one holding 15 April 2027 (2026 → 2027, 2026-03 → 2027-04,
  // 2026-H1 → 2027-H1); a one-off notice is never run again. A cell with a fee type gets a type of its own, of its
  // frequency, so D14 (once per unit per type per period) never reaches across cells. H38's uncounted building is
  // «تعذّر احتساب رسمه» in each, as in every built-property cell.

  const typeOf = async (frequency: 'ONCE' | 'MONTHLY' | 'HALF_YEARLY' | 'ANNUALLY') =>
    (
      await db.feeType.create({
        data: { nameAr: `نوع ${frequency} ${Math.random().toString(36).slice(2, 8)}`, frequency },
        select: { id: true },
      })
    ).id;
  const TENANTS = { H03: 100_000, H29: 100_000, H32: 100_000 };

  for (const frequency of ['ONCE', 'MONTHLY', 'HALF_YEARLY', 'ANNUALLY'] as const) {
    for (const typed of [false, true]) {
      it(`PER_UNIT × «المستأجرون فقط» × ${frequency} ${typed ? 'with' : 'without'} a fee type: the three tenants each period`, async () => {
        await expectBills(
          harness,
          notice({
            basis: 'PER_UNIT',
            amount: 100_000,
            targetCategories: BUILT,
            frequency,
            ...(typed ? { feeTypeId: await typeOf(frequency) } : {}),
            ...preset('TENANTS_ONLY'),
          }),
          { own: TENANTS, unassessable: ['H38'] },
        );
      });
    }
  }

  it('PER_AREA × «المستأجرون فقط» × MONTHLY with a fee type: each tenant by square metres, each month', async () => {
    await expectBills(
      harness,
      notice({ basis: 'PER_AREA', amount: 1_000, targetCategories: BUILT, frequency: 'MONTHLY', feeTypeId: await typeOf('MONTHLY'), ...preset('TENANTS_ONLY') }),
      { own: { H03: 100_000, H29: 50_000, H32: 100_000 }, unassessable: ['H38'] },
    );
  });

  it('TIERED_AREA × «المستأجرون فقط» × HALF_YEARLY with a fee type: each tenant his bracket, each half', async () => {
    await expectBills(
      harness,
      notice({
        basis: 'TIERED_AREA',
        amount: 0,
        targetCategories: ['BUILDING'],
        frequency: 'HALF_YEARLY',
        feeTypeId: await typeOf('HALF_YEARLY'),
        ...tiered,
        ...preset('TENANTS_ONLY'),
      }),
      { own: { H03: 1_500_000, H29: 3_000_000, H32: 1_500_000 }, unassessable: ['H38'] }, // 100 m² B; the pharmacy on its base, a shop; 100 m² B
    );
  });

  it('FLAT × «صيدلية» × ONCE with a fee type: its tenant once, and never again', async () => {
    await expectBills(
      harness,
      notice({ basis: 'FLAT', amount: 100_000, unitTypeIds: [harness.town.unitType('PHARMACY')], frequency: 'ONCE', feeTypeId: await typeOf('ONCE'), ...preset('ACTUAL_OCCUPANT') }),
      { own: { H29: 100_000 } },
    );
  });
});

