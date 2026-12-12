import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import {
  applyFeatureChangeSchema,
  featureChangeSchema,
  type ApplyFeatureChangeInput,
  type FeatureChangeInput,
  type FeatureChangePreview,
  type PlatformFeaturesView,
} from '@mechanization/shared-schemas';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { PlatformFeaturesService } from '../../application/features/platform/platform-features.service';
import type { PlatformActor } from '../../application/features/platform/platform-tenant.plan';
import { CurrentPlatformActor } from '../decorators/current-platform-actor.decorator';
import { PlatformRoute } from '../decorators/platform-route.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * A municipality's feature switches (docs/platform-admin-plan.md §8.4). Operator token
 * only. A change is previewed with `POST preview` (nothing is written) and applied with
 * `PUT`, which carries the open work the operator was shown and the version it loaded.
 */
@PlatformRoute()
@Controller('platform/tenants/:tenantId/features')
export class PlatformFeaturesController {
  constructor(private readonly features: PlatformFeaturesService) {}

  @Get()
  get(@Param('tenantId', new UuidPipe()) tenantId: string): Promise<PlatformFeaturesView> {
    return this.features.get(tenantId);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(featureChangeSchema)) body: FeatureChangeInput,
  ): Promise<FeatureChangePreview> {
    return this.features.preview(tenantId, body);
  }

  @Put()
  apply(
    @Param('tenantId', new UuidPipe()) tenantId: string,
    @Body(new ZodValidationPipe(applyFeatureChangeSchema)) body: ApplyFeatureChangeInput,
    @CurrentPlatformActor() actor: PlatformActor,
  ): Promise<PlatformFeaturesView> {
    return this.features.apply(tenantId, body, actor);
  }
}
