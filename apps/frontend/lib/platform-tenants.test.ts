import { FEATURE_CATALOGUE, FEATURE_KEYS, type PlatformTenantView } from '@mechanization/shared-schemas';
import { describe, expect, it } from 'vitest';
import {
  createPayload,
  createProblems,
  editDraftOf,
  emptyCreateDraft,
  provisioningSettled,
  slugProblem,
  tenantStatusOf,
  toggleFeature,
  updatePayload,
  updateProblems,
} from './platform-tenants';

const VIEW: PlatformTenantView = {
  id: '5f0b8d1e-0000-4000-8000-000000000001',
  slug: 'acme',
  name: 'Acme',
  nameAr: 'أكمي',
  isActive: true,
  provisioningStatus: 'READY',
  tier: null,
  updatedAt: '2026-12-05T08:00:00.000Z',
  referencePrefix: 'ACM',
  referencePrefixFrozen: false,
  branding: { primaryColor: '#112233' },
  supportPhone: '+96170000000',
  deactivation: null,
  provisioning: { status: 'READY', error: null, attemptedAt: null, provisionedAt: null },
  features: [],
};

describe('what the list calls a municipality', () => {
  it.each([
    ['READY', true, 'ACTIVE'],
    ['READY', false, 'INACTIVE'],
    ['PENDING', false, 'PROVISIONING'],
    ['PROVISIONING', false, 'PROVISIONING'],
    ['PENDING', true, 'PROVISIONING'],
    ['FAILED', false, 'FAILED'],
    ['FAILED', true, 'FAILED'],
  ] as const)('%s with isActive=%s is %s', (provisioningStatus, isActive, expected) => {
    expect(tenantStatusOf({ provisioningStatus, isActive })).toBe(expected);
  });

  it('stops waiting only for a ready or a failed set-up', () => {
    expect(['PENDING', 'PROVISIONING', 'READY', 'FAILED'].map((status) => provisioningSettled(status as never))).toEqual([false, false, true, true]);
  });
});

describe('a typed identifier', () => {
  it('is no problem while empty, and when it is one the server accepts', () => {
    expect(slugProblem('')).toBeNull();
    expect(slugProblem('  ')).toBeNull();
    expect(slugProblem('beit-meri')).toBeNull();
    expect(slugProblem('  Beit-Meri ')).toBeNull();
  });

  it('is refused for its length, its characters and its being reserved, each by the code the server uses', () => {
    expect(slugProblem('a')).toEqual({ code: 'TENANT_SLUG_LENGTH', params: { min: 2, max: 50 } });
    expect(slugProblem('a'.repeat(51))).toMatchObject({ code: 'TENANT_SLUG_LENGTH' });
    expect(slugProblem('bad_slug')).toEqual({ code: 'TENANT_SLUG_CHARACTERS' });
    expect(slugProblem('-lead')).toEqual({ code: 'TENANT_SLUG_CHARACTERS' });
    expect(slugProblem('double--hyphen')).toEqual({ code: 'TENANT_SLUG_CHARACTERS' });
    expect(slugProblem('بلدية')).toEqual({ code: 'TENANT_SLUG_CHARACTERS' });
    expect(slugProblem('platform')).toEqual({ code: 'TENANT_SLUG_RESERVED' });
    expect(slugProblem(' API ')).toEqual({ code: 'TENANT_SLUG_RESERVED' });
  });
});

describe('the create form', () => {
  const filled = () => ({ ...emptyCreateDraft(), nameAr: 'أكمي', name: 'Acme', slug: 'acme' });

  it('starts with every feature on and nothing else filled', () => {
    expect(emptyCreateDraft().features).toEqual([...FEATURE_KEYS]);
    expect(emptyCreateDraft().slug).toBe('');
  });

  it('sends trimmed values, features in catalogue order, and no prefix when it is blank', () => {
    const payload = createPayload({ ...filled(), name: ' Acme ', slug: ' acme ', features: ['fees', 'buildings'] });
    expect(payload).toEqual({ slug: 'acme', name: 'Acme', nameAr: 'أكمي', features: ['buildings', 'fees'] });
    expect('referencePrefix' in payload).toBe(false);
    expect(createPayload({ ...filled(), referencePrefix: ' acm ' }).referencePrefix).toBe('acm');
  });

  it('is complete when the names and the identifier are there', () => {
    expect(createProblems(filled())).toEqual({});
  });

  it('names every field the shared schema refuses', () => {
    expect(createProblems(emptyCreateDraft())).toEqual({ nameAr: true, name: true, slug: true });
    expect(createProblems({ ...filled(), referencePrefix: 'AB' })).toEqual({ referencePrefix: true });
    expect(createProblems({ ...filled(), slug: 'platform' })).toEqual({ slug: true });
    expect(createProblems({ ...filled(), name: 'x' })).toEqual({ name: true });
  });

  it('refuses a feature set that leaves a feature without what it requires', () => {
    expect(createProblems({ ...filled(), features: ['fees'] })).toEqual({ features: true });
    expect(createProblems({ ...filled(), features: [] })).toEqual({});
  });
});

