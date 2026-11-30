import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Client } from 'pg';
import { migrateTenantSchema } from './tenant-migrator';

/**
 * The tenant `schema.prisma` against what the SQL migrations build (audit ARCH-24).
 *
 * The tenant migrations are hand-written SQL that `migrateTenantSchema` applies
 * to every municipality, and the Prisma schema is written beside them by hand.
 * Nothing compared the two, so a column, a key or an index could exist in one
 * and not the other, and the client would be generated from a shape no database
 * has. This builds a schema with the real migration chain, asks Prisma what it
 * would change to reach `schema.prisma` (`prisma migrate diff --from-url …
 * --to-schema-datamodel … --script`), and compares the answer, statement by
 * statement, with what is known.
 *
 * Two differences are by design and accepted by rule (`BY_DESIGN`). The rest
 * that exists today is listed in `KNOWN_DRIFT` (logged as ARCH-28, to fix in a
 * `chore/migration` PR): it may only shrink. A difference not listed fails the
 * suite, and so does a listed one that has gone, so the list is taken out when
 * the drift is fixed rather than left to excuse it coming back.
 *
 * Set `TEST_DATABASE_URL` to run it (a throwaway Postgres 17 — never staging).
 */

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_schema_drift_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;
const TENANT_SCHEMA_FILE = join(__dirname, 'tenant', 'schema.prisma');

jest.setTimeout(240_000);

const BY_DESIGN: Array<{ pattern: RegExp; reason: string }> = [
  {
    // Every table's id has `DEFAULT gen_random_uuid()` in SQL, so a raw INSERT
    // or a migration's own backfill gets one; the models say `@default(uuid())`,
    // which Prisma fills in on the client and does not write as a default.
    pattern: /^ALTER TABLE "[a-z_]+" ALTER COLUMN "id" DROP DEFAULT$/,
    reason: 'id defaults live in SQL; Prisma generates its own',
  },
  {
    // The migrator's own ledger, in every tenant schema, never a model.
    pattern: /^DROP TABLE "_tenant_migrations"$/,
    reason: 'the migration ledger',
  },
];

/** What `schema.prisma` and the migrations disagree on today. Shrink it; never grow it. */
const KNOWN_DRIFT = [
  'ALTER TABLE "payment_transactions" DROP CONSTRAINT "payment_transactions_collectedById_fkey"',
  'ALTER TABLE "payment_transactions" DROP CONSTRAINT "payment_transactions_paymentId_fkey"',
  'ALTER TABLE "payment_transactions" DROP CONSTRAINT "payment_transactions_recordedById_fkey"',
  'ALTER TABLE "payment_transactions" DROP CONSTRAINT "payment_transactions_reversalOfId_fkey"',
  'DROP INDEX "citizen_payments_collectedById_idx"',
  'DROP INDEX "citizen_payments_paymentStatus_isSeen_idx"',
  'DROP INDEX "zones_parcelNumbers_idx"',
  'ALTER TABLE "buildings" ALTER COLUMN "updatedAt" DROP DEFAULT',
  'ALTER TABLE "citizen_payments" ALTER COLUMN "searchText" DROP DEFAULT',
  'ALTER TABLE "payment_transactions" ALTER COLUMN "createdAt" SET DATA TYPE TIMESTAMP(3)',
  'ALTER TABLE "quality_checks" ALTER COLUMN "updatedAt" DROP DEFAULT',
  'ALTER TABLE "unit_occupancies" ALTER COLUMN "updatedAt" DROP DEFAULT',
  'ALTER TABLE "unit_vacancy_confirmations" ALTER COLUMN "updatedAt" DROP DEFAULT',
  'ALTER TABLE "units" ALTER COLUMN "updatedAt" DROP DEFAULT',
  'ALTER TABLE "users" ALTER COLUMN "searchText" DROP DEFAULT',
  'ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "citizen_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE',
  'ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_collectedById_fkey" FOREIGN KEY ("collectedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
  'ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
  'ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "payment_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
];

/**
 * A `migrate diff --script` answer as one line per change: comments dropped,
 * whitespace folded, and an `ALTER TABLE` of several clauses split into one
 * `ALTER TABLE "t" <clause>` each, so a list entry names a single difference.
 */
function driftStatements(script: string): string[] {
  const statements = script
    .split(/\r?\n/)
    .filter((line) => !/^\s*--/.test(line))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((statement) => statement.trim())
    .filter(Boolean);
  return statements.flatMap((statement) => {
    const table = /^ALTER TABLE ("[^"]+") /.exec(statement);
    const clauses = statement.split(/,\s*\n/).map((clause) => clause.replace(/\s+/g, ' ').trim());
    if (!table || clauses.length === 1) return [clauses.join(' ')];
    return clauses.map((clause, index) => (index === 0 ? clause : `ALTER TABLE ${table[1]} ${clause}`));
  });
}

function diffAgainstSchema(databaseUrl: string): string {
  const prisma = require.resolve('prisma/build/index.js');
  return execFileSync(
    process.execPath,
    [prisma, 'migrate', 'diff', '--from-url', databaseUrl, '--to-schema-datamodel', TENANT_SCHEMA_FILE, '--script'],
    // The schema file's datasource names these; they must parse, and nothing connects through them.
    { encoding: 'utf8', env: { ...process.env, DATABASE_URL: databaseUrl, DIRECT_URL: databaseUrl } },
  );
}

describe('driftStatements', () => {
  it('splits a diff into one line per change, so the test below can fail on one', () => {
    const script = [
      '-- AlterTable',
      'ALTER TABLE "units" ALTER COLUMN "id" DROP DEFAULT,',
      'ALTER COLUMN "updatedAt" DROP DEFAULT;',
      '',
      '-- DropIndex',
      'DROP INDEX "x_idx";',
    ].join('\n');
    expect(driftStatements(script)).toEqual([
      'ALTER TABLE "units" ALTER COLUMN "id" DROP DEFAULT',
      'ALTER TABLE "units" ALTER COLUMN "updatedAt" DROP DEFAULT',
      'DROP INDEX "x_idx"',
    ]);
  });
});

describeIfDb('the tenant schema.prisma against the migrations', () => {
  let statements: string[] = [];

  beforeAll(async () => {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
      await migrateTenantSchema(client, SCHEMA);
    } finally {
      await client.end();
    }
    const url = new URL(TEST_DATABASE_URL!);
    url.searchParams.set('schema', SCHEMA);
    statements = driftStatements(diffAgainstSchema(url.toString()));
  });

  afterAll(async () => {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    await client.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await client.end();
  });

  it('differ in nothing new', () => {
    // A line here is a change to one side without the other: write the migration for a
    // schema.prisma change, or the model for a migration (docs/database.md).
    const unexplained = statements.filter(
      (statement) => !KNOWN_DRIFT.includes(statement) && !BY_DESIGN.some((rule) => rule.pattern.test(statement)),
    );
    expect(unexplained).toEqual([]);
  });

  it('still differ in everything KNOWN_DRIFT lists', () => {
    // A line here was fixed: take it out of KNOWN_DRIFT.
    expect(KNOWN_DRIFT.filter((statement) => !statements.includes(statement))).toEqual([]);
  });
});
