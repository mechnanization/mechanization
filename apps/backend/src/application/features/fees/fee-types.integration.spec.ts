import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { migrateTenantSchema } from '../../../infrastructure/prisma/tenant-migrator';
import { tenantTestClient } from '../../../infrastructure/prisma/tenant-test-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { PrismaAuditRepository } from '../../../infrastructure/repositories/audit.repository';
import { AuditService } from '../audit/audit.service';
import { FeeTypesService } from './fee-types.service';

/**
 * «أنواع الرسوم» against a real tenant schema (migration 0127; BF-27, BF-28):
 * the two seeded system types first, a type added and edited by the manager,
 * a taken name, a type switched off left out of the active list, the frequency
 * of a type a notice was issued for fixed — by the service and by the trigger
 * underneath it — and every write in the audit trail.
 *
 * Set `TEST_DATABASE_URL` to a throwaway Postgres 17; never staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const SCHEMA = 'tenant_fee_types_service_spec';
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(60_000);
const SETUP_TIMEOUT_MS = 240_000;

describeIfDb('fee types', () => {
  let ddl: Client;
  let db: TenantPrismaClient;
  let context: TenantContextService;
  let types: FeeTypesService;
  const adminId = randomUUID();
  const admin = { id: adminId, role: 'SUPER_ADMIN' as const };

  const within = <T>(work: () => Promise<T>): Promise<T> =>
    context.run({ tenantId: 'fts', tenantSlug: 'fts', schemaName: SCHEMA, prisma: db }, work);

  /** A notice issued for the type, as BF-29's issue will write it. */
  const noticeFor = (feeTypeId: string) =>
    db.feeNotice.create({
      data: {
        title: 'رسم',
        feeTypeId,
        amount: 100_000,
        frequency: 'ANNUALLY' as never,
        targetType: 'ALL_CITIZENS' as never,
        dueDate: new Date('2026-12-31T00:00:00Z'),
      },
    });

  beforeAll(async () => {
    ddl = new Client({ connectionString: TEST_DATABASE_URL });
    await ddl.connect();
    await ddl.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await migrateTenantSchema(ddl, SCHEMA);
    db = tenantTestClient(TEST_DATABASE_URL!, SCHEMA);
    context = new TenantContextService();
    const audit = new AuditService(new PrismaAuditRepository(context), context, {} as never, {} as never);
    types = new FeeTypesService(context, audit);
    await db.user.create({
      data: { id: adminId, kind: 'STAFF', tenantSlug: 'fts', email: `${adminId}@fts.gov.lb`, firstName: 'مدير', lastName: 'البلدية', role: 'SUPER_ADMIN' as const as never },
    });
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await db?.$disconnect();
    await ddl?.query(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await ddl?.end();
  }, SETUP_TIMEOUT_MS);

  it('lists the two seeded system types first, yearly and on the occupant, with their articles', async () => {
    const list = await within(() => types.list({ includeInactive: true }));
    const system = list.filter((type) => type.isSystem);
    expect(system.map((type) => type.nameAr)).toEqual(['القيمة التأجيرية', 'رسم صيانة الأرصفة والمجارير']);
    expect(system.every((type) => type.frequency === 'ANNUALLY' && type.defaultBearer === 'OCCUPANT' && type.lateFeeApplies)).toBe(true);
    expect(system.map((type) => type.legalBasis)).toEqual(['القانون 60/1988، المادتان 3 و4', 'القانون 60/1988، المادة 79']);
    expect(list.slice(0, system.length).every((type) => type.isSystem)).toBe(true);
  });

  it('adds a type with its defaults, stores an empty text as none, and edits only what is sent', async () => {
    const created = await within(() =>
      types.create({ nameAr: 'رسم إنشاء الأرصفة', frequency: 'ONCE', defaultBearer: 'OWNER', nameEn: '  ', legalBasis: 'القانون 60/1988، المادة 78' }, admin),
    );
    expect(created).toMatchObject({
      isSystem: false,
      isActive: true,
      frequency: 'ONCE',
      defaultBearer: 'OWNER',
      defaultBasis: null,
      lateFeeApplies: true,
      nameEn: null,
      revenueArticle: null,
      sortOrder: 100,
      noticeCount: 0,
    });

    const edited = await within(() => types.update(created.id, { revenueArticle: '١٢/٣', defaultBasis: 'PER_AREA', legalBasis: null }, admin));
    expect(edited).toMatchObject({ nameAr: 'رسم إنشاء الأرصفة', frequency: 'ONCE', revenueArticle: '١٢/٣', defaultBasis: 'PER_AREA', legalBasis: null });
  });

  it('refuses a name another type has, on a new type and on a rename', async () => {
    await expect(within(() => types.create({ nameAr: 'القيمة التأجيرية', frequency: 'ANNUALLY' }, admin))).rejects.toMatchObject({
      code: 'FEE_TYPE_NAME_TAKEN',
      params: { name: 'القيمة التأجيرية' },
    });
    const other = await within(() => types.create({ nameAr: 'رسم ترخيص', frequency: 'ONCE' }, admin));
    await expect(within(() => types.update(other.id, { nameAr: 'رسم صيانة الأرصفة والمجارير' }, admin))).rejects.toMatchObject({
      code: 'FEE_TYPE_NAME_TAKEN',
    });
  });

  it('leaves a type switched off out of the active list, and keeps it in the full one', async () => {
    const created = await within(() => types.create({ nameAr: 'رسم موقوف', frequency: 'MONTHLY' }, admin));
    await within(() => types.update(created.id, { isActive: false }, admin));
    expect((await within(() => types.list({ includeInactive: false }))).some((type) => type.id === created.id)).toBe(false);
    expect((await within(() => types.list({ includeInactive: true }))).find((type) => type.id === created.id)).toMatchObject({ isActive: false });
  });

  it('moves the frequency of a type no notice names, and fixes it once one does', async () => {
    const created = await within(() => types.create({ nameAr: 'رسم النظافة التجريبي', frequency: 'MONTHLY' }, admin));
    expect(await within(() => types.update(created.id, { frequency: 'ANNUALLY' }, admin))).toMatchObject({ frequency: 'ANNUALLY' });

    await noticeFor(created.id);
    await expect(within(() => types.update(created.id, { frequency: 'MONTHLY' }, admin))).rejects.toMatchObject({
      code: 'FEE_TYPE_FREQUENCY_IN_USE',
      params: { count: 1 },
    });
    // The same frequency sent again is no move; the rest of the edit goes through.
    expect(await within(() => types.update(created.id, { frequency: 'ANNUALLY', sortOrder: 7 }, admin))).toMatchObject({
      frequency: 'ANNUALLY',
      sortOrder: 7,
      noticeCount: 1,
    });

    // Underneath the service, the trigger refuses the same change.
    await expect(db.feeType.update({ where: { id: created.id }, data: { frequency: 'MONTHLY' as never } })).rejects.toThrow(/frequency stays/);
    // And the key keeps the type while a notice names it.
    await expect(db.feeType.delete({ where: { id: created.id } })).rejects.toThrow();
  });

  it('keeps a system type a system type, and a custom one custom', async () => {
    const [rental] = (await within(() => types.list({ includeInactive: true }))).filter((type) => type.isSystem);
    await expect(db.feeType.update({ where: { id: rental!.id }, data: { isSystem: false } })).rejects.toThrow(/stays a system type/);
    const custom = await within(() => types.create({ nameAr: 'رسم مخصّص', frequency: 'ONCE' }, admin));
    await expect(db.feeType.update({ where: { id: custom.id }, data: { isSystem: true, createdById: null } })).rejects.toThrow(
      /never becomes a system type/,
    );
  });

  it('answers an unknown type with its code, and audits every write', async () => {
    await expect(within(() => types.update(randomUUID(), { sortOrder: 1 }, admin))).rejects.toMatchObject({ code: 'FEE_TYPE_NOT_FOUND' });

    const created = await within(() => types.create({ nameAr: `رسم ${randomUUID().slice(0, 4)}`, frequency: 'ONCE' }, admin));
    await within(() => types.update(created.id, { sortOrder: 5 }, admin));
    const rows = await db.auditLogEntry.findMany({ where: { entityType: 'FeeType', entityId: created.id }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((row) => row.action)).toEqual(['FEE_TYPE_CREATED', 'FEE_TYPE_UPDATED']);
    expect(rows[1]!.before).toMatchObject({ sortOrder: 100 });
    expect(rows[1]!.after).toMatchObject({ sortOrder: 5 });
  });
});
