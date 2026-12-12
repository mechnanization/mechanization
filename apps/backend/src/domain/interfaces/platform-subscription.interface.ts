import type { PlatformTenantAudit } from './platform-tenant.interface';

/**
 * A municipality's subscription in the registry (docs/platform-admin-plan.md §3.8, §3.9,
 * §8.5): plan versions written once, and a ledger corrected only by reversal. Amounts
 * cross this port as decimal strings (`NUMERIC(14,2)`'s own text), never as floats.
 */

/**
 * The audit action of a new plan version. Its `after` carries the retry key, which no
 * plan column holds, and is where a retried request finds the version it made.
 */
export const SUBSCRIPTION_PLAN_CREATED_ACTION = 'subscription.plan_create';

interface OperatorRef {
  id: string;
  displayName: string;
}

export interface SubscriptionPlanRow {
  id: string;
  /** `YYYY-MM-DD`. */
  effectiveFrom: string;
  paymentModel: 'SETUP_AND_RECURRING' | 'RECURRING_ONLY' | 'SETUP_ONLY';
  cycle: 'MONTHLY' | 'QUARTERLY' | 'ANNUAL' | null;
  currency: string;
  setupFee: string;
  recurringAmount: string | null;
  note: string | null;
  createdAt: Date;
  createdBy: OperatorRef;
}

export interface SubscriptionEntryRow {
  id: string;
  kind: 'PAYMENT' | 'REVERSAL';
  amount: string;
  currency: string;
  /** `YYYY-MM-DD`. */
  receivedOn: string;
  method: string | null;
  reference: string | null;
  note: string | null;
  reversesId: string | null;
  reversedById: string | null;
  clientRequestId: string | null;
  createdAt: Date;
  createdBy: OperatorRef;
}

export interface NewSubscriptionPlan {
  tenantId: string;
  effectiveFrom: string;
  paymentModel: SubscriptionPlanRow['paymentModel'];
  cycle: SubscriptionPlanRow['cycle'];
  currency: string;
  setupFee: string;
  recurringAmount: string | null;
  note: string | null;
  operatorId: string;
  /** The retry key: no column holds it, so its audit row does (plan §8.1). */
  clientRequestId: string;
}

export interface NewSubscriptionPayment {
  tenantId: string;
  amount: string;
  currency: string;
  receivedOn: string;
  method: string;
  reference: string | null;
  note: string | null;
  operatorId: string;
  clientRequestId: string;
}

export interface NewSubscriptionReversal {
  tenantId: string;
  paymentId: string;
  /** Required: the reason (CHECK `tenant_subscription_payments_reversal_has_reason`). */
  note: string;
  receivedOn: string;
  operatorId: string;
  clientRequestId: string;
}

/** A write answered from the first row its retry key made, or made now. */
export type Written<T> = { row: T; replayed: boolean };

export interface PlatformSubscriptionRepository {
  /** Every plan version and ledger entry of a municipality, the statement's inputs. */
  read(tenantId: string): Promise<{ plans: SubscriptionPlanRow[]; entries: SubscriptionEntryRow[] }>;

  /**
   * A plan version and its audit row, in one transaction under the retry key's
   * advisory lock. A key already used for this municipality answers that version,
   * `replayed`, whatever the body (the caller compares).
   */
  createPlan(input: NewSubscriptionPlan, audit: PlatformTenantAudit): Promise<Written<SubscriptionPlanRow>>;

  /** The ledger entry a retry key made in this municipality, if any. */
  entryByRequestKey(tenantId: string, clientRequestId: string): Promise<SubscriptionEntryRow | null>;

  /** A payment and its audit row. A key already used answers that entry, `replayed`. */
  recordPayment(input: NewSubscriptionPayment, audit: PlatformTenantAudit): Promise<Written<SubscriptionEntryRow>>;

  /**
   * A reversal of one payment, of its amount and currency, and its audit row. A
   * payment is reversed once by the database (UNIQUE `reversesId`), so of two pressed
   * at once the second is refused as already reversed. Refused: no such entry in this
   * municipality (`SUBSCRIPTION_ENTRY_NOT_FOUND`), a reversal (`SUBSCRIPTION_ENTRY_NOT_A_PAYMENT`),
   * one already reversed (`SUBSCRIPTION_PAYMENT_ALREADY_REVERSED`). A key already used
   * answers that entry, `replayed`.
   */
  reversePayment(input: NewSubscriptionReversal, audit: PlatformTenantAudit): Promise<Written<SubscriptionEntryRow>>;
}
