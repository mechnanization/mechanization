import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { BulkSettlePayments, CreateFeeNotice, FeeMatrixBracket } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { CitizensService } from '../citizens/citizens.service';
import { CitizenProfileService } from '../reporting/citizen-profile.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { FeesService } from './fees.service';
import { ParcelDuesService } from './parcel-dues.service';
import { PaymentLedgerService } from './payment-ledger.service';
import { PaymentSettlementService } from './payment-settlement.service';
import { feeServices } from './fee-services.testing';
import type { FeeNoticesService } from './fee-notices.service';
import type { RecurringBillingService } from './recurring-billing.service';
import type { BillLifecycleService } from './bill-lifecycle.service';
import { CitizenDuplicatesService } from '../citizens/citizen-duplicates.service';

/**
 * The shared unit bill (0099; decision D5 of 2026-10-23,
 * docs/fees-system-rearchitecture-specification.md), retired by D16 (BF-12,
 * docs/billing-charges-plan.md): nothing writes one since 0129, but the bills
 * written before stay owed, so they are seeded here as that build wrote them and
 * read through «المستحق على عقار», the portal, the file, the register, the
 * counter, the recurring run and «إلغاء الإشعار». The last three cases issue a
 * bracket notice today: co-owners pay parts on their own bills.
 *
 * The town, synthetic: three brothers who own one shop together, the eldest
 * also owning a flat of his own, and a neighbour who owns nothing here.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_shared_unit_bills_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const bracket = (row: Partial<FeeMatrixBracket> & Pick<FeeMatrixBracket, 'code' | 'minArea' | 'maxArea' | 'amount'>): FeeMatrixBracket => ({
  labelAr: `الفئة ${row.code}`,
  unitTypes: ['APARTMENT'],
  levels: 1,
  ...row,
});

const TABLE: FeeMatrixBracket[] = [
  bracket({ code: 'A', minArea: 0, maxArea: 100, amount: 1_000_000 }),
  bracket({ code: 'B', minArea: 100, maxArea: null, amount: 1_500_000 }),
  bracket({ code: 'S', unitTypes: ['SHOP'], minArea: 0, maxArea: null, amount: 30_000_000 }),
];

describeIfDb('shared unit bills', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  /**
   * Every notice still active. These cases issue several fees of one basis and
   * target on purpose, each its own, so each confirms the others as different
   * fees, as a clerk must since the duplicate guard (finding F11).
   */
  const otherFees = async () =>
    (await db.feeNotice.findMany({ where: { isActive: true }, select: { id: true } })).map((notice) => notice.id);
  let context: TenantContextService;
  let fees: FeesService;
  let feeNotices: FeeNoticesService;
  let recurringBilling: RecurringBillingService;
  let billLifecycle: BillLifecycleService;
  let parcelDues: ParcelDuesService;
  let settlements: PaymentSettlementService;
  let profiles: CitizenProfileService;
  let citizens: CitizensService;
  const accountantId = randomUUID();
  const actor = { id: accountantId, role: 'ACCOUNTANT' as const };
  const brothers = [randomUUID(), randomUUID(), randomUUID()].sort();
  const neighbour = randomUUID();
  let shopId: string;
  let flatId: string;
  let buildingId: string;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-sub', tenantSlug: 'sub', schemaName: SCHEMA, prisma: db }, work);

  async function citizenOwning(citizenId: string, firstName: string, buildingId: string, units: Array<{ id: string; unitType: string; unitArea: number }>) {
    await db.user.create({ data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'sub', firstName, lastName: 'الاختبار' } });
    const registration = await db.registration.create({
      data: { citizenId, referenceNumber: `SUB-${randomUUID()}`, createdById: accountantId },
    });
    if (units.length === 0) return;
    const card = await db.propertyEntry.create({
      data: {
        registrationId: registration.id,
        occupancyType: 'OWNER' as never,
        propertyType: 'BUILDING' as never,
        buildingId,
        propertyNumber: '88',
      },
    });
    for (const unit of units) {
      await db.buildingUnit.create({
        data: {
          propertyEntryId: card.id,
          unitId: unit.id,
          unitType: unit.unitType as never,
          unitArea: unit.unitArea,
          unitStatus: 'OWNER_OCCUPIED' as never,
        },
      });
      await db.unitOccupancy.create({
        data: { unitId: unit.id, citizenId, role: 'OWNER' as never, registrationId: registration.id },
      });
    }
  }

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    const payments = new PaymentLedgerService(context, audit, new TreasuryLedgerService(context));
    ({ fees, feeNotices, recurringBilling, billLifecycle } = feeServices(
      context,
      new EventEmitter2(),
      {} as never,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as never,
      payments,
      audit,
    ));
    parcelDues = new ParcelDuesService(context);
    settlements = new PaymentSettlementService(context, new EventEmitter2(), payments, audit, new TreasuryLedgerService(context));
    profiles = new CitizenProfileService(
      context,
      { get: async () => null, set: async () => undefined } as never,
      { getOrThrow: () => 60 } as never,
    );
    citizens = new CitizensService(
      context,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      new EventEmitter2(),
      audit, {} as never, {} as never, new CitizenDuplicatesService(context),
    );

    await db.user.create({
      data: {
        id: accountantId,
        kind: 'STAFF',
        tenantSlug: 'sub',
        email: `accountant-${accountantId}@sub.gov.lb`,
        firstName: 'سارة',
        lastName: 'المحاسبة',
        role: 'ACCOUNTANT' as const as never,
      },
    });
    await db.systemSettings.upsert({
      where: { singleton: true },
      create: { singleton: true, baseCurrency: 'LBP', secondaryCurrency: 'USD', exchangeRate: 89_500 },
      update: {},
    });

    const building = await db.building.create({
      data: { parcelNumber: '88', codeSuffix: 'A', code: 'A1-88-A', structureType: 'MIXED_USE' as never, floorsCount: 2, createdById: accountantId },
    });
    const unit = (code: string, floor: number, sequence: number, unitType: string, unitArea: number) =>
      db.unit.create({
        data: {
          buildingId: building.id,
          unitCode: code,
          floor,
          sequence,
          unitType: unitType as never,
          unitArea,
          unitStatus: 'OWNER_OCCUPIED' as never,
          surveyStatus: 'COMPLETE' as never,
        },
      });
    const shop = await unit('0001', 0, 1, 'SHOP', 40);
    const flat = await unit('0101', 1, 1, 'APARTMENT', 120);
    shopId = shop.id;
    flatId = flat.id;
    buildingId = building.id;

    await citizenOwning(brothers[0]!, 'علي', building.id, [
      { id: shop.id, unitType: 'SHOP', unitArea: 40 },
      { id: flat.id, unitType: 'APARTMENT', unitArea: 120 },
    ]);
    await citizenOwning(brothers[1]!, 'معروف', building.id, [{ id: shop.id, unitType: 'SHOP', unitArea: 40 }]);
    await citizenOwning(brothers[2]!, 'عارف', building.id, [{ id: shop.id, unitType: 'SHOP', unitArea: 40 }]);
    await citizenOwning(neighbour, 'حسين', building.id, []);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  const notice = (over: Partial<CreateFeeNotice> = {}): CreateFeeNotice =>
    ({
      title: `رسم القيمة التأجيرية ${randomUUID().slice(0, 6)}`,
      amount: 0,
      basis: 'TIERED_AREA',
      matrixBrackets: TABLE,
      bearer: 'OCCUPANT',
      frequency: 'ONCE',
      targetType: 'ALL_CITIZENS',
      dueDate: '2026-12-31',
      clientRequestId: randomUUID(),
      ...over,
    }) as CreateFeeNotice;

  const manager = { id: accountantId, role: 'SUPER_ADMIN' as const };
  const monthKey = (day: Date) => `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}`;

  /** A bracket notice issued before 0129, as the build of that time wrote it. */
  const legacyNotice = (frequency: 'ONCE' | 'MONTHLY', dueDate: Date) =>
    db.feeNotice.create({
      data: {
        title: `رسم القيمة التأجيرية ${randomUUID().slice(0, 6)}`,
        amount: 0,
        basis: 'TIERED_AREA' as never,
        bearer: 'OCCUPANT' as never,
        frequency: frequency as never,
        targetType: 'ALL_CITIZENS' as never,
        dueDate,
        matrixBrackets: TABLE as never,
        issuedById: accountantId,
      },
    });
  const line = (unitId: string, unitCode: string, unitType: string, unitArea: number, bracketCode: string) => ({
    propertyNumber: '88',
    propertyType: 'BUILDING',
    unitType,
    unitArea,
    unitCode,
    unitId,
    bracketCode,
  });
  let invoice = 0;
  /**
   * One period of a pre-0129 bracket notice, as `writeBills` wrote it (D5, retired by D16): the
   * eldest's own bill for the flat, and the shop's shared bill (`citizenId` NULL, `unitId` set)
   * owed by the three brothers. No `fee_charges` row, as every bill before 0129.
   */
  async function legacyPeriod(noticeId: string, periodKey: string, dueDate: Date) {
    const bill = (data: { citizenId: string | null; unitId: string | null; amount: number; assessment: object }) =>
      db.citizenPayment.create({
        data: {
          ...data,
          feeNoticeId: noticeId,
          title: 'رسم القيمة التأجيرية',
          dueDate,
          periodKey,
          invoiceNumber: `INV-0000-${String(++invoice).padStart(4, '0')}`,
          issuedById: accountantId,
        },
      });
    const assessment = (lines: object[], extra: object) => ({
      basis: 'TIERED_AREA',
      rate: 0,
      unitCount: 1,
      totalArea: 0,
      excludedUnitCount: 0,
      lines,
      ...extra,
    });
    const own = await bill({
      citizenId: brothers[0]!,
      unitId: null,
      amount: 1_500_000,
      assessment: assessment([line(flatId, '0101', 'APARTMENT', 120, 'B')], { sharedBillUnitCount: 1 }),
    });
    const shared = await bill({
      citizenId: null,
      unitId: shopId,
      amount: 30_000_000,
      assessment: assessment([line(shopId, '0001', 'SHOP', 40, 'S')], { sharedBillDebtorCount: 3 }),
    });
    await db.citizenPaymentDebtor.createMany({
      data: brothers.map((citizenId) => ({ paymentId: shared.id, citizenId, role: 'OWNER' as never })),
    });
    return { own: own.id, shared: shared.id };
  }

  let sharedBillId: string;
  let ownBillId: string;
  let recurringNoticeId: string;

  it('keeps a shared bill raised before 0129 as it was: owed by its three debtors, with no charge behind it', async () => {
    const legacy = await legacyNotice('ONCE', new Date('2026-12-31T00:00:00Z'));
    ({ own: ownBillId, shared: sharedBillId } = await legacyPeriod(legacy.id, 'ONCE', new Date('2026-12-31T00:00:00Z')));

    const shared = await db.citizenPayment.findUniqueOrThrow({
      where: { id: sharedBillId },
      include: { debtors: { select: { citizenId: true, role: true } } },
    });
    expect(shared).toMatchObject({ citizenId: null, unitId: shopId });
    expect(shared.debtors.map((debtor) => [debtor.citizenId, debtor.role]).sort()).toEqual(
      brothers.map((id) => [id, 'OWNER']).sort(),
    );
    expect(await db.feeCharge.count({ where: { billId: { in: [sharedBillId, ownBillId] } } })).toBe(0);
  });

  it('shows the unpaid shared bill on its parcel, so a clearance cannot pass over it', async () => {
    const dues = await within(() => parcelDues.dues('88'));
    const shared = dues.bills.find((bill) => bill.paymentId === sharedBillId);
    expect(shared).toMatchObject({ citizenId: null, citizenName: null, sharedDebtorCount: 3, remaining: 30_000_000 });
  });

  it('shows the shared bill among each debtor’s own — the portal, their file, the ledger and the register — and the register’s total counts it once', async () => {
    const mine = await within(() => fees.listForCitizen(brothers[1]!));
    expect(mine.map((bill) => [bill.id, bill.sharedUnit?.debtorCount ?? null])).toEqual([[sharedBillId, 3]]);
    const eldest = await within(() => fees.listForCitizen(brothers[0]!));
    expect(eldest.map((bill) => bill.id).sort()).toEqual([ownBillId, sharedBillId].sort());
    expect(await within(() => fees.listForCitizen(neighbour))).toEqual([]);

    const profile = await within(() => profiles.getCitizenProfile(brothers[2]!));
    expect(profile!.payments.map((bill) => [bill.id, bill.sharedUnit?.unitCode ?? null])).toEqual([[sharedBillId, '0001']]);

    const ledger = await within(() => fees.listAllPayments({ citizenId: brothers[1]! }));
    expect(ledger.items.map((bill) => bill.id)).toEqual([sharedBillId]);
    // The counter's one bill names its debtors, for the clerk to say which one paid; the lists never do.
    const atCounter = await within(() => fees.getPaymentById(sharedBillId));
    expect(atCounter.sharedDebtors.map((debtor) => debtor.citizenId).sort()).toEqual([...brothers].sort());
    expect(atCounter.sharedDebtors.every((debtor) => debtor.name.length > 0 && debtor.role === 'OWNER')).toBe(true);
    expect(ledger.items[0]).not.toHaveProperty('sharedDebtors');

    const register = await within(() => citizens.list({ limit: 50 }));
    const outstandingOf = (id: string) => register.items.find((row) => row.id === id)?.outstandingTotal;
    expect(brothers.map(outstandingOf)).toEqual([31_500_000, 30_000_000, 30_000_000]);
    // The municipality is owed the shop once and the flat once — not the shop three times.
    expect(register.totals.outstanding).toBe(31_500_000);
  });

  it('refuses a debtor’s claim on a shared bill — it is paid at the office — and answers a stranger as for any bill not theirs', async () => {
    const claim = (citizenId: string) =>
      within(() =>
        fees.declare({ paymentId: sharedBillId, citizenId, method: 'WHISH_MONEY', whishTransactionRef: 'WSH-SHARED-1' }),
      );
    await expect(claim(brothers[1]!)).rejects.toMatchObject({ code: 'SHARED_BILL_PAY_AT_OFFICE' });
    await expect(claim(neighbour)).rejects.toMatchObject({ code: 'PAYMENT_NOT_FOUND' });
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: sharedBillId } })).paymentStatus).toBe('UNPAID');
  });

  it('takes the money on a shared bill from one of its debtors only, and names them on the receipt', async () => {
    const key = randomUUID();
    // The sum as the counter sends it: a page always sends its figure, so a retry is the same act.
    const settle = (paymentId: string, paidByCitizenId?: string, clientRequestId = randomUUID()) =>
      within(() =>
        fees.settleInPerson({ paymentId, method: 'CASH', amount: 30_000_000, paidByCitizenId, clientRequestId, actor }),
      );

    await expect(settle(sharedBillId)).rejects.toMatchObject({ code: 'SHARED_BILL_PAYER_REQUIRED' });
    await expect(settle(sharedBillId, neighbour)).rejects.toMatchObject({ code: 'SHARED_BILL_PAYER_NOT_DEBTOR' });
    // Another citizen may pay one's own bill (D15, BF-13), but the bill's own citizen is named by leaving the payer out.
    await expect(settle(ownBillId, brothers[0])).rejects.toMatchObject({ code: 'PAYMENT_PAYER_IS_BILL_CITIZEN' });
    expect(await db.paymentTransaction.count({ where: { paymentId: { in: [sharedBillId, ownBillId] } } })).toBe(0);

    const first = await settle(sharedBillId, brothers[1], key);

    // Paid once, for all three.
    expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: sharedBillId } })).paymentStatus).toBe('PAID');
    const receipts = await db.paymentTransaction.findMany({ where: { paymentId: sharedBillId } });
    expect(receipts.map((receipt) => [Number(receipt.amount), receipt.paidByCitizenId])).toEqual([[30_000_000, brothers[1]]]);

    // The key names its payer (F18): the receipt names brothers[1], so a retry naming another is not that act.
    await expect(settle(sharedBillId, brothers[2], key)).rejects.toMatchObject({
      code: 'PAYMENT_IDEMPOTENCY_KEY_REUSED',
      params: { receiptNumber: first.receiptNumber },
    });
    await expect(settle(sharedBillId, brothers[1], key)).resolves.toMatchObject({ replayed: true });
  });

  it('leaves a recurring period billed before 0129 as it stands, however often the run comes', async () => {
    const now = new Date();
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const legacy = await legacyNotice('MONTHLY', lastMonth);
    await legacyPeriod(legacy.id, monthKey(lastMonth), lastMonth);
    await legacyPeriod(legacy.id, monthKey(now), lastMonth);

    await within(() => recurringBilling.runRecurringBilling(now));
    await within(() => recurringBilling.runRecurringBilling(now));

    const bills = await db.citizenPayment.findMany({
      where: { feeNoticeId: legacy.id },
      select: { periodKey: true, unitId: true, _count: { select: { debtors: true } } },
    });
    const byPeriod = new Map<string, typeof bills>();
    for (const bill of bills) byPeriod.set(bill.periodKey, [...(byPeriod.get(bill.periodKey) ?? []), bill]);
    // Each period its own bill and its shared bill, and nothing added: the shop and the flat are billed there.
    expect([...byPeriod.values()].map((period) => period.length)).toEqual([2, 2]);
    for (const period of byPeriod.values()) {
      expect(period.filter((bill) => bill.unitId).map((bill) => bill._count.debtors)).toEqual([3]);
    }
    expect(await db.feeCharge.count({ where: { feeNoticeId: legacy.id } })).toBe(0);
    recurringNoticeId = legacy.id;
  });

  it('settles a debtor’s shared bill with their own in one press, naming them as its payer, and refuses it to a stranger', async () => {
    // One period of the recurring notice: the eldest's own flat and the shop the three share.
    const open = await db.citizenPayment.findMany({
      where: { feeNoticeId: recurringNoticeId, paymentStatus: 'UNPAID', OR: [{ citizenId: brothers[0] }, { unitId: shopId }] },
      select: { id: true, amount: true, unitId: true, periodKey: true },
      orderBy: [{ periodKey: 'asc' }, { createdAt: 'asc' }],
    });
    const period = open.filter((bill) => bill.periodKey === open[0]!.periodKey);
    expect(period.map((bill) => Boolean(bill.unitId)).sort()).toEqual([false, true]);
    const total = period.reduce((sum, bill) => sum + Number(bill.amount), 0);
    const press = (citizenId: string) =>
      within(() =>
        settlements.settle(
          {
            citizenId,
            paymentIds: period.map((bill) => bill.id),
            method: 'CASH',
            tendered: { local: total, foreign: 0, foreignCurrency: 'USD' },
            expectedDue: { LBP: total },
            clientRequestId: randomUUID(),
          } as BulkSettlePayments,
          actor,
        ),
      );

    await expect(press(neighbour)).rejects.toMatchObject({ code: 'BULK_SETTLE_CITIZEN_MISMATCH' });
    await press(brothers[0]!);

    const receipts = await db.paymentTransaction.findMany({
      where: { paymentId: { in: period.map((bill) => bill.id) } },
      select: { paymentId: true, paidByCitizenId: true },
    });
    const sharedId = period.find((bill) => bill.unitId)!.id;
    expect(receipts.map((receipt) => [receipt.paymentId === sharedId, receipt.paidByCitizenId]).sort()).toEqual([
      [false, null],
      [true, brothers[0]],
    ]);
  });

  it('lists each receipt of a shared bill with the debtor who paid it, so a reprint names them (D9)', async () => {
    const receipts = await within(() => billLifecycle.listTransactions(sharedBillId));
    expect(receipts).toHaveLength(1);
    expect(receipts[0]).toMatchObject({
      amount: 30_000_000,
      paidByCitizenId: brothers[1],
      paidByName: expect.stringContaining('معروف'),
      receiptNumber: expect.any(String),
    });
    // A citizen's own bill names no payer: its receipt names the bill's citizen.
    const recurringOwn = await db.citizenPayment.findFirstOrThrow({
      where: { feeNoticeId: recurringNoticeId, citizenId: brothers[0], paymentStatus: 'PAID' },
    });
    const own = await within(() => billLifecycle.listTransactions(recurringOwn.id));
    expect(own.map((row) => [row.paidByCitizenId, row.paidByName])).toEqual([[null, null]]);
  });

  it('cancels a period’s shared bill with the notice, its debtors kept on the record (D12)', async () => {
    const current = monthKey(new Date());
    const periods = await within(() => feeNotices.noticePeriods(recurringNoticeId));
    expect(periods.find((row) => row.periodKey === current)).toMatchObject({ bills: 2, cancellable: 2 });

    const result = await within(() =>
      feeNotices.cancelNoticeBatch(recurringNoticeId, { reason: 'صدر بالجدول الخطأ', periodKeys: [current] }, manager),
    );
    expect(result).toMatchObject({ cancelled: 2, skipped: [] });

    const shared = await db.citizenPayment.findFirstOrThrow({
      where: { feeNoticeId: recurringNoticeId, periodKey: current, unitId: shopId },
      include: { _count: { select: { debtors: true } } },
    });
    expect(shared.paymentStatus).toBe('CANCELLED');
    expect(shared._count.debtors).toBe(3);
    const row = await db.auditLogEntry.findFirstOrThrow({ where: { action: 'FEE_BILL_CANCELLED', entityId: shared.id } });
    expect(row.after).toMatchObject({ citizenId: null, periodKey: current, noticeId: recurringNoticeId });
  });

  it('refuses a merged-away debtor as the payer and does not offer them at the counter (D14)', async () => {
    const due = new Date('2026-12-31T00:00:00Z');
    const legacy = await legacyNotice('ONCE', due);
    const shared = { id: (await legacyPeriod(legacy.id, 'ONCE', due)).shared };

    // The youngest brother's file is folded into the middle one's: the merge keeps both debtor rows.
    const merge = await db.citizenMerge.create({
      data: { survivorId: brothers[1]!, absorbedId: brothers[2]!, reason: 'ملف مكرّر', footprint: {}, mergedById: accountantId },
    });
    await db.user.update({ where: { id: brothers[2] }, data: { isActive: false } });
    try {
      const atCounter = await within(() => fees.getPaymentById(shared.id));
      expect(atCounter.sharedDebtors.map((debtor) => debtor.citizenId).sort()).toEqual([brothers[0], brothers[1]].sort());

      await expect(
        within(() =>
          fees.settleInPerson({ paymentId: shared.id, method: 'CASH', paidByCitizenId: brothers[2], clientRequestId: randomUUID(), actor }),
        ),
      ).rejects.toMatchObject({ code: 'CITIZEN_MERGED_AWAY' });
      expect(await db.paymentTransaction.count({ where: { paymentId: shared.id } })).toBe(0);

      await within(() =>
        fees.settleInPerson({ paymentId: shared.id, method: 'CASH', paidByCitizenId: brothers[1], clientRequestId: randomUUID(), actor }),
      );
      expect((await db.citizenPayment.findUniqueOrThrow({ where: { id: shared.id } })).paymentStatus).toBe('PAID');
    } finally {
      // Undone as «التراجع عن الدمج» records it: who, when and why move together (CHECK citizen_merges_undo_reason).
      await db.citizenMerge.update({
        where: { id: merge.id },
        data: { undoneAt: new Date(), undoneById: accountantId, undoReason: 'انتهى الاختبار' },
      });
      await db.user.update({ where: { id: brothers[2] }, data: { isActive: true } });
    }
  });

  it('issues a bracket notice as co-owners’ parts — the shop in thirds, the flat to its owner — as previewed, and no shared bill (D16)', async () => {
    const input = notice({ acknowledgedDuplicates: await otherFees() });
    const { clientRequestId, ...previewInput } = input;
    expect(clientRequestId).toBeDefined();
    const preview = await within(() => feeNotices.previewNotice(previewInput));

    const issued = await within(() => feeNotices.issue(input, actor));
    expect(issued).toMatchObject({ issued: 3, sharedBills: 0, sharedUnitConflicts: [] });

    const bills = await db.citizenPayment.findMany({ where: { feeNoticeId: issued.noticeId } });
    // What the preview showed is what was billed: the citizens, and the money to the pound.
    expect(bills).toHaveLength(preview.billedCitizens);
    expect(preview.sharedBills).toBe(0);
    expect(bills.reduce((sum, bill) => sum + Number(bill.amount), 0)).toBe(preview.expectedRevenue);
    expect(bills.some((bill) => bill.unitId)).toBe(false);
    expect(Object.fromEntries(bills.map((bill) => [bill.citizenId, Number(bill.amount)]))).toEqual({
      [brothers[0]!]: 11_500_000,
      [brothers[1]!]: 10_000_000,
      [brothers[2]!]: 10_000_000,
    });
    expect(bills.every((bill) => bill.invoiceNumber?.startsWith('INV-'))).toBe(true);

    // The shop is three charges of a third; the flat one, whole.
    const charges = await db.feeCharge.findMany({
      where: { feeNoticeId: issued.noticeId },
      select: { unitId: true, liableCitizenId: true, amount: true },
    });
    expect(charges.filter((charge) => charge.unitId === shopId).map((charge) => Number(charge.amount))).toEqual([
      10_000_000, 10_000_000, 10_000_000,
    ]);
    expect(charges.filter((charge) => charge.unitId === flatId).map((charge) => [charge.liableCitizenId, Number(charge.amount)])).toEqual([
      [brothers[0], 1_500_000],
    ]);

    const stored = await db.feeNotice.findUniqueOrThrow({ where: { id: issued.noticeId } });
    expect(stored.matrixBrackets).toHaveLength(TABLE.length);
  });

  it('bills a recurring bracket notice once a period as parts, however often it runs', async () => {
    const now = new Date();
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const acknowledgedDuplicates = await otherFees();
    const issued = await within(() =>
      feeNotices.issue(
        notice({ frequency: 'MONTHLY', dueDate: lastMonth.toISOString().slice(0, 10), acknowledgedDuplicates }),
        actor,
      ),
    );

    await within(() => recurringBilling.runRecurringBilling(now));
    await within(() => recurringBilling.runRecurringBilling(now));

    const bills = await db.citizenPayment.findMany({
      where: { feeNoticeId: issued.noticeId },
      select: { periodKey: true, unitId: true, invoiceNumber: true, billSequence: true },
    });
    const byPeriod = new Map<string, typeof bills>();
    for (const bill of bills) byPeriod.set(bill.periodKey, [...(byPeriod.get(bill.periodKey) ?? []), bill]);
    // The month it was issued for, and this month: each the three brothers' bills, none for the shop alone.
    expect([...byPeriod.values()].map((period) => period.length)).toEqual([3, 3]);
    expect(bills.some((bill) => bill.unitId)).toBe(false);
    expect(bills.every((bill) => bill.invoiceNumber?.startsWith('INV-') && bill.billSequence === 1)).toBe(true);
    for (const periodKey of byPeriod.keys()) {
      expect(await db.feeCharge.count({ where: { feeNoticeId: issued.noticeId, periodKey } })).toBe(4);
    }
  });

  it('charges nothing more in the period for a co-owner recorded after it was billed, and a part from the next (D14, D16)', async () => {
    const now = new Date();
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 15));
    const current = monthKey(now);
    const acknowledgedDuplicates = await otherFees();
    const issued = await within(() =>
      feeNotices.issue(
        notice({ frequency: 'MONTHLY', dueDate: lastMonth.toISOString().slice(0, 10), acknowledgedDuplicates }),
        actor,
      ),
    );
    // This month, the eldest alone owns the flat: his bill charges it whole.
    await within(() => recurringBilling.runRecurringBilling(now));
    const thisMonth = () =>
      db.citizenPayment.findMany({
        where: { feeNoticeId: issued.noticeId, periodKey: current },
        select: { citizenId: true, unitId: true, amount: true },
      });
    const before = await thisMonth();
    expect(before.find((bill) => bill.citizenId === brothers[0])).toBeDefined();

    // Mid-month the neighbour is recorded as the flat's co-owner.
    const registration = await db.registration.findFirstOrThrow({ where: { citizenId: neighbour } });
    const card = await db.propertyEntry.create({
      data: {
        registrationId: registration.id,
        occupancyType: 'OWNER' as never,
        propertyType: 'BUILDING' as never,
        buildingId,
        propertyNumber: '88',
      },
    });
    await db.buildingUnit.create({
      data: { propertyEntryId: card.id, unitId: flatId, unitType: 'APARTMENT' as never, unitArea: 120, unitStatus: 'OWNER_OCCUPIED' as never },
    });
    await db.unitOccupancy.create({
      data: { unitId: flatId, citizenId: neighbour, role: 'OWNER' as never, registrationId: registration.id },
    });

    // The next night: nothing more for this month — the flat is charged, so no one new is.
    await within(() => recurringBilling.runRecurringBilling(now));
    const after = await thisMonth();
    expect(after).toHaveLength(before.length);
    expect(after.some((bill) => bill.citizenId === neighbour)).toBe(false);
    expect(await db.feeCharge.count({ where: { feeNoticeId: issued.noticeId, periodKey: current, unitId: flatId } })).toBe(1);

    // From the next month the flat is split between its two owners, each on their own bill.
    await within(() => recurringBilling.runRecurringBilling(nextMonth));
    const next = await db.citizenPayment.findMany({
      where: { feeNoticeId: issued.noticeId, periodKey: monthKey(nextMonth) },
      select: { citizenId: true, unitId: true, amount: true },
    });
    expect(next.some((bill) => bill.unitId)).toBe(false);
    expect(Object.fromEntries(next.map((bill) => [bill.citizenId, Number(bill.amount)]))).toEqual({
      [brothers[0]!]: 10_750_000,
      [brothers[1]!]: 10_000_000,
      [brothers[2]!]: 10_000_000,
      [neighbour]: 750_000,
    });
  });
});
