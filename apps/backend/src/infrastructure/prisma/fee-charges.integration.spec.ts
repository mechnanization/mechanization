import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { migrateTenantSchema } from './tenant-migrator';

/**
 * Migration 0129: unit charges and the allocations that settle them (BF-10;
 * docs/billing-charges-plan.md §2.1). What the database itself refuses, so no
 * code path can charge a unit twice in a period or rewrite what a receipt paid:
 *
 *  - a person is charged for a unit once per fee type and period, across
 *    notices; by notice when the notice has no type; a cancelled charge frees
 *    its place; co-owners each hold a row;
 *  - a person-level (FLAT) charge once per person, fee type and period;
 *  - the CHECKs: amount, part, the unit key's shape and its census unit, a
 *    person-level charge with no unit, a notice on a period's charge, a
 *    supplementary charge's cause and months;
 *  - allocations append-only and signed;
 *  - the bill's key takes a sequence, so a supplementary bill can stand beside
 *    the first, and the first is still one per person, notice and period.
 *
 * Set `TEST_DATABASE_URL` to a throwaway Postgres 17; never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_fee_charges_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const MIGRATION = readFileSync(join(__dirname, 'tenant/migrations/0129_fee_charges/migration.sql'), 'utf8');

const UNIQUE = '23505';
const CHECK = '23514';

describeIfDb('migration 0129: fee charges and payment allocations', () => {
  let ddl: Client;
  let feeTypeId: string;
  let otherFeeTypeId: string;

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

  /** Runs `sql` in the spec schema, rolled back, and returns the Postgres error code it raised, or null. */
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

  const citizen = async (): Promise<string> => {
    const id = randomUUID();
    await inSchema(
      `INSERT INTO "users" ("id", "kind", "tenantSlug", "firstName", "lastName", "updatedAt")
       VALUES ($1, 'CITIZEN', 'spec', 'مواطن', 'تجربة', now())`,
      [id],
    );
    return id;
  };

  const notice = async (typeId: string | null): Promise<string> => {
    const id = randomUUID();
    await inSchema(
      `INSERT INTO "fee_notices" ("id", "title", "feeTypeId", "amount", "basis", "frequency", "targetType", "dueDate")
       VALUES ($1, 'رسم', $2, 100000, 'PER_UNIT', 'ANNUALLY', 'ALL_CITIZENS', now())`,
      [id, typeId],
    );
    return id;
  };

  const bill = async (citizenId: string, noticeId: string, billSequence = 1): Promise<string> => {
    const id = randomUUID();
    await inSchema(
      `INSERT INTO "citizen_payments" ("id", "citizenId", "feeNoticeId", "title", "amount", "dueDate", "periodKey", "billSequence", "updatedAt")
       VALUES ($1, $2, $3, 'رسم', 100000, now(), '2027', $4, now())`,
      [id, citizenId, noticeId, billSequence],
    );
    return id;
  };

  interface ChargeRow {
    kind?: string;
    feeTypeId: string | null;
    feeNoticeId: string | null;
    unitKey: string | null;
    unitId?: string | null;
    liableCitizenId: string;
    billId: string;
    periodKey?: string;
    status?: string;
    amount?: number;
    part?: [number, number];
    cause?: string | null;
    monthsCharged?: number | null;
  }

  const chargeSql = `INSERT INTO "fee_charges"
      ("id", "kind", "feeTypeId", "feeNoticeId", "periodKey", "unitKey", "unitId", "liableCitizenId",
       "partNumerator", "partDenominator", "amount", "billId", "status", "cause", "monthsCharged")
     VALUES ($1, $2::"FeeChargeKind", $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::"FeeChargeStatus",
             $14::"FeeChargeCause", $15)`;
  const chargeParams = (row: ChargeRow) => [
    randomUUID(),
    row.kind ?? 'PERIODIC',
    row.feeTypeId,
    row.feeNoticeId,
    row.periodKey ?? '2027',
    row.unitKey,
    row.unitId ?? null,
    row.liableCitizenId,
    row.part?.[0] ?? 1,
    row.part?.[1] ?? 1,
    row.amount ?? 100000,
    row.billId,
    row.status ?? 'OPEN',
    row.cause ?? null,
    row.monthsCharged ?? null,
  ];
  const charge = async (row: ChargeRow): Promise<string> => {
    const params = chargeParams(row);
    await inSchema(chargeSql, params);
    return params[0] as string;
  };
  const chargeRefusal = (row: ChargeRow) => refusal(chargeSql, chargeParams(row));

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    const types = await inSchema(`SELECT "id" FROM "fee_types" WHERE "isSystem" ORDER BY "sortOrder"`);
    [feeTypeId, otherFeeTypeId] = types.rows.map((row: { id: string }) => row.id) as [string, string];
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl.end();
  });

  it('charges a person for a unit once per fee type and period, across notices', async () => {
    const samir = await citizen();
    const first = await notice(feeTypeId);
    const second = await notice(feeTypeId);
    const unitKey = `card:${randomUUID()}`;
    await charge({ feeTypeId, feeNoticeId: first, unitKey, liableCitizenId: samir, billId: await bill(samir, first) });

    const secondBill = await bill(samir, second);
    expect(
      await chargeRefusal({ feeTypeId, feeNoticeId: second, unitKey, liableCitizenId: samir, billId: secondBill }),
    ).toBe(UNIQUE);
    // A supplementary charge is a period's charge too: no second one beside it.
    expect(
      await chargeRefusal({
        kind: 'SUPPLEMENTARY',
        cause: 'BILLABLE_BEFORE_PERIOD',
        feeTypeId,
        feeNoticeId: second,
        unitKey,
        liableCitizenId: samir,
        billId: secondBill,
      }),
    ).toBe(UNIQUE);
    // Another fee type, or another period, is another charge.
    await charge({ feeTypeId: otherFeeTypeId, feeNoticeId: second, unitKey, liableCitizenId: samir, billId: secondBill });
    await charge({ feeTypeId, feeNoticeId: second, unitKey, periodKey: '2028', liableCitizenId: samir, billId: secondBill });
  });

  it('keys an old notice with no type by the notice, and lets co-owners each hold a part', async () => {
    const [hassan, hala] = [await citizen(), await citizen()];
    const old = await notice(null);
    const unitKey = `line:${randomUUID()}`;
    const hassanBill = await bill(hassan, old);
    await charge({ feeTypeId: null, feeNoticeId: old, unitKey, liableCitizenId: hassan, billId: hassanBill, part: [1, 2] });
    await charge({ feeTypeId: null, feeNoticeId: old, unitKey, liableCitizenId: hala, billId: await bill(hala, old), part: [1, 2] });
    expect(
      await chargeRefusal({ feeTypeId: null, feeNoticeId: old, unitKey, liableCitizenId: hassan, billId: hassanBill }),
    ).toBe(UNIQUE);
    // Another typeless notice is not "the same fee": the database cannot tell, so it does not refuse.
    const other = await notice(null);
    await charge({ feeTypeId: null, feeNoticeId: other, unitKey, liableCitizenId: hassan, billId: await bill(hassan, other) });
  });

  it('frees the place of a cancelled charge, and keeps it for a written-off one', async () => {
    const nadim = await citizen();
    const noticeId = await notice(feeTypeId);
    const billId = await bill(nadim, noticeId);
    const cancelledKey = `card:${randomUUID()}`;
    await charge({ feeTypeId, feeNoticeId: noticeId, unitKey: cancelledKey, liableCitizenId: nadim, billId, status: 'CANCELLED' });
    await charge({ feeTypeId, feeNoticeId: noticeId, unitKey: cancelledKey, liableCitizenId: nadim, billId });

    const writtenOffKey = `card:${randomUUID()}`;
    await charge({ feeTypeId, feeNoticeId: noticeId, unitKey: writtenOffKey, liableCitizenId: nadim, billId, status: 'WRITTEN_OFF' });
    expect(
      await chargeRefusal({ feeTypeId, feeNoticeId: noticeId, unitKey: writtenOffKey, liableCitizenId: nadim, billId }),
    ).toBe(UNIQUE);
  });

  it('charges a person-level (FLAT) charge once per person, fee type and period', async () => {
    const rima = await citizen();
    const [first, second] = [await notice(feeTypeId), await notice(feeTypeId)];
    await charge({ feeTypeId, feeNoticeId: first, unitKey: null, liableCitizenId: rima, billId: await bill(rima, first) });
    expect(
      await chargeRefusal({ feeTypeId, feeNoticeId: second, unitKey: null, liableCitizenId: rima, billId: await bill(rima, second) }),
    ).toBe(UNIQUE);
    // A direct charge or a fine is not a period's charge: no key holds it.
    const direct = await bill(rima, second, 2);
    await charge({ kind: 'DIRECT', feeTypeId, feeNoticeId: null, unitKey: null, liableCitizenId: rima, billId: direct });
    await charge({ kind: 'DIRECT', feeTypeId, feeNoticeId: null, unitKey: null, liableCitizenId: rima, billId: direct });
  });

  it('refuses what a charge can never be', async () => {
    const person = await citizen();
    const noticeId = await notice(feeTypeId);
    const billId = await bill(person, noticeId);
    const base = { feeTypeId, feeNoticeId: noticeId, liableCitizenId: person, billId };
    const card = () => `card:${randomUUID()}`;

    expect(await chargeRefusal({ ...base, unitKey: card(), amount: -1 })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: card(), part: [0, 2] })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: card(), part: [3, 2] })).toBe(CHECK);
    // A key is unit:/line:/card: and a uuid; the planner's holder: keys never reach the table.
    expect(await chargeRefusal({ ...base, unitKey: `holder:${person}:0` })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: 'card:not-a-uuid' })).toBe(CHECK);
    // A unit: key names its census unit, and a census unit is never keyed otherwise.
    expect(await chargeRefusal({ ...base, unitKey: `unit:${randomUUID()}`, unitId: null })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: `unit:${randomUUID()}`, unitId: randomUUID() })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: card(), unitId: randomUUID() })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: null, unitId: randomUUID() })).toBe(CHECK);
    // A period's charge has its notice.
    expect(await chargeRefusal({ ...base, feeNoticeId: null, unitKey: card() })).toBe(CHECK);
    // A cause exactly on a supplementary charge; months 1–12, only with one.
    expect(await chargeRefusal({ ...base, kind: 'SUPPLEMENTARY', unitKey: card() })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: card(), cause: 'BEGAN_IN_PERIOD', monthsCharged: 4 })).toBe(CHECK);
    expect(await chargeRefusal({ ...base, unitKey: card(), monthsCharged: 4 })).toBe(CHECK);
    expect(
      await chargeRefusal({ ...base, kind: 'SUPPLEMENTARY', unitKey: card(), cause: 'BEGAN_IN_PERIOD', monthsCharged: 13 }),
    ).toBe(CHECK);
    await charge({ ...base, kind: 'SUPPLEMENTARY', unitKey: card(), cause: 'BEGAN_IN_PERIOD', monthsCharged: 4 });
  });

  it('keeps allocations append-only and signed', async () => {
    const person = await citizen();
    const noticeId = await notice(feeTypeId);
    const billId = await bill(person, noticeId);
    const chargeId = await charge({ feeTypeId, feeNoticeId: noticeId, unitKey: `card:${randomUUID()}`, liableCitizenId: person, billId });
    const receipt = async (amount: number, reversalOfId: string | null = null) => {
      const id = randomUUID();
      await inSchema(
        `INSERT INTO "payment_transactions" ("id", "paymentId", "amount", "method", "receiptNumber", "reversalOfId")
         VALUES ($1, $2, $3, 'CASH', $4, $5)`,
        [id, billId, amount, `RCP-${id.slice(0, 8)}`, reversalOfId],
      );
      return id;
    };
    const paid = await receipt(40000);
    const allocationId = randomUUID();
    await inSchema(
      `INSERT INTO "payment_allocations" ("id", "paymentTransactionId", "chargeId", "amount") VALUES ($1, $2, $3, 40000)`,
      [allocationId, paid, chargeId],
    );

    expect(await refusal(`UPDATE "payment_allocations" SET "amount" = 1 WHERE "id" = $1`, [allocationId])).not.toBeNull();
    expect(await refusal(`DELETE FROM "payment_allocations" WHERE "id" = $1`, [allocationId])).not.toBeNull();
    // Money in is positive; one receipt allocates to a charge once.
    expect(
      await refusal(
        `INSERT INTO "payment_allocations" ("id", "paymentTransactionId", "chargeId", "amount") VALUES ($1, $2, $3, -5)`,
        [randomUUID(), paid, chargeId],
      ),
    ).toBe(CHECK);
    expect(
      await refusal(
        `INSERT INTO "payment_allocations" ("id", "paymentTransactionId", "chargeId", "amount") VALUES ($1, $2, $3, 5)`,
        [randomUUID(), paid, chargeId],
      ),
    ).toBe(UNIQUE);

    // A reversal is negative, and reverses an allocation once.
    const reversal = await receipt(-40000, paid);
    const reverse = (amount: number) =>
      refusal(
        `INSERT INTO "payment_allocations" ("id", "paymentTransactionId", "chargeId", "amount", "reversalOfId")
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), reversal, chargeId, amount, allocationId],
      );
    expect(await reverse(40000)).toBe(CHECK);
    expect(await reverse(-40000)).toBeNull();
    await inSchema(
      `INSERT INTO "payment_allocations" ("id", "paymentTransactionId", "chargeId", "amount", "reversalOfId")
       VALUES ($1, $2, $3, -40000, $4)`,
      [randomUUID(), reversal, chargeId, allocationId],
    );
  });

  it('lets a supplementary bill stand beside the first, and the first stays one per person, notice and period', async () => {
    const person = await citizen();
    const noticeId = await notice(feeTypeId);
    await bill(person, noticeId);
    await bill(person, noticeId, 2);
    expect(
      await refusal(
        `INSERT INTO "citizen_payments" ("id", "citizenId", "feeNoticeId", "title", "amount", "dueDate", "periodKey", "updatedAt")
         VALUES ($1, $2, $3, 'رسم', 1, now(), '2027', now())`,
        [randomUUID(), person, noticeId],
      ),
    ).toBe(UNIQUE);
    expect(
      await refusal(
        `INSERT INTO "citizen_payments" ("id", "citizenId", "feeNoticeId", "title", "amount", "dueDate", "periodKey", "billSequence", "updatedAt")
         VALUES ($1, $2, $3, 'رسم', 1, now(), '2027', 0, now())`,
        [randomUUID(), person, noticeId],
      ),
    ).toBe(CHECK);
    const indexes = await inSchema(
      `SELECT indexname FROM pg_indexes WHERE schemaname = $1 AND tablename = 'citizen_payments' AND indexname LIKE '%period%' ORDER BY indexname`,
      [SCHEMA],
    );
    expect(indexes.rows.map((row: { indexname: string }) => row.indexname)).toEqual([
      'citizen_payments_citizen_notice_period_sequence_key',
      'citizen_payments_unitId_feeNoticeId_periodKey_key',
    ]);
  });

  it('is idempotent: the file runs again on a migrated schema and changes nothing', async () => {
    const before = await inSchema(`SELECT count(*)::int AS n FROM "fee_charges"`);
    await inSchema(MIGRATION);
    const after = await inSchema(`SELECT count(*)::int AS n FROM "fee_charges"`);
    expect(after.rows[0]).toEqual(before.rows[0]);
  });
});