describe('turning features on and off in the picker', () => {
  it('turning one on turns on what it requires, all the way down', () => {
    const on = toggleFeature([], 'arrears', true);
    expect(on).toEqual(expect.arrayContaining(['arrears', 'fees', 'buildings']));
    expect(on).toHaveLength(3);
  });

  it('turning one off turns off what required it, all the way up', () => {
    const off = toggleFeature([...FEATURE_KEYS], 'buildings', false);
    for (const key of FEATURE_KEYS) {
      const needsBuildings = key !== 'buildings' && (FEATURE_CATALOGUE[key].requires as readonly string[]).includes('buildings');
      if (needsBuildings) expect(off).not.toContain(key);
    }
    expect(off).not.toContain('arrears');
    expect(off).not.toContain('requests');
    expect(off).toContain('treasury');
  });

  it('always leaves a set the server accepts', () => {
    for (const key of FEATURE_KEYS) {
      for (const on of [true, false]) {
        const result = toggleFeature(on ? [] : [...FEATURE_KEYS], key, on);
        expect(createProblems({ ...emptyCreateDraft(), nameAr: 'أكمي', name: 'Acme', slug: 'acme', features: result })).toEqual({});
      }
    }
  });
});

describe('the edit form', () => {
  it('sends nothing when nothing changed, so «حفظ» stays off', () => {
    expect(updatePayload(VIEW, editDraftOf(VIEW))).toBeNull();
    expect(updatePayload(VIEW, { ...editDraftOf(VIEW), name: ' Acme ' })).toBeNull();
  });

  it('sends only what changed, with the version the form was opened on', () => {
    expect(updatePayload(VIEW, { ...editDraftOf(VIEW), name: 'Acme Town' })).toEqual({ expectedUpdatedAt: VIEW.updatedAt, name: 'Acme Town' });
    expect(updatePayload(VIEW, { ...editDraftOf(VIEW), supportPhone: '' })).toEqual({ expectedUpdatedAt: VIEW.updatedAt, supportPhone: '' });
  });

  it('sends the branding whole, since the server replaces it', () => {
    expect(updatePayload(VIEW, { ...editDraftOf(VIEW), accentColor: '#abcdef' })).toEqual({
      expectedUpdatedAt: VIEW.updatedAt,
      branding: { primaryColor: '#112233', accentColor: '#abcdef' },
    });
    expect(updatePayload(VIEW, { ...editDraftOf(VIEW), primaryColor: '' })).toEqual({ expectedUpdatedAt: VIEW.updatedAt, branding: {} });
  });

  it('changes the prefix only while it is not frozen', () => {
    expect(updatePayload(VIEW, { ...editDraftOf(VIEW), referencePrefix: 'xyz' })).toMatchObject({ referencePrefix: 'xyz' });
    expect(updatePayload({ ...VIEW, referencePrefixFrozen: true }, { ...editDraftOf(VIEW), referencePrefix: 'xyz' })).toBeNull();
  });

  it('names the field the shared schema refuses', () => {
    const base = { expectedUpdatedAt: VIEW.updatedAt };
    expect(updateProblems({ ...base, name: 'x' })).toEqual({ name: true });
    expect(updateProblems({ ...base, branding: { primaryColor: 'red' } })).toEqual({ primaryColor: true });
    expect(updateProblems({ ...base, branding: { logoUrl: 'not a url' } })).toEqual({ logoUrl: true });
    expect(updateProblems({ ...base, referencePrefix: 'AB' })).toEqual({ referencePrefix: true });
    expect(updateProblems({ ...base, name: 'Acme Town' })).toEqual({});
  });
});
