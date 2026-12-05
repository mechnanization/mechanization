import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyPlatformFeatureChange,
  auditListPath,
  createPlatformPlan,
  createPlatformTenant,
  deactivatePlatformTenant,
  getPlatformFeatures,
  getPlatformSubscription,
  getPlatformTenant,
  listPlatformAudit,
  listPlatformTenants,
  previewPlatformFeatureChange,
  reactivatePlatformTenant,
  recordPlatformPayment,
  retryPlatformProvisioning,
  reversePlatformPayment,
  tenantListPath,
  updatePlatformTenant,
} from './platform-api';
import { clearPlatformSession, setPlatformSession } from './platform-session';
import { API_URL } from './public-config';

/**
 * The console's municipality calls (docs/platform-admin-plan.md §8.3): each goes to `/platform/tenants…` by the
 * registry id, with the method and body the controller takes, and never to a municipality's own routes.
 */
const ID = '5f0b8d1e-0000-4000-8000-000000000001';
let calls: Array<{ url: string; init: RequestInit & { headers: Record<string, string> } }>;

beforeEach(() => {
  calls = [];
  clearPlatformSession();
  setPlatformSession({ accessToken: 'held', expiresAt: '2026-12-05T10:10:00.000Z', operator: { id: 'op', email: 'a@b.co', displayName: 'Op' } });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: never) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({}), { status: 200 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearPlatformSession();
});

describe('the list query', () => {
  it('carries only what is set, so an absent filter is the server’s default', () => {
    expect(tenantListPath({})).toBe('/tenants');
    expect(tenantListPath({ limit: 25, offset: 0 })).toBe('/tenants?limit=25&offset=0');
    expect(tenantListPath({ search: 'beit meri', status: 'FAILED', limit: 50, offset: 100 })).toBe('/tenants?search=beit+meri&status=FAILED&limit=50&offset=100');
    expect(tenantListPath({ search: '' })).toBe('/tenants');
  });
});

describe('the audit query', () => {
  it('carries only what is set', () => {
    expect(auditListPath({})).toBe('/audit');
    expect(auditListPath({ tenantId: ID, limit: 5, offset: 0 })).toBe(`/audit?tenantId=${ID}&limit=5&offset=0`);
    expect(auditListPath({ action: 'tenant.deactivate', from: '2026-12-01', to: '2026-12-05', operatorId: ID })).toBe(
      `/audit?operatorId=${ID}&action=tenant.deactivate&from=2026-12-01&to=2026-12-05`,
    );
  });
});

describe('the features and log calls', () => {
  it('read and preview and apply a change on the municipality’s features, with the method each route takes', async () => {
    await getPlatformFeatures(ID);
    await previewPlatformFeatureChange(ID, { disable: ['fees'] });
    await applyPlatformFeatureChange(ID, { disable: ['fees'], expectedUpdatedAt: 'v1', confirmedOpenWork: [] });
    await listPlatformAudit({ tenantId: ID, limit: 5, offset: 0 });
    const seen = calls.map((call) => `${call.init.method ?? 'GET'} ${call.url.replace(`${API_URL}/platform`, '')}`);
    expect(seen).toEqual([
      `GET /tenants/${ID}/features`,
      `POST /tenants/${ID}/features/preview`,
      `PUT /tenants/${ID}/features`,
      `GET /audit?tenantId=${ID}&limit=5&offset=0`,
    ]);
    expect(JSON.parse(calls[1]!.init.body as string)).toEqual({ disable: ['fees'] });
    expect(JSON.parse(calls[2]!.init.body as string)).toEqual({ disable: ['fees'], expectedUpdatedAt: 'v1', confirmedOpenWork: [] });
  });
});

