import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { PrismaClient as TenantPrismaClient } from '../../generated/tenant-client';
import { migrateTenantSchema } from '../prisma/tenant-migrator';
import { tenantTestClient } from '../prisma/tenant-test-client';
import { TenantContextService } from '../context/tenant-context.service';
import { PrismaUserRepository } from './user.repository';

/**
 * «يعالج الشكاوى» (0119) against a real Postgres: every read of a staff account
 * carries the switch and the Day3ati id. `findById` once left both out, so the
 * sync sent a complaints officer to Day3ati as a News editor and every
 * complaints route refused them, while the unit tests, which fake the
 * repository, stayed green.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_staff_complaints_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('a staff account’s complaints columns (PrismaUserRepository)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let users: PrismaUserRepository;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-complaints', tenantSlug: 'complaints', schemaName: SCHEMA, prisma: db }, work);

  async function staff(handlesComplaints: boolean): Promise<{ id: string; email: string }> {
    const id = randomUUID();
    const email = `officer-${id}@complaints.gov.lb`;
    await db.user.create({
      data: {
        id,
        kind: 'STAFF',
        tenantSlug: 'complaints',
        email,
        passwordHash: 'hash',
        firstName: 'موظف',
        lastName: 'الشكاوى',
        role: 'ADMINISTRATIVE_OFFICER',
        handlesComplaints,
      },
    });
    return { id, email };
  }

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    users = new PrismaUserRepository(context);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('reads the switch and the Day3ati id by id and by email, and saves and clears the id', async () => {
    const { id, email } = await staff(true);
    const day3atiUserId = randomUUID();

    await within(() => users.setDay3atiUserId(id, day3atiUserId));
    for (const user of [await within(() => users.findById(id)), await within(() => users.findStaffByEmail(email))]) {
      expect(user?.handlesComplaints).toBe(true);
      expect(user?.day3atiUserId).toBe(day3atiUserId);
    }

    await within(() => users.setDay3atiUserId(id, null));
    expect((await within(() => users.findById(id)))?.day3atiUserId).toBeUndefined();
  });

  it('lists only the accounts switched on', async () => {
    const on = await staff(true);
    const off = await staff(false);
    const listed = (await within(() => users.listComplaintOfficers())).map((officer) => officer.id);
    expect(listed).toContain(on.id);
    expect(listed).not.toContain(off.id);
    expect((await within(() => users.findById(off.id)))?.handlesComplaints).toBe(false);
  });

  it('refuses the switch on a citizen row (users_complaints_staff_only)', async () => {
    await expect(
      ddl.query(
        `INSERT INTO "${SCHEMA}".users (id, kind, "tenantSlug", "firstName", "lastName", phone, "handlesComplaints", "updatedAt")
         VALUES ($1, 'CITIZEN', 'complaints', 'a', 'b', '70000000', true, now())`,
        [randomUUID()],
      ),
    ).rejects.toMatchObject({ constraint: 'users_complaints_staff_only' });
  });
});
