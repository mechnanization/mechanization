import type { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { PrismaClient as RegistryPrismaClient } from '../../generated/registry-client';
import type { TenantRunner } from '../context/tenant-runner';
import { RedisCacheService } from '../cache/redis-cache.service';
import { PgTenantProvisioner } from '../provisioning/tenant-provisioner';
import type { RegistryPrismaService } from '../prisma/registry-prisma.service';
import { PrismaPlatformTenantRepository } from './platform-tenant.repository';
import { PrismaTenantRepository } from './tenant.repository';
import { PlatformTenantsService } from '../../application/features/platform/platform-tenants.service';
import { TenantProvisioningService } from '../../application/features/platform/tenant-provisioning.service';
import { TenantService } from '../../application/features/tenant/tenant.service';
import { APP_CONFIG } from '../../application/common/app.config';

/**
 * The console's municipalities on Postgres 17 (docs/platform-admin-plan.md §7, §8.3,
 * §12.3): every write and its audit row commit together, `expectedUpdatedAt` refuses a
 * stale screen, the provisioning claim is taken once, the advisory lock keeps a second
 * run off a slug, and a municipality built by the job is served — then refused on the
 * next request once deactivated, and dropped from the jobs' list.
 *
 * The registry is `public`, which other suites share in `TEST_DATABASE_URL`'s
 * database, so this suite makes a database of its own on the same server and drops it
 * after. Set `TEST_DATABASE_URL` to run it (a role that may CREATE DATABASE). Never
 * point it at staging.
 */
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const describeIfDb = TEST_DATABASE_URL ? describe : describe.skip;

jest.setTimeout(120_000);
const SETUP_TIMEOUT_MS = 240_000;

const REGISTRY_MIGRATIONS = join(__dirname, '../prisma/registry/migrations');
const TENANT_MIGRATIONS = join(__dirname, '../prisma/tenant/migrations');
const OPERATOR = '44444444-4444-4444-8444-444444444444';
const ACTOR = { operatorId: OPERATOR, ipAddress: '203.0.113.9', userAgent: 'spec' };

function databaseUrl(name: string): string {
  const url = new URL(TEST_DATABASE_URL!);
  url.pathname = `/${name}`;
  return url.toString();
}

describeIfDb('the console’s municipalities on Postgres', () => {
  const name = `platform_tenants_spec_${randomUUID().slice(0, 8)}`;
  let admin: Client;
  let db: Client;
  let registry: RegistryPrismaClient;
  let tenants: PrismaPlatformTenantRepository;
  let tenantService: TenantService;
  let service: PlatformTenantsService;
  let provisioning: TenantProvisioningService;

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
       VALUES ($1, 'Op@Example.org', 'op@example.org', 'Operator', 'hash', now())`,
      [OPERATOR],
    );

    registry = new RegistryPrismaClient({ datasources: { db: { url: databaseUrl(name) } } });
    tenants = new PrismaPlatformTenantRepository(registry as unknown as RegistryPrismaService);
    const config = {
      get: (key: string) => (key === 'REDIS_URL' ? undefined : undefined),
      getOrThrow: (key: string) => {
        if (key === 'DIRECT_URL') return databaseUrl(name);
        if (key === 'TENANT_CACHE_TTL_SECONDS') return 300;
        throw new Error(`unexpected setting ${key}`);
      },
    } as unknown as ConfigService;
    tenantService = new TenantService(new PrismaTenantRepository(registry as unknown as RegistryPrismaService), new RedisCacheService(config), config);
    // The one read in a municipality's schema: has it issued a reference? Through pg, as the runner's client would.
    const runner = {
      runAsTenant: (tenant: { schemaName: string }, fn: (prisma: unknown) => unknown) =>
        fn({
          user: {
            findFirst: async () => {
              const { rows } = await db.query(`SELECT id FROM "${tenant.schemaName}".users WHERE "referenceNumber" IS NOT NULL LIMIT 1`);
              return rows[0] ?? null;
            },
          },
        }),
    } as unknown as TenantRunner;
    service = new PlatformTenantsService(tenants, tenantService, runner);
    provisioning = new TenantProvisioningService(tenants, new PgTenantProvisioner(config), tenantService);
  }, SETUP_TIMEOUT_MS);

  afterAll(async () => {
    await registry?.$disconnect();
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin?.end();
  }, SETUP_TIMEOUT_MS);

  const auditCount = async (tenantId: string) =>
    Number((await db.query(`SELECT count(*) FROM platform_audit_log WHERE "tenantId" = $1`, [tenantId])).rows[0].count);

  it('registers a municipality, its every feature and its audit row together', async () => {
    const view = await service.create({ slug: 'tyre', name: 'Tyre', nameAr: 'صور', features: ['buildings', 'fees'] }, ACTOR);

    const { rows } = await db.query(
      `SELECT "featureKey", enabled, "changedById" FROM tenant_features WHERE "tenantId" = $1 ORDER BY "featureKey"`,
      [view.id],
    );
    expect(rows).toHaveLength(FEATURE_KEYS.length);
    expect(rows.filter((row) => row.enabled).map((row) => row.featureKey)).toEqual(['buildings', 'fees']);
    expect(rows.every((row) => row.changedById === OPERATOR)).toBe(true);
    expect(view.provisioning.status).toBe('PENDING');
    expect(await auditCount(view.id)).toBe(1);

    // The same creation again answers that row; another on the slug is refused.
    await expect(service.create({ slug: 'tyre', name: 'Tyre', nameAr: 'صور', features: ['fees', 'buildings'] }, ACTOR)).resolves.toMatchObject({ id: view.id });
    await expect(service.create({ slug: 'tyre', name: 'Sour', nameAr: 'صور', features: [] }, ACTOR)).rejects.toMatchObject({ code: 'TENANT_SLUG_TAKEN' });
    expect(await auditCount(view.id)).toBe(1);
  });

  it('refuses a write from a stale screen, and rolls a write back when its audit row cannot be written', async () => {
    const created = await service.create({ slug: 'nabatieh', name: 'Nabatieh', nameAr: 'النبطية', features: [] }, ACTOR);
    const loaded = created.updatedAt;
    const renamed = await service.update(created.id, { expectedUpdatedAt: loaded, name: 'Nabatiyeh' }, ACTOR);
    expect(renamed.name).toBe('Nabatiyeh');

    await expect(service.update(created.id, { expectedUpdatedAt: loaded, name: 'Nabatieh Town' }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED',
      params: { updatedAt: renamed.updatedAt },
    });

    // An audit row the registry refuses (its action fails `platform_audit_log_action_format`) takes the write with it.
    await expect(
      tenants.change(created.id, new Date(renamed.updatedAt), () => ({
        patch: { name: 'Never Written' },
        audit: { operatorId: OPERATOR, action: 'Not A Valid Action', before: null, after: null },
      })),
    ).rejects.toThrow();
    expect((await tenants.findById(created.id))?.name).toBe('Nabatiyeh');
    expect(await auditCount(created.id)).toBe(2);
  });

  it('claims a waiting municipality once, however many claim it at the same moment', async () => {
    const created = await service.create({ slug: 'race-town', name: 'Race', nameAr: 'سباق', features: [] }, ACTOR);
    const now = new Date();
    const timeout = APP_CONFIG.platform.provisioningClaimTimeoutMinutes;

    const claims = await Promise.all(Array.from({ length: 5 }, () => tenants.claim(created.id, now, timeout)));
    expect(claims.filter(Boolean)).toHaveLength(1);

    // A live claim is left alone; one older than the timeout is taken again; FAILED never is.
    expect(await tenants.claim(created.id, now, timeout)).toBeNull();
    await db.query(`UPDATE tenants SET "provisioningAttemptedAt" = now() - make_interval(mins => $2) WHERE id = $1`, [created.id, timeout + 1]);
    expect(await tenants.claim(created.id, new Date(), timeout)).not.toBeNull();
    await db.query(`UPDATE tenants SET "provisioningStatus" = 'FAILED' WHERE id = $1`, [created.id]);
    expect(await tenants.claim(created.id, new Date(), timeout)).toBeNull();
    expect((await tenants.provisionable(new Date(), timeout)).map((tenant) => tenant.id)).not.toContain(created.id);
  });

  it('leaves the row untouched while another run holds the slug’s lock', async () => {
    const created = await service.create({ slug: 'locked-town', name: 'Locked', nameAr: 'مقفلة', features: [] }, ACTOR);
    const holder = new Client({ connectionString: databaseUrl(name) });
    await holder.connect();
    try {
      await holder.query('SELECT pg_advisory_lock(hashtext($1))', ['platform:provision:locked-town']);
      await expect(provisioning.run(created)).resolves.toBe('BUSY');
      const { rows } = await db.query(`SELECT "provisioningStatus", "provisioningAttemptedAt" FROM tenants WHERE id = $1`, [created.id]);
      expect(rows[0]).toEqual({ provisioningStatus: 'PENDING', provisioningAttemptedAt: null });
    } finally {
      await holder.end();
    }
  });

  it('builds the schema with every tenant migration, serves it, refuses it once deactivated, and serves it again', async () => {
    const created = await service.create({ slug: 'albazourieh', name: 'Al Bazourieh', nameAr: 'البازورية', features: ['buildings'] }, ACTOR);
    await expect(tenantService.resolve('albazourieh')).rejects.toMatchObject({ code: 'TENANT_NOT_PROVISIONED' });

    await expect(provisioning.run(created)).resolves.toBe('READY');
    const onDisk = readdirSync(TENANT_MIGRATIONS, { withFileTypes: true }).filter((entry) => entry.isDirectory()).length;
    const applied = Number((await db.query(`SELECT count(*) FROM "tenant_albazourieh"."_tenant_migrations"`)).rows[0].count);
    expect(applied).toBe(onDisk);
    const ready = await service.get(created.id);
    expect(ready.provisioning).toMatchObject({ status: 'READY', error: null });
    expect(ready.provisioning.provisionedAt).not.toBeNull();
    expect(ready.referencePrefixFrozen).toBe(false);

    // Served at once, though the request before the build cached it unprovisioned: the run evicted it.
    await expect(tenantService.resolve('albazourieh')).resolves.toMatchObject({ slug: 'albazourieh' });
    expect((await new PrismaTenantRepository(registry as unknown as RegistryPrismaService).listActive()).map((t) => t.slug)).toContain('albazourieh');

    // Run again: nothing left to apply, and the first day kept.
    await expect(provisioning.run(created, { force: true })).resolves.toBe('READY');
    expect((await service.get(created.id)).provisioning.provisionedAt).toBe(ready.provisioning.provisionedAt);

    const inactive = await service.deactivate(created.id, { expectedUpdatedAt: (await service.get(created.id)).updatedAt, reason: 'Contract ended', confirmSlug: 'albazourieh' }, ACTOR);
    await expect(tenantService.resolve('albazourieh')).rejects.toMatchObject({ code: 'TENANT_NOT_ACCEPTING' });
    expect((await new PrismaTenantRepository(registry as unknown as RegistryPrismaService).listActive()).map((t) => t.slug)).not.toContain('albazourieh');

    await service.reactivate(created.id, { expectedUpdatedAt: inactive.updatedAt, confirmSlug: 'albazourieh' }, ACTOR);
    await expect(tenantService.resolve('albazourieh')).resolves.toMatchObject({ slug: 'albazourieh' });

    // Once a رقم مرجعي exists, the prefix is frozen.
    await db.query(
      `INSERT INTO "tenant_albazourieh".users (id, kind, "tenantSlug", "referenceNumber", "firstName", "lastName", "updatedAt")
       VALUES ($1, 'CITIZEN', 'albazourieh', 'BZR-SPEC-0001', 'Spec', 'Citizen', now())`,
      [randomUUID()],
    );
    const current = await service.get(created.id);
    expect(current.referencePrefixFrozen).toBe(true);
    await expect(service.update(created.id, { expectedUpdatedAt: current.updatedAt, referencePrefix: 'ABZ' }, ACTOR)).rejects.toMatchObject({
      code: 'TENANT_REFERENCE_PREFIX_FROZEN',
    });
  });

  it('leaves a failed provisioning unservable, with no provisionedAt', async () => {
    const created = await service.create({ slug: 'tampered', name: 'Tampered', nameAr: 'معدّلة', features: [] }, ACTOR);
    await db.query(`UPDATE tenants SET "schemaName" = 'tenant_someone_else' WHERE id = $1`, [created.id]);

    await expect(provisioning.run(created)).resolves.toBe('FAILED');
    const failed = await service.get(created.id);
    expect(failed.provisioning).toMatchObject({ status: 'FAILED', error: 'SCHEMA_NAME_INCONSISTENT', provisionedAt: null });
    const { rows } = await db.query(`SELECT count(*) FROM pg_namespace WHERE nspname = 'tenant_someone_else'`);
    expect(Number(rows[0].count)).toBe(0);
    await expect(tenantService.resolve('tampered')).rejects.toMatchObject({ code: 'TENANT_NOT_PROVISIONED' });
  });
});
