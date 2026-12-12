import { describe, expect, it } from 'vitest';
import { platformLoginSchema } from './platform-auth.schema';
import {
  applyFeatureChangeSchema,
  createPlatformTenantSchema,
  deactivatePlatformTenantSchema,
  featureChangeSchema,
  platformTenantListQuerySchema,
  updatePlatformTenantSchema,
} from './platform-tenants.schema';
import {
  createSubscriptionPlanSchema,
  platformAuditQuerySchema,
  recordSubscriptionPaymentSchema,
  reverseSubscriptionPaymentSchema,
} from './platform-subscriptions.schema';

const KEY = '11111111-1111-4111-8111-111111111111';
const VERSION = '2026-12-04T10:00:00.000Z';

/** The paths of the issues a parse refused with, so a case says what it refused and not how it is worded. */
function refusedPaths(result: { success: boolean; error?: { issues: Array<{ path: PropertyKey[] }> } }): string[] {
  expect(result.success).toBe(false);
  return result.error!.issues.map((issue) => issue.path.join('.'));
}

describe('platformLoginSchema', () => {
  it('lowercases the email and takes a six-digit code', () => {
    const parsed = platformLoginSchema.parse({ email: ' Op@Example.ORG ', password: 'long-enough', totpCode: ' 123456 ' });
    expect(parsed).toEqual({ email: 'op@example.org', password: 'long-enough', totpCode: '123456' });
  });

  it('refuses a short password, a five-digit code and a missing code', () => {
    expect(refusedPaths(platformLoginSchema.safeParse({ email: 'a@b.org', password: 'short', totpCode: '123456' }))).toEqual(['password']);
    expect(refusedPaths(platformLoginSchema.safeParse({ email: 'a@b.org', password: 'long-enough', totpCode: '12345' }))).toEqual(['totpCode']);
    expect(refusedPaths(platformLoginSchema.safeParse({ email: 'a@b.org', password: 'long-enough' }))).toEqual(['totpCode']);
  });
});

describe('createPlatformTenantSchema', () => {
  const valid = { slug: 'deir-el-qamar', name: 'Deir el Qamar', nameAr: 'دير القمر', features: ['buildings', 'fees'] };

  it('takes a municipality with explicit features, and upper-cases a prefix', () => {
    const parsed = createPlatformTenantSchema.parse({ ...valid, referencePrefix: 'dqm' });
    expect(parsed.referencePrefix).toBe('DQM');
    expect(parsed.features).toEqual(['buildings', 'fees']);
  });

  it('refuses a reserved slug, however it is spelled', () => {
    expect(refusedPaths(createPlatformTenantSchema.safeParse({ ...valid, slug: 'platform' }))).toEqual(['slug']);
    expect(refusedPaths(createPlatformTenantSchema.safeParse({ ...valid, slug: 'API' }))).toEqual(['slug']);
  });

  it('refuses a prefix that is not three Latin letters', () => {
    expect(refusedPaths(createPlatformTenantSchema.safeParse({ ...valid, referencePrefix: 'AB' }))).toEqual(['referencePrefix']);
    expect(refusedPaths(createPlatformTenantSchema.safeParse({ ...valid, referencePrefix: 'ABCD' }))).toEqual(['referencePrefix']);
  });

  it('wants a tier or the features, not both and not neither', () => {
    const { features: _features, ...withoutFeatures } = valid;
    expect(refusedPaths(createPlatformTenantSchema.safeParse(withoutFeatures))).toEqual(['features']);
    expect(refusedPaths(createPlatformTenantSchema.safeParse({ ...valid, tier: 'basic' }))).toEqual(['features']);
    expect(createPlatformTenantSchema.safeParse({ ...withoutFeatures, tier: 'basic' }).success).toBe(true);
    expect(createPlatformTenantSchema.safeParse({ ...valid, features: [] }).success).toBe(true);
  });

  it('refuses a set in which a feature that is on needs one that is off', () => {
    expect(refusedPaths(createPlatformTenantSchema.safeParse({ ...valid, features: ['arrears'] }))).toEqual(['features']);
  });
});

