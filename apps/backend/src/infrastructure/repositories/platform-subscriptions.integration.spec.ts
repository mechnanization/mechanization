import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { PrismaClient as RegistryPrismaClient } from '../../generated/registry-client';
import type { RegistryPrismaService } from '../prisma/registry-prisma.service';
import { PrismaPlatformSubscriptionRepository } from './platform-subscription.repository';
import { PrismaPlatformTenantRepository } from './platform-tenant.repository';
import { PlatformSubscriptionsService } from '../../application/features/platform/platform-subscriptions.service';

/**
 * A municipality's subscription on Postgres 17 (docs/platform-admin-plan.md §3.8, §3.9,
 * §8.5; D3-197's acceptance): concurrent reversals of one payment make exactly one
 * reversal, concurrent presses of one retry key make one row, plan history is never
 * changed, and each write's audit row commits with it.
 *
 * The registry is `public`, shared by every suite in `TEST_DATABASE_URL`'s database, so
 * this suite makes a database of its own and drops it after. Set `TEST_DATABASE_URL` to
 * run it (a role that may CREATE DATABASE). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 120_000;

const REGISTRY_MIGRATIONS = join(__dirname, '../prisma/registry/migrations');
const OPERATOR = '44444444-4444-4444-8444-444444444444';
const TENANT = '11111111-1111-4111-8111-111111111111';
const OTHER_TENANT = '22222222-2222-4222-8222-222222222222';
const STATEMENT_TENANT = '33333333-3333-4333-8333-333333333333';
const ACTOR = { operatorId: OPERATOR };
const TODAY = '2026-06-15';

function databaseUrl(name: string): string {
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  return url.toString();
}

describeIfDb('a municipality’s subscription on Postgres', () => {
  const name = `platform_subscriptions_spec_${randomUUID().slice(0, 8)}`;
  let admin: Client;
  let db: Client;
  let registry: RegistryPrismaClient;
  let service: PlatformSubscriptionsService;

  beforeAll(async () => {
    admin = new Client({ connectionString: TEST_DATABASE_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    db = new Client({ connectionString: databaseUrl(name) });
    await db.connect();
    for (const folder of ['0001_init', '0002_platform_admin']) {
      await db.query(readFileSync(join(REGISTRY_MIGRATIONS, folder, 'migration.sql'), 'utf8'));
    }
    await db.query(
      `INSERT INTO platform_operators (id, email, "emailNormalized", "displayName", "passwordHash", "updatedAt")
       VALUES ($1, 'Op@Example.org', 'op@example.org', 'Operator', 'hash', now())`,
      [OPERATOR],
    );
    await db.query(
      `INSERT INTO tenants (id, slug, name, "nameAr", "schemaName", "adminPathSegment", "referencePrefix", "provisioningStatus", "provisionedAt", "updatedAt") VALUES
        ($1, 'tyre', 'Tyre', 'صور', 'tenant_tyre', 'admin-portal-aaaaaa', 'TYR', 'READY', now(), now()),
        ($2, 'sidon', 'Sidon', 'صيدا', 'tenant_sidon', 'admin-portal-bbbbbb', 'SID', 'READY', now(), now()),
        ($3, 'jezzine', 'Jezzine', 'جزين', 'tenant_jezzine', 'admin-portal-cccccc', 'JEZ', 'READY', now(), now())`,
      [TENANT, OTHER_TENANT, STATEMENT_TENANT],
    );

    registry = new RegistryPrismaClient({ datasources: { db: { url: databaseUrl(name) } } });
    const client = registry as unknown as RegistryPrismaService;
    service = new PlatformSubscriptionsService(new PrismaPlatformSubscriptionRepository(client), new PrismaPlatformTenantRepository(client));

    await service.createPlan(
      TENANT,
      { effectiveFrom: '2026-01-01', paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY', currency: 'USD', setupFee: 0, recurringAmount: 100, clientRequestId: randomUUID() },
      ACTOR,
    );
    for (const tenantId of [OTHER_TENANT, STATEMENT_TENANT]) await service.createPlan(
      tenantId,
      { effectiveFrom: '2026-01-01', paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY', currency: 'USD', setupFee: 0, recurringAmount: 50, clientRequestId: randomUUID() },
      ACTOR,
    );
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await registry?.$disconnect();
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin?.end();
  }, SETUP_TIMEOUT_MS);

  const count = async (sql: string, params: unknown[] = []) => Number((await db.query(sql, params)).rows[0].count);
  const pay = (amount: number, key: string = randomUUID(), tenantId = TENANT) =>
    service.recordPayment(tenantId, { amount, currency: 'USD', receivedOn: '2026-02-01', method: 'CASH', clientRequestId: key }, ACTOR, TODAY);

  it('makes exactly one reversal of a payment however many are pressed at once', async () => {
    const payment = await pay(100);
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => service.reversePayment(TENANT, payment.id, { reason: 'Recorded twice', clientRequestId: randomUUID() }, ACTOR, TODAY)),
    );

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of results.filter((candidate) => candidate.status === 'rejected')) {
      expect((result as PromiseRejectedResult).reason).toMatchObject({ code: 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED' });
    }
    expect(await count(`SELECT count(*) FROM tenant_subscription_payments WHERE "reversesId" = $1`, [payment.id])).toBe(1);
    expect(await count(`SELECT count(*) FROM platform_audit_log WHERE action = 'subscription.payment_reverse' AND after->>'reverses' = $1`, [payment.id])).toBe(1);
  });

  it('refuses a reversal that loses the race on the index as already reversed, naming the winner', async () => {
    const payment = await pay(40);
    // A competing reversal, written and not yet committed: the service's check cannot see it, so its insert waits on the index.
    const competitor = new Client({ connectionString: databaseUrl(name) });
    await competitor.connect();
    const winner = randomUUID();
    try {
      await competitor.query('BEGIN');
      await competitor.query(
        `INSERT INTO tenant_subscription_payments (id, "tenantId", kind, amount, currency, "receivedOn", note, "reversesId", "createdById")
         VALUES ($1, $2, 'REVERSAL', 40, 'USD', $3, 'Competing reversal', $4, $5)`,
        [winner, TENANT, TODAY, payment.id, OPERATOR],
      );
      const losing = service.reversePayment(TENANT, payment.id, { reason: 'Recorded twice', clientRequestId: randomUUID() }, ACTOR, TODAY);
      const outcome = losing.then(
        () => 'written',
        (error: unknown) => error,
      );
      await new Promise((resolve) => setTimeout(resolve, 500));
      await competitor.query('COMMIT');
      await expect(outcome).resolves.toMatchObject({ code: 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED', params: { reversalId: winner } });
    } finally {
      await competitor.end();
    }
    expect(await count(`SELECT count(*) FROM tenant_subscription_payments WHERE "reversesId" = $1`, [payment.id])).toBe(1);
  });

  it('makes one payment of one retry key pressed several times at once, and answers each press with it', async () => {
    const key = randomUUID();
    const answers = await Promise.all(Array.from({ length: 5 }, () => pay(70, key)));

    expect(new Set(answers.map((answer) => answer.id)).size).toBe(1);
    expect(await count(`SELECT count(*) FROM tenant_subscription_payments WHERE "clientRequestId" = $1`, [key])).toBe(1);
    expect(await count(`SELECT count(*) FROM platform_audit_log WHERE "entityId" = $1`, [answers[0]!.id])).toBe(1);
  });

  it('adds plan versions and never changes one; a retried version is found by its audit row', async () => {
    const { rows: before } = await db.query(`SELECT id, "recurringAmount"::text, "createdAt" FROM tenant_subscription_plans WHERE "tenantId" = $1`, [TENANT]);
    const key = randomUUID();
    const version = { effectiveFrom: '2026-04-01', paymentModel: 'RECURRING_ONLY' as const, cycle: 'MONTHLY' as const, currency: 'USD' as const, setupFee: 0, recurringAmount: 120, clientRequestId: key };

    const [first, again] = await Promise.all([service.createPlan(TENANT, version, ACTOR), service.createPlan(TENANT, version, ACTOR)]);
    expect(again.id).toBe(first.id);
    await expect(service.createPlan(TENANT, { ...version, recurringAmount: 130 }, ACTOR)).rejects.toMatchObject({ code: 'PLATFORM_REQUEST_KEY_REUSED' });

    const { rows: after } = await db.query(`SELECT id, "recurringAmount"::text, "createdAt" FROM tenant_subscription_plans WHERE "tenantId" = $1`, [TENANT]);
    expect(after).toHaveLength(before.length + 1);
    expect(after).toEqual(expect.arrayContaining(before));
  });

  it('refuses to reverse a reversal, or another municipality’s payment', async () => {
    const payment = await pay(30);
    const reversal = await service.reversePayment(TENANT, payment.id, { reason: 'Wrong amount', clientRequestId: randomUUID() }, ACTOR, TODAY);
    await expect(service.reversePayment(TENANT, reversal.id, { reason: 'x', clientRequestId: randomUUID() }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_ENTRY_NOT_A_PAYMENT',
    });

    const theirs = await pay(50, randomUUID(), OTHER_TENANT);
    await expect(service.reversePayment(TENANT, theirs.id, { reason: 'x', clientRequestId: randomUUID() }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_ENTRY_NOT_FOUND',
    });
    expect(await count(`SELECT count(*) FROM tenant_subscription_payments WHERE "reversesId" = $1`, [theirs.id])).toBe(0);
  });

  it('derives the statement from the rows, in exact amounts', async () => {
    await pay(50, randomUUID(), STATEMENT_TENANT);
    const statement = await service.statement(STATEMENT_TENANT, { asOf: '2026-03-15' });
    // 50 a month from January: January, February and March due; one payment of 50, so February is the first unpaid.
    expect(statement.balances).toEqual([{ currency: 'USD', due: 150, paid: 50, balance: 100 }]);
    expect(statement).toMatchObject({ paidThrough: '2026-01-31', overdueDays: 42 });
  });
});
