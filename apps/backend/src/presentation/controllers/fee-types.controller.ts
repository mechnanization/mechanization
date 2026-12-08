import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  FEE_READ_ROLES,
  FEE_TYPE_ADMIN_ROLES,
  FEE_TYPE_READ_ROLES,
  createFeeTypeSchema,
  listFeeTypesQuerySchema,
  updateFeeTypeSchema,
  type CreateFeeTypeInput,
  type ListFeeTypesQuery,
  type UpdateFeeTypeInput,
} from '@mechanization/shared-schemas';
import { FeeTypesService } from '../../application/features/fees/fee-types.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Feature } from '../decorators/feature.decorator';
import { Roles } from '../decorators/roles.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * «أنواع الرسوم» — the fees the municipality bills (migration 0127; BF-28).
 *
 * Read by every staff role (`FEE_TYPE_READ_ROLES`): the notice wizard offers the
 * active types, the lists and reports name them. Added and edited by the manager
 * (`FEE_TYPE_ADMIN_ROLES`), Tier 1. There is no delete: a type is switched off,
 * and one a notice was issued for keeps its frequency.
 */
@Feature('fees')
@Controller('t/:tenantSlug/fee-types')
export class FeeTypesController {
  constructor(private readonly types: FeeTypesService) {}

  @Roles(...FEE_TYPE_READ_ROLES)
  @Get()
  list(@Query(new ZodValidationPipe(listFeeTypesQuerySchema)) query: ListFeeTypesQuery) {
    return this.types.list({ includeInactive: query.includeInactive });
  }

  /** The fees by type, money figures (BF-78): read by those who read the fee screen's headline (`FEE_READ_ROLES`). */
  @Roles(...FEE_READ_ROLES)
  @Get('revenue')
  revenue() {
    return this.types.revenue();
  }

  @Roles(...FEE_TYPE_ADMIN_ROLES)
  @Post()
  create(
    @Body(new ZodValidationPipe(createFeeTypeSchema)) body: CreateFeeTypeInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.types.create(body, actor);
  }

  @Roles(...FEE_TYPE_ADMIN_ROLES)
  @Patch(':id')
  update(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateFeeTypeSchema)) body: UpdateFeeTypeInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.types.update(id, body, actor);
  }
}