describe('the subscription calls', () => {
  it('read the statement, with the day only when one is asked for', async () => {
    await getPlatformSubscription(ID);
    await getPlatformSubscription(ID, '2026-12-05');
    expect(calls[0]!.url).toBe(`${API_URL}/platform/tenants/${ID}/subscription`);
    expect(calls[1]!.url).toBe(`${API_URL}/platform/tenants/${ID}/subscription?asOf=2026-12-05`);
  });

  it('write a plan, a payment and a reversal by the routes the controller has, and send the body untouched', async () => {
    const KEY = '5f0b8d1e-0000-4000-8000-0000000000aa';
    const plan = { effectiveFrom: '2026-12-05', paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY', currency: 'USD', setupFee: 0, recurringAmount: 99.99, clientRequestId: KEY } as const;
    const payment = { amount: 1234.56, currency: 'USD', receivedOn: '2026-12-05', method: 'CASH', clientRequestId: KEY } as const;
    await createPlatformPlan(ID, plan);
    await recordPlatformPayment(ID, payment);
    await reversePlatformPayment(ID, 'entry-1', { reason: 'Wrong municipality', clientRequestId: KEY });
    const seen = calls.map((call) => `${call.init.method} ${call.url.replace(`${API_URL}/platform`, '')}`);
    expect(seen).toEqual([
      `POST /tenants/${ID}/subscription/plans`,
      `POST /tenants/${ID}/subscription/payments`,
      `POST /tenants/${ID}/subscription/payments/entry-1/reverse`,
    ]);
    // An amount is sent as the number it is: nothing in the client rounds it.
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual(plan);
    expect(JSON.parse(calls[1]!.init.body as string).amount).toBe(1234.56);
    expect(JSON.parse(calls[2]!.init.body as string)).toEqual({ reason: 'Wrong municipality', clientRequestId: KEY });
  });

  it('put an entry id into one path segment', async () => {
    await reversePlatformPayment(ID, 'a/../b', { reason: 'x', clientRequestId: '5f0b8d1e-0000-4000-8000-0000000000aa' });
    expect(calls[0]!.url).toBe(`${API_URL}/platform/tenants/${ID}/subscription/payments/${encodeURIComponent('a/../b')}/reverse`);
  });
});

describe('the calls', () => {
  it('read the list and one municipality by id, with the signal that cancels a superseded read', async () => {
    const controller = new AbortController();
    await listPlatformTenants({ limit: 25, offset: 25 }, controller.signal);
    await getPlatformTenant(ID);
    expect(calls[0]!.url).toBe(`${API_URL}/platform/tenants?limit=25&offset=25`);
    expect(calls[0]!.init.signal).toBe(controller.signal);
    expect(calls[1]!.url).toBe(`${API_URL}/platform/tenants/${ID}`);
    expect(calls.every((call) => call.init.headers.Authorization === 'Bearer held')).toBe(true);
  });

  it('write with the method and body each controller route takes', async () => {
    const create = { slug: 'acme', name: 'Acme', nameAr: 'أكمي', features: [] };
    await createPlatformTenant(create as never);
    await updatePlatformTenant(ID, { expectedUpdatedAt: 'v1', name: 'Acme Town' });
    await deactivatePlatformTenant(ID, { expectedUpdatedAt: 'v1', reason: 'Unpaid', confirmSlug: 'acme' });
    await reactivatePlatformTenant(ID, { expectedUpdatedAt: 'v2', confirmSlug: 'acme' });
    await retryPlatformProvisioning(ID, { expectedUpdatedAt: 'v3' });

    const seen = calls.map((call) => `${call.init.method} ${call.url.replace(`${API_URL}/platform`, '')}`);
    expect(seen).toEqual([
      'POST /tenants',
      `PATCH /tenants/${ID}`,
      `POST /tenants/${ID}/deactivate`,
      `POST /tenants/${ID}/reactivate`,
      `POST /tenants/${ID}/provisioning/retry`,
    ]);
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual(create);
    expect(JSON.parse(calls[2]!.init.body as string)).toEqual({ expectedUpdatedAt: 'v1', reason: 'Unpaid', confirmSlug: 'acme' });
    expect(JSON.parse(calls[4]!.init.body as string)).toEqual({ expectedUpdatedAt: 'v3' });
  });

  it('never name a municipality’s own routes', async () => {
    await getPlatformTenant(ID);
    await updatePlatformTenant(ID, { expectedUpdatedAt: 'v1', name: 'x' });
    expect(calls.every((call) => !call.url.includes('/t/'))).toBe(true);
  });

  it('put an id that is not a plain id into one path segment', async () => {
    await getPlatformTenant('a/../b?x=1');
    expect(calls[0]!.url).toBe(`${API_URL}/platform/tenants/${encodeURIComponent('a/../b?x=1')}`);
  });
});
