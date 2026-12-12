import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { migrateTenantSchema } from './tenant-migrator';

/**
 * Migrations 0124 and 0125: the Day3ati role an administrator chose for a staff
 * account, the rules the database holds on it, and the backfill that writes down
 * the role each account held under the old rules.
 *
 * The backfill is checked by clearing the stored roles (as a schema looks before
 * 0125) and running the file again: each account gets the role `planStaffSync`
 * gave it before 2026-12-02, and a run once a role is stored changes nothing.
 *
 * Set `TEST_DATABASE_URL` to a throwaway Postgres 17; never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_staff_day3ati_role_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const BACKFILL = readFileSync(
  join(__dirname, 'tenant/migrations/0125_staff_day3ati_role_backfill/migration.sql'),
  'utf8',
);

describeIfDb('migrations 0124 and 0125: a staff account’s Day3ati role', () => {
  let ddl: Client;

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

  /** Runs `sql` in the spec schema and returns the Postgres error code it raised, or null. */
  const refusal = async (sql: string, params: unknown[] = []): Promise<string | null> => {
    await ddl.query('BEGIN');
    try {
      await ddl.query(`SET LOCAL search_path TO "${SCHEMA}"`);
      await ddl.query(sql, params);
      return null;
    } catch (error) {
      return (error as { code?: string }).code ?? 'unknown';
    } finally {
      await ddl.query('ROLLBACK');
    }
  };

  const staff = async (role: string, handlesComplaints = false): Promise<string> => {
    const id = randomUUID();
    await inSchema(
      `INSERT INTO "users" ("id", "kind", "tenantSlug", "email", "firstName", "lastName", "role", "handlesComplaints", "updatedAt")
       VALUES ($1, 'STAFF', 'spec', $2, 'موظف', 'تجربة', $3::"StaffRole", $4, now())`,
      [id, `${id}@spec.gov.lb`, role, handlesComplaints],
    );
    return id;
  };

  const roleOf = async (id: string) =>
    (
      await inSchema(`SELECT "day3atiRole", "day3atiPermissions" FROM "users" WHERE "id" = $1`, [id])
    ).rows[0] as { day3atiRole: string | null; day3atiPermissions: string[] };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('gives each account the role the old rules gave it, and nobody else one', async () => {
    const admin = await staff('SUPER_ADMIN');
    const officer = await staff('ADMINISTRATIVE_OFFICER');
    const adminOnComplaints = await staff('SUPER_ADMIN', true);
    const inspectorOnComplaints = await staff('FIELD_INSPECTOR', true);
    const inspector = await staff('FIELD_INSPECTOR');
    const viewerSwitchedOn = await staff('VIEWER', true);
    const citizen = randomUUID();
    await inSchema(
      `INSERT INTO "users" ("id", "kind", "tenantSlug", "firstName", "lastName", "updatedAt") VALUES ($1, 'CITIZEN', 'spec', 'مواطن', 'تجربة', now())`,
      [citizen],
    );

    // As the schema stood before 0125: no stored roles.
    await inSchema(`UPDATE "users" SET "day3atiRole" = NULL, "day3atiPermissions" = '{}'`);
    await inSchema(BACKFILL);

    const news = { day3atiRole: 'news_editor', day3atiPermissions: ['dashboard.access', 'news.publish', 'news.write'] };
    const complaints = {
      day3atiRole: 'complaints_officer',
      day3atiPermissions: ['complaints.manage', 'complaints.view', 'dashboard.access'],
    };
    const none = { day3atiRole: null, day3atiPermissions: [] };

    expect(await roleOf(admin)).toEqual(news);
    expect(await roleOf(officer)).toEqual(news);
    expect(await roleOf(adminOnComplaints)).toEqual(complaints);
    expect(await roleOf(inspectorOnComplaints)).toEqual(complaints);
    expect(await roleOf(inspector)).toEqual(none);
    expect(await roleOf(viewerSwitchedOn)).toEqual(none);
    expect(await roleOf(citizen)).toEqual(none);
  });

  it('changes nothing when run again once an administrator has chosen roles', async () => {
    const cleared = await staff('SUPER_ADMIN');
    const chosen = await staff('COLLECTOR');
    await inSchema(`UPDATE "users" SET "day3atiRole" = NULL, "day3atiPermissions" = '{}' WHERE "id" = $1`, [cleared]);
    await inSchema(`UPDATE "users" SET "day3atiRole" = 'news_and_reports', "day3atiPermissions" = '{news.write}' WHERE "id" = $1`, [
      chosen,
    ]);

    await inSchema(BACKFILL);

    expect(await roleOf(cleared)).toEqual({ day3atiRole: null, day3atiPermissions: [] });
    expect(await roleOf(chosen)).toEqual({ day3atiRole: 'news_and_reports', day3atiPermissions: ['news.write'] });
  });

  it('keeps a role off a citizen, permissions off an account with no role, and a key within bounds', async () => {
    const id = await staff('COLLECTOR');
    const citizen = randomUUID();
    await inSchema(
      `INSERT INTO "users" ("id", "kind", "tenantSlug", "firstName", "lastName", "updatedAt") VALUES ($1, 'CITIZEN', 'spec', 'مواطن', 'تجربة', now())`,
      [citizen],
    );

    expect(await refusal(`UPDATE "users" SET "day3atiRole" = 'news_editor' WHERE "id" = $1`, [citizen])).toBe('23514');
    expect(await refusal(`UPDATE "users" SET "day3atiPermissions" = '{news.write}' WHERE "id" = $1`, [id])).toBe('23514');
    expect(await refusal(`UPDATE "users" SET "day3atiRole" = '' WHERE "id" = $1`, [id])).toBe('23514');
    expect(await refusal(`UPDATE "users" SET "day3atiRole" = repeat('a', 101) WHERE "id" = $1`, [id])).toBe('23514');
    expect(
      await refusal(`UPDATE "users" SET "day3atiRole" = 'news_editor', "day3atiPermissions" = '{news.write}' WHERE "id" = $1`, [id]),
    ).toBeNull();
  });
});
