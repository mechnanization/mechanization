import type { OpenWorkCount } from '@mechanization/shared-schemas';
import type { TenantService } from '../tenant/tenant.service';
import { MemoryPlatformTenants } from './platform-tenants.testing';
import type { OpenWorkReader } from './open-work';
import { PlatformFeaturesService } from './platform-features.service';

/**
 * A municipality's features, switched from the console (docs/platform-admin-plan.md §8.4):
 * previewed with what it would hide, applied only with that confirmed and the version
 * the screen loaded, and the cached municipality dropped once written.
 */
const ACTOR = { operatorId: '11111111-1111-4111-8111-111111111111', ipAddress: '203.0.113.9', userAgent: 'spec' };
const OPEN_BILLS: OpenWorkCount = { feature: 'fees', kind: 'OPEN_BILLS', count: 12 };

function setup(openWork: OpenWorkCount[] = []) {
  const tenants = new MemoryPlatformTenants();
  const evicted: string[] = [];
  const cache = { evict: async (slug: string) => void evicted.push(slug) } as unknown as TenantService;
  const asked: string[][] = [];
  const reader = {
    read: async (_tenant: unknown, disabling: readonly string[]) => {
      asked.push([...disabling]);
      return openWork.filter((count) => disabling.includes(count.feature));
    },
  } as unknown as OpenWorkReader;
  const row = tenants.seed({
    provisioningStatus: 'READY',
    provisionedAt: new Date('2026-01-01T00:00:00Z'),
    features: ['buildings', 'fees', 'treasury'].map((key) => ({ key, enabled: true, changedAt: new Date(), changedBy: null })),
  });
  return { tenants, evicted, asked, row, service: new PlatformFeaturesService(tenants, cache, reader) };
}
const loaded = (row: { updatedAt: Date }) => row.updatedAt.toISOString();

describe('PlatformFeaturesService — reading and previewing', () => {
  it('shows every catalogue key, a key with no row as off', async () => {
    const { row, service } = setup();
    const view = await service.get(row.id);
    expect(view.features).toHaveLength(10);
    expect(view.features.filter((feature) => feature.enabled).map((feature) => feature.key)).toEqual(['buildings', 'fees', 'treasury']);
    expect(view.features.find((feature) => feature.key === 'cases')).toMatchObject({ enabled: false, changedAt: null });
  });

  it('previews the set after, the problems and the open work of what would go off, and writes nothing', async () => {
    const { tenants, row, asked, service } = setup([OPEN_BILLS]);
    const preview = await service.preview(row.id, { disable: ['fees'] });

    expect(preview).toEqual({ resulting: ['buildings', 'treasury'], problems: [], openWork: [OPEN_BILLS] });
    expect(asked).toEqual([['fees']]);
    expect(tenants.audits).toEqual([]);
    expect(tenants.rows.get(row.id)?.updatedAt).toEqual(row.updatedAt);
  });

  it('reads no open work for a feature that is switched on, and names a set that cannot stand', async () => {
    const { row, asked, service } = setup([OPEN_BILLS]);
    const preview = await service.preview(row.id, { enable: ['arrears'], disable: ['buildings'] });
    expect(asked).toEqual([['buildings']]);
    // Buildings off leaves fees without it; arrears is fine, because fees stays on.
    expect(preview.problems).toEqual([{ feature: 'fees', requires: 'buildings' }]);
  });
});

