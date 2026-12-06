import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import type { PlatformTenantRow } from '../../../domain/interfaces/platform-tenant.interface';
import {
  featureRows,
  featuresAtCreation,
  isSameCreation,
  planDeactivate,
  planEdit,
  planReactivate,
  planRetry,
  provisioningErrorOf,
  referencePrefixFrom,
} from './platform-tenant.plan';

/** The rules each console write applies to the row it locked (docs/platform-admin-plan.md §8.3, P4, P5). */
const ACTOR = { operatorId: '11111111-1111-4111-8111-111111111111', ipAddress: '203.0.113.9', userAgent: 'spec' };
const NOW = new Date('2026-12-04T10:00:00Z');

function row(overrides: Partial<PlatformTenantRow> = {}): PlatformTenantRow {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'albazourieh',
    name: 'Al Bazourieh',
    nameAr: 'البازورية',
    schemaName: 'tenant_albazourieh',
    referencePrefix: 'BZR',
    config: { branding: { primaryColor: '#123456' }, supportPhone: '+9611234567' },
    isActive: true,
    provisionedAt: NOW,
    tier: null,
    deactivatedAt: null,
    deactivatedBy: null,
    deactivationReason: null,
    provisioningStatus: 'READY',
    provisioningError: null,
    provisioningAttemptedAt: null,
    updatedAt: NOW,
    features: featureRows(['buildings', 'fees']).map((feature) => ({ ...feature, changedAt: NOW, changedBy: null })),
    ...overrides,
  };
}
const VERSION = NOW.toISOString();

describe('creating a municipality', () => {
  it('makes the prefix from the one given, or the name, as provisionTenant always has', () => {
    expect(referencePrefixFrom('Al Bazourieh', 'bzr')).toBe('BZR');
    expect(referencePrefixFrom('Tyre')).toBe('TYR');
    expect(referencePrefixFrom('Qa')).toBe('QAX');
  });

  it('starts with the features given, sorted and each once, and writes a row for every catalogue key', () => {
    expect(featuresAtCreation({ features: ['fees', 'buildings', 'fees'] })).toEqual({ tier: null, enabled: ['buildings', 'fees'] });
    expect(featureRows(['fees']).map((feature) => feature.key)).toEqual([...FEATURE_KEYS]);
    expect(featureRows(['fees']).filter((feature) => feature.enabled).map((feature) => feature.key)).toEqual(['fees']);
  });

  it('refuses a set in which a feature on needs one off, naming the problem', () => {
    expect(() => featuresAtCreation({ features: ['fees'] })).toThrow(expect.objectContaining({ code: 'PLATFORM_FEATURE_SET_INVALID' }));
  });

  it('refuses a tier whose features are not decided yet', () => {
    expect(() => featuresAtCreation({ tier: 'basic' })).toThrow(
      expect.objectContaining({ code: 'PLATFORM_TIER_NOT_DEFINED', params: { tier: 'basic' } }),
    );
  });

  it('knows the same creation again from another one under the same slug', () => {
    const wanted = { name: 'Al Bazourieh', nameAr: 'البازورية', referencePrefix: 'BZR', tier: null, enabled: ['fees', 'buildings'] };
    expect(isSameCreation(row(), wanted)).toBe(true);
    expect(isSameCreation(row(), { ...wanted, name: 'Bazourieh' })).toBe(false);
    expect(isSameCreation(row(), { ...wanted, referencePrefix: 'BAZ' })).toBe(false);
    expect(isSameCreation(row(), { ...wanted, enabled: ['buildings'] })).toBe(false);
  });
});

describe('editing a municipality (P4)', () => {
  it('writes and audits only what differs, and nothing when nothing does', () => {
    const change = planEdit(row(), { expectedUpdatedAt: VERSION, name: 'Bazourieh', nameAr: 'البازورية' }, false, ACTOR);
    expect(change?.patch).toEqual({ name: 'Bazourieh' });
    expect(change?.audit).toMatchObject({ action: 'tenant.update', before: { name: 'Al Bazourieh' }, after: { name: 'Bazourieh' }, operatorId: ACTOR.operatorId });
    expect(planEdit(row(), { expectedUpdatedAt: VERSION, name: 'Al Bazourieh' }, false, ACTOR)).toBeNull();
  });

  it('keeps the rest of the config when the branding or the phone changes', () => {
    const change = planEdit(row(), { expectedUpdatedAt: VERSION, supportPhone: '+9617654321' }, false, ACTOR);
    expect(change?.patch.config).toEqual({ branding: { primaryColor: '#123456' }, supportPhone: '+9617654321' });
  });

  it('refuses a new prefix once a رقم مرجعي was issued, and allows the same one', () => {
    expect(() => planEdit(row(), { expectedUpdatedAt: VERSION, referencePrefix: 'BAZ' }, true, ACTOR)).toThrow(
      expect.objectContaining({ code: 'TENANT_REFERENCE_PREFIX_FROZEN' }),
    );
    expect(planEdit(row(), { expectedUpdatedAt: VERSION, referencePrefix: 'BZR', name: 'X Y' }, true, ACTOR)?.patch).toEqual({ name: 'X Y' });
    expect(planEdit(row(), { expectedUpdatedAt: VERSION, referencePrefix: 'BAZ' }, false, ACTOR)?.patch).toEqual({ referencePrefix: 'BAZ' });
  });
});

