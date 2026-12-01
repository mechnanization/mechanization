import { Client } from 'pg';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaCaseRepository } from '../../../infrastructure/repositories/case.repository';

/**
 * PAG-03 against a real Postgres: the cases page narrows on the server so it
 * can read one page — several types at once, a sector, part of a building code
 * and a free-text term — and reads the register's own counts, which no filter
 * and no page changes.
 *
 * Set `TEST_DATABASE_URL` to run it (Postgres 17). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_cases_paging_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('the cases page on the server (PAG-03)', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let cases: PrismaCaseRepository;
  let zoneId: string;

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'tenant-cases', tenantSlug: 'cases', schemaName: SCHEMA, prisma: db }, work);
  const notesOf = (rows: Array<{ notes: string }>) => rows.map((row) => row.notes).sort();

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    cases = new PrismaCaseRepository(context);

    zoneId = (await db.zone.create({ data: { name: 'East', code: 'EAST', parcelNumbers: ['101', '102'] } })).id;
    const building = await db.building.create({
      data: { parcelNumber: '101', codeSuffix: 'A', code: 'X-101-A', structureType: 'MIXED_USE' as never, floorsCount: 1 },
    });
    const citizen = await db.user.create({
      data: { kind: 'CITIZEN' as never, tenantSlug: 'cases', firstName: 'Rima', lastName: 'Haddad' },
    });

    const rows: Array<Record<string, unknown>> = [
      { notes: 'locked gate', caseType: 'UNIT_UNREACHABLE', propertyNumber: '101', buildingId: building.id },
      { notes: 'looks empty', caseType: 'VACANT_UNCONFIRMED', propertyNumber: '102', neighborhood: 'Old souk' },
      { notes: 'owner refused', caseType: 'ACCESS_REFUSED', propertyNumber: '205' },
      { notes: 'two claimants', caseType: 'OWNERSHIP_DISPUTE', propertyNumber: '205', status: 'RESOLVED' },
      { notes: 'note on 100% of the block', caseType: 'GENERAL_NOTE', propertyNumber: '300', status: 'RESOLVED', resolvedCitizenId: citizen.id },
      { notes: 'second note', caseType: 'GENERAL_NOTE', propertyNumber: '300', status: 'RESOLVED' },
    ];
    for (const row of rows) await db.case.create({ data: row as never });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  });

  it('takes several types at once, as a queue groups them', async () => {
    const page = await within(() => cases.findPage({ caseTypes: ['UNIT_UNREACHABLE', 'VACANT_UNCONFIRMED'] }, { limit: 50, offset: 0 }));
    expect(page.total).toBe(2);
    expect(notesOf(page.items)).toEqual(['locked gate', 'looks empty']);
  });

  it('narrows to a sector by the parcels it lists', async () => {
    const page = await within(() => cases.findPage({ zoneId }, { limit: 50, offset: 0 }));
    expect(notesOf(page.items)).toEqual(['locked gate', 'looks empty']);
  });

  it('matches nothing for a sector that does not exist, rather than everything', async () => {
    const page = await within(() =>
      cases.findPage({ zoneId: '00000000-0000-4000-8000-000000000000' }, { limit: 50, offset: 0 }),
    );
    expect(page.total).toBe(0);
  });

  it('matches part of a building code, in any case', async () => {
    const page = await within(() => cases.findPage({ buildingCode: 'x-101' }, { limit: 50, offset: 0 }));
    expect(notesOf(page.items)).toEqual(['locked gate']);
  });

  it('searches the notes, the neighbourhood and the رقم العقار', async () => {
    const byNotes = await within(() => cases.findPage({ search: 'REFUSED' }, { limit: 50, offset: 0 }));
    expect(notesOf(byNotes.items)).toEqual(['owner refused']);
    const byNeighbourhood = await within(() => cases.findPage({ search: 'souk' }, { limit: 50, offset: 0 }));
    expect(notesOf(byNeighbourhood.items)).toEqual(['looks empty']);
    const byParcel = await within(() => cases.findPage({ search: '205' }, { limit: 50, offset: 0 }));
    expect(byParcel.total).toBe(2);
  });

  it('composes the new filters with the old ones instead of replacing them', async () => {
    const page = await within(() =>
      cases.findPage({ caseTypes: ['ACCESS_REFUSED', 'OWNERSHIP_DISPUTE'], status: 'RESOLVED' }, { limit: 50, offset: 0 }),
    );
    expect(notesOf(page.items)).toEqual(['two claimants']);
    const inSector = await within(() => cases.findPage({ zoneId, propertyNumber: '102' }, { limit: 50, offset: 0 }));
    expect(notesOf(inSector.items)).toEqual(['looks empty']);
  });

  it('counts the whole register by type, and the resolved ones that name a citizen', async () => {
    const counts = await within(() => cases.counts());
    expect(counts).toEqual({
      total: 6,
      byType: {
        UNIT_UNREACHABLE: 1,
        VACANT_UNCONFIRMED: 1,
        ACCESS_REFUSED: 1,
        OWNERSHIP_DISPUTE: 1,
        GENERAL_NOTE: 2,
      },
      resolved: 3,
      resolvedLinked: 1,
    });
  });
});