describe('updatePlatformTenantSchema and deactivatePlatformTenantSchema', () => {
  it('refuses an edit that changes nothing, and takes one that changes a name', () => {
    expect(updatePlatformTenantSchema.safeParse({ expectedUpdatedAt: VERSION }).success).toBe(false);
    expect(updatePlatformTenantSchema.safeParse({ expectedUpdatedAt: VERSION, name: 'New name' }).success).toBe(true);
  });

  it('cannot change the slug, the schema or the admin path: those keys are ignored', () => {
    const parsed = updatePlatformTenantSchema.parse({ expectedUpdatedAt: VERSION, name: 'New name', slug: 'other', schemaName: 'x' });
    expect(Object.keys(parsed).sort()).toEqual(['expectedUpdatedAt', 'name']);
  });

  it('wants the version the screen loaded, as an instant', () => {
    expect(updatePlatformTenantSchema.safeParse({ name: 'New name' }).success).toBe(false);
    expect(updatePlatformTenantSchema.safeParse({ expectedUpdatedAt: 'yesterday', name: 'New name' }).success).toBe(false);
  });

  it('wants a reason and the slug typed back to deactivate', () => {
    const body = { expectedUpdatedAt: VERSION, reason: 'Unpaid subscription', confirmSlug: ' Albazourieh ' };
    expect(deactivatePlatformTenantSchema.parse(body).confirmSlug).toBe('albazourieh');
    expect(refusedPaths(deactivatePlatformTenantSchema.safeParse({ ...body, reason: '   ' }))).toEqual(['reason']);
    expect(refusedPaths(deactivatePlatformTenantSchema.safeParse({ ...body, confirmSlug: '' }))).toEqual(['confirmSlug']);
  });
});

describe('the feature change schemas', () => {
  it('is a tier or a change by hand, never both and never nothing', () => {
    expect(featureChangeSchema.safeParse({ tier: 'full' }).success).toBe(true);
    expect(featureChangeSchema.safeParse({ enable: ['fees'] }).success).toBe(true);
    expect(refusedPaths(featureChangeSchema.safeParse({ tier: 'full', enable: ['fees'] }))).toEqual(['tier']);
    expect(refusedPaths(featureChangeSchema.safeParse({}))).toEqual(['tier']);
    expect(refusedPaths(featureChangeSchema.safeParse({ enable: [], disable: [] }))).toEqual(['tier']);
  });

  it('refuses a feature both switched on and off', () => {
    expect(refusedPaths(featureChangeSchema.safeParse({ enable: ['fees'], disable: ['fees'] }))).toEqual(['disable']);
  });

  it('refuses a key that is not in the catalogue', () => {
    expect(featureChangeSchema.safeParse({ enable: ['payroll'] }).success).toBe(false);
  });

  it('applies with the version and the counts the operator was shown', () => {
    const body = {
      expectedUpdatedAt: VERSION,
      disable: ['fees'],
      confirmedOpenWork: [{ feature: 'fees', kind: 'OPEN_BILLS', count: 14 }],
    };
    expect(applyFeatureChangeSchema.safeParse(body).success).toBe(true);
    expect(applyFeatureChangeSchema.safeParse({ ...body, expectedUpdatedAt: undefined }).success).toBe(false);
    expect(applyFeatureChangeSchema.safeParse({ ...body, confirmedOpenWork: [{ feature: 'fees', kind: 'open bills', count: -1 }] }).success).toBe(false);
  });
});

/**
 * Registry CHECKs `tenant_subscription_plans_recurring_shape` and `_setup_shape`
 * (migration 0002), held in the schema too so a form fails before the database does.
 */
