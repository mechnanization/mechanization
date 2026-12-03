import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { PrismaClient as TenantPrismaClient } from '../../generated/tenant-client';
import { migrateTenantSchema } from '../prisma/tenant-migrator';
import { tenantTestClient } from '../prisma/tenant-test-client';
import { TenantContextService } from '../context/tenant-context.service';
import { PrismaUserRepository } from './user.repository';

/**
 * A staff account's Day3ati columns (0123, 0124) against a real Postgres: every
 * read of a staff account carries the chosen role, its permissions and the
 * Day3ati id. `findById` once left the 0123 columns out, so the sync sent a
 * complaints officer to Day3ati as a News editor and every complaints route
 * refused them, while the unit tests, which fake the repository, stayed green.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_staff_day3ati_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

const NEWS = ['dashboard.access', 'news.publish', 'news.write'];
const COMPLAINTS = ['complaints.manage', 'complaints.view', 'dashboard.access'];

describeIfDb('a staff account’s Day3ati columns (PrismaUserRepository)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let users: PrismaUserRepository;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-day3ati', tenantSlug: 'day3ati', schemaName: SCHEMA, prisma: db }, work);

  const staff = (day3ati: { role: string; permissions: string[] } | null) =>
    within(async () => {
      const email = `staff-${randomUUID()}@day3ati.gov.lb`;
      const id = await users.createStaff({
        tenantSlug: 'day3ati',
        email,
        passwordHash: 'hash',
        firstName: 'موظف',
        lastName: 'دعيتي',
        role: 'ADMINISTRATIVE_OFFICER',
        day3ati,
      });
      return { id, email };
    });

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

  it('reads the role, its permissions and the Day3ati id by id, by email and on the roster', async () => {
    const { id, email } = await staff({ role: 'complaints_officer', permissions: COMPLAINTS });
    const day3atiUserId = randomUUID();

    await within(() => users.setDay3atiUserId(id, day3atiUserId));
    for (const user of [await within(() => users.findById(id)), await within(() => users.findStaffByEmail(email))]) {
      expect(user?.day3atiRole).toBe('complaints_officer');
      expect(user?.day3atiPermissions).toEqual(COMPLAINTS);
      expect(user?.day3atiUserId).toBe(day3atiUserId);
    }
    const listed = (await within(() => users.listStaff())).find((summary) => summary.id === id);
    expect(listed).toMatchObject({ day3atiRole: 'complaints_officer', day3atiPermissions: COMPLAINTS, day3atiReady: true });

    await within(() => users.setDay3atiUserId(id, null));
    expect((await within(() => users.findById(id)))?.day3atiUserId).toBeUndefined();
    expect((await within(() => users.listStaff())).find((summary) => summary.id === id)?.day3atiReady).toBe(false);
  });

  it('creates an account with no role as ours alone, and replaces and removes a role by update', async () => {
    const { id } = await staff(null);
    expect(await within(() => users.findById(id))).toMatchObject({ day3atiRole: null, day3atiPermissions: [] });

    await within(() => users.updateStaff(id, { day3ati: { role: 'news_editor', permissions: NEWS } }));
    expect(await within(() => users.findById(id))).toMatchObject({ day3atiRole: 'news_editor', day3atiPermissions: NEWS });

    await within(() => users.updateStaff(id, { firstName: 'اسم' }));
    expect((await within(() => users.findById(id)))?.day3atiRole).toBe('news_editor');

    await within(() => users.updateStaff(id, { day3ati: null }));
    expect(await within(() => users.findById(id))).toMatchObject({ day3atiRole: null, day3atiPermissions: [] });
  });

  it('refreshes permissions only while the account still holds that role', async () => {
    const { id } = await staff({ role: 'news_editor', permissions: NEWS });
    await within(() => users.refreshDay3atiPermissions(id, 'news_editor', ['news.write']));
    expect((await within(() => users.findById(id)))?.day3atiPermissions).toEqual(['news.write']);

    await within(() => users.refreshDay3atiPermissions(id, 'complaints_officer', COMPLAINTS));
    expect(await within(() => users.findById(id))).toMatchObject({
      day3atiRole: 'news_editor',
      day3atiPermissions: ['news.write'],
    });
  });

  it('lists as complaints officers only the accounts whose role manages complaints', async () => {
    const officer = await staff({ role: 'complaints_officer', permissions: COMPLAINTS });
    const custom = await staff({ role: 'reports_and_news', permissions: ['complaints.manage', 'news.write'] });
    const editor = await staff({ role: 'news_editor', permissions: NEWS });
    const none = await staff(null);
    const listed = (await within(() => users.listComplaintOfficers())).map((row) => row.id);
    expect(listed).toEqual(expect.arrayContaining([officer.id, custom.id]));
    expect(listed).not.toContain(editor.id);
    expect(listed).not.toContain(none.id);
  });

  it('refuses a Day3ati role on a citizen row (users_day3ati_role_staff_only)', async () => {
    await expect(
      ddl.query(
        `INSERT INTO "${SCHEMA}".users (id, kind, "tenantSlug", "firstName", "lastName", phone, "day3atiRole", "updatedAt")
         VALUES ($1, 'CITIZEN', 'day3ati', 'a', 'b', '70000000', 'news_editor', now())`,
        [randomUUID()],
      ),
    ).rejects.toMatchObject({ constraint: 'users_day3ati_role_staff_only' });
  });
});
