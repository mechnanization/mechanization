import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/registry-client';
import { ConflictError, NotFoundError } from '../../domain/errors/domain-error';
import {
  type NewSubscriptionPayment,
  type NewSubscriptionPlan,
  type NewSubscriptionReversal,
  SUBSCRIPTION_PLAN_CREATED_ACTION,
  type PlatformSubscriptionRepository,
  type SubscriptionEntryRow,
  type SubscriptionPlanRow,
  type Written,
} from '../../domain/interfaces/platform-subscription.interface';
import type { PlatformTenantAudit } from '../../domain/interfaces/platform-tenant.interface';
import { isUniqueViolationOn } from '../prisma/prisma-errors';
import { RegistryPrismaService } from '../prisma/registry-prisma.service';
import { platformAuditData } from './platform-audit.repository';

/**
 * A municipality's subscription in the registry (docs/platform-admin-plan.md §3.8,
 * §3.9). Both tables are written once (their triggers refuse UPDATE, DELETE and
 * TRUNCATE), so every write here is an insert, and each one commits with its
 * `platform_audit_log` row in one `$transaction`.
 */

const ACTOR = { select: { id: true, displayName: true } } as const;
const PLAN_SELECT = {
  id: true,
  effectiveFrom: true,
  paymentModel: true,
  cycle: true,
  currency: true,
  setupFee: true,
  recurringAmount: true,
  note: true,
  createdAt: true,
  createdBy: ACTOR,
} satisfies Prisma.TenantSubscriptionPlanSelect;
const ENTRY_SELECT = {
  id: true,
  kind: true,
  amount: true,
  currency: true,
  receivedOn: true,
  method: true,
  reference: true,
  note: true,
  reversesId: true,
  reversedBy: { select: { id: true } },
  clientRequestId: true,
  createdAt: true,
  createdBy: ACTOR,
} satisfies Prisma.TenantSubscriptionPaymentSelect;

type PlanRecord = Prisma.TenantSubscriptionPlanGetPayload<{ select: typeof PLAN_SELECT }>;
type EntryRecord = Prisma.TenantSubscriptionPaymentGetPayload<{ select: typeof ENTRY_SELECT }>;

const WRITE_TRANSACTION = { maxWait: 5_000, timeout: 10_000 } as const;

/** A `DATE` column as Prisma returns it (UTC midnight), back to its calendar day. */
const dayOf = (date: Date) => date.toISOString().slice(0, 10);
/** A calendar day as a `DATE` value. */
const dateOf = (day: string) => new Date(`${day}T00:00:00.000Z`);

function toPlan(record: PlanRecord): SubscriptionPlanRow {
  return {
    id: record.id,
    effectiveFrom: dayOf(record.effectiveFrom),
    paymentModel: record.paymentModel,
    cycle: record.cycle,
    currency: record.currency,
    setupFee: record.setupFee.toFixed(2),
    recurringAmount: record.recurringAmount?.toFixed(2) ?? null,
    note: record.note,
    createdAt: record.createdAt,
    createdBy: record.createdBy,
  };
}

function toEntry(record: EntryRecord): SubscriptionEntryRow {
  return {
    id: record.id,
    kind: record.kind,
    amount: record.amount.toFixed(2),
    currency: record.currency,
    receivedOn: dayOf(record.receivedOn),
    method: record.method,
    reference: record.reference,
    note: record.note,
    reversesId: record.reversesId,
    reversedById: record.reversedBy?.id ?? null,
    clientRequestId: record.clientRequestId,
    createdAt: record.createdAt,
    createdBy: record.createdBy,
  };
}

@Injectable()
export class PrismaPlatformSubscriptionRepository implements PlatformSubscriptionRepository {
  constructor(private readonly registry: RegistryPrismaService) {}

  async read(tenantId: string): Promise<{ plans: SubscriptionPlanRow[]; entries: SubscriptionEntryRow[] }> {
    // One transaction, so the plans and the ledger are read from the same moment.
    const [plans, entries] = await this.registry.$transaction([
      this.registry.tenantSubscriptionPlan.findMany({
        where: { tenantId },
        orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
        select: PLAN_SELECT,
      }),
      this.registry.tenantSubscriptionPayment.findMany({
        where: { tenantId },
        orderBy: [{ receivedOn: 'desc' }, { createdAt: 'desc' }],
        select: ENTRY_SELECT,
      }),
    ]);
    return { plans: plans.map(toPlan), entries: entries.map(toEntry) };
  }

  async createPlan(input: NewSubscriptionPlan, audit: PlatformTenantAudit): Promise<Written<SubscriptionPlanRow>> {
    return this.registry.$transaction(async (tx) => {
      // The key's lock first: two presses of one request meet here, and the second finds the first's version.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`platform:subscription-plan:${input.tenantId}:${input.clientRequestId}`}))`;
      const earlier = await tx.platformAuditEntry.findFirst({
        where: { tenantId: input.tenantId, action: SUBSCRIPTION_PLAN_CREATED_ACTION, after: { path: ['clientRequestId'], equals: input.clientRequestId } },
        select: { entityId: true },
      });
      if (earlier?.entityId) {
        const row = await tx.tenantSubscriptionPlan.findUniqueOrThrow({ where: { id: earlier.entityId }, select: PLAN_SELECT });
        return { row: toPlan(row), replayed: true };
      }

      const created = await tx.tenantSubscriptionPlan.create({
        data: {
          tenantId: input.tenantId,
          effectiveFrom: dateOf(input.effectiveFrom),
          paymentModel: input.paymentModel,
          cycle: input.cycle,
          currency: input.currency,
          setupFee: new Prisma.Decimal(input.setupFee),
          recurringAmount: input.recurringAmount === null ? null : new Prisma.Decimal(input.recurringAmount),
          note: input.note,
          createdById: input.operatorId,
        },
        select: PLAN_SELECT,
      });
      await tx.platformAuditEntry.create({
        data: platformAuditData({ ...audit, tenantId: input.tenantId, entityType: 'TenantSubscriptionPlan', entityId: created.id }),
      });
      return { row: toPlan(created), replayed: false };
    }, WRITE_TRANSACTION);
  }

