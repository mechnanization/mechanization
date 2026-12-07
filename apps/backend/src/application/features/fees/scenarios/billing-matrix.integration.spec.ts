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
 * The billing regression matrix (BF-70, D3-491), first slice: **each basis × each payer preset**, on the whole test
 * town, through the preview, the issue and the recurring run (`expectBills`). The cells `billing-scenarios` already
 * holds are not repeated here; docs/billing-charges-plan.md §12 lists the whole grid and which suite holds each cell.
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

describeIfDb('the billing matrix: each basis × each payer preset (BF-70, slice 1)', () => {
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
    const table = [
      bracket({ code: 'A', minArea: 0, maxArea: 100, amount: 1_000_000 }),
      bracket({ code: 'B', minArea: 100, maxArea: null, amount: 1_500_000 }),
      bracket({ code: 'D2', levels: 2, minArea: 0, maxArea: null, amount: 2_500_000 }),
      bracket({ code: 'S', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 3_000_000 }),
    ];
    await expectBills(
      harness,
      notice({ basis: 'TIERED_AREA', amount: 0, targetCategories: ['BUILDING'], matrixBrackets: table, ...preset('OWNER') }),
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
});
