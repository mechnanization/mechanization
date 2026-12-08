import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { migrateTenantSchema } from './tenant-migrator';

/**
 * Migration 0133: a credit follows its person through «دمج ملفين» (BF-83;
 * docs/billing-charges-plan.md §2.4). `citizen_credits` stays written once but
 * for `citizenId`, which the merge and its undo re-point; every other change,
 * a DELETE, a TRUNCATE, and every write to `citizen_credit_uses` are refused as
 * 0131 left them.
 *
 * Set `TEST_DATABASE_URL` to a throwaway Postgres 17; never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_credit_follows_merge_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const APPEND_ONLY = /is append-only/;

describeIfDb('migration 0133: a credit may change owner, and nothing else', () => {
  let ddl: Client;
  let rima: string;
  let samir: string;
  let creditId: string;
  let useId: string;

  const inSchema = async (sql: string, params: unknown[] = []) => {
    await ddl.query('BEGIN');
    try {
      await ddl.query(`SET LOCAL search_path TO "${SCHEMA}"`);
      const result = await ddl.query(sql, params);
      await ddl.query('COMMIT');
      return result;
    } catch (error) {
      await ddl.query('ROLLBACK');
      throw error;
    }
  };

  /** Runs `sql` in the spec schema, rolled back, and returns the error it raised, or null. */
  const refusal = async (sql: string, params: unknown[] = []): Promise<Error | null> => {
    await ddl.query('BEGIN');
    try {
      await ddl.query(`SET LOCAL search_path TO "${SCHEMA}"`);
      await ddl.query(sql, params);
      return null;
    } catch (error) {
      return error as Error;
    } finally {
      await ddl.query('ROLLBACK');
    }
  };

  const person = async (kind: 'CITIZEN' | 'STAFF'): Promise<string> => {
    const id = randomUUID();
    await inSchema(
      `INSERT INTO "users" ("id", "kind", "tenantSlug", "firstName", "lastName", "updatedAt")
       VALUES ($1, $2::"UserKind", 'spec', 'مواطن', 'تجربة', now())`,
      [id, kind],
    );
    return id;
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    rima = await person('CITIZEN');
    samir = await person('CITIZEN');
    const clerk = await person('STAFF');
    const types = await inSchema(`SELECT "id" FROM "fee_types" WHERE "isSystem" ORDER BY "sortOrder" LIMIT 1`);
    const feeTypeId = (types.rows[0] as { id: string }).id;
    const billId = randomUUID();
    await inSchema(
      `INSERT INTO "citizen_payments" ("id", "citizenId", "title", "amount", "dueDate", "periodKey", "updatedAt")
       VALUES ($1, $2, 'رسم', 100000, now(), '2027', now())`,
      [billId, rima],
    );
    const chargeId = randomUUID();
    await inSchema(
      `INSERT INTO "fee_charges" ("id", "kind", "feeTypeId", "periodKey", "liableCitizenId",
                                  "partNumerator", "partDenominator", "amount", "billId", "status")
       VALUES ($1, 'DIRECT', $2, '2027', $3, 1, 1, 60000, $4, 'OPEN')`,
      [chargeId, feeTypeId, rima, billId],
    );
    creditId = randomUUID();
    await inSchema(
      `INSERT INTO "citizen_credits" ("id", "citizenId", "amount", "sourceChargeId",
                                      "chargeAmountBefore", "chargeAmountAfter", "reason", "raisedById")
       VALUES ($1, $2, 40000, $3, 100000, 60000, 'تصحيح المساحة', $4)`,
      [creditId, rima, chargeId, clerk],
    );
    useId = randomUUID();
    await inSchema(
      `INSERT INTO "citizen_credit_uses" ("id", "creditId", "kind", "amount", "chargeId", "recordedById")
       VALUES ($1, $2, 'APPLIED', 10000, $3, $4)`,
      [useId, creditId, chargeId, clerk],
    );
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('moves a credit to another person, and back, with nothing else changed', async () => {
    const before = await inSchema(`SELECT to_jsonb(c) - 'citizenId' AS rest FROM "citizen_credits" c WHERE "id" = $1`, [
      creditId,
    ]);
    await inSchema(`UPDATE "citizen_credits" SET "citizenId" = $2 WHERE "id" = $1`, [creditId, samir]);
    const moved = await inSchema(
      `SELECT "citizenId", to_jsonb(c) - 'citizenId' AS rest FROM "citizen_credits" c WHERE "id" = $1`,
      [creditId],
    );
    expect(moved.rows[0].citizenId).toBe(samir);
    expect(moved.rows[0].rest).toEqual(before.rows[0].rest);

    await inSchema(`UPDATE "citizen_credits" SET "citizenId" = $2 WHERE "id" = $1`, [creditId, rima]);
    const back = await inSchema(`SELECT "citizenId" FROM "citizen_credits" WHERE "id" = $1`, [creditId]);
    expect(back.rows[0].citizenId).toBe(rima);
  });

  it('passes an UPDATE that rewrites the owner to itself', async () => {
    expect(await refusal(`UPDATE "citizen_credits" SET "citizenId" = "citizenId" WHERE "id" = $1`, [creditId])).toBeNull();
  });

  it.each([
    ['the amount', `"amount" = 1`],
    ['the reason', `"reason" = 'سبب آخر'`],
    ['the source charge figures', `"chargeAmountAfter" = 50000`],
    ['the currency', `"currency" = 'USD'`],
    ['when it was raised', `"createdAt" = now() - interval '1 day'`],
  ])('refuses a change of %s', async (_what, set) => {
    const error = await refusal(`UPDATE "citizen_credits" SET ${set} WHERE "id" = $1`, [creditId]);
    expect(error?.message).toMatch(APPEND_ONLY);
  });

  it('refuses the owner moving together with anything else', async () => {
    const error = await refusal(`UPDATE "citizen_credits" SET "citizenId" = $2, "amount" = 1 WHERE "id" = $1`, [
      creditId,
      samir,
    ]);
    expect(error?.message).toMatch(APPEND_ONLY);
  });

  it('refuses an owner who is not a person on the register', async () => {
    const error = await refusal(`UPDATE "citizen_credits" SET "citizenId" = $2 WHERE "id" = $1`, [creditId, randomUUID()]);
    expect((error as { code?: string } | null)?.code).toBe('23503');
  });

  it('still refuses a DELETE and a TRUNCATE of a credit', async () => {
    expect((await refusal(`DELETE FROM "citizen_credits" WHERE "id" = $1`, [creditId]))?.message).toMatch(APPEND_ONLY);
    expect((await refusal(`TRUNCATE "citizen_credits" CASCADE`))?.message).toMatch(APPEND_ONLY);
  });

  it('leaves the uses append-only, every column', async () => {
    expect((await refusal(`UPDATE "citizen_credit_uses" SET "amount" = 1 WHERE "id" = $1`, [useId]))?.message).toMatch(
      APPEND_ONLY,
    );
    expect(
      (await refusal(`UPDATE "citizen_credit_uses" SET "creditId" = "creditId" WHERE "id" = $1`, [useId]))?.message,
    ).toMatch(APPEND_ONLY);
    expect((await refusal(`DELETE FROM "citizen_credit_uses" WHERE "id" = $1`, [useId]))?.message).toMatch(APPEND_ONLY);
  });

  it('pins the new function to pg_catalog, like every guard', async () => {
    const { rows } = await ddl.query<{ config: string[] | null }>(
      `SELECT p.proconfig AS config FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE p.proname = 'reject_credit_change_but_owner' AND n.nspname = $1`,
      [SCHEMA],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.config).toEqual(['search_path=pg_catalog']);
  });
});
