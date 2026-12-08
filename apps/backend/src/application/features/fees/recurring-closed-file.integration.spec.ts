import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import type { RedisCacheService } from '../../../infrastructure/cache/redis-cache.service';
import type { WhishGateway } from '../../../domain/interfaces/whish-gateway.interface';
import type { AuditService } from '../audit/audit.service';
import { DataQualityService } from '../quality/data-quality.service';
import type { FeesService } from './fees.service';
import type { PaymentLedgerService } from './payment-ledger.service';
import { feeServices } from './fee-services.testing';
import type { RecurringBillingService } from './recurring-billing.service';

/**
 * A recurring notice for one named citizen whose file is later archived (BF-61,
 * audit finding 17). Billing nobody is the right outcome; the run used to record
 * it FAILED every night, a false alarm that buried real failures. It records the
 * period SKIPPED, and «ملاحظات الجودة» says so once, per notice.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_recurring_closed_file_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('a recurring notice whose one citizen is archived', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let fees: FeesService;
  let recurringBilling: RecurringBillingService;
  let quality: DataQualityService;
  let archivedNoticeId: string;
  let liveNoticeId: string;
  let archivedCitizenId: string;

  const scoped = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'spec', tenantSlug: 'closed-file', schemaName: SCHEMA, prisma: db }, work);

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const emitter = { emit: jest.fn() } as unknown as EventEmitter2;
    ({ fees, recurringBilling } = feeServices(
      context,
      emitter,
      {} as WhishGateway,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as unknown as RedisCacheService,
      {} as PaymentLedgerService,
      { recordInTransaction: jest.fn(), record: jest.fn() } as unknown as AuditService,
    ));
    quality = new DataQualityService(
      context,
      { proposals: jest.fn().mockResolvedValue({ total: 0, items: [] }) } as never,
      emitter,
      { get: jest.fn().mockResolvedValue(null), set: jest.fn(), invalidatePrefix: jest.fn() } as never,
      { getOrThrow: () => 0 } as never,
      fees,
    );

    archivedCitizenId = randomUUID();
    const liveCitizenId = randomUUID();
    await db.user.createMany({
      data: [
        { id: archivedCitizenId, kind: 'CITIZEN', tenantSlug: 'closed-file', firstName: 'نزار', lastName: 'قاسم' },
        { id: liveCitizenId, kind: 'CITIZEN', tenantSlug: 'closed-file', firstName: 'ريم', lastName: 'قاسم' },
      ],
    });
    const monthly = {
      amount: 25_000,
      basis: 'FLAT' as const,
      frequency: 'MONTHLY' as const,
      targetType: 'INDIVIDUAL_CITIZEN' as const,
      dueDate: new Date('2026-01-10T00:00:00.000Z'),
    };
    archivedNoticeId = (
      await db.feeNotice.create({
        data: { ...monthly, title: 'اشتراك المولّد', targetCitizenId: archivedCitizenId },
        select: { id: true },
      })
    ).id;
    liveNoticeId = (
      await db.feeNotice.create({
        data: { ...monthly, title: 'اشتراك المولّد', targetCitizenId: liveCitizenId },
        select: { id: true },
      })
    ).id;
    // Archived after the notice was issued: the notice stays active.
    await db.user.update({ where: { id: archivedCitizenId }, data: { isActive: false } });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('records each period SKIPPED, never FAILED, over two nightly runs, and still bills the other notice', async () => {
    for (const [night, periodKey] of [
      ['2026-03-02T02:00:00.000Z', '2026-03'],
      ['2026-03-03T02:00:00.000Z', '2026-03'],
      ['2026-04-01T02:00:00.000Z', '2026-04'],
    ] as const) {
      const result = await scoped(() => recurringBilling.runRecurringBilling(new Date(night)));
      expect(result.noticesFailed).toBe(0);
      const run = await db.billingRunEntry.findUnique({
        where: { feeNoticeId_periodKey: { feeNoticeId: archivedNoticeId, periodKey } },
      });
      expect(run).toMatchObject({ outcome: 'SKIPPED', failureKind: null, invoicesCreated: 0 });
    }
    expect(await db.citizenPayment.count({ where: { feeNoticeId: archivedNoticeId } })).toBe(0);
    expect(await db.citizenPayment.count({ where: { feeNoticeId: liveNoticeId } })).toBe(2);
    expect(await db.billingRunEntry.count({ where: { outcome: 'FAILED' } })).toBe(0);
  });

  it('says so once in «ملاحظات الجودة», naming the file, and only for the closed one', async () => {
    const findings = (await scoped(() => quality.findings())).items.filter(
      (finding) => finding.kind === 'RECURRING_NOTICE_ON_CLOSED_FILE',
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      subjectKey: archivedNoticeId,
      severity: 'LOW',
      dismissable: true,
      subjects: [expect.objectContaining({ kind: 'citizen', id: archivedCitizenId })],
    });
  });

  it('clears once the notice is stopped', async () => {
    await db.feeNotice.update({ where: { id: archivedNoticeId }, data: { isActive: false } });
    const findings = (await scoped(() => quality.findings())).items.filter(
      (finding) => finding.kind === 'RECURRING_NOTICE_ON_CLOSED_FILE',
    );
    expect(findings).toHaveLength(0);
  });
});
