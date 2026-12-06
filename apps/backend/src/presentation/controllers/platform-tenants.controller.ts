import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import {
  createPlatformTenantSchema,
  deactivatePlatformTenantSchema,
  platformTenantListQuerySchema,
  reactivatePlatformTenantSchema,
  retryPlatformProvisioningSchema,
  updatePlatformTenantSchema,
  type CreatePlatformTenantInput,
  type DeactivatePlatformTenantInput,
  type PlatformTenantListItem,
  type PlatformTenantListQuery,
  type PlatformTenantView,
  type ReactivatePlatformTenantInput,
  type RetryPlatformProvisioningInput,
  type UpdatePlatformTenantInput,
} from '@mechanization/shared-schemas';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import type { PlatformActor } from '../../application/features/platform/platform-tenant.plan';
import { PlatformTenantsService } from '../../application/features/platform/platform-tenants.service';
import { CurrentPlatformActor } from '../decorators/current-platform-actor.decorator';
import { PlatformRoute } from '../decorators/platform-route.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * The console's municipalities (docs/platform-admin-plan.md §8.3). Every route needs
 * the operator's token (`PlatformAuthGuard`); a municipality is addressed by its
 * registry id, never by a slug in the path. Creating and retrying answer 202: the
 * schema is built by `ProvisioningJob`, never by the request.
 */
@PlatformRoute()
@Controller('platform/tenants')
export class PlatformTenantsController {
  constructor(private readonly tenants: PlatformTenantsService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(platformTenantListQuerySchema)) query: PlatformTenantListQuery,
  ): Promise<{ items: PlatformTenantListItem[]; total: number }> {
    return this.tenants.list(query);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  create(
    @Body(new ZodValidationPipe(createPlatformTenantSchema)) body: CreatePlatformTenantInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<PlatformTenantView> {
    return this.tenants.create(body, actor);
  }

  @Get(':tenantId')
  get(@Param('tenantId', new UuidPipe()) tenantId: string): Promise<PlatformTenantView> {
    return this.tenants.get(tenantId);
  }

  @Patch(':tenantId')
  update(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(updatePlatformTenantSchema)) body: UpdatePlatformTenantInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<PlatformTenantView> {
    return this.tenants.update(tenantId, body, actor);
  }

  @Post(':tenantId/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(deactivatePlatformTenantSchema)) body: DeactivatePlatformTenantInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<PlatformTenantView> {
    return this.tenants.deactivate(tenantId, body, actor);
  }

  @Post(':tenantId/reactivate')
  @HttpCode(HttpStatus.OK)
  reactivate(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(reactivatePlatformTenantSchema)) body: ReactivatePlatformTenantInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<PlatformTenantView> {
    return this.tenants.reactivate(tenantId, body, actor);
  }

  @Post(':tenantId/provisioning/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  retryProvisioning(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(retryPlatformProvisioningSchema)) body: RetryPlatformProvisioningInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<PlatformTenantView> {
    return this.tenants.retryProvisioning(tenantId, body, actor);
  }
}
