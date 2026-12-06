import type { TenantService } from '../tenant/tenant.service';
import { APP_CONFIG } from '../../common/app.config';
import { FakeProvisioner, MemoryPlatformTenants } from './platform-tenants.testing';
import { TenantProvisioningService } from './tenant-provisioning.service';

/**
 * The one provisioning path (docs/platform-admin-plan.md §7): the lock, then the claim,
 * then the DDL, then READY — or FAILED with a code, the municipality left unservable.
 */
const NOW = new Date('2026-12-04T10:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

function setup() {
  const tenants = new MemoryPlatformTenants(() => NOW);
  const provisioner = new FakeProvisioner();
  const evicted: string[] = [];
  const cache = { evict: async (slug: string) => void evicted.push(slug) } as unknown as TenantService;
  return { tenants, provisioner, evicted, service: new TenantProvisioningService(tenants, provisioner, cache) };
}

describe('TenantProvisioningService', () => {
  it('builds a waiting municipality and only then makes it servable, with its cached entry dropped', async () => {
    const { tenants, provisioner, evicted, service } = setup();
    const { id } = tenants.seed();

    await expect(service.runPending(NOW)).resolves.toEqual({ ready: 1, failed: 0, skipped: 0 });

    expect(provisioner.migrated).toEqual(['tenant_albazourieh']);
    expect(provisioner.boundsSeen).toEqual([APP_CONFIG.platform.provisioningBounds]);
    // Stamped when the run ended, not when the pass began.
    expect(tenants.rows.get(id)).toMatchObject({ provisioningStatus: 'READY', provisioningError: null });
    expect(tenants.rows.get(id)?.provisionedAt?.getTime()).toBeGreaterThanOrEqual(NOW.getTime());
    expect(evicted).toEqual(['albazourieh']);
    expect(tenants.audits.map((entry) => [entry.action, entry.operatorId])).toEqual([['tenant.provisioned', null]]);
  });

  it('marks a failed run FAILED with a code, never the raw error, and leaves it unservable', async () => {
    const { tenants, provisioner, evicted, service } = setup();
    const { id } = tenants.seed();
    provisioner.failWith = Object.assign(new Error('permission denied for database; host db.internal password=secret'), { code: '42501' });

    await expect(service.runPending(NOW)).resolves.toEqual({ ready: 0, failed: 1, skipped: 0 });

    expect(tenants.rows.get(id)).toMatchObject({ provisioningStatus: 'FAILED', provisioningError: 'PERMISSION_DENIED', provisionedAt: null });
    expect(JSON.stringify(tenants.audits)).not.toMatch(/secret|db\.internal/);
    expect(evicted).toEqual([]);
  });

  it('runs no DDL on a row whose schema name is not its slug’s', async () => {
    const { tenants, provisioner, service } = setup();
    const { id } = tenants.seed({ schemaName: 'tenant_someone_else' });

    await service.runPending(NOW);

    expect(provisioner.migrated).toEqual([]);
    expect(tenants.rows.get(id)).toMatchObject({ provisioningStatus: 'FAILED', provisioningError: 'SCHEMA_NAME_INCONSISTENT' });
  });

  it('leaves the row untouched when another run holds the slug’s lock', async () => {
    const { tenants, provisioner, service } = setup();
    const before = tenants.seed();
    provisioner.busy.add('albazourieh');

    await expect(service.run(before, { now: NOW })).resolves.toBe('BUSY');
    expect(tenants.rows.get(before.id)).toEqual(before);
  });

  it('takes PENDING and a claim older than the timeout; leaves a live claim, FAILED and READY alone', async () => {
    const { tenants, provisioner, service } = setup();
    const timeout = APP_CONFIG.platform.provisioningClaimTimeoutMinutes;
    tenants.seed({ slug: 'pending' });
    tenants.seed({ slug: 'stale', provisioningStatus: 'PROVISIONING', provisioningAttemptedAt: minutesAgo(timeout + 1) });
    tenants.seed({ slug: 'live', provisioningStatus: 'PROVISIONING', provisioningAttemptedAt: minutesAgo(timeout - 1) });
    tenants.seed({ slug: 'failed', provisioningStatus: 'FAILED', provisioningError: 'LOCK_TIMEOUT' });
    tenants.seed({ slug: 'ready', provisioningStatus: 'READY', provisionedAt: minutesAgo(600) });

    await service.runPending(NOW);

    expect(provisioner.migrated.sort()).toEqual(['tenant_pending', 'tenant_stale']);
  });

  it('re-runs a READY municipality on demand (the CLI) and keeps the day it was first provisioned', async () => {
    const { tenants, provisioner, service } = setup();
    const first = minutesAgo(600);
    const row = tenants.seed({ provisioningStatus: 'READY', provisionedAt: first });

    await expect(service.run(row, { now: NOW })).resolves.toBe('NOT_CLAIMED');
    await expect(service.run(row, { now: NOW, force: true })).resolves.toBe('READY');

    expect(provisioner.migrated).toEqual(['tenant_albazourieh']);
    expect(tenants.rows.get(row.id)?.provisionedAt).toEqual(first);
  });
});
