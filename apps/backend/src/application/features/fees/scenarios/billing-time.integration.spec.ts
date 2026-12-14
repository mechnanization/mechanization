import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import { EventEmitter2 as Emitter } from '@nestjs/event-emitter';
import { feeScopeWarnings, type CreateFeeNotice } from '@mechanization/shared-schemas';
import { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';
import { TenantContextService } from '../../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../../infrastructure/prisma/tenant-test-client';
import { PrismaAuditRepository } from '../../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../../audit/audit.service';
import { FeeExemptionService } from '../../buildings/fee-exemption.service';
import { CitizenMergeService } from '../../citizens/citizen-merge.service';
import { CitizenProfileService } from '../../reporting/citizen-profile.service';
import { BuildingsService } from '../../buildings/buildings.service';
import { DashboardStatsService } from '../../reporting/dashboard-stats/dashboard-stats.service';
import { ReportingService } from '../../reporting/reporting.service';
import { TreasuryLedgerService } from '../../treasury/treasury-ledger.service';
import { feeServices, feeServicesInTenantScope, type FeeServices } from '../fee-services.testing';
import { PaymentLedgerService, type LedgerAudit } from '../payment-ledger.service';
import { ledgerBreaches, owedBreaches, truthOf } from './ledger-invariants.testing';
import { buildTown, extendTown, type Town } from './town.testing';
import { throwawayDatabaseUrl } from './throwaway-database.testing';

/**
 * BF-70 «Time» (D3-491): thirteen months of a town's life, January 2026 to January 2027, under a monthly notice
 * run on the 5th of each month, with each month's change written before its run the way the register writes it:
 *
 *   Feb  nothing (the base month after the issue)     Aug  a flat found «غير صالحة للسكن»
 *   Mar  a new tenant in an owner's flat               Sep  the exemption lifted; a building's unit newly surveyed
 *   Apr  an exemption granted                          Oct  the flat re-inspected, habitable again
 *   May  a tenant leaves owing                         Nov  two files of one person merged («دمج ملفين»)
 *   Jun  an office retyped «مسجد»; two flats sold      Dec  a file archived
 *   Jul  a co-owner added                              Jan  2026's vacancy confirmation lapses on 31 December
 *
 * Every month the preview is taken before the run and must say what the run then did; the bills of the month are
 * checked against hand-written expectations; and the invariants (`ledger-invariants.testing.ts`) hold after every
 * step. A monthly notice keeps each month's expectation free of the months-left rule (BF-84), which an annual
 * notice would bring in when a flat becomes habitable again mid-year. The two sales are under an annual notice
 * borne by the owner, one seller having paid the year and the other not.
 *
 * Expectations are worked out by hand from docs/billing-charges-plan.md (D14 once per unit per type per period,
 * D15 the liable person never changes, D16 co-owners' parts, BF-20 the payer table, BF-2A vacancy by the year),
 * the exemption judged on the period's first day (`billingDayOfPeriod`), the review hold, and «دمج ملفين» moving
 * charges (BF-14). Synthetic people only.
 *
 * Runs only against a throwaway Postgres 17 (`throwawayDatabaseUrl`).
 */
const TEST_DATABASE_URL = throwawayDatabaseUrl();
const SCHEMA = 'tenant_billing_time_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(180_000);
const SETUP_TIMEOUT_MS = 300_000;

const RATE = 10_000;
const OFFICE_RATE = 5_000;
const SALE_RATE = 50_000;
const PERIODS = [
  '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07',
  '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01',
] as const;
type Period = (typeof PERIODS)[number];

/** The last day of a month: a notice first due on the 31st falls due on each month's last day (clamped). */
const dueIn = (period: Period) => {
  const [year, month] = period.split('-').map(Number);
  return `${period}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`;
};
/** A change is made on the 1st, before the month's run on the 5th. */
const firstOf = (period: Period) => new Date(`${period}-01T08:00:00.000Z`);

/**
 * Who the monthly notice charges for each month, by household, hand-worked. Ten flats on parcel 950 and a building
 * on 951 the census had not counted until September.
 */
const BEFORE = { 'T-LANDLORD': RATE, 'T-TENANT2': RATE, 'T-OFFICE': RATE, 'T-CO1': RATE, 'T-EXEMPT': RATE, 'T-DAMAGE': RATE, 'T-DUP2': RATE, 'T-ARCH': RATE };
const MONTHLY: Record<Period, Record<string, number>> = {
  // The owner lives in t-let; the tenant of t-leave pays; t-vacant is proven empty for 2026; parcel 951 has no unit.
  '2026-01': BEFORE,
  '2026-02': BEFORE,
  // Mar: t-let let from the 1st, so its tenant pays, not the owner (BF-20).
  '2026-03': { ...without(BEFORE, 'T-LANDLORD'), 'T-TENANT1': RATE },
  // Apr: t-exempt exempt from 1 April (judged on the period's first day).
  '2026-04': without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-EXEMPT'),
  // May: the tenant of t-leave left on the 1st, owing March and April's; the flat is empty and nobody proved it: held.
  '2026-05': without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-EXEMPT', 'T-TENANT2'),
  // Jun: t-office is a «مسجد» now, still a flat on a «مبنى» card: the monthly notice still charges it.
  '2026-06': without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-EXEMPT', 'T-TENANT2'),
  // Jul: a second owner of t-coown, EQUAL by default (D16): half each.
  '2026-07': { ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-EXEMPT', 'T-TENANT2'), 'T-CO1': RATE / 2, 'T-CO2': RATE / 2 },
  // Aug: t-damage «غير صالحة للسكن»: no fee of any kind.
  '2026-08': { ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-EXEMPT', 'T-TENANT2', 'T-DAMAGE'), 'T-CO1': RATE / 2, 'T-CO2': RATE / 2 },
  // Sep: the exemption lifted; parcel 951's unit counted, its owner in it all along.
  '2026-09': {
    ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-TENANT2', 'T-DAMAGE'),
    'T-CO1': RATE / 2,
    'T-CO2': RATE / 2,
    'T-SURVEY': RATE,
  },
  // Oct: t-damage re-inspected, habitable: charged again.
  '2026-10': { ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-TENANT2'), 'T-CO1': RATE / 2, 'T-CO2': RATE / 2, 'T-SURVEY': RATE },
  // Nov: T-DUP2's file merged into T-DUP1's: the flat is T-DUP1's.
  '2026-11': {
    ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-TENANT2', 'T-DUP2'),
    'T-CO1': RATE / 2,
    'T-CO2': RATE / 2,
    'T-SURVEY': RATE,
    'T-DUP1': RATE,
  },
  // Dec: T-ARCH's file archived: an archived file takes no new fees.
  '2026-12': {
    ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-TENANT2', 'T-DUP2', 'T-ARCH'),
    'T-CO1': RATE / 2,
    'T-CO2': RATE / 2,
    'T-SURVEY': RATE,
    'T-DUP1': RATE,
  },
  // Jan 2027: as December. t-vacant's 2026 confirmation lapsed on 31 December: held, still charged to nobody.
  '2027-01': {
    ...without({ ...BEFORE, 'T-TENANT1': RATE }, 'T-LANDLORD', 'T-TENANT2', 'T-DUP2', 'T-ARCH'),
    'T-CO1': RATE / 2,
    'T-CO2': RATE / 2,
    'T-SURVEY': RATE,
    'T-DUP1': RATE,
  },
};

/** What the preview reports not charged, per month: hand-worked from the same changes. */
interface NotCharged {
  heldUnits: number;
  uninhabitableUnits: number;
  feeExemptUnits: number;
  outOfScopeUnits: number;
  unassessable: string[];
}
const NOT_CHARGED = (period: Period): NotCharged => {
  const at = PERIODS.indexOf(period);
  const from = (p: Period) => at >= PERIODS.indexOf(p);
  const until = (p: Period) => at < PERIODS.indexOf(p);
  return {
    // t-leave from May (an empty flat nobody proved), t-vacant from January 2027 (its proof lapsed).
    heldUnits: (from('2026-05') ? 1 : 0) + (from('2027-01') ? 1 : 0),
    uninhabitableUnits: from('2026-08') && until('2026-10') ? 1 : 0,
    feeExemptUnits: from('2026-04') && until('2026-09') ? 1 : 0,
    // t-vacant, confirmed empty in 2026: not a state an occupancy fee charges.
    outOfScopeUnits: until('2027-01') ? 1 : 0,
    // A «مبنى» card on a building whose units nobody has counted: nothing to price.
    unassessable: until('2026-09') ? ['T-SURVEY'] : [],
  };
};

/** The «مكتب» notice: t-office until it is a «مسجد» in June. */
const OFFICE = (period: Period): Record<string, number> => (PERIODS.indexOf(period) < PERIODS.indexOf('2026-06') ? { 'T-OFFICE': OFFICE_RATE } : {});

function without<T extends Record<string, number>>(record: T, ...keys: string[]): Record<string, number> {
  return Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)));
}
const sorted = (record: Record<string, number>) => Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));