  entryByRequestKey(tenantId: string, clientRequestId: string): Promise<SubscriptionEntryRow | null> {
    return this.byRequestKey(this.registry, tenantId, clientRequestId);
  }

  async recordPayment(input: NewSubscriptionPayment, audit: PlatformTenantAudit): Promise<Written<SubscriptionEntryRow>> {
    try {
      return await this.registry.$transaction(async (tx) => {
        const earlier = await this.byRequestKey(tx, input.tenantId, input.clientRequestId);
        if (earlier) return { row: earlier, replayed: true };

        const created = await tx.tenantSubscriptionPayment.create({
          data: {
            tenantId: input.tenantId,
            kind: 'PAYMENT',
            amount: new Prisma.Decimal(input.amount),
            currency: input.currency,
            receivedOn: dateOf(input.receivedOn),
            method: input.method,
            reference: input.reference,
            note: input.note,
            clientRequestId: input.clientRequestId,
            createdById: input.operatorId,
          },
          select: ENTRY_SELECT,
        });
        await tx.platformAuditEntry.create({
          data: platformAuditData({ ...audit, tenantId: input.tenantId, entityType: 'TenantSubscriptionPayment', entityId: created.id }),
        });
        return { row: toEntry(created), replayed: false };
      }, WRITE_TRANSACTION);
    } catch (error) {
      // Two presses raced past the lookup: the loser is answered from the winner's row.
      if (!isUniqueViolationOn(error, 'clientRequestId')) throw error;
      const winner = await this.byRequestKey(this.registry, input.tenantId, input.clientRequestId);
      if (!winner) throw error;
      return { row: winner, replayed: true };
    }
  }

  async reversePayment(input: NewSubscriptionReversal, audit: PlatformTenantAudit): Promise<Written<SubscriptionEntryRow>> {
    try {
      return await this.registry.$transaction(async (tx) => {
        const earlier = await this.byRequestKey(tx, input.tenantId, input.clientRequestId);
        if (earlier) return { row: earlier, replayed: true };

        /*
          No row lock: "reversed once" is the database's, the UNIQUE on `reversesId`. Two reversals pressed at
          once both pass the check below; the second insert waits on the index for the first to commit and is
          refused, and the catch answers it as already reversed.
        */
        const payment = await tx.tenantSubscriptionPayment.findFirst({
          where: { id: input.paymentId, tenantId: input.tenantId },
          select: ENTRY_SELECT,
        });
        if (!payment) {
          throw new NotFoundError({ code: 'SUBSCRIPTION_ENTRY_NOT_FOUND', message: 'No such entry in this municipality' });
        }
        if (payment.kind !== 'PAYMENT') {
          throw new ConflictError({ code: 'SUBSCRIPTION_ENTRY_NOT_A_PAYMENT', message: 'Only a payment is reversed' });
        }
        if (payment.reversedBy) {
          throw new ConflictError({
            code: 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED',
            message: 'The payment is already reversed',
            params: { reversalId: payment.reversedBy.id },
          });
        }

        const created = await tx.tenantSubscriptionPayment.create({
          data: {
            tenantId: input.tenantId,
            kind: 'REVERSAL',
            amount: payment.amount,
            currency: payment.currency,
            receivedOn: dateOf(input.receivedOn),
            note: input.note,
            reversesId: payment.id,
            clientRequestId: input.clientRequestId,
            createdById: input.operatorId,
          },
          select: ENTRY_SELECT,
        });
        await tx.platformAuditEntry.create({
          data: platformAuditData({ ...audit, tenantId: input.tenantId, entityType: 'TenantSubscriptionPayment', entityId: created.id }),
        });
        return { row: toEntry(created), replayed: false };
      }, WRITE_TRANSACTION);
    } catch (error) {
      if (isUniqueViolationOn(error, 'clientRequestId')) {
        const winner = await this.byRequestKey(this.registry, input.tenantId, input.clientRequestId);
        if (winner) return { row: winner, replayed: true };
      }
      if (isUniqueViolationOn(error, 'reversesId')) {
        const reversal = await this.registry.tenantSubscriptionPayment.findUnique({ where: { reversesId: input.paymentId }, select: { id: true } });
        throw new ConflictError({
          code: 'SUBSCRIPTION_PAYMENT_ALREADY_REVERSED',
          message: 'The payment is already reversed',
          ...(reversal ? { params: { reversalId: reversal.id } } : {}),
        });
      }
      throw error;
    }
  }

  private async byRequestKey(
    client: Pick<Prisma.TransactionClient, 'tenantSubscriptionPayment'>,
    tenantId: string,
    clientRequestId: string,
  ): Promise<SubscriptionEntryRow | null> {
    const row = await client.tenantSubscriptionPayment.findUnique({
      where: { tenantId_clientRequestId: { tenantId, clientRequestId } },
      select: ENTRY_SELECT,
    });
    return row ? toEntry(row) : null;
  }
}
