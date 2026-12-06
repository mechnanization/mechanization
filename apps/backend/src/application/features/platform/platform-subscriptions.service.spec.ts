import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../../domain/errors/domain-error';
import type {
  NewSubscriptionPayment,
  NewSubscriptionPlan,
  NewSubscriptionReversal,
  PlatformSubscriptionRepository,
  SubscriptionEntryRow,
  SubscriptionPlanRow,
  Written,
} from '../../../domain/interfaces/platform-subscription.interface';
import type { PlatformTenantAudit } from '../../../domain/interfaces/platform-tenant.interface';
import { MemoryPlatformTenants } from './platform-tenants.testing';
import { PlatformSubscriptionsService } from './platform-subscriptions.service';

/**
 * The subscription service (docs/platform-admin-plan.md §8.5): what each write answers,
 * how a retry key replays or is refused, and which refusal each rule gives. The
 * repository's own locking is held by `platform-subscriptions.integration.spec.ts`.
 */
const OPERATOR = { id: '11111111-1111-4111-8111-111111111111', displayName: 'Operator' };
const ACTOR = { operatorId: OPERATOR.id };
const TODAY = '2026-06-15';

class MemorySubscriptions implements PlatformSubscriptionRepository {
  readonly plans: SubscriptionPlanRow[] = [];
  readonly entries: SubscriptionEntryRow[] = [];
  readonly planKeys = new Map<string, string>();
  readonly audits: PlatformTenantAudit[] = [];

  async read() {
    return { plans: [...this.plans], entries: [...this.entries] };
  }

  async entryByRequestKey(_tenantId: string, key: string) {
    return this.entries.find((entry) => entry.clientRequestId === key) ?? null;
  }

  async createPlan(input: NewSubscriptionPlan, audit: PlatformTenantAudit): Promise<Written<SubscriptionPlanRow>> {
    const earlier = this.planKeys.get(input.clientRequestId);
    if (earlier) return { row: this.plans.find((plan) => plan.id === earlier)!, replayed: true };
    const row: SubscriptionPlanRow = { ...input, id: randomUUID(), createdAt: new Date(), createdBy: OPERATOR };
    this.plans.push(row);
    this.planKeys.set(input.clientRequestId, row.id);
    this.audits.push(audit);
    return { row, replayed: false };
  }

  private entry(fields: Partial<SubscriptionEntryRow> & Pick<SubscriptionEntryRow, 'kind' | 'amount' | 'currency' | 'receivedOn'>): SubscriptionEntryRow {
    return { id: randomUUID(), method: null, reference: null, note: null, reversesId: null, reversedById: null, clientRequestId: null, createdAt: new Date(), createdBy: OPERATOR, ...fields };
  }

  async recordPayment(input: NewSubscriptionPayment, audit: PlatformTenantAudit): Promise<Written<SubscriptionEntryRow>> {
    const row = this.entry({ kind: 'PAYMENT', ...input });
    this.entries.push(row);
    this.audits.push(audit);
    return { row, replayed: false };
  }

