import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { PrismaClient as TenantPrismaClient } from '../../generated/tenant-client';
import { migrateTenantSchema } from './tenant-migrator';
import { tenantTestClient } from './tenant-test-client';

/**
 * Migration 0135, D-5: a vacancy row can be an inspector's report awaiting the
 * office's confirmation. Every row written before it stays a confirmation, a
 * row awaiting confirmation carries no approval, an approver always has a
 * date, and the approval outlives the approver's account.
 *
 * Set `TEST_DATABASE_URL` to a throwaway Postgres 17; never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_vacancy_awaiting_spec';
const SECOND_SCHEMA = 'tenant_vacancy_awaiting_second_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const MIGRATION = readFileSync(join(__dirname, 'tenant/migrations/0135_vacancy_awaiting_confirmation/migration.sql'), 'utf8');
const CONSTRAINTS = [
  'unit_vacancy_confirmations_approvedById_fkey',
  'unit_vacancy_confirmations_approver_has_date',
  'unit_vacancy_confirmations_awaiting_unapproved',
];

describeIfDb('migration 0135: a vacancy report awaiting confirmation', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let buildingId: string;
  let sequence = 0;

  const replay = async () => {
    await ddl.query('BEGIN');
    try {
      await ddl.query(`SET LOCAL search_path TO "${SCHEMA}"`);
      await ddl.query(MIGRATION);
      await ddl.query('COMMIT');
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

  const staff = async () => {
    const id = randomUUID();
    await db.user.create({
      data: { id, kind: 'STAFF', tenantSlug: 'va', email: `${id}@va.gov.lb`, firstName: 'موظف', lastName: 'البلدية', role: 'ADMINISTRATIVE_OFFICER' as never },
    });
    return id;
  };

  const vacancy = async () => {
    sequence += 1;
    const unit = await db.unit.create({
      data: { buildingId, floor: 1, sequence, unitCode: `01${String(sequence).padStart(2, '0')}`, unitType: 'APARTMENT', unitStatus: 'VACANT' as never },
      select: { id: true },
    });
    return db.unitVacancyConfirmation.create({ data: { unitId: unit.id, previousUnitStatus: 'VACANT' } });
  };

  const constraintsIn = async (schema: string) => {
    const { rows } = await ddl.query<{ conname: string }>(
      `SELECT k.conname FROM pg_constraint k JOIN pg_namespace n ON n.oid = k.connamespace
       WHERE n.nspname = $1 AND k.conname = ANY($2::text[]) ORDER BY k.conname`,
      [schema, CONSTRAINTS],
    );
    return rows.map((row) => row.conname);
  };

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    for (const schema of [SCHEMA, SECOND_SCHEMA]) {
      await ddl.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await migrateTenantSchema(ddl, schema);
    }
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    ({ id: buildingId } = await db.building.create({
      data: { parcelNumber: '935', codeSuffix: 'A', code: 'V-935-A', structureType: 'RESIDENTIAL_BUILDING' },
      select: { id: true },
    }));
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    for (const schema of [SCHEMA, SECOND_SCHEMA]) await ddl?.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('gives each tenant its own foreign key and both CHECKs', async () => {
    expect(await constraintsIn(SCHEMA)).toEqual([...CONSTRAINTS].sort());
    expect(await constraintsIn(SECOND_SCHEMA)).toEqual([...CONSTRAINTS].sort());
  });

  it('reads a row written without the new columns as a confirmation, and changes nothing on a second run', async () => {
    const row = await vacancy();
    await replay();
    await replay();
    expect(await db.unitVacancyConfirmation.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({
      awaitingConfirmation: false,
      approvedById: null,
      approvedAt: null,
    });
    expect(await constraintsIn(SCHEMA)).toEqual([...CONSTRAINTS].sort());
  });

  it('refuses a report awaiting confirmation that carries an approval', async () => {
    const row = await vacancy();
    const approver = await staff();
    const set = (assignments: string, params: unknown[] = []) =>
      refusal(`UPDATE "unit_vacancy_confirmations" SET ${assignments} WHERE "id" = $1`, [row.id, ...params]);

    expect(await set(`"awaitingConfirmation" = true, "approvedAt" = now()`)).toBe('23514');
    expect(await set(`"awaitingConfirmation" = true, "approvedById" = $2, "approvedAt" = now()`, [approver])).toBe('23514');
    expect(await set(`"awaitingConfirmation" = true`)).toBeNull();
  });

  it('refuses an approver without the moment of approval, and lets a date stand alone', async () => {
    const row = await vacancy();
    const approver = await staff();
    const set = (assignments: string, params: unknown[] = []) =>
      refusal(`UPDATE "unit_vacancy_confirmations" SET ${assignments} WHERE "id" = $1`, [row.id, ...params]);

    expect(await set(`"approvedById" = $2`, [approver])).toBe('23514');
    expect(await set(`"approvedById" = $2, "approvedAt" = now()`, [approver])).toBeNull();
    expect(await set(`"approvedAt" = now()`)).toBeNull();
  });

  it('keeps the approval when the approver’s account is deleted', async () => {
    const row = await vacancy();
    const reporter = await staff();
    const approver = await staff();
    const approvedAt = new Date('2026-12-10T09:00:00.000Z');
    await db.unitVacancyConfirmation.update({ where: { id: row.id }, data: { confirmedById: reporter, awaitingConfirmation: true } });
    await db.unitVacancyConfirmation.update({
      where: { id: row.id },
      data: { awaitingConfirmation: false, approvedById: approver, approvedAt },
    });

    await db.user.delete({ where: { id: approver } });

    expect(await db.unitVacancyConfirmation.findUniqueOrThrow({ where: { id: row.id } })).toMatchObject({
      awaitingConfirmation: false,
      confirmedById: reporter,
      approvedById: null,
      approvedAt,
    });
  });
});
