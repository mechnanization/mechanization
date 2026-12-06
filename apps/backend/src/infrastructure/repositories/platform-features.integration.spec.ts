import type { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { PrismaClient as RegistryPrismaClient } from '../../generated/registry-client';
import { TenantContextService } from '../context/tenant-context.service';
import { TenantRunner } from '../context/tenant-runner';
import { RedisCacheService } from '../cache/redis-cache.service';
import { PgTenantProvisioner } from '../provisioning/tenant-provisioner';
import type { RegistryPrismaService } from '../prisma/registry-prisma.service';
import { TenantPrismaFactory } from '../prisma/tenant-prisma.factory';
import { PrismaPlatformTenantRepository } from './platform-tenant.repository';
import { PrismaTenantRepository } from './tenant.repository';
import { OpenWorkReader } from '../../application/features/platform/open-work';
import { PlatformFeaturesService } from '../../application/features/platform/platform-features.service';
import { PlatformTenantsService } from '../../application/features/platform/platform-tenants.service';
import { TenantProvisioningService } from '../../application/features/platform/tenant-provisioning.service';
import { TenantService } from '../../application/features/tenant/tenant.service';

/**
 * A municipality's features on Postgres 17 (docs/platform-admin-plan.md §3.7, §5.3, §8.4,
 * §12.3): the enabled set rides on the municipality in the one query that resolves it, a
 * missing row is off, a change commits its switches, tier and audit row together or not at
 * all, two writers from one loaded version cannot both win, and the open work a disable
 * would hide is counted in the municipality's own schema, as numbers.
 *
 * The registry is `public`, shared by every suite in `TEST_DATABASE_URL`'s database, so this
 * suite makes a database of its own and drops it after. Set `TEST_DATABASE_URL` to run it (a
 * role that may CREATE DATABASE). Never point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 240_000;

const REGISTRY_MIGRATIONS = join(__dirname, '../prisma/registry/migrations');
const OPERATOR = '44444444-4444-4444-8444-444444444444';
const ACTOR = { operatorId: OPERATOR, ipAddress: '203.0.113.9', userAgent: 'spec' };
// Whoever registers a municipality stamps its first switches; a later change must stamp its own.
const CREATOR = '55555555-5555-4555-8555-555555555555';
const CREATED_BY = { operatorId: CREATOR, ipAddress: '203.0.113.10', userAgent: 'spec' };

function databaseUrl(name: string): string {
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  return url.toString();
}

describeIfDb('a municipality’s features on Postgres', () => {
  const name = `platform_features_spec_${randomUUID().slice(0, 8)}`;
  let admin: Client;
  let db: Client;
  let registry: RegistryPrismaClient;
  let factory: TenantPrismaFactory;
  let tenants: PrismaPlatformTenantRepository;
  let tenantService: TenantService;
  let creating: PlatformTenantsService;
  let features: PlatformFeaturesService;
  let provisioning: TenantProvisioningService;
  let reader: OpenWorkReader;
  let context: TenantContextService;

  beforeAll(async () => {
    admin = new Client({ connectionString: TEST_DATABASE_URL });
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    db = new Client({ connectionString: databaseUrl(name) });
    await db.connect();
    for (const folder of ['0001_init', '0002_platform_admin']) {
      await db.query(readFileSync(join(REGISTRY_MIGRATIONS, folder, 'migration.sql'), 'utf8'));
    }
    await db.query(
      `INSERT INTO platform_operators (id, email, "emailNormalized", "displayName", "passwordHash", "updatedAt")
       VALUES ($1, 'Op@Example.org', 'op@example.org', 'Operator', 'hash', now()), ($2, 'Creator@Example.org', 'creator@example.org', 'Creator', 'hash', now())`,
      [OPERATOR, CREATOR],
    );

    registry = new RegistryPrismaClient({ datasources: { db: { url: databaseUrl(name) } } });
    const client = registry as unknown as RegistryPrismaService;
    const config = {
      get: () => undefined,
      getOrThrow: (key: string) => {
        if (key === 'DIRECT_URL' || key === 'DATABASE_URL') return databaseUrl(name);
        if (key === 'TENANT_CACHE_TTL_SECONDS') return 300;
        throw new Error(`unexpected setting ${key}`);
      },
    } as unknown as ConfigService;
    factory = new TenantPrismaFactory(config);
    context = new TenantContextService();
    const runner = new TenantRunner(context, factory);
    tenants = new PrismaPlatformTenantRepository(client);
    tenantService = new TenantService(new PrismaTenantRepository(client), new RedisCacheService(config), config);
    reader = new OpenWorkReader(runner, context);
    creating = new PlatformTenantsService(tenants, tenantService, runner);
    features = new PlatformFeaturesService(tenants, tenantService, reader);
    provisioning = new TenantProvisioningService(tenants, new PgTenantProvisioner(config), tenantService);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await factory?.onModuleDestroy();
    await registry?.$disconnect();
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin?.end();
  }, SETUP_TIMEOUT_MS);

  const rows = async (tenantId: string) =>
    (await db.query(`SELECT "featureKey", enabled, "changedById", "changedAt" FROM tenant_features WHERE "tenantId" = $1 ORDER BY "featureKey"`, [tenantId])).rows;
  const auditCount = async (tenantId: string, action: string) =>
    Number((await db.query(`SELECT count(*) FROM platform_audit_log WHERE "tenantId" = $1 AND action = $2`, [tenantId, action])).rows[0].count);

  it('carries only the enabled features, sorted, on the municipality the request resolves; a missing row is off', async () => {
    const created = await creating.create({ slug: 'joined', name: 'Joined', nameAr: 'منضمة', features: ['buildings', 'fees'] }, ACTOR);
    await provisioning.run(created);
    // A row that says off, and a municipality with no rows at all.
    await db.query(`UPDATE tenant_features SET enabled = false WHERE "tenantId" = $1 AND "featureKey" = 'fees'`, [created.id]);
    const bare = await creating.create({ slug: 'no-rows', name: 'None', nameAr: 'لا شيء', features: [] }, ACTOR);
    await provisioning.run(bare);
    // The application never deletes a switch; here a municipality with no rows at all stands for one provisioned before the table existed.
    await db.query(`DELETE FROM tenant_features WHERE "tenantId" = $1`, [bare.id]);
    expect(await rows(bare.id)).toEqual([]);

    const repository = new PrismaTenantRepository(registry as unknown as RegistryPrismaService);
    expect((await repository.findBySlug('joined'))?.features).toEqual(['buildings']);
    expect((await repository.findById(created.id))?.features).toEqual(['buildings']);
    expect((await repository.findBySlug('no-rows'))?.features).toEqual([]);
    const active = await repository.listActive();
    expect(Object.fromEntries(active.map((tenant) => [tenant.slug, [...tenant.features]]))).toMatchObject({ joined: ['buildings'], 'no-rows': [] });
  });

  it('writes the switches, the tier and the audit row together, stamping only what changed', async () => {
    const created = await creating.create({ slug: 'switched', name: 'Switched', nameAr: 'مبدّلة', features: ['buildings', 'fees', 'treasury'] }, CREATED_BY);
    const before = await rows(created.id);
    const view = await features.apply(created.id, { expectedUpdatedAt: created.updatedAt, enable: ['reporting'], disable: ['treasury'] }, ACTOR);

    const after = await rows(created.id);
    expect(after.filter((row) => row.enabled).map((row) => row.featureKey)).toEqual(['buildings', 'fees', 'reporting']);
    expect(view.features.filter((feature) => feature.enabled).map((feature) => feature.key)).toEqual(['buildings', 'fees', 'reporting']);
    // The two that changed carry who changed them, and a later moment; the untouched ones keep both as they were.
    for (const key of ['reporting', 'treasury']) {
      const [was, is] = [before, after].map((set) => set.find((row) => row.featureKey === key));
      expect(is?.changedById).toBe(OPERATOR);
      expect(was?.changedById).toBe(CREATOR);
      expect(is?.changedAt.getTime()).toBeGreaterThan(was!.changedAt.getTime());
    }
    for (const key of ['buildings', 'fees', 'cases']) {
      expect(after.find((row) => row.featureKey === key)).toEqual(before.find((row) => row.featureKey === key));
    }
    expect(after.find((row) => row.featureKey === 'treasury')?.enabled).toBe(false);
    expect(view.updatedAt).not.toBe(created.updatedAt);
    expect(await auditCount(created.id, 'tenant.features_change')).toBe(1);
    expect(await tenantService.resolve('switched').catch(() => 'not provisioned')).toBe('not provisioned');
  });

  it('writes nothing when its audit row is refused: the switches, the tier and updatedAt stay as they were', async () => {
    const created = await creating.create({ slug: 'atomic', name: 'Atomic', nameAr: 'ذرّية', features: ['buildings'] }, ACTOR);
    const before = await rows(created.id);

    await expect(
      tenants.change(created.id, new Date(created.updatedAt), () => ({
        patch: { tier: 'basic' },
        features: [{ key: 'cadastre', enabled: true }],
        changedById: OPERATOR,
        audit: { operatorId: OPERATOR, action: 'Not A Valid Action', before: null, after: null },
      })),
    ).rejects.toThrow();

    expect(await rows(created.id)).toEqual(before);
    // Through the repository: `tenants.updatedAt` has no time zone, which raw pg reads in this machine's.
    const unchanged = await tenants.findById(created.id);
    expect(unchanged?.tier).toBeNull();
    expect(unchanged?.updatedAt.toISOString()).toBe(created.updatedAt);
  });

  it('lets one of two writers from the same loaded version win, and refuses the other', async () => {
    const created = await creating.create({ slug: 'racing', name: 'Racing', nameAr: 'سباق', features: ['buildings'] }, ACTOR);
    const attempts = await Promise.allSettled([
      features.apply(created.id, { expectedUpdatedAt: created.updatedAt, enable: ['reporting'] }, ACTOR),
      features.apply(created.id, { expectedUpdatedAt: created.updatedAt, enable: ['quality'] }, ACTOR),
    ]);

    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    const refused = attempts.find((attempt) => attempt.status === 'rejected') as PromiseRejectedResult;
    expect(refused.reason).toMatchObject({ code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED' });
    expect((await rows(created.id)).filter((row) => row.enabled && row.featureKey !== 'buildings')).toHaveLength(1);
  });

  it('counts the open work in the municipality’s own schema, as numbers, and only for what is going off', async () => {
    const created = await creating.create({ slug: 'busy', name: 'Busy', nameAr: 'مشغولة', features: ['buildings', 'cases', 'fees'] }, ACTOR);
    await provisioning.run(created);
    const provisioned = (await tenants.findById(created.id))!;
    await expect(reader.read(provisioned, ['cases', 'fees'])).resolves.toEqual([]);

    await db.query(`INSERT INTO "tenant_busy".cases (id, notes, "updatedAt") VALUES ($1, 'first', now()), ($2, 'second', now())`, [randomUUID(), randomUUID()]);
    await db.query(`INSERT INTO "tenant_busy".cases (id, notes, status, "updatedAt") VALUES ($1, 'done', 'RESOLVED', now())`, [randomUUID()]);

    await expect(reader.read(provisioned, ['cases'])).resolves.toEqual([{ feature: 'cases', kind: 'OPEN_CASES', count: 2 }]);
    // Counted only for the feature going off.
    await expect(reader.read(provisioned, ['fees'])).resolves.toEqual([]);
    // A municipality never provisioned has no schema, and so nothing open.
    await expect(reader.read({ ...provisioned, provisionedAt: null }, ['cases'])).resolves.toEqual([]);

    // The disable is refused until those counts are confirmed, then goes through.
    const current = await features.get(created.id);
    await expect(features.apply(created.id, { expectedUpdatedAt: current.updatedAt, disable: ['cases'] }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED',
      details: { openWork: [{ feature: 'cases', kind: 'OPEN_CASES', count: 2 }] },
    });
    const done = await features.apply(
      created.id,
      { expectedUpdatedAt: current.updatedAt, disable: ['cases'], confirmedOpenWork: [{ feature: 'cases', kind: 'OPEN_CASES', count: 2 }] },
      ACTOR,
    );
    expect(done.features.find((feature) => feature.key === 'cases')?.enabled).toBe(false);
    // The data is still there: switching a feature off hides it, and loses none (P8).
    expect(Number((await db.query(`SELECT count(*) FROM "tenant_busy".cases`)).rows[0].count)).toBe(3);
  });

  it('keeps every catalogue key as a row for a municipality created with a set', async () => {
    const created = await creating.create({ slug: 'complete', name: 'Complete', nameAr: 'كاملة', features: ['buildings'] }, ACTOR);
    expect((await rows(created.id)).map((row) => row.featureKey).sort()).toEqual([...FEATURE_KEYS].sort());
  });
});
