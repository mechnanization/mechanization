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
import type { PaymentLedgerService } from './payment-ledger.service';
import { feeServices } from './fee-services.testing';
import type { RecurringBillingService } from './recurring-billing.service';

/**
 * A recurring notice whose stored scope this build cannot read (BF-02, R19).
 *
 * The case it guards: a later build stores `unitTypeIds` on a notice aimed at
 * mosques, and production rolls back to this one. Read with a schema that drops
 * unknown keys, the notice would bill every citizen every night. Read strictly,
 * the notice fails its run, named by `FEE_NOTICE_SCOPE_UNREADABLE`, bills nobody,
 * and the other notices still run.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_recurring_scope_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('a recurring notice whose stored scope carries a key from a newer build', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let recurringBilling: RecurringBillingService;
  let futureNoticeId: string;
  let healthyNoticeId: string;

  const scoped = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'spec', tenantSlug: 'recurring-scope', schemaName: SCHEMA, prisma: db }, work);

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    ({ recurringBilling } = feeServices(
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
    ));

    await db.user.createMany({
      data: [
        { id: randomUUID(), kind: 'CITIZEN', tenantSlug: 'recurring-scope', firstName: 'سمير', lastName: 'الحاج' },
        { id: randomUUID(), kind: 'CITIZEN', tenantSlug: 'recurring-scope', firstName: 'ليلى', lastName: 'الحاج' },
      ],
    });

    const monthly = {
      amount: 50_000,
      basis: 'FLAT' as const,
      frequency: 'MONTHLY' as const,
      targetType: 'ALL_CITIZENS' as const,
      dueDate: new Date('2026-01-15T00:00:00.000Z'),
    };
    // Stored as a later build would store it: a filter this build has never heard of.
    futureNoticeId = (
      await db.feeNotice.create({
        data: { ...monthly, title: 'رسم المساجد', scope: { residences: ['RESIDENT'], unitTypeIds: [randomUUID()] } },
        select: { id: true },
      })
    ).id;
    healthyNoticeId = (
      await db.feeNotice.create({
        data: { ...monthly, title: 'رسم النفايات الشهري', scope: { residences: ['RESIDENT'] } },
        select: { id: true },
      })
    ).id;
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('bills nobody on that notice, records it FAILED under its code, and runs the rest', async () => {
    const result = await scoped(() => recurringBilling.runRecurringBilling(new Date('2026-03-10T09:00:00.000Z')));

    expect(result).toEqual({ noticesConsidered: 2, invoicesCreated: 2, noticesFailed: 1 });
    expect(await db.citizenPayment.count({ where: { feeNoticeId: futureNoticeId } })).toBe(0);
    expect(await db.citizenPayment.count({ where: { feeNoticeId: healthyNoticeId, periodKey: '2026-03' } })).toBe(2);

    const runs = await db.billingRunEntry.findMany({ where: { periodKey: '2026-03' } });
    expect(runs.find((run) => run.feeNoticeId === futureNoticeId)).toMatchObject({
      outcome: 'FAILED',
      failureKind: 'FEE_NOTICE_SCOPE_UNREADABLE',
      invoicesCreated: 0,
    });
    expect(runs.find((run) => run.feeNoticeId === healthyNoticeId)).toMatchObject({
      outcome: 'ISSUED',
      invoicesCreated: 2,
    });
  });

  it('fails it again the next night rather than billing it, until a build that reads it is deployed', async () => {
    await scoped(() => recurringBilling.runRecurringBilling(new Date('2026-04-10T09:00:00.000Z')));
    expect(await db.citizenPayment.count({ where: { feeNoticeId: futureNoticeId } })).toBe(0);
    const run = await db.billingRunEntry.findUnique({
      where: { feeNoticeId_periodKey: { feeNoticeId: futureNoticeId, periodKey: '2026-04' } },
    });
    expect(run).toMatchObject({ outcome: 'FAILED', failureKind: 'FEE_NOTICE_SCOPE_UNREADABLE' });
  });
});
