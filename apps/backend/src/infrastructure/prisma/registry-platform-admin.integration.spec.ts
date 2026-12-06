import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

/**
 * Registry migration 0002 (the System Admin console): its backfill, every CHECK it
 * adds, its append-only and reversal triggers, that it can run twice, and that
 * Prisma applies it and then sees no drift — so the next registry draft cannot
 * undo the CHECKs and triggers Prisma does not model.
 *
 * The registry lives in `public`, which every other integration suite shares in
 * `TEST_DATABASE_URL`'s database while they run in parallel. So this suite creates
 * databases of its own, on the same server, and drops them after. Set
 * `TEST_DATABASE_URL` to run it (Postgres 17, a role that may CREATE DATABASE).
 * Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const REGISTRY = join(__dirname, 'registry');
const migrationSql = (folder: string) => readFileSync(join(REGISTRY, 'migrations', folder, 'migration.sql'), 'utf8');

/** docs/platform-admin-plan.md §10.1, as the backfill writes them. */
const FEATURE_KEYS = [
  'buildings',
  'cadastre',
  'cases',
  'fees',
  'arrears',
  'treasury',
  'requests',
  'quality',
  'reporting',
  'news_complaints',
];

const ACTIVE = '11111111-1111-4111-8111-111111111111';
const INACTIVE = '22222222-2222-4222-8222-222222222222';
const NEVER_PROVISIONED = '33333333-3333-4333-8333-333333333333';
const OPERATOR = '44444444-4444-4444-8444-444444444444';
const PAYMENT = '55555555-5555-4555-8555-555555555555';
const OTHER_TENANTS_PAYMENT = '66666666-6666-4666-8666-666666666666';

function databaseUrl(name: string): string {
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  return url.toString();
}

