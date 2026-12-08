import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { isOverdueOn, municipalToday } from '@mechanization/shared-schemas';
import { Prisma, PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { FeesService } from './fees.service';
import { feeServices } from './fee-services.testing';
import { overdueSql } from './overdue';

/**
 * «متأخرة» by the municipal day, against real Postgres (BF-43, audit finding 16).
 *
 * The SQL twin (`overdueSql`, read by the register's and the dashboard's figures)
 * and the TypeScript rule (`isOverdueOn`, read by every status cell and the bills
 * register's tabs) must agree on every bill, and a bill due today is late on
 * neither. Bills are dated around the municipal day the run happens on.
 *
 * Set `TEST_DATABASE_URL` to run it, a throwaway Postgres 17. Never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_overdue_day_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

/** `day` moved by `days`, as `YYYY-MM-DD`. */
function shift(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00.000Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

describeIfDb('«متأخرة» by the municipal day, in SQL and in TypeScript', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let fees: FeesService;
  const today = municipalToday();
  const bills: Record<'yesterday' | 'today' | 'tomorrow', string> = { yesterday: '', today: '', tomorrow: '' };

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-od', tenantSlug: 'od', schemaName: SCHEMA, prisma: db }, work);

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);

    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    ({ fees } = feeServices(
      context,
      { emit: jest.fn() } as never,
      {} as never,
      {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue(undefined),
        invalidatePrefix: jest.fn().mockResolvedValue(undefined),
      } as never,
      {} as never,
      {} as never,
    ));

    const citizenId = randomUUID();
    await db.user.create({ data: { id: citizenId, kind: 'CITIZEN', tenantSlug: 'od', firstName: 'هلا', lastName: 'سرور' } });
    for (const [key, offset] of [['yesterday', -1], ['today', 0], ['tomorrow', 1]] as const) {
      // Stored as every writer stores a due day: 00:00 UTC of it.
      const dueDate = new Date(`${shift(today, offset)}T00:00:00.000Z`);
      bills[key] = (
        await db.citizenPayment.create({
          data: { citizenId, title: `رسم ${key}`, amount: 100_000, dueDate },
          select: { id: true },
        })
      ).id;
    }
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('the SQL twin and isOverdueOn agree on every bill, on the day before, the day and the day after', async () => {
    const rows = await db.citizenPayment.findMany({ select: { id: true, dueDate: true } });
    for (const day of [shift(today, -1), today, shift(today, 1), shift(today, 2)]) {
      const late = await db.$queryRaw<Array<{ id: string }>>`
        SELECT p.id FROM ${tenantSchemaRef(SCHEMA)}citizen_payments p
         WHERE ${overdueSql(Prisma.sql`p."dueDate"`, day)}
      `;
      const inSql = new Set(late.map((row) => row.id));
      for (const row of rows) expect([day, row.id, inSql.has(row.id)]).toEqual([day, row.id, isOverdueOn(row.dueDate, day)]);
    }
  });

  it('lists a bill due today under «غير مدفوعة», never «متأخرة», in the register and in its status cell', async () => {
    const overdue = await within(() => fees.listAllPayments({ status: 'OVERDUE' }, { role: 'SUPER_ADMIN' }));
    const unpaid = await within(() => fees.listAllPayments({ status: 'UNPAID' }, { role: 'SUPER_ADMIN' }));
    expect(overdue.items.map((row) => row.id)).toEqual([bills.yesterday]);
    expect(unpaid.items.map((row) => row.id).sort()).toEqual([bills.today, bills.tomorrow].sort());

    const all = await within(() => fees.listAllPayments({}, { role: 'SUPER_ADMIN' }));
    const statusOf = new Map(all.items.map((row) => [row.id, row.paymentStatus]));
    expect(statusOf.get(bills.yesterday)).toBe('OVERDUE');
    expect(statusOf.get(bills.today)).toBe('UNPAID');
    expect(statusOf.get(bills.tomorrow)).toBe('UNPAID');
  });

  it('offers both tabs, since one bill is late and two are not', async () => {
    const options = await within(() => fees.filterOptions());
    expect(options.statuses).toEqual(expect.arrayContaining(['UNPAID', 'OVERDUE']));
  });
});
