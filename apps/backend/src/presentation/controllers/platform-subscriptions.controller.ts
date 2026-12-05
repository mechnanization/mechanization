import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  createSubscriptionPlanSchema,
  recordSubscriptionPaymentSchema,
  reverseSubscriptionPaymentSchema,
  subscriptionStatementQuerySchema,
  type CreateSubscriptionPlanInput,
  type RecordSubscriptionPaymentInput,
  type ReverseSubscriptionPaymentInput,
  type SubscriptionLedgerEntryView,
  type SubscriptionPlanVersionView,
  type SubscriptionStatementQuery,
  type SubscriptionStatementView,
} from '@mechanization/shared-schemas';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import type { PlatformActor } from '../../application/features/platform/platform-tenant.plan';
import { PlatformSubscriptionsService } from '../../application/features/platform/platform-subscriptions.service';
import { CurrentPlatformActor } from '../decorators/current-platform-actor.decorator';
import { PlatformRoute } from '../decorators/platform-route.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * A municipality's subscription (docs/platform-admin-plan.md §8.5). Operator token only;
 * nothing here is shown to the municipality (P13). The statement is derived on every
 * read and never stored.
 */
@PlatformRoute()
@Controller('platform/tenants/:tenantId/subscription')
export class PlatformSubscriptionsController {
  constructor(private readonly subscriptions: PlatformSubscriptionsService) {}

  @Get()
  statement(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Query(new ZodValidationPipe(subscriptionStatementQuerySchema)) query: SubscriptionStatementQuery,
  ): Promise<SubscriptionStatementView> {
    return this.subscriptions.statement(tenantId, query);
  }

  @Post('plans')
  @HttpCode(HttpStatus.CREATED)
  createPlan(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(createSubscriptionPlanSchema)) body: CreateSubscriptionPlanInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<SubscriptionPlanVersionView> {
    return this.subscriptions.createPlan(tenantId, body, actor);
  }

  @Post('payments')
  @HttpCode(HttpStatus.CREATED)
  recordPayment(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(recordSubscriptionPaymentSchema)) body: RecordSubscriptionPaymentInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<SubscriptionLedgerEntryView> {
    return this.subscriptions.recordPayment(tenantId, body, actor);
  }

  @Post('payments/:entryId/reverse')
  @HttpCode(HttpStatus.CREATED)
  reversePayment(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Param('entryId', new UuidPipe()) entryId: string,
    @Body(new ZodValidationPipe(reverseSubscriptionPaymentSchema)) body: ReverseSubscriptionPaymentInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<SubscriptionLedgerEntryView> {
    return this.subscriptions.reversePayment(tenantId, entryId, body, actor);
  }
}