describeIfDb('registry 0002 — the System Admin console', () => {
  const name = `registry_0002_spec_${randomUUID().slice(0, 8)}`;
  let admin: Client;
  let db: Client;

  beforeAll(async () => {
    admin = new Client({ connectionString: TEST_DATABASE_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    db = new Client({ connectionString: databaseUrl(name) });
    await db.connect();

    // 0001 alone, then three municipalities the backfill must treat differently, then 0002.
    await db.query(migrationSql('0001_init'));
    await db.query(
      `INSERT INTO tenants (id, slug, name, "nameAr", "schemaName", "adminPathSegment", "referencePrefix", "isActive", "provisionedAt", "updatedAt") VALUES
        ($1, 'active-one', 'Active', 'نشطة', 'tenant_active_one', 'admin-portal-aaaaaa', 'ACT', true, now(), now()),
        ($2, 'inactive-one', 'Inactive', 'موقوفة', 'tenant_inactive_one', 'admin-portal-bbbbbb', 'INA', false, now(), now()),
        ($3, 'never-provisioned', 'Pending', 'بانتظار', 'tenant_never_provisioned', 'admin-portal-cccccc', 'PEN', true, NULL, now())`,
      [ACTIVE, INACTIVE, NEVER_PROVISIONED],
    );
    await db.query(migrationSql('0002_platform_admin'));

    // What the rule and trigger cases below need to exist.
    await db.query(
      `INSERT INTO platform_operators (id, email, "emailNormalized", "displayName", "passwordHash", "updatedAt")
       VALUES ($1, 'Op@Example.org', 'op@example.org', 'Operator', 'hash', now())`,
      [OPERATOR],
    );
    await db.query(
      `INSERT INTO tenant_subscription_plans ("id", "tenantId", "effectiveFrom", "paymentModel", "cycle", "currency", "setupFee", "recurringAmount", "createdById")
       VALUES ($1, $2, '2026-01-01', 'SETUP_AND_RECURRING', 'MONTHLY', 'USD', 500, 100, $3)`,
      [randomUUID(), ACTIVE, OPERATOR],
    );
    for (const [id, tenant] of [
      [PAYMENT, ACTIVE],
      [OTHER_TENANTS_PAYMENT, INACTIVE],
    ]) {
      await db.query(
        `INSERT INTO tenant_subscription_payments ("id", "tenantId", "kind", "amount", "currency", "receivedOn", "method", "createdById")
         VALUES ($1, $2, 'PAYMENT', 100, 'USD', '2026-02-01', 'CASH', $3)`,
        [id, tenant, OPERATOR],
      );
    }
    await db.query(
      `INSERT INTO platform_audit_log ("id", "operatorId", "action", "tenantId", "entityType") VALUES ($1, $2, 'tenant.deactivate', $3, 'Tenant')`,
      [randomUUID(), OPERATOR, INACTIVE],
    );
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin?.end();
  }, SETUP_TIMEOUT_MS);

  /** Runs one statement in a transaction that is always rolled back, and returns its error. */
  async function refusal(sql: string, params: unknown[] = []): Promise<Error | null> {
    await db.query('BEGIN');
    try {
      await db.query(sql, params);
      return null;
    } catch (error) {
      return error as Error;
    } finally {
      await db.query('ROLLBACK');
    }
  }

  describe('the backfill', () => {
    it('marks a provisioned municipality READY, active or not, and leaves one never provisioned PENDING', async () => {
      const { rows } = await db.query<{ id: string; provisioningStatus: string }>(
        `SELECT id, "provisioningStatus" FROM tenants ORDER BY slug`,
      );
      expect(Object.fromEntries(rows.map((r) => [r.id, r.provisioningStatus]))).toEqual({
        [ACTIVE]: 'READY',
        [INACTIVE]: 'READY',
        [NEVER_PROVISIONED]: 'PENDING',
      });
    });

    it('switches every catalogue feature on for every municipality', async () => {
      const { rows } = await db.query<{ tenantId: string; featureKey: string; enabled: boolean; changedById: string | null }>(
        `SELECT "tenantId", "featureKey", enabled, "changedById" FROM tenant_features`,
      );
      expect(rows).toHaveLength(3 * FEATURE_KEYS.length);
      expect(rows.every((r) => r.enabled && r.changedById === null)).toBe(true);
      for (const tenant of [ACTIVE, INACTIVE, NEVER_PROVISIONED]) {
        expect(rows.filter((r) => r.tenantId === tenant).map((r) => r.featureKey).sort()).toEqual([...FEATURE_KEYS].sort());
      }
    });

    it('runs a second time over itself without error or change', async () => {
      await db.query(migrationSql('0002_platform_admin'));
      const { rows } = await db.query<{ n: string }>(`SELECT count(*)::text AS n FROM tenant_features`);
      expect(rows[0]!.n).toBe(String(3 * FEATURE_KEYS.length));
    });
  });

  describe('each CHECK refuses its row, by name', () => {
    const op = () => randomUUID();
    /** A valid operator row but for what `o` changes. */
    const operatorRow = (o: { email?: string; norm?: string; display?: string; secret?: string; failures?: number; version?: number }) =>
      `INSERT INTO platform_operators (id, email, "emailNormalized", "displayName", "passwordHash", "updatedAt", "totpSecret", "totpFailedAttempts", "tokenVersion")
       VALUES ('${op()}', '${o.email ?? 'a@b.org'}', '${o.norm ?? 'a@b.org'}', '${o.display ?? 'A'}', 'hash', now(),
               ${o.secret === undefined ? 'NULL' : `'${o.secret}'`}, ${o.failures ?? 0}, ${o.version ?? 0})`;
    const planRow = (model: string, cycle: string, currency: string, setupFee: string, recurring: string, note = 'NULL') =>
      `INSERT INTO tenant_subscription_plans ("id", "tenantId", "effectiveFrom", "paymentModel", "cycle", "currency", "setupFee", "recurringAmount", "note", "createdById")
       VALUES ('${op()}', '${ACTIVE}', '2026-03-01', '${model}', ${cycle}, '${currency}', ${setupFee}, ${recurring}, ${note}, '${OPERATOR}')`;
    const paymentRow = (columns: {
      kind?: string;
      amount?: string;
      currency?: string;
      method?: string;
      reference?: string;
      note?: string;
      reversesId?: string;
    }) =>
      `INSERT INTO tenant_subscription_payments ("id", "tenantId", "kind", "amount", "currency", "receivedOn", "method", "reference", "note", "reversesId", "createdById")
       VALUES ('${op()}', '${ACTIVE}', '${columns.kind ?? 'PAYMENT'}', ${columns.amount ?? '100'}, '${columns.currency ?? 'USD'}', '2026-02-02',
               ${columns.method ?? `'CASH'`}, ${columns.reference ?? 'NULL'}, ${columns.note ?? 'NULL'}, ${columns.reversesId ?? 'NULL'}, '${OPERATOR}')`;

    const cases: Array<[string, string]> = [
      ['tenants_tier_format', `UPDATE tenants SET tier = 'Basic' WHERE id = '${ACTIVE}'`],
      ['tenants_deactivation_recorded_whole', `UPDATE tenants SET "deactivatedAt" = now() WHERE id = '${INACTIVE}'`],
      ['tenants_deactivation_means_inactive', `UPDATE tenants SET "deactivatedAt" = now(), "deactivationReason" = 'x' WHERE id = '${ACTIVE}'`],
      ['tenants_deactivation_reason_present', `UPDATE tenants SET "deactivatedAt" = now(), "deactivationReason" = '  ' WHERE id = '${INACTIVE}'`],
      ['tenants_provisioning_error_length', `UPDATE tenants SET "provisioningError" = repeat('x', 2001) WHERE id = '${ACTIVE}'`],
      ['platform_operators_email_normalized', operatorRow({ email: 'A@B.org', norm: 'A@B.org' })],
      ['platform_operators_display_name_present', operatorRow({ display: '  ' })],
      // A secret with no confirmation time.
      ['platform_operators_totp_confirmed_whole', operatorRow({ secret: 'SECRET' })],
      ['platform_operators_totp_failures_not_negative', operatorRow({ failures: -1 })],
      ['platform_operators_token_version_not_negative', operatorRow({ version: -1 })],
      [
        'platform_refresh_tokens_hash_format',
        `INSERT INTO platform_refresh_tokens ("id", "operatorId", "familyId", "tokenHash", "tokenVersion", "expiresAt") VALUES ('${op()}', '${OPERATOR}', '${op()}', 'not-a-hash', 0, now())`,
      ],
      [
        'platform_refresh_tokens_retry_count_not_negative',
        `INSERT INTO platform_refresh_tokens ("id", "operatorId", "familyId", "tokenHash", "tokenVersion", "expiresAt", "retryCount") VALUES ('${op()}', '${OPERATOR}', '${op()}', repeat('a', 64), 0, now(), -1)`,
      ],
      ['tenant_features_key_format', `INSERT INTO tenant_features ("tenantId", "featureKey", "enabled") VALUES ('${ACTIVE}', 'Fees', true)`],
      ['tenant_subscription_plans_currency_format', planRow('SETUP_AND_RECURRING', `'MONTHLY'`, 'usd', '500', '100')],
      ['tenant_subscription_plans_setup_fee_not_negative', planRow('SETUP_AND_RECURRING', `'MONTHLY'`, 'USD', '-1', '100')],
      // The NULL trap: "recurringAmount" > 0 alone is NULL when the amount is, and a CHECK passes on NULL.
      ['tenant_subscription_plans_recurring_shape', planRow('SETUP_AND_RECURRING', `'MONTHLY'`, 'USD', '500', 'NULL')],
      ['tenant_subscription_plans_setup_shape', planRow('RECURRING_ONLY', `'MONTHLY'`, 'USD', '50', '100')],
      ['tenant_subscription_plans_note_length', planRow('SETUP_AND_RECURRING', `'MONTHLY'`, 'USD', '500', '100', `repeat('x', 501)`)],
      ['tenant_subscription_payments_amount_positive', paymentRow({ amount: '0' })],
      ['tenant_subscription_payments_currency_format', paymentRow({ currency: 'Usd' })],
      ['tenant_subscription_payments_method_format', paymentRow({ method: `'cash'` })],
      ['tenant_subscription_payments_reference_length', paymentRow({ reference: `repeat('x', 121)` })],
      ['tenant_subscription_payments_note_length', paymentRow({ note: `repeat('x', 501)` })],
      ['tenant_subscription_payments_reversal_names_its_payment', paymentRow({ reversesId: `'${PAYMENT}'` })],
      ['tenant_subscription_payments_payment_has_method', paymentRow({ method: 'NULL' })],
      ['tenant_subscription_payments_reversal_has_reason', paymentRow({ kind: 'REVERSAL', method: 'NULL', reversesId: `'${PAYMENT}'` })],
      [
        'platform_audit_log_action_format',
        `INSERT INTO platform_audit_log ("id", "action", "entityType") VALUES ('${op()}', 'X', 'Tenant')`,
      ],
    ];

    it('covers every CHECK the migration adds', async () => {
      const { rows } = await db.query<{ name: string }>(
        `SELECT c.conname AS name FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
          WHERE n.nspname = 'public' AND c.contype = 'c'`,
      );
      expect(rows.map((r) => r.name).sort()).toEqual(cases.map(([constraint]) => constraint).sort());
    });

    it.each(cases)('%s', async (constraint, sql) => {
      const error = await refusal(sql);
      expect(error?.message).toContain(`"${constraint}"`);
    });
  });

  describe('the triggers', () => {
    const ledgers: Array<[string, string]> = [
      ['tenant_subscription_plans', `"note" = 'x'`],
      ['tenant_subscription_payments', `"reference" = 'x'`],
      ['platform_audit_log', `"entityId" = 'x'`],
    ];

    it.each(ledgers)('%s refuses UPDATE, DELETE and TRUNCATE', async (table, change) => {
      expect((await refusal(`UPDATE ${table} SET ${change}`))?.message).toBe(`${table} is append-only (attempted UPDATE)`);
      expect((await refusal(`DELETE FROM ${table}`))?.message).toBe(`${table} is append-only (attempted DELETE)`);
      expect((await refusal(`TRUNCATE ${table} CASCADE`))?.message).toBe(`${table} is append-only: TRUNCATE is refused`);
    });

    const reversal = (reversesId: string, amount = '100', currency = 'USD') =>
      `INSERT INTO tenant_subscription_payments ("id", "tenantId", "kind", "amount", "currency", "receivedOn", "note", "reversesId", "createdById")
       VALUES ('${randomUUID()}', '${ACTIVE}', 'REVERSAL', ${amount}, '${currency}', '2026-02-03', 'typed twice', '${reversesId}', '${OPERATOR}')`;

    it('refuses a reversal of another municipality’s payment', async () => {
      expect((await refusal(reversal(OTHER_TENANTS_PAYMENT)))?.message).toBe('subscription reversal does not match its payment');
    });

    it('refuses a reversal whose amount or currency differs from its payment', async () => {
      expect((await refusal(reversal(PAYMENT, '99')))?.message).toBe('subscription reversal does not match its payment');
      expect((await refusal(reversal(PAYMENT, '100', 'LBP')))?.message).toBe('subscription reversal does not match its payment');
    });

    it('accepts a matching reversal, once', async () => {
      expect(await refusal(reversal(PAYMENT))).toBeNull();
      await db.query('BEGIN');
      try {
        await db.query(reversal(PAYMENT));
        await expect(db.query(reversal(PAYMENT))).rejects.toThrow('tenant_subscription_payments_reversesId_key');
      } finally {
        await db.query('ROLLBACK');
      }
    });
  });

  describe('through Prisma, on an empty database', () => {
    const fresh = `registry_0002_prisma_${randomUUID().slice(0, 8)}`;
    const prisma = require.resolve('prisma/build/index.js');
    const schema = join(REGISTRY, 'schema.prisma');
    const run = (args: string[]) =>
      spawnSync(process.execPath, [prisma, ...args], {
        env: { ...process.env, DATABASE_URL: databaseUrl(fresh), DIRECT_URL: databaseUrl(fresh) },
        encoding: 'utf8',
      });

    beforeAll(async () => {
      await admin.query(`CREATE DATABASE "${fresh}"`);
    }, SETUP_TIMEOUT_MS);

    afterAll(async () => {
      await admin?.query(`DROP DATABASE IF EXISTS "${fresh}" WITH (FORCE)`);
    }, SETUP_TIMEOUT_MS);

    it('applies 0001 and 0002, and then sees no drift from schema.prisma', () => {
      const deploy = run(['migrate', 'deploy', '--schema', schema]);
      expect(deploy.status).toBe(0);
      expect(deploy.stdout).toContain('0002_platform_admin');

      // Prisma does not model CHECKs or triggers. An empty diff means it does not see
      // them as drift either, so the next registry draft will not try to drop them.
      const diff = run(['migrate', 'diff', '--from-url', databaseUrl(fresh), '--to-schema-datamodel', schema, '--exit-code']);
      expect(diff.stdout).toContain('No difference detected');
      expect(diff.status).toBe(0);
    }, SETUP_TIMEOUT_MS);
  });
});
