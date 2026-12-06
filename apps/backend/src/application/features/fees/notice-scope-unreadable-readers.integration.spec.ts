import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import type { CreateFeeNotice } from '@mechanization/shared-schemas';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { TreasuryLedgerService } from '../treasury/treasury-ledger.service';
import { CorrectionBillsService } from './correction-bills.service';
import { PaymentLedgerService } from './payment-ledger.service';
import { feeServices } from './fee-services.testing';
import type { FeeNoticesService } from './fee-notices.service';
import type { RecurringBillingService } from './recurring-billing.service';

/**
 * The readers that list notices, after a rollback (BF-73, found in BF-02's sweep).
 *
 * BF-02 made the stored scope's reader strict, so a notice a newer build stored
 * with a key this build does not know (`streetIds` here) is refused rather than
 * billed unfiltered. The recurring run handles that. But three readers met every
 * notice and failed whole on one: «إشعارات الرسوم» (`listNotices`), the duplicate
 * check of every similar new notice (`duplicateNotices`), and «فواتير تأثّرت
 * بتصحيحات» (`figuresFor`). Each now reads such a notice leniently, and the run
 * still bills nobody by it.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_scope_unreadable_readers_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('a notice whose stored scope this build cannot read, in the readers that list notices', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let feeNotices: FeeNoticesService;
  let recurringBilling: RecurringBillingService;
  let corrections: CorrectionBillsService;
  const managerId = randomUUID();
  const manager = { id: managerId, role: 'SUPER_ADMIN' as const };
  const citizens = [randomUUID(), randomUUID()];
  let shopNoticeId: string;
  let townNoticeId: string;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-unreadable', tenantSlug: 'unreadable', schemaName: SCHEMA, prisma: db }, work);

  const today = new Date();
  const thisMonth = today.toISOString().slice(0, 10);
  const periodKey = thisMonth.slice(0, 7);

  const refusal = async (call: Promise<unknown>) => {
    try {
      await call;
    } catch (error) {
      return error as { code?: string; details?: { duplicates?: Array<{ id: string; scopeUnreadable?: boolean }> } };
    }
    throw new Error('expected a refusal');
  };

  /** A flat monthly fee, as the clerk types it on this build. */
  const notice = (overrides: Partial<CreateFeeNotice> = {}): CreateFeeNotice =>
    ({
      title: 'رسم النظافة',
      amount: 50_000,
      basis: 'FLAT',
      bearer: 'OCCUPANT',
      frequency: 'MONTHLY',
      targetType: 'ALL_CITIZENS',
      dueDate: thisMonth,
      clientRequestId: randomUUID(),
      ...overrides,
    }) as CreateFeeNotice;

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    const services = feeServices(
      context,
      new EventEmitter2(),
      {} as never,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as never,
      new PaymentLedgerService(context, audit, new TreasuryLedgerService(context)),
      audit,
    );
    ({ feeNotices, recurringBilling } = services);
    corrections = new CorrectionBillsService(context, services.fees, services.feeNotices, new PrismaAuditRepository(context));

    await db.user.create({
      data: {
        id: managerId,
        kind: 'STAFF',
        tenantSlug: 'unreadable',
        email: `manager-${managerId}@unreadable.gov.lb`,
        firstName: 'رئيس',
        lastName: 'البلدية',
        role: 'SUPER_ADMIN' as const as never,
      },
    });
    await db.systemSettings.upsert({
      where: { singleton: true },
      create: { singleton: true, baseCurrency: 'LBP', secondaryCurrency: 'USD', exchangeRate: 89_500 },
      update: {},
    });
    for (const [index, id] of citizens.entries()) {
      await db.user.create({ data: { id, kind: 'CITIZEN', tenantSlug: 'unreadable', firstName: `مواطن${index}`, lastName: 'الاختبار' } });
    }

    // Two notices stored as a later build would store them, each holding this period's bills.
    const stored = {
      amount: 50_000,
      basis: 'FLAT' as const,
      bearer: 'OCCUPANT' as const,
      frequency: 'MONTHLY' as const,
      dueDate: new Date(`${thisMonth}T00:00:00.000Z`),
      scope: { streetIds: [randomUUID()] },
    };
    shopNoticeId = (
      await db.feeNotice.create({
        data: { ...stored, title: 'رسم المحلات', targetType: 'BUILDING_CATEGORY', targetCategory: 'SHOP' },
        select: { id: true },
      })
    ).id;
    townNoticeId = (
      await db.feeNotice.create({
        data: { ...stored, title: 'رسم الإنارة', targetType: 'ALL_CITIZENS' },
        select: { id: true },
      })
    ).id;
    for (const feeNoticeId of [shopNoticeId, townNoticeId]) {
      await db.citizenPayment.create({
        data: {
          citizenId: citizens[0],
          feeNoticeId,
          title: 'رسم',
          amount: 50_000,
          dueDate: stored.dueDate,
          periodKey,
        },
      });
    }
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('lists «إشعارات الرسوم» with the notice named, its filters unknown, so it can be found and stopped', async () => {
    const { items } = await within(() => feeNotices.listNotices({ limit: 20, offset: 0 }));

    const shop = items.find((item) => item.id === shopNoticeId);
    expect(shop).toMatchObject({
      title: 'رسم المحلات',
      scopeUnreadable: true,
      targetCategories: null,
      unitStates: null,
      residences: null,
      isActive: true,
    });
    await within(() => feeNotices.setNoticeActive(shopNoticeId, false, manager));
    expect((await db.feeNotice.findUniqueOrThrow({ where: { id: shopNoticeId } })).isActive).toBe(false);
    await db.feeNotice.update({ where: { id: shopNoticeId }, data: { isActive: true } });
  });

  it('lists a category notice whose categories it cannot read as a possible duplicate, never refusing the preview', async () => {
    const { clientRequestId: _key, ...asked } = notice({ targetType: 'BUILDING_CATEGORY', targetCategory: 'OFFICE' });
    const preview = await within(() => feeNotices.previewNotice(asked));

    // Offices, not shops: whether the stored notice reaches them is unknown, so the clerk is asked.
    expect(preview.duplicates).toEqual([expect.objectContaining({ id: shopNoticeId, scopeUnreadable: true })]);
  });

  it('asks for the confirmation of an unreadable notice to everyone, then issues', async () => {
    const refused = await refusal(within(() => feeNotices.issue(notice(), manager)));
    expect(refused.code).toBe('FEE_NOTICE_DUPLICATE');
    expect(refused.details?.duplicates).toEqual([expect.objectContaining({ id: townNoticeId, scopeUnreadable: true })]);

    const issued = await within(() => feeNotices.issue(notice({ acknowledgedDuplicates: [townNoticeId] }), manager));
    expect(issued.issued).toBe(citizens.length);
  });

  it('loads «فواتير تأثّرت بتصحيحات», leaving the bill out and counting it', async () => {
    const list = await within(() => corrections.list({ includeReviewed: true, limit: 20, offset: 0 }));

    expect(list.items.map((item) => item.paymentId)).toEqual([]);
    expect(list.totals.scopeUnreadable).toBe(1);
  });

  it('still bills nobody by either notice in the recurring run', async () => {
    const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 10, 9));
    await within(() => recurringBilling.runRecurringBilling(next));

    const nextKey = next.toISOString().slice(0, 7);
    expect(await db.citizenPayment.count({ where: { feeNoticeId: { in: [shopNoticeId, townNoticeId] }, periodKey: nextKey } })).toBe(0);
    const runs = await db.billingRunEntry.findMany({ where: { feeNoticeId: { in: [shopNoticeId, townNoticeId] }, periodKey: nextKey } });
    expect(runs.map((run) => run.failureKind)).toEqual(['FEE_NOTICE_SCOPE_UNREADABLE', 'FEE_NOTICE_SCOPE_UNREADABLE']);
  });
});