describe('deactivating and reactivating (P5)', () => {
  it('records who, when and why beside isActive, after the typed slug', () => {
    const change = planDeactivate(row(), { reason: 'Contract ended', confirmSlug: 'albazourieh' }, ACTOR, NOW);
    expect(change.patch).toEqual({ isActive: false, deactivatedAt: NOW, deactivatedById: ACTOR.operatorId, deactivationReason: 'Contract ended' });
    expect(change.audit).toMatchObject({ action: 'tenant.deactivate', after: { isActive: false, reason: 'Contract ended' } });
  });

  it('refuses a confirmation that is not the slug, before anything else', () => {
    expect(() => planDeactivate(row({ isActive: false }), { reason: 'x', confirmSlug: 'tyre' }, ACTOR, NOW)).toThrow(
      expect.objectContaining({ code: 'PLATFORM_CONFIRMATION_MISMATCH' }),
    );
  });

  it('refuses to deactivate an inactive one, or reactivate an active one', () => {
    expect(() => planDeactivate(row({ isActive: false }), { reason: 'x', confirmSlug: 'albazourieh' }, ACTOR, NOW)).toThrow(
      expect.objectContaining({ code: 'TENANT_ALREADY_INACTIVE' }),
    );
    expect(() => planReactivate(row(), { confirmSlug: 'albazourieh' }, ACTOR)).toThrow(expect.objectContaining({ code: 'TENANT_ALREADY_ACTIVE' }));
  });

  it('clears the record on reactivation; the audit keeps the reason it had', () => {
    const inactive = row({ isActive: false, deactivatedAt: NOW, deactivationReason: 'Contract ended' });
    const change = planReactivate(inactive, { confirmSlug: 'albazourieh' }, ACTOR);
    expect(change.patch).toEqual({ isActive: true, deactivatedAt: null, deactivatedById: null, deactivationReason: null });
    expect(change.audit.before).toEqual({ isActive: false, reason: 'Contract ended' });
  });
});

describe('provisioning', () => {
  it('retries only a failed provisioning', () => {
    expect(planRetry(row({ provisioningStatus: 'FAILED', provisioningError: 'LOCK_TIMEOUT' }), ACTOR).patch).toEqual({
      provisioningStatus: 'PENDING',
      provisioningError: null,
    });
    for (const status of ['PENDING', 'PROVISIONING', 'READY'] as const) {
      expect(() => planRetry(row({ provisioningStatus: status }), ACTOR)).toThrow(
        expect.objectContaining({ code: 'PLATFORM_PROVISIONING_NOT_FAILED', params: { status } }),
      );
    }
  });

  it('keeps a code from a fixed list, never the raw error', () => {
    const withCode = (code: string, message = 'connect to postgresql://user:secret@db.internal:5432 failed') =>
      Object.assign(new Error(message), { code });
    expect(provisioningErrorOf(new Error("Migration '0042_cases' failed for schema 'tenant_x': syntax error at postgresql://a:b@h"))).toBe(
      'MIGRATION_FAILED: 0042_cases',
    );
    expect(provisioningErrorOf(withCode('42501'))).toBe('PERMISSION_DENIED');
    expect(provisioningErrorOf(withCode('55P03'))).toBe('LOCK_TIMEOUT');
    expect(provisioningErrorOf(withCode('57014'))).toBe('STATEMENT_TIMEOUT');
    expect(provisioningErrorOf(withCode('ECONNREFUSED'))).toBe('DATABASE_UNREACHABLE');
    expect(provisioningErrorOf(new Error("Refusing to run DDL against unsafe schema name 'x'"))).toBe('SCHEMA_NAME_INVALID');
    expect(provisioningErrorOf(withCode('XX000'))).toBe('UNEXPECTED');
    expect(provisioningErrorOf('not even an error')).toBe('UNEXPECTED');
  });
});