describe('createSubscriptionPlanSchema', () => {
  const base = { effectiveFrom: '2026-01-01', currency: 'USD', clientRequestId: KEY };
  const accepts = (body: object) => createSubscriptionPlanSchema.safeParse({ ...base, ...body }).success;

  it('takes each of the three models in its own shape', () => {
    expect(accepts({ paymentModel: 'SETUP_AND_RECURRING', cycle: 'MONTHLY', setupFee: 500, recurringAmount: 100 })).toBe(true);
    expect(accepts({ paymentModel: 'RECURRING_ONLY', cycle: 'ANNUAL', recurringAmount: 1200 })).toBe(true);
    expect(accepts({ paymentModel: 'SETUP_ONLY', setupFee: 800 })).toBe(true);
  });

  it('refuses a one-time plan with a cycle or a recurring amount', () => {
    expect(accepts({ paymentModel: 'SETUP_ONLY', setupFee: 800, cycle: 'MONTHLY' })).toBe(false);
    expect(accepts({ paymentModel: 'SETUP_ONLY', setupFee: 800, recurringAmount: 10 })).toBe(false);
  });

  it('refuses a recurring plan with no cycle or no amount', () => {
    expect(accepts({ paymentModel: 'RECURRING_ONLY', recurringAmount: 100 })).toBe(false);
    expect(accepts({ paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY' })).toBe(false);
    expect(accepts({ paymentModel: 'SETUP_AND_RECURRING', cycle: 'MONTHLY', setupFee: 500, recurringAmount: 0 })).toBe(false);
  });

  it('wants a setup fee exactly when the model has one', () => {
    expect(accepts({ paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY', recurringAmount: 100, setupFee: 50 })).toBe(false);
    expect(accepts({ paymentModel: 'SETUP_AND_RECURRING', cycle: 'MONTHLY', recurringAmount: 100, setupFee: 0 })).toBe(false);
    expect(accepts({ paymentModel: 'SETUP_AND_RECURRING', cycle: 'MONTHLY', recurringAmount: 100 })).toBe(false);
    expect(accepts({ paymentModel: 'SETUP_ONLY' })).toBe(false);
  });

  it('offers dollars and pounds, not euros', () => {
    const plan = { paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY', recurringAmount: 100 };
    expect(accepts({ ...plan, currency: 'LBP' })).toBe(true);
    expect(accepts({ ...plan, currency: 'EUR' })).toBe(false);
    expect(accepts({ ...plan, currency: 'usd' })).toBe(false);
  });

  it('keeps money to two decimals and a real calendar day', () => {
    const plan = { paymentModel: 'RECURRING_ONLY', cycle: 'MONTHLY' };
    expect(accepts({ ...plan, recurringAmount: 10.005 })).toBe(false);
    expect(accepts({ ...plan, recurringAmount: 10.5 })).toBe(true);
    expect(accepts({ ...plan, recurringAmount: 10, effectiveFrom: '2026-02-30' })).toBe(false);
  });
});

describe('recordSubscriptionPaymentSchema and reverseSubscriptionPaymentSchema', () => {
  const payment = { amount: 100, currency: 'USD', receivedOn: '2026-02-01', method: 'CASH', clientRequestId: KEY };

  it('takes a payment by cash or Whish, in dollars or pounds', () => {
    expect(recordSubscriptionPaymentSchema.safeParse(payment).success).toBe(true);
    expect(recordSubscriptionPaymentSchema.safeParse({ ...payment, method: 'WHISH', currency: 'LBP' }).success).toBe(true);
  });

  it('refuses a zero amount, a method nobody offered and a currency nobody offered', () => {
    expect(refusedPaths(recordSubscriptionPaymentSchema.safeParse({ ...payment, amount: 0 }))).toEqual(['amount']);
    expect(refusedPaths(recordSubscriptionPaymentSchema.safeParse({ ...payment, method: 'BANK_TRANSFER' }))).toEqual(['method']);
    expect(refusedPaths(recordSubscriptionPaymentSchema.safeParse({ ...payment, currency: 'EUR' }))).toEqual(['currency']);
  });

  it('wants a reason to reverse, and a retry key on both', () => {
    expect(reverseSubscriptionPaymentSchema.safeParse({ reason: 'Typed twice', clientRequestId: KEY }).success).toBe(true);
    expect(refusedPaths(reverseSubscriptionPaymentSchema.safeParse({ reason: ' ', clientRequestId: KEY }))).toEqual(['reason']);
    expect(refusedPaths(recordSubscriptionPaymentSchema.safeParse({ ...payment, clientRequestId: 'not-a-key' }))).toEqual(['clientRequestId']);
  });
});

describe('the list and log queries', () => {
  it('give a first page when nothing is asked, and refuse a page past the maximum', () => {
    expect(platformTenantListQuerySchema.parse({})).toEqual({ limit: 25, offset: 0 });
    expect(platformAuditQuerySchema.parse({})).toEqual({ limit: 50, offset: 0 });
    expect(platformTenantListQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(platformAuditQuerySchema.safeParse({ limit: '201' }).success).toBe(false);
  });

  it('narrow by a status, and by an action in the shape the registry holds', () => {
    expect(platformTenantListQuerySchema.parse({ status: 'FAILED', limit: '10' })).toMatchObject({ status: 'FAILED', limit: 10 });
    expect(platformTenantListQuerySchema.safeParse({ status: 'READY' }).success).toBe(false);
    expect(platformAuditQuerySchema.safeParse({ action: 'tenant.deactivate' }).success).toBe(true);
    expect(platformAuditQuerySchema.safeParse({ action: 'Tenant Deactivate' }).success).toBe(false);
  });
});