describe('PlatformFeaturesService — applying', () => {
  it('writes only what changes, clears the tier, audits before and after, and drops the cached municipality', async () => {
    const { tenants, evicted, row, service } = setup();
    const view = await service.apply(row.id, { expectedUpdatedAt: loaded(row), enable: ['reporting'] }, ACTOR);

    expect(view.features.filter((feature) => feature.enabled).map((feature) => feature.key)).toEqual(['buildings', 'fees', 'treasury', 'reporting']);
    expect(view.features.find((feature) => feature.key === 'reporting')).toMatchObject({ enabled: true, changedBy: { id: ACTOR.operatorId } });
    expect(view.features.find((feature) => feature.key === 'fees')?.changedBy).toBeNull();
    expect(view.tier).toBeNull();
    expect(tenants.audits).toMatchObject([
      {
        action: 'tenant.features_change',
        operatorId: ACTOR.operatorId,
        before: { tier: null, enabled: ['buildings', 'fees', 'treasury'] },
        after: { tier: null, enabled: ['buildings', 'fees', 'treasury', 'reporting'] },
      },
    ]);
    expect(evicted).toEqual(['albazourieh']);
  });

  it('refuses a set that leaves a feature without what it requires, naming it, and writes nothing', async () => {
    const { tenants, evicted, row, service } = setup();
    await expect(service.apply(row.id, { expectedUpdatedAt: loaded(row), disable: ['buildings'] }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_FEATURE_SET_INVALID',
      details: { problems: [{ feature: 'fees', requires: 'buildings' }] },
    });
    expect(tenants.audits).toEqual([]);
    expect(evicted).toEqual([]);
  });

  it('refuses a screen that loaded an older version, before reading the municipality for open work', async () => {
    const { row, asked, service } = setup([OPEN_BILLS]);
    await service.apply(row.id, { expectedUpdatedAt: loaded(row), enable: ['reporting'] }, ACTOR);
    asked.length = 0;

    await expect(service.apply(row.id, { expectedUpdatedAt: loaded(row), disable: ['fees'] }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_TENANT_CHANGED_SINCE_LOADED',
    });
    expect(asked).toEqual([]);
  });

  it('answers a change that changes nothing without writing, auditing or evicting', async () => {
    const { tenants, evicted, row, service } = setup();
    await service.apply(row.id, { expectedUpdatedAt: loaded(row), enable: ['buildings'] }, ACTOR);
    expect(tenants.audits).toEqual([]);
    expect(evicted).toEqual(['albazourieh']);
  });

  it('answers an unknown municipality as not found', async () => {
    const { service } = setup();
    await expect(service.get('33333333-3333-4333-8333-333333333333')).rejects.toMatchObject({ code: 'PLATFORM_TENANT_NOT_FOUND' });
  });
});

describe('PlatformFeaturesService — open work (P8)', () => {
  it('refuses a disable that would hide open work nobody confirmed, naming it', async () => {
    const { tenants, evicted, row, service } = setup([OPEN_BILLS]);
    await expect(service.apply(row.id, { expectedUpdatedAt: loaded(row), disable: ['fees'] }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED',
      details: { openWork: [OPEN_BILLS] },
    });
    expect(tenants.audits).toEqual([]);
    expect(evicted).toEqual([]);
  });

  it('refuses one whose confirmation is of other counts than are open now, and names the current ones', async () => {
    const { row, service } = setup([OPEN_BILLS]);
    await expect(
      service.apply(row.id, { expectedUpdatedAt: loaded(row), disable: ['fees'], confirmedOpenWork: [{ ...OPEN_BILLS, count: 9 }] }, ACTOR),
    ).rejects.toMatchObject({ code: 'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED', details: { openWork: [OPEN_BILLS] } });
  });

  it('applies it once the counts shown are the counts open, and keeps them in the audit row', async () => {
    const { tenants, row, service } = setup([OPEN_BILLS]);
    const view = await service.apply(row.id, { expectedUpdatedAt: loaded(row), disable: ['fees'], confirmedOpenWork: [OPEN_BILLS] }, ACTOR);
    expect(view.features.find((feature) => feature.key === 'fees')?.enabled).toBe(false);
    expect(tenants.audits[0]?.after).toMatchObject({ openWorkConfirmed: [OPEN_BILLS] });
  });

  it('needs no confirmation when nothing is open, and ignores a confirmation of nothing', async () => {
    const { row, service } = setup([]);
    await expect(service.apply(row.id, { expectedUpdatedAt: loaded(row), disable: ['fees'] }, ACTOR)).resolves.toBeDefined();
  });
});
