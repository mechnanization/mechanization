import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post } from '@nestjs/common';
import {
  FEE_TYPE_ADMIN_ROLES,
  FEE_TYPE_READ_ROLES,
  createPublicHolidaySchema,
  updatePublicHolidaySchema,
  type CreatePublicHolidayInput,
  type UpdatePublicHolidayInput,
} from '@mechanization/shared-schemas';
import { PublicHolidaysService } from '../../application/features/fees/public-holidays.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Feature } from '../decorators/feature.decorator';
import { Roles } from '../decorators/roles.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * «العطل الرسمية» — the days the office is closed, which art. 107's deadline moves past (migration 0132; BF-80).
 *
 * Read by every staff role (`FEE_TYPE_READ_ROLES`): a date and a holiday's name, nobody's data. Kept by the
 * manager (`FEE_TYPE_ADMIN_ROLES`), as «أنواع الرسوم» is, Tier 1. The late-penalty job reads the list each night.
 */
@Feature('fees')
@Controller('t/:tenantSlug/public-holidays')
export class PublicHolidaysController {
  constructor(private readonly holidays: PublicHolidaysService) {}

  @Roles(...FEE_TYPE_READ_ROLES)
  @Get()
  list() {
    return this.holidays.list();
  }

  @Roles(...FEE_TYPE_ADMIN_ROLES)
  @Post()
  create(
    @Body(new ZodValidationPipe(createPublicHolidaySchema)) body: CreatePublicHolidayInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.holidays.create(body, actor);
  }

  @Roles(...FEE_TYPE_ADMIN_ROLES)
  @Patch(':id')
  update(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updatePublicHolidaySchema)) body: UpdatePublicHolidayInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.holidays.update(id, body, actor);
  }

  @Roles(...FEE_TYPE_ADMIN_ROLES)
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.holidays.remove(id, actor);
  }
}
