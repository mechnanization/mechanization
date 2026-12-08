import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  VIOLATION_TYPE_ADMIN_ROLES,
  VIOLATION_TYPE_READ_ROLES,
  createViolationTypeSchema,
  listViolationTypesQuerySchema,
  updateViolationTypeSchema,
  type CreateViolationTypeInput,
  type ListViolationTypesQuery,
  type UpdateViolationTypeInput,
} from '@mechanization/shared-schemas';
import { ViolationTypesService } from '../../application/features/fees/violation-types.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import { Feature } from '../decorators/feature.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * «أنواع المخالفات» — what a fine may be for (migration 0130; BF-41).
 *
 * Read by every staff role (`VIOLATION_TYPE_READ_ROLES`): the form that records a fine offers the active types, and the
 * list names no person. Added and edited by the manager (`VIOLATION_TYPE_ADMIN_ROLES`), Tier 1. No delete: a type is
 * switched off.
 */
// «غرامة مخالفة» is billing: the console's `fees` switch hides it with the fee pages (BF-41).
@Feature('fees')
@Controller('t/:tenantSlug/violation-types')
export class ViolationTypesController {
  constructor(private readonly types: ViolationTypesService) {}

  @Roles(...VIOLATION_TYPE_READ_ROLES)
  @Get()
  list(@Query(new ZodValidationPipe(listViolationTypesQuerySchema)) query: ListViolationTypesQuery) {
    return this.types.list({ includeInactive: query.includeInactive });
  }

  @Roles(...VIOLATION_TYPE_ADMIN_ROLES)
  @Post()
  create(
    @Body(new ZodValidationPipe(createViolationTypeSchema)) body: CreateViolationTypeInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.types.create(body, actor);
  }

  @Roles(...VIOLATION_TYPE_ADMIN_ROLES)
  @Patch(':id')
  update(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateViolationTypeSchema)) body: UpdateViolationTypeInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.types.update(id, body, actor);
  }
}
