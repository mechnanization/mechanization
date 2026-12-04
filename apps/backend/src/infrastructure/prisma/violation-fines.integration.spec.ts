import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { migrateTenantSchema } from './tenant-migrator';

/**
 * Migration 0130: violation fines and the links that tell a fine's charge and
 * a late penalty apart from a fee (BF-40; docs/billing-charges-plan.md §7, §8).
 * What the database itself refuses:
 *
 *  - a fine with no reference, an amount of 0, approval stamps apart, a number
 *    or a bill before approval, a cancellation without its reason;
 *  - a LATE_PENALTY without the charge it penalises, or on itself, a second
 *    penalty on one charge, a penalty on a penalty or on a fine (trigger);
 *  - a FINE without its fine, and two charges for one fine.
 *
 * Set `TEST_DATABASE_URL` to a throwaway Postgres 17; never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_violation_fines_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const MIGRATION = readFileSync(join(__dirname, 'tenant/migrations/0130_fines/migration.sql'), 'utf8');

const UNIQUE = '23505';
const CHECK = '23514';

describeIfDb('migration 0130: violation fines and the penalty link', () => {
  let ddl: Client;
  let clerk: string;
  let manager: string;
  let person: string;
  let typeId: string;
  let feeTypeId: string;
  let noticeId: string;
  let billId: string;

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

  const user = async (kind: 'STAFF' | 'CITIZEN'): Promise<string> => {
    const id = randomUUID();
    await inSchema(
      `INSERT INTO "users" ("id", "kind", "tenantSlug", "firstName", "lastName", "updatedAt")
       VALUES ($1, $2::"UserKind", 'spec', 'اسم', 'تجربة', now())`,
      [id, kind],
    );
    return id;
  };

  interface FineRow {
    amount?: number;
    referenceNumber?: string;
    status?: string;
    number?: string | null;
    approved?: boolean;
    cancelled?: { reason: string | null } | null;
    billId?: string | null;
  }
  const fineSql = `INSERT INTO "violation_fines"
      ("id", "number", "citizenId", "violationTypeId", "amount", "referenceNumber", "violationDate", "status",
       "recordedById", "approvedById", "approvedAt", "cancelledById", "cancelledAt", "cancellationReason", "billId")
     VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE, $7::"ViolationFineStatus", $8, $9, $10, $11, $12, $13, $14)`;
  const fineParams = (row: FineRow) => {
    const now = new Date();
    return [
      randomUUID(),
      row.number ?? null,
      person,
      typeId,
      row.amount ?? 500000,
      row.referenceNumber ?? 'محضر 12/2027',
      row.status ?? 'PENDING_APPROVAL',
      clerk,
      row.approved ? manager : null,
      row.approved ? now : null,
      row.cancelled ? manager : null,
      row.cancelled ? now : null,
      row.cancelled ? row.cancelled.reason : null,
      row.billId ?? null,
    ];
  };
  const fine = async (row: FineRow = {}) => {
    const params = fineParams(row);
    await inSchema(fineSql, params);
    return params[0] as string;
  };
  const fineRefusal = (row: FineRow) => refusal(fineSql, fineParams(row));

  const chargeSql = `INSERT INTO "fee_charges"
      ("id", "kind", "feeTypeId", "feeNoticeId", "periodKey", "liableCitizenId", "amount", "billId",
       "penaltyOfChargeId", "violationFineId")
     VALUES ($1, $2::"FeeChargeKind", $3, $4, $5, $6, 1000, $7, $8, $9)`;
  const chargeParams = (kind: string, links: { penaltyOf?: string | null; fine?: string | null } = {}) => [
    randomUUID(),
    kind,
    kind === 'FINE' ? null : feeTypeId,
    kind === 'PERIODIC' ? noticeId : null,
    kind === 'PERIODIC' ? `P-${randomUUID()}` : 'ONCE',
    person,
    billId,
    links.penaltyOf ?? null,
    links.fine ?? null,
  ];
  const charge = async (kind: string, links: { penaltyOf?: string | null; fine?: string | null } = {}) => {
    const params = chargeParams(kind, links);
    await inSchema(chargeSql, params);
    return params[0] as string;
  };
  const chargeRefusal = (kind: string, links: { penaltyOf?: string | null; fine?: string | null } = {}) =>
    refusal(chargeSql, chargeParams(kind, links));

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    clerk = await user('STAFF');
    manager = await user('STAFF');
    person = await user('CITIZEN');
    typeId = randomUUID();
    await inSchema(`INSERT INTO "violation_types" ("id", "nameAr", "defaultAmount") VALUES ($1, 'بناء دون ترخيص', 500000)`, [
      typeId,
    ]);
    feeTypeId = (await inSchema(`SELECT "id" FROM "fee_types" WHERE "isSystem" ORDER BY "sortOrder" LIMIT 1`)).rows[0].id;
    noticeId = randomUUID();
    await inSchema(
      `INSERT INTO "fee_notices" ("id", "title", "feeTypeId", "amount", "frequency", "targetType", "dueDate")
       VALUES ($1, 'رسم', $2, 1000, 'ANNUALLY', 'ALL_CITIZENS', now())`,
      [noticeId, feeTypeId],
    );
    billId = randomUUID();
    await inSchema(
      `INSERT INTO "citizen_payments" ("id", "citizenId", "title", "amount", "dueDate", "updatedAt")
       VALUES ($1, $2, 'غرامة', 1000, now(), now())`,
      [billId, person],
    );
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl.end();
  });

  it('keeps a violation type named once and its default amount above 0', async () => {
    expect(await refusal(`INSERT INTO "violation_types" ("nameAr") VALUES ('بناء دون ترخيص')`)).toBe(UNIQUE);
    expect(await refusal(`INSERT INTO "violation_types" ("nameAr") VALUES (' فراغ ')`)).toBe(CHECK);
    expect(await refusal(`INSERT INTO "violation_types" ("nameAr", "defaultAmount") VALUES ('إشغال رصيف', 0)`)).toBe(CHECK);
  });

  it('records a fine only on a reference, above 0', async () => {
    await fine();
    expect(await fineRefusal({ referenceNumber: '  ' })).toBe(CHECK);
    expect(await fineRefusal({ referenceNumber: ' محضر 1 ' })).toBe(CHECK);
    expect(await fineRefusal({ amount: 0 })).toBe(CHECK);
  });

  it('holds approval and cancellation to their stamps', async () => {
    // Approved: both stamps, and only then a number and a bill.
    await fine({ status: 'APPROVED', approved: true, number: 'FIN-2701-0001', billId });
    expect(await fineRefusal({ status: 'APPROVED' })).toBe(CHECK);
    expect(await fineRefusal({ status: 'PENDING_APPROVAL', approved: true })).toBe(CHECK);
    expect(await fineRefusal({ number: 'FIN-2701-0002' })).toBe(CHECK);
    expect(await fineRefusal({ billId })).toBe(CHECK);
    // One fine per bill, one number per fine.
    expect(await fineRefusal({ status: 'APPROVED', approved: true, number: 'FIN-2701-0001' })).toBe(UNIQUE);
    expect(await fineRefusal({ status: 'APPROVED', approved: true, number: 'FIN-2701-0003', billId })).toBe(UNIQUE);
    // Cancelled, before or after approval, always with a reason.
    await fine({ status: 'CANCELLED', cancelled: { reason: 'سُجّلت خطأً' } });
    await fine({ status: 'CANCELLED', approved: true, number: 'FIN-2701-0004', cancelled: { reason: 'قرار المجلس' } });
    expect(await fineRefusal({ status: 'CANCELLED', cancelled: { reason: null } })).toBe(CHECK);
    expect(await fineRefusal({ status: 'CANCELLED', cancelled: { reason: '   ' } })).toBe(CHECK);
    expect(await fineRefusal({ status: 'CANCELLED' })).toBe(CHECK);
    expect(await fineRefusal({ cancelled: { reason: 'سبب' } })).toBe(CHECK);
  });

  it('links a late penalty to one fee charge, never to itself, a penalty or a fine', async () => {
    const fee = await charge('PERIODIC');
    expect(await chargeRefusal('LATE_PENALTY')).toBe(CHECK);
    expect(await chargeRefusal('PERIODIC', { penaltyOf: fee })).toBe(CHECK);
    const penalty = await charge('LATE_PENALTY', { penaltyOf: fee });
    expect(await chargeRefusal('LATE_PENALTY', { penaltyOf: fee })).toBe(UNIQUE);
    expect(await chargeRefusal('LATE_PENALTY', { penaltyOf: penalty })).toBe(CHECK);

    const fineId = await fine({ status: 'APPROVED', approved: true, number: 'FIN-2701-0010' });
    const fineCharge = await charge('FINE', { fine: fineId });
    expect(await chargeRefusal('LATE_PENALTY', { penaltyOf: fineCharge })).toBe(CHECK);
    // Re-pointing an existing penalty is held to the same rule.
    expect(
      await refusal(`UPDATE "fee_charges" SET "penaltyOfChargeId" = $1 WHERE "id" = $2`, [fineCharge, penalty]),
    ).toBe(CHECK);
    // A penalty on itself.
    const self = randomUUID();
    expect(
      await refusal(
        `INSERT INTO "fee_charges" ("id", "kind", "feeTypeId", "periodKey", "liableCitizenId", "amount", "billId", "penaltyOfChargeId")
         VALUES ($1, 'LATE_PENALTY', $2, 'ONCE', $3, 1, $4, $1)`,
        [self, feeTypeId, person, billId],
      ),
    ).not.toBeNull();
  });

  it('links a FINE charge to its fine, once', async () => {
    const fineId = await fine({ status: 'APPROVED', approved: true, number: 'FIN-2701-0020' });
    expect(await chargeRefusal('FINE')).toBe(CHECK);
    expect(await chargeRefusal('DIRECT', { fine: fineId })).toBe(CHECK);
    await charge('FINE', { fine: fineId });
    expect(await chargeRefusal('FINE', { fine: fineId })).toBe(UNIQUE);
  });

  it('is idempotent: the file runs again on a migrated schema', async () => {
    const before = await inSchema(`SELECT count(*)::int AS n FROM "violation_fines"`);
    await inSchema(MIGRATION);
    const after = await inSchema(`SELECT count(*)::int AS n FROM "violation_fines"`);
    expect(after.rows[0]).toEqual(before.rows[0]);
  });
});