  async reversePayment(input: NewSubscriptionReversal, audit: PlatformTenantAudit): Promise<Written<SubscriptionEntryRow>> {
    const payment = this.entries.find((entry) => entry.id === input.paymentId);
    if (!payment) throw new NotFoundError({ code: 'SUBSCRIPTION_ENTRY_NOT_FOUND', message: 'x' });
    if (payment.reversedById) throw new ConflictError({ code: 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED', message: 'x' });
    const row = this.entry({
      kind: 'REVERSAL',
      amount: payment.amount,
      currency: payment.currency,
      receivedOn: input.receivedOn,
      note: input.note,
      reversesId: payment.id,
      clientRequestId: input.clientRequestId,
    });
    payment.reversedById = row.id;
    this.entries.push(row);
    this.audits.push(audit);
    return { row, replayed: false };
  }
}

function setup() {
  const tenants = new MemoryPlatformTenants();
  const tenant = tenants.seed();
  const subscriptions = new MemorySubscriptions();
  return { tenant, subscriptions, service: new PlatformSubscriptionsService(subscriptions, tenants) };
}

const PLAN = {
  effectiveFrom: '2026-01-01',
  paymentModel: 'SETUP_AND_RECURRING' as const,
  cycle: 'MONTHLY' as const,
  currency: 'USD' as const,
  setupFee: 500,
  recurringAmount: 100.1,
  clientRequestId: '22222222-2222-4222-8222-222222222222',
};
const PAYMENT = {
  amount: 300.2,
  currency: 'USD' as const,
  receivedOn: '2026-02-01',
  method: 'CASH' as const,
  clientRequestId: '33333333-3333-4333-8333-333333333333',
};

describe('PlatformSubscriptionsService', () => {
  it('writes a plan version with its amounts as decimal text, and answers the same request again from it', async () => {
    const { tenant, subscriptions, service } = setup();
    const first = await service.createPlan(tenant.id, PLAN, ACTOR);

    expect(first).toMatchObject({ setupFee: 500, recurringAmount: 100.1, cycle: 'MONTHLY', createdBy: OPERATOR });
    expect(subscriptions.plans[0]).toMatchObject({ setupFee: '500.00', recurringAmount: '100.10' });
    expect(subscriptions.audits[0]).toMatchObject({ action: 'subscription.plan_create', after: { clientRequestId: PLAN.clientRequestId } });

    await expect(service.createPlan(tenant.id, PLAN, ACTOR)).resolves.toEqual(first);
    await expect(service.createPlan(tenant.id, { ...PLAN, recurringAmount: 120 }, ACTOR)).rejects.toMatchObject({
      code: 'PLATFORM_REQUEST_KEY_REUSED',
      params: { entity: 'plan' },
    });
    expect(subscriptions.plans).toHaveLength(1);
  });

  it('refuses a payment from the future, before any plan, or in another currency than the plan in force', async () => {
    const { tenant, service } = setup();
    await service.createPlan(tenant.id, PLAN, ACTOR);

    await expect(service.recordPayment(tenant.id, { ...PAYMENT, receivedOn: '2026-06-16' }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_RECEIVED_IN_FUTURE',
      kind: 'VALIDATION_FAILED',
    });
    await expect(service.recordPayment(tenant.id, { ...PAYMENT, receivedOn: '2025-12-31' }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_NO_PLAN_ON_DATE',
      kind: 'CONFLICT',
      params: { date: '2025-12-31' },
    });
    await expect(service.recordPayment(tenant.id, { ...PAYMENT, currency: 'LBP' }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_PAYMENT_CURRENCY_MISMATCH',
      params: { expected: 'USD', sent: 'LBP' },
    });
  });

  it('answers a retried payment from its row before asking the rules again, and refuses its key on another payment', async () => {
    const { tenant, subscriptions, service } = setup();
    await service.createPlan(tenant.id, PLAN, ACTOR);
    const first = await service.recordPayment(tenant.id, PAYMENT, ACTOR, TODAY);

    // A plan entered since in another currency would refuse it now: the retry is still answered.
    await service.createPlan(tenant.id, { ...PLAN, effectiveFrom: '2026-02-01', currency: 'LBP', clientRequestId: randomUUID() }, ACTOR);
    await expect(service.recordPayment(tenant.id, PAYMENT, ACTOR, TODAY)).resolves.toEqual(first);
    await expect(service.recordPayment(tenant.id, { ...PAYMENT, amount: 1 }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'PLATFORM_REQUEST_KEY_REUSED',
      params: { entity: 'payment' },
    });
    expect(subscriptions.entries).toHaveLength(1);
  });

  it('reverses a payment once, dated today, and replays the same reversal', async () => {
    const { tenant, service } = setup();
    await service.createPlan(tenant.id, PLAN, ACTOR);
    const payment = await service.recordPayment(tenant.id, PAYMENT, ACTOR, TODAY);
    const reversal = { reason: 'Recorded twice', clientRequestId: '44444444-4444-4444-8444-444444444444' };

    const reversed = await service.reversePayment(tenant.id, payment.id, reversal, ACTOR, TODAY);
    expect(reversed).toMatchObject({ kind: 'REVERSAL', amount: 300.2, receivedOn: TODAY, reversesId: payment.id, note: 'Recorded twice' });
    await expect(service.reversePayment(tenant.id, payment.id, reversal, ACTOR, TODAY)).resolves.toEqual(reversed);
    await expect(service.reversePayment(tenant.id, payment.id, { ...reversal, reason: 'Other' }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'PLATFORM_REQUEST_KEY_REUSED',
    });
    await expect(service.reversePayment(tenant.id, payment.id, { ...reversal, clientRequestId: randomUUID() }, ACTOR, TODAY)).rejects.toMatchObject({
      code: 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED',
    });
  });

  it('derives the statement on every read, in amounts, with nothing stored', async () => {
    const { tenant, service } = setup();
    await service.createPlan(tenant.id, PLAN, ACTOR);
    await service.recordPayment(tenant.id, PAYMENT, ACTOR, TODAY);

    const statement = await service.statement(tenant.id, { asOf: '2026-03-10' });
    // Setup 500 + January, February, March at 100.10 = 800.30; paid 300.20.
    expect(statement.balances).toEqual([{ currency: 'USD', due: 800.3, paid: 300.2, balance: 500.1 }]);
    expect(statement).toMatchObject({ asOf: '2026-03-10', paidThrough: null, overdueDays: 68 });
    expect(statement.plans).toHaveLength(1);
    expect(statement.entries).toHaveLength(1);
  });

  it('answers an unknown municipality as not found, before anything is read or written', async () => {
    const { subscriptions, service } = setup();
    const unknown = '55555555-5555-4555-8555-555555555555';
    await expect(service.statement(unknown, {})).rejects.toMatchObject({ code: 'PLATFORM_TENANT_NOT_FOUND' });
    await expect(service.createPlan(unknown, PLAN, ACTOR)).rejects.toMatchObject({ code: 'PLATFORM_TENANT_NOT_FOUND' });
    expect(subscriptions.plans).toHaveLength(0);
  });
});