describeIfDb('thirteen months of a town, each month checked (BF-70 «Time»)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let services: FeeServices;
  let payments: PaymentLedgerService;
  let profiles: CitizenProfileService;
  let reporting: ReportingService;
  let exemptions: FeeExemptionService;
  let merges: CitizenMergeService;
  let town: Town;
  let surveyedUnitId: string | null = null;
  const notices = { monthly: '', office: '', sale: '' };
  const scope = () => ({ tenantId: 'tenant-time', tenantSlug: 'time', schemaName: SCHEMA, prisma: db });
  const within = <T>(work: () => Promise<T>): Promise<T> => context.run(scope(), work);
  const actor = () => ({ id: town.clerkId, role: 'SUPER_ADMIN' as const });

  const audit =
    (billId: string): LedgerAudit =>
    (movement) => ({
      actorId: town.clerkId,
      actorType: 'STAFF',
      action: 'PAYMENT_CONFIRMED',
      entityType: 'Payment',
      entityId: billId,
      after: { receiptNumber: movement.receiptNumber, amount: movement.received },
    });
  /** Cash at the counter. The bills are written today, so a receipt cannot be dated in the simulated month. */
  const cash = (billId: string, amount: number) =>
    within(() => payments.record({ audit: audit(billId), paymentId: billId, amount, method: 'CASH', recordedById: town.clerkId }));

  const input = (spec: {
    title: string;
    basis: 'PER_UNIT';
    bearer: 'OCCUPANT' | 'OWNER';
    amount: number;
    frequency: 'MONTHLY' | 'ANNUALLY';
    dueDate: string;
    targetCategories?: string[];
    unitTypeIds?: string[];
    propertyNumbers: string[];
  }) =>
    ({
      ...spec,
      targetType: 'BUILDING_CATEGORY',
      acknowledgedWarnings: feeScopeWarnings({ basis: spec.basis, bearer: spec.bearer }),
    }) as unknown as CreateFeeNotice;
  const monthlyInput = (dueDate: string) =>
    input({ title: 'رسم شهري', basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: RATE, frequency: 'MONTHLY', dueDate, targetCategories: ['BUILDING'], propertyNumbers: ['950', '951'] });

  /** Each person's bill of a notice for a period, by household. */
  const billed = async (noticeId: string, periodKey: string) => {
    const bills = await db.citizenPayment.findMany({
      where: { feeNoticeId: noticeId, periodKey, paymentStatus: { not: 'CANCELLED' } },
      select: { id: true, citizenId: true, amount: true },
    });
    return {
      own: sorted(Object.fromEntries(bills.map((bill) => [town.household(bill.citizenId!), Number(bill.amount)]))),
      ids: new Map(bills.map((bill) => [town.household(bill.citizenId!), bill.id])),
    };
  };

  // ───────────── the register's writes, row for row ─────────────

  const registrationOf = async (household: string) =>
    (await db.registration.findFirstOrThrow({ where: { citizenId: town.citizen(household) }, select: { id: true } })).id;
  const parcelOf = async (unitId: string) =>
    (await db.unit.findUniqueOrThrow({ where: { id: unitId }, select: { unitArea: true, unitType: true, building: { select: { id: true, parcelNumber: true } } } }));
  /** The holder's own card line for the unit. */
  const lineOf = (unitId: string, household: string) => ({
    unitId,
    endedAt: null,
    propertyEntry: { registration: { citizenId: town.citizen(household) }, endedAt: null },
  });
  /** A new spell and its card with one line, as the census and the citizen form write them together. */
  const holds = async (unitId: string, household: string, role: 'OWNER' | 'TENANT', at: Date) => {
    const unit = await parcelOf(unitId);
    const registrationId = await registrationOf(household);
    await db.unitOccupancy.create({ data: { unitId, citizenId: town.citizen(household), role, fromDate: at, registrationId } });
    await db.propertyEntry.create({
      data: {
        registrationId,
        occupancyType: role,
        propertyType: 'BUILDING',
        propertyNumber: unit.building.parcelNumber,
        buildingId: unit.building.id,
        units: { create: { unitType: unit.unitType, floor: '1', unitArea: unit.unitArea, unitStatus: role === 'OWNER' ? 'OWNER_OCCUPIED' : null, unitId } },
      },
    });
  };
  /** A spell ends, and its card and line with it. */
  const leaves = async (unitId: string, household: string, endReason: 'MOVED_OUT' | 'OWNERSHIP_TRANSFERRED', at: Date) => {
    await db.unitOccupancy.updateMany({ where: { unitId, citizenId: town.citizen(household), toDate: null }, data: { toDate: at, endReason } });
    const lines = await db.buildingUnit.findMany({ where: lineOf(unitId, household), select: { id: true, propertyEntryId: true } });
    await db.buildingUnit.updateMany({ where: { id: { in: lines.map((line) => line.id) } }, data: { endedAt: at } });
    await db.propertyEntry.updateMany({ where: { id: { in: lines.map((line) => line.propertyEntryId) } }, data: { endedAt: at, endReason } });
  };
  /** «حالة الوحدة» on the census unit and on its owner's card line. */
  const status = async (unitId: string, owner: string, unitStatus: 'RENTED' | 'VACANT' | 'OWNER_OCCUPIED') => {
    await db.unit.update({ where: { id: unitId }, data: { unitStatus } });
    await db.buildingUnit.updateMany({ where: lineOf(unitId, owner), data: { unitStatus } });
  };

  const CHANGES: Partial<Record<Period, () => Promise<void>>> = {
    '2026-03': async () => {
      await holds(town.unit('t-let'), 'T-TENANT1', 'TENANT', firstOf('2026-03'));
      await status(town.unit('t-let'), 'T-LANDLORD', 'RENTED');
    },
    '2026-04': async () => {
      await within(() =>
        exemptions.set(town.unit('t-exempt'), { reason: 'PUBLIC_FACILITY', decisionRef: '4/2026' } as never, actor()),
      );
      // The seller who pays the year pays it now.
      const sale = await billed(notices.sale, '2026');
      await cash(sale.ids.get('T-SELLER-PAID')!, SALE_RATE);
    },
    '2026-05': async () => {
      await leaves(town.unit('t-leave'), 'T-TENANT2', 'MOVED_OUT', firstOf('2026-05'));
      await status(town.unit('t-leave'), 'T-OWNER2', 'VACANT');
    },
    '2026-06': async () => {
      // «مكتب» → «مسجد», on the census unit and the owner's line (BF-23).
      const mosque = await db.unitTypeEntry.findUniqueOrThrow({ where: { id: town.unitType('MOSQUE') }, select: { id: true, baseType: true } });
      await db.unit.update({ where: { id: town.unit('t-office') }, data: { unitTypeId: mosque.id, unitType: mosque.baseType as never } });
      await db.buildingUnit.updateMany({ where: lineOf(town.unit('t-office'), 'T-OFFICE'), data: { unitTypeId: mosque.id, unitType: mosque.baseType as never } });
      // Both flats of parcel 952 sold to one buyer.
      for (const [unit, seller] of [['t-sold-paid', 'T-SELLER-PAID'], ['t-sold-owes', 'T-SELLER-OWES']] as const) {
        await leaves(town.unit(unit), seller, 'OWNERSHIP_TRANSFERRED', firstOf('2026-06'));
        await holds(town.unit(unit), 'T-BUYER', 'OWNER', firstOf('2026-06'));
      }
    },
    '2026-07': async () => {
      await holds(town.unit('t-coown'), 'T-CO2', 'OWNER', firstOf('2026-07'));
      await db.unit.update({ where: { id: town.unit('t-coown') }, data: { ownerBillingMode: 'EQUAL' } });
    },
    '2026-08': async () => {
      await db.damageAssessment.create({
        data: { unitId: town.unit('t-damage'), level: 'RESTRICTED_USE', habitable: false, assessedAt: firstOf('2026-08'), assessedById: town.clerkId },
      });
    },
    '2026-09': async () => {
      await within(() =>
        exemptions.set(town.unit('t-exempt'), { reason: null, liftReason: 'زال سبب الإعفاء بقرار المجلس' } as never, actor()),
      );
      // The census counts parcel 951's building: one flat, its owner's card gains the line.
      const at = firstOf('2026-09');
      const building = await db.building.findFirstOrThrow({ where: { parcelNumber: '951' }, select: { id: true } });
      await db.building.update({ where: { id: building.id }, data: { unitsTotal: 1, unitsSurveyed: 1 } });
      const unit = await db.unit.create({
        data: {
          buildingId: building.id,
          floor: 1,
          sequence: 1,
          unitCode: '0101',
          unitType: 'APARTMENT',
          unitArea: 100,
          levels: 1,
          unitStatus: 'OWNER_OCCUPIED',
          surveyStatus: 'COMPLETE',
          createdAt: at,
        },
        select: { id: true },
      });
      surveyedUnitId = unit.id;
      const card = await db.propertyEntry.findFirstOrThrow({
        where: { propertyNumber: '951', registration: { citizenId: town.citizen('T-SURVEY') } },
        select: { id: true, registrationId: true },
      });
      await db.buildingUnit.create({
        data: { propertyEntryId: card.id, unitType: 'APARTMENT', floor: '1', unitArea: 100, unitStatus: 'OWNER_OCCUPIED', unitId: unit.id },
      });
      await db.unitOccupancy.create({
        data: { unitId: unit.id, citizenId: town.citizen('T-SURVEY'), role: 'OWNER', fromDate: at, registrationId: card.registrationId },
      });
    },
    '2026-10': async () => {
      await db.damageAssessment.create({
        data: { unitId: town.unit('t-damage'), level: 'SAFE_MINOR_DAMAGE', habitable: true, assessedAt: firstOf('2026-10'), assessedById: town.clerkId },
      });
    },
    '2026-11': async () => {
      const keepId = town.citizen('T-DUP1');
      const absorbId = town.citizen('T-DUP2');
      const preview = await within(() => merges.preview({ keepId, absorbId }));
      await within(() =>
        merges.merge({
          keepId,
          absorbId,
          reason: 'الشخص نفسه — ملف مكرر',
          expected: { keep: preview.keep.version, absorb: preview.absorb.version },
          tenantSlug: 'time',
          actor: actor(),
        }),
      );
    },
    '2026-12': async () => {
      await db.user.update({ where: { id: town.citizen('T-ARCH') }, data: { isActive: false } });
    },
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();

    const auditService = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    payments = new PaymentLedgerService(context, auditService, new TreasuryLedgerService(context));
    const cache = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      invalidatePrefix: jest.fn().mockResolvedValue(undefined),
    } as never;
    const events = { emit: jest.fn() } as unknown as EventEmitter2;
    services = feeServicesInTenantScope(feeServices(context, events, {} as never, cache, payments, auditService), context, scope());
    profiles = new CitizenProfileService(context, cache, { getOrThrow: () => 60 } as never);
    reporting = new ReportingService(
      context,
      events,
      cache,
      { getOrThrow: () => 60 } as never,
      new DashboardStatsService(context, new BuildingsService(context, events)),
    );
    exemptions = new FeeExemptionService(context, auditService, new Emitter());
    merges = new CitizenMergeService(context, new Emitter(), auditService);
    await db.systemSettings.create({ data: { baseCurrency: 'LBP' } });

    town = await buildTown(db, 'time');
    const owns = (household: string) => [{ household }];
    await extendTown(town, {
      households: [
        ['T-LANDLORD', 'سامي', 'حداد'],
        ['T-TENANT1', 'رائد', 'خوري'],
        ['T-OWNER2', 'نبيل', 'عون'],
        ['T-TENANT2', 'فادي', 'مراد'],
        ['T-OFFICE', 'هادي', 'زين'],
        ['T-CO1', 'منى', 'بركات'],
        ['T-CO2', 'سلمى', 'بركات'],
        ['T-EXEMPT', 'جمعية', 'الخير'],
        ['T-DAMAGE', 'كمال', 'شمس'],
        ['T-VACANT', 'وسيم', 'نور'],
        ['T-DUP1', 'طارق', 'يونس'],
        ['T-DUP2', 'طارق', 'يونس'],
        ['T-ARCH', 'إيلي', 'ضاهر'],
        ['T-SURVEY', 'غسان', 'حمدان'],
        ['T-SELLER-PAID', 'أمين', 'فرح'],
        ['T-SELLER-OWES', 'مازن', 'فرح'],
        ['T-BUYER', 'ريم', 'سليمان'],
      ].map(([key, firstName, lastName]) => ({ key, firstName, lastName })),
      buildings: [
        {
          key: 'B-T950',
          parcel: '950',
          zone: 'Z1',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 't-let', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-LANDLORD') },
            { key: 't-leave', unitType: 'APARTMENT', area: 100, status: 'RENTED', owners: owns('T-OWNER2'), occupants: [{ household: 'T-TENANT2', role: 'TENANT' }] },
            { key: 't-office', unitType: 'OFFICE', area: 50, status: 'OWNER_OCCUPIED', owners: owns('T-OFFICE') },
            { key: 't-coown', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-CO1') },
            { key: 't-exempt', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-EXEMPT') },
            { key: 't-damage', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-DAMAGE') },
            // Confirmed empty on 10 January 2026: 2026's proof, lapsing on 31 December (BF-2A).
            { key: 't-vacant', unitType: 'APARTMENT', area: 100, status: 'VACANT', owners: owns('T-VACANT'), vacancyConfirmed: true },
            { key: 't-merge', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-DUP2') },
            { key: 't-archive', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-ARCH') },
          ],
        },
        {
          key: 'B-T952',
          parcel: '952',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [
            { key: 't-sold-paid', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-SELLER-PAID') },
            { key: 't-sold-owes', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: owns('T-SELLER-OWES') },
          ],
        },
      ],
      // A «مبنى» card on a building the census has not counted: surveyed in September.
      cardOnly: [{ key: 't-survey', household: 'T-SURVEY', propertyType: 'BUILDING', parcel: '951', zone: 'Z1', unitType: null, area: 0, unsurveyed: true }],
    });
    // The duplicate was filed a month after the first file, as two filings of one person are: never the same instant.
    await db.registration.updateMany({ where: { citizenId: town.citizen('T-DUP2') }, data: { submittedAt: new Date('2025-07-01T08:00:00.000Z') } });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  for (const period of PERIODS) {
    it(`${period}: the preview, the bills and the invariants`, async () => {
      await CHANGES[period]?.();

      const preview = await services.feeNotices.previewNotice(monthlyInput(dueIn(period)));
      if (period === '2026-01') {
        const issue = (body: CreateFeeNotice) => services.feeNotices.issue({ ...body, clientRequestId: randomUUID() }, actor());
        notices.monthly = (await issue(monthlyInput('2026-01-31'))).noticeId;
        notices.office = (
          await issue(
            input({ title: 'رسم المكاتب', basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: OFFICE_RATE, frequency: 'MONTHLY', dueDate: '2026-01-31', unitTypeIds: [town.unitType({ base: 'OFFICE' })], propertyNumbers: ['950'] }),
          )
        ).noticeId;
        notices.sale = (
          await issue(
            input({ title: 'رسم سنوي على المالك', basis: 'PER_UNIT', bearer: 'OWNER', amount: SALE_RATE, frequency: 'ANNUALLY', dueDate: '2026-03-31', targetCategories: ['BUILDING'], propertyNumbers: ['952'] }),
          )
        ).noticeId;
      } else {
        await services.recurringBilling.runRecurringBilling(new Date(`${period}-05T02:00:00.000Z`));
      }

      const monthly = await billed(notices.monthly, period);
      const office = await billed(notices.office, period);
      const sale = await billed(notices.sale, '2026');
      expect({ monthly: monthly.own, office: office.own, sale2026: sale.own }).toEqual({
        monthly: sorted(MONTHLY[period]),
        office: sorted(OFFICE(period)),
        // The year stays the sellers' (D15); the buyer is not charged again for it (D14).
        sale2026: sorted({ 'T-SELLER-PAID': SALE_RATE, 'T-SELLER-OWES': SALE_RATE }),
      });
      if (period === '2027-01') {
        // 2027 is the buyer's, one bill for both flats.
        expect((await billed(notices.sale, '2027')).own).toEqual({ 'T-BUYER': 2 * SALE_RATE });
      }

      // The preview, taken before the month's run, said what the run then did.
      const want = NOT_CHARGED(period);
      expect({
        billedCitizens: preview.billedCitizens,
        expectedRevenue: preview.expectedRevenue,
        heldUnits: preview.notCharged.heldUnits,
        uninhabitableUnits: preview.notCharged.uninhabitableUnits,
        feeExemptUnits: preview.notCharged.feeExemptUnits,
        outOfScopeUnits: preview.notCharged.outOfScopeUnits,
        unassessable: preview.unassessable.map((entry) => town.household(entry.citizenId)).sort(),
      }).toEqual({
        billedCitizens: Object.keys(monthly.own).length,
        expectedRevenue: Object.values(monthly.own).reduce((sum, amount) => sum + amount, 0),
        ...want,
      });

      // The month's payers who pay: the landlord, then the tenant who took the flat. T-TENANT2 never pays.
      for (const payer of ['T-LANDLORD', 'T-TENANT1']) {
        const id = monthly.ids.get(payer);
        if (id) await cash(id, monthly.own[payer]);
      }

      expect(await ledgerBreaches(db)).toEqual([]);
      expect(
        await owedBreaches({ db, fees: services.fees, profiles, reporting, within, name: (id) => town.household(id) }),
      ).toEqual([]);
    });
  }

  it('after the year: who owes what is what each change left them', async () => {
    const { owedBy } = await truthOf(db);
    const owed = (household: string) => (owedBy.get(town.citizen(household)) ?? 0) / 100;
    expect({
      // January to April, left owing when the tenant moved out in May (D15: the charge stays theirs).
      tenantWhoLeft: owed('T-TENANT2'),
      // The landlord and the new tenant paid every month they were charged.
      landlord: owed('T-LANDLORD'),
      newTenant: owed('T-TENANT1'),
      // The year sold with it stays with the seller who did not pay it; the buyer owes only 2027.
      sellerWhoOwes: owed('T-SELLER-OWES'),
      sellerWhoPaid: owed('T-SELLER-PAID'),
      buyer: owed('T-BUYER'),
      // The merged file holds nothing; the file that stayed holds all thirteen months of the flat.
      mergedAway: owed('T-DUP2'),
      kept: owed('T-DUP1'),
      // Archived in December: January to November.
      archived: owed('T-ARCH'),
    }).toEqual({
      tenantWhoLeft: 4 * RATE,
      landlord: 0,
      newTenant: 0,
      sellerWhoOwes: SALE_RATE,
      sellerWhoPaid: 0,
      buyer: 2 * SALE_RATE,
      mergedAway: 0,
      kept: 13 * RATE,
      archived: 11 * RATE,
    });
    expect(surveyedUnitId).not.toBeNull();
    // Counted in September: September to January.
    expect(await db.feeCharge.count({ where: { unitId: surveyedUnitId! } })).toBe(5);
  });

  /*
    Found writing this suite (BF-70), fixed by BF-86 (D3-669): billing read a person's newest filing by
    `submittedAt` alone, while «دمج ملفين» moves the cards to the newest filing by `submittedAt` then `id`
    (`newestOf`). When the two filings were submitted at the same instant (an import writing both duplicates in one
    pass), the merge could fill one filing and billing read the other, and the merged flat was charged to nobody.
    Every reader now orders by `NEWEST_FILING_FIRST` (`infrastructure/prisma/newest-filing.ts`).
  */
  it('a merged flat is still charged when the two filings were submitted at the same instant', async () => {
    await extendTown(town, {
      households: [
        { key: 'T-TIE-A', firstName: 'نادر', lastName: 'سرحان' },
        { key: 'T-TIE-B', firstName: 'نادر', lastName: 'سرحان' },
      ],
      buildings: [
        {
          key: 'B-T953',
          parcel: '953',
          zone: 'Z2',
          structureType: 'RESIDENTIAL_BUILDING',
          units: [{ key: 't-tie', unitType: 'APARTMENT', area: 100, status: 'OWNER_OCCUPIED', owners: [{ household: 'T-TIE-B' }] }],
        },
      ],
    });
    // Both filed at the town's one filing instant. The merge keeps the file whose filing sorts first by id, so the
    // other filing — the one the cards move into — wins the merge's tie and not, as a rule, billing's.
    const filingOf = async (household: string) =>
      (await db.registration.findFirstOrThrow({ where: { citizenId: town.citizen(household) }, select: { id: true } })).id;
    const [keep, absorb] = (await filingOf('T-TIE-A')) < (await filingOf('T-TIE-B')) ? ['T-TIE-A', 'T-TIE-B'] : ['T-TIE-B', 'T-TIE-A'];
    const keepId = town.citizen(keep);
    const absorbId = town.citizen(absorb);
    const preview = await within(() => merges.preview({ keepId, absorbId }));
    await within(() =>
      merges.merge({
        keepId,
        absorbId,
        reason: 'الشخص نفسه — ملف مكرر',
        expected: { keep: preview.keep.version, absorb: preview.absorb.version },
        tenantSlug: 'time',
        actor: actor(),
      }),
    );
    const after = await services.feeNotices.previewNotice(
      input({ title: 'رسم العقار 953', basis: 'PER_UNIT', bearer: 'OCCUPANT', amount: RATE, frequency: 'MONTHLY', dueDate: '2027-02-28', targetCategories: ['BUILDING'], propertyNumbers: ['953'] }),
    );
    expect({ billedCitizens: after.billedCitizens, expectedRevenue: after.expectedRevenue }).toEqual({ billedCitizens: 1, expectedRevenue: RATE });
  });
});
