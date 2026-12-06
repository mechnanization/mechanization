import { Inject, Injectable } from '@nestjs/common';
import {
  municipalToday,
  type CreateSubscriptionPlanInput,
  type RecordSubscriptionPaymentInput,
  type ReverseSubscriptionPaymentInput,
  type SubscriptionCurrency,
  type SubscriptionLedgerEntryView,
  type SubscriptionPaymentMethod,
  type SubscriptionPlanVersionView,
  type SubscriptionStatementQuery,
  type SubscriptionStatementView,
} from '@mechanization/shared-schemas';
import { PLATFORM_SUBSCRIPTION_REPOSITORY, PLATFORM_TENANT_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import {
  SUBSCRIPTION_PLAN_CREATED_ACTION,
  type PlatformSubscriptionRepository,
  type SubscriptionEntryRow,
  type SubscriptionPlanRow,
} from '../../../domain/interfaces/platform-subscription.interface';
import type { PlatformTenantRepository } from '../../../domain/interfaces/platform-tenant.interface';
import { ConflictError, NotFoundError, ValidationError } from '../../common/exceptions';
import type { PlatformActor } from './platform-tenant.plan';
import { amountOf, centsOf, paymentRefusal, statementOf, type PlanVersion } from './subscription-statement.plan';

/** An amount the schema held to two decimals, as the decimal text `NUMERIC(14,2)` stores. */
const decimal = (amount: number) => amount.toFixed(2);

function toVersion(row: SubscriptionPlanRow): PlanVersion {
  return {
    id: row.id,
    effectiveFrom: row.effectiveFrom,
    createdAt: row.createdAt,
    paymentModel: row.paymentModel,
    cycle: row.cycle,
    currency: row.currency,
    setupFeeCents: centsOf(row.setupFee),
    recurringCents: row.recurringAmount === null ? null : centsOf(row.recurringAmount),
  };
}

function planView(row: SubscriptionPlanRow): SubscriptionPlanVersionView {
  return {
    id: row.id,
    effectiveFrom: row.effectiveFrom,
    paymentModel: row.paymentModel,
    cycle: row.cycle,
    currency: row.currency as SubscriptionCurrency,
    setupFee: amountOf(centsOf(row.setupFee)),
    recurringAmount: row.recurringAmount === null ? null : amountOf(centsOf(row.recurringAmount)),
    note: row.note,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function entryView(row: SubscriptionEntryRow): SubscriptionLedgerEntryView {
  return {
    id: row.id,
    kind: row.kind,
    amount: amountOf(centsOf(row.amount)),
    currency: row.currency as SubscriptionCurrency,
    receivedOn: row.receivedOn,
    method: row.method as SubscriptionPaymentMethod | null,
    reference: row.reference,
    note: row.note,
    reversesId: row.reversesId,
    reversedById: row.reversedById,
    createdAt: row.createdAt.toISOString(),
    createdBy: row.createdBy,
  };
}

function keyReused(entity: 'plan' | 'payment' | 'reversal'): ConflictError {
  return new ConflictError({
    code: 'PLATFORM_REQUEST_KEY_REUSED',
    message: 'This retry key was sent with another request',
    params: { entity },
  });
}

/**
 * A municipality's subscription (docs/platform-admin-plan.md §8.5, Story 8): plan
 * versions written once, a ledger of payments corrected only by reversal, and the
 * statement derived from both on every read (`subscription-statement.plan.ts`), never
 * stored and never acted on (P12: no job, no automatic suspension). Each write commits
 * with its audit row. Every write carries a retry key: the same request again answers
 * the row it made; the same key with anything else is `PLATFORM_REQUEST_KEY_REUSED`.
 */
@Injectable()
export class PlatformSubscriptionsService {
  constructor(
    @Inject(PLATFORM_SUBSCRIPTION_REPOSITORY) private readonly subscriptions: PlatformSubscriptionRepository,
    @Inject(PLATFORM_TENANT_REPOSITORY) private readonly tenants: PlatformTenantRepository,
  ) {}

  async statement(tenantId: string, query: SubscriptionStatementQuery, today: string = municipalToday()): Promise<SubscriptionStatementView> {
    await this.requireTenant(tenantId);
    const asOf = query.asOf ?? today;
    const { plans, entries } = await this.subscriptions.read(tenantId);
    const statement = statementOf(
      plans.map(toVersion),
      entries.map((entry) => ({ kind: entry.kind, amountCents: centsOf(entry.amount), currency: entry.currency, receivedOn: entry.receivedOn })),
      asOf,
    );
    return {
      asOf,
      plans: plans.map(planView),
      entries: entries.map(entryView),
      balances: statement.balances.map((balance) => ({
        currency: balance.currency as SubscriptionCurrency,
        due: amountOf(balance.dueCents),
        paid: amountOf(balance.paidCents),
        balance: amountOf(balance.balanceCents),
      })),
      paidThrough: statement.paidThrough,
      overdueDays: statement.overdueDays,
    };
  }

  /** A new version of the plan, in force from `effectiveFrom`. History is never changed: a correction is another version. */
  async createPlan(tenantId: string, input: CreateSubscriptionPlanInput, actor: PlatformActor): Promise<SubscriptionPlanVersionView> {
    await this.requireTenant(tenantId);
    const wanted = {
      effectiveFrom: input.effectiveFrom,
      paymentModel: input.paymentModel,
      cycle: input.cycle ?? null,
      currency: input.currency,
      setupFee: decimal(input.setupFee),
      recurringAmount: input.recurringAmount === undefined ? null : decimal(input.recurringAmount),
      note: input.note ?? null,
    };
    const { row, replayed } = await this.subscriptions.createPlan(
      { tenantId, ...wanted, operatorId: this.operator(actor), clientRequestId: input.clientRequestId },
      {
        operatorId: actor.operatorId,
        action: SUBSCRIPTION_PLAN_CREATED_ACTION,
        before: null,
        after: { clientRequestId: input.clientRequestId, ...wanted, note: undefined },
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
      },
    );
    if (
      replayed &&
      (row.effectiveFrom !== wanted.effectiveFrom ||
        row.paymentModel !== wanted.paymentModel ||
        row.cycle !== wanted.cycle ||
        row.currency !== wanted.currency ||
        row.setupFee !== wanted.setupFee ||
        row.recurringAmount !== wanted.recurringAmount ||
        row.note !== wanted.note)
    ) {
      throw keyReused('plan');
    }
    return planView(row);
  }

  /** A payment received, in the currency of the plan in force on the day it arrived. */
  async recordPayment(
    tenantId: string,
    input: RecordSubscriptionPaymentInput,
    actor: PlatformActor,
    today: string = municipalToday(),
  ): Promise<SubscriptionLedgerEntryView> {
    await this.requireTenant(tenantId);
    const wanted = {
      amount: decimal(input.amount),
      currency: input.currency,
      receivedOn: input.receivedOn,
      method: input.method,
      reference: input.reference ?? null,
      note: input.note ?? null,
    };
    const same = (row: SubscriptionEntryRow) =>
      row.kind === 'PAYMENT' &&
      row.amount === wanted.amount &&
      row.currency === wanted.currency &&
      row.receivedOn === wanted.receivedOn &&
      row.method === wanted.method &&
      row.reference === wanted.reference &&
      row.note === wanted.note;

    // A retry is answered from the row it made before any rule is asked again: a plan entered since must not refuse it.
    const earlier = await this.subscriptions.entryByRequestKey(tenantId, input.clientRequestId);
    if (earlier) {
      if (!same(earlier)) throw keyReused('payment');
      return entryView(earlier);
    }

    const { plans } = await this.subscriptions.read(tenantId);
    const refusal = paymentRefusal(plans.map(toVersion), wanted, today);
    if (refusal?.code === 'SUBSCRIPTION_NO_PLAN_ON_DATE') {
      throw new ConflictError({ code: refusal.code, message: 'No plan is in force on that day', params: refusal.params });
    }
    if (refusal) {
      throw new ValidationError({ code: refusal.code, message: 'The payment does not fit the plan in force', params: refusal.params });
    }

    const { row, replayed } = await this.subscriptions.recordPayment(
      { tenantId, ...wanted, operatorId: this.operator(actor), clientRequestId: input.clientRequestId },
      {
        operatorId: actor.operatorId,
        action: 'subscription.payment_record',
        before: null,
        after: { amount: wanted.amount, currency: wanted.currency, receivedOn: wanted.receivedOn, method: wanted.method },
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
      },
    );
    if (replayed && !same(row)) throw keyReused('payment');
    return entryView(row);
  }

  /** A reversal of one payment, of its amount and currency, with the reason. A payment is reversed once. */
  async reversePayment(
    tenantId: string,
    paymentId: string,
    input: ReverseSubscriptionPaymentInput,
    actor: PlatformActor,
    today: string = municipalToday(),
  ): Promise<SubscriptionLedgerEntryView> {
    await this.requireTenant(tenantId);
    const same = (row: SubscriptionEntryRow) => row.kind === 'REVERSAL' && row.reversesId === paymentId && row.note === input.reason;

    const earlier = await this.subscriptions.entryByRequestKey(tenantId, input.clientRequestId);
    if (earlier) {
      if (!same(earlier)) throw keyReused('reversal');
      return entryView(earlier);
    }

    const { row, replayed } = await this.subscriptions.reversePayment(
      { tenantId, paymentId, note: input.reason, receivedOn: today, operatorId: this.operator(actor), clientRequestId: input.clientRequestId },
      {
        operatorId: actor.operatorId,
        action: 'subscription.payment_reverse',
        before: null,
        after: { reverses: paymentId },
        ipAddress: actor.ipAddress ?? null,
        userAgent: actor.userAgent ?? null,
      },
    );
    if (replayed && !same(row)) throw keyReused('reversal');
    return entryView(row);
  }

  private async requireTenant(tenantId: string): Promise<void> {
    if (!(await this.tenants.findById(tenantId))) {
      throw new NotFoundError({ code: 'PLATFORM_TENANT_NOT_FOUND', message: 'No such municipality' });
    }
  }

  /** Every subscription row names who wrote it (`createdById` is NOT NULL): only an operator writes here. */
  private operator(actor: PlatformActor): string {
    if (!actor.operatorId) throw new Error('A subscription write needs an operator');
    return actor.operatorId;
  }
}
