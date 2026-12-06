import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import type { TenantRunner } from '../../../infrastructure/context/tenant-runner';
import type { TenantService } from '../tenant/tenant.service';
import { MemoryPlatformTenants } from './platform-tenants.testing';
import { PlatformTenantsService } from './platform-tenants.service';

/**
 * The console's municipality writes (docs/platform-admin-plan.md §8.3): what each one
 * answers, that each one evicts the municipality from the cache once it is written,
 * and that a refused write evicts nothing and audits nothing.
 */
const ACTOR = { operatorId: '11111111-1111-4111-8111-111111111111', ipAddress: '203.0.113.9', userAgent: 'spec' };
const NOW = new Date('2026-12-04T10:00:00Z');

function setup(options: { referencesIssued?: boolean } = {}) {
  const tenants = new MemoryPlatformTenants(() => NOW);
  const evicted: string[] = [];
  const cache = { evict: async (slug: string) => void evicted.push(slug) } as unknown as TenantService;
  const schemasRead: string[] = [];
  const runner = {
    runAsTenant: (tenant: { schemaName: string }, fn: (prisma: unknown) => unknown) => {
      schemasRead.push(tenant.schemaName);
      return fn({ user: { findFirst: async () => (options.referencesIssued ? { id: 'someone' } : null) } });
    },
  } as unknown as TenantRunner;
  return { tenants, evicted, schemasRead, service: new PlatformTenantsService(tenants, cache, runner) };
}

const CREATE = { slug: 'Tyre', name: 'Tyre', nameAr: 'صور', features: ['buildings', 'fees'] as ('buildings' | 'fees')[] };

describe('PlatformTenantsService — creating', () => {
  it('registers it PENDING, every catalogue key written, and answers no schema name or admin path', async () => {
    const { tenants, service } = setup();
    const view = await service.create(CREATE, ACTOR);

    expect(view).toMatchObject({ slug: 'tyre', referencePrefix: 'TYR', referencePrefixFrozen: false, provisioning: { status: 'PENDING', provisionedAt: null } });
    expect(view.features.map((feature) => feature.key)).toEqual([...FEATURE_KEYS]);
    expect(view.features.filter((feature) => feature.enabled).map((feature) => feature.key)).toEqual(['buildings', 'fees']);
    expect(Object.keys(view)).not.toEqual(expect.arrayContaining(['schemaName']));
    expect(JSON.stringify(view)).not.toMatch(/tenant_tyre|admin-portal/);
    expect(tenants.audits).toMatchObject([{ action: 'tenant.create', operatorId: ACTOR.operatorId, ipAddress: ACTOR.ipAddress }]);
  });

  it('answers the same creation again from the row it made, and refuses another one on that slug', async () => {
    const { tenants, service } = setup();
    const first = await service.create(CREATE, ACTOR);

    await expect(service.create(CREATE, ACTOR)).resolves.toMatchObject({ id: first.id });
    await expect(service.create({ ...CREATE, name: 'Sour' }, ACTOR)).rejects.toMatchObject({ code: 'TENANT_SLUG_TAKEN' });
    expect(tenants.rows.size).toBe(1);
    expect(tenants.audits).toHaveLength(1);
  });

  it('refuses a reserved slug even if the schema let it through', async () => {
    const { tenants, service } = setup();
    await expect(service.create({ ...CREATE, slug: 'platform' }, ACTOR)).rejects.toMatchObject({ code: 'TENANT_SLUG_RESERVED' });
    expect(tenants.rows.size).toBe(0);
  });
});

describe('PlatformTenantsService — writing', () => {
  it('deactivates, and drops the cached municipality so the next request is refused', async () => {
    const { tenants, evicted, service } = setup();
    const row = tenants.seed({ provisioningStatus: 'READY', provisionedAt: NOW });

    const view = await service.deactivate(row.id, { expectedUpdatedAt: row.updatedAt.toISOString(), reason: 'Contract ended', confirmSlug: 'albazourieh' }, ACTOR, NOW);

    expect(view).toMatchObject({ isActive: false, deactivation: { at: NOW.toISOString(), by: { id: ACTOR.operatorId }, reason: 'Contract ended' } });
    expect(evicted).toEqual(['albazourieh']);
  });

  it('refuses a write from a screen loaded before another write, and evicts nothing', async () => {
    const { tenants, evicted, service } = setup();
    const row = tenants.seed();
    const loaded = row.updatedAt.toISOString();
    await service.update(row.id, { expectedUpdatedAt: loaded, name: 'Bazourieh' }, ACTOR);
    evicted.length = 0;

    await expect(
      service.deactivate(row.id, { expectedUpdatedAt: loaded, reason: 'x', confirmSlug: 'albazourieh' }, ACTOR),
    ).rejects.toMatchObject({ code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED' });
    expect(evicted).toEqual([]);
    expect(tenants.rows.get(row.id)?.isActive).toBe(true);
  });

  it('reactivates', async () => {
    const { tenants, evicted, service } = setup();
    const row = tenants.seed({ isActive: false, deactivatedAt: NOW, deactivationReason: 'x' });
    const view = await service.reactivate(row.id, { expectedUpdatedAt: row.updatedAt.toISOString(), confirmSlug: 'albazourieh' }, ACTOR);
    expect(view).toMatchObject({ isActive: true, deactivation: null });
    expect(evicted).toEqual(['albazourieh']);
  });

  it('freezes the prefix once a reference was issued, reading only a provisioned municipality', async () => {
    const issued = setup({ referencesIssued: true });
    const provisioned = issued.tenants.seed({ provisioningStatus: 'READY', provisionedAt: NOW });
    await expect(
      issued.service.update(provisioned.id, { expectedUpdatedAt: provisioned.updatedAt.toISOString(), referencePrefix: 'BAZ' }, ACTOR),
    ).rejects.toMatchObject({ code: 'TENANT_REFERENCE_PREFIX_FROZEN' });

    const never = setup({ referencesIssued: true });
    const pending = never.tenants.seed();
    await expect(
      never.service.update(pending.id, { expectedUpdatedAt: pending.updatedAt.toISOString(), referencePrefix: 'BAZ' }, ACTOR),
    ).resolves.toMatchObject({ referencePrefix: 'BAZ' });
    expect(never.schemasRead).toEqual([]);
  });

  it('puts a failed provisioning back in the queue, and refuses one that did not fail', async () => {
    const { tenants, service } = setup();
    const failed = tenants.seed({ provisioningStatus: 'FAILED', provisioningError: 'LOCK_TIMEOUT' });
    await expect(service.retryProvisioning(failed.id, { expectedUpdatedAt: failed.updatedAt.toISOString() }, ACTOR)).resolves.toMatchObject({
      provisioning: { status: 'PENDING', error: null },
    });
    const ready = tenants.seed({ slug: 'tyre', provisioningStatus: 'READY', provisionedAt: NOW });
    await expect(service.retryProvisioning(ready.id, { expectedUpdatedAt: ready.updatedAt.toISOString() }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_PROVISIONING_NOT_FAILED',
    });
  });

  it('answers an unknown municipality as not found', async () => {
    const { service } = setup();
    await expect(service.get('33333333-3333-4333-8333-333333333333')).rejects.toMatchObject({ code: 'PLATFORM_TENANT_NOT_FOUND' });
  });
});
