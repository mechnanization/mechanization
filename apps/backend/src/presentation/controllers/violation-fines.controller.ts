import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  FEE_ISSUE_ROLES,
  VIOLATION_FINE_MANAGE_ROLES,
  VIOLATION_FINE_READ_ROLES,
  cancelViolationFineSchema,
  listViolationFinesQuerySchema,
  recordViolationFineSchema,
  type CancelViolationFineInput,
  type ListViolationFinesQuery,
  type RecordViolationFineInput,
} from '@mechanization/shared-schemas';
import { ViolationFinesService } from '../../application/features/fees/violation-fines.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import { Feature } from '../decorators/feature.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';

/**
 * «غرامات المخالفات» (migration 0130; BF-41; docs/billing-charges-plan.md §7).
 *
 * A clerk records a fine (`FEE_ISSUE_ROLES`: those who raise a bill) and it owes nothing; the manager approves it, which raises its bill
 * and charge, or cancels it with a reason (`VIOLATION_FINE_MANAGE_ROLES`). The register and the queue name people, so they
 * are read by `VIOLATION_FINE_READ_ROLES` alone. Every act is Tier 1.
 */
// «غرامة مخالفة» is billing: the console's `fees` switch hides it with the fee pages (BF-41).
@Feature('fees')
@Controller('t/:tenantSlug/violation-fines')
export class ViolationFinesController {
  constructor(private readonly fines: ViolationFinesService) {}

  @Roles(...VIOLATION_FINE_READ_ROLES)
  @Get()
  list(@Query(new ZodValidationPipe(listViolationFinesQuerySchema)) query: ListViolationFinesQuery) {
    return this.fines.list(query);
  }

  /** Fines apart from fees: what is waiting, approved and cancelled, and what the approved ones have brought in. */
  @Roles(...VIOLATION_FINE_READ_ROLES)
  @Get('summary')
  summary() {
    return this.fines.summary();
  }

  @Roles(...VIOLATION_FINE_READ_ROLES)
  @Get(':id')
  get(@Param('id', new UuidPipe()) id: string) {
    return this.fines.get(id);
  }

  @Roles(...FEE_ISSUE_ROLES)
  @Post()
  record(
    @Body(new ZodValidationPipe(recordViolationFineSchema)) body: RecordViolationFineInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.fines.record(body, actor);
  }

  @Roles(...VIOLATION_FINE_MANAGE_ROLES)
  @Post(':id/approve')
  @HttpCode(200)
  approve(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.fines.approve(id, actor);
  }

  @Roles(...VIOLATION_FINE_MANAGE_ROLES)
  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(cancelViolationFineSchema)) body: CancelViolationFineInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.fines.cancel(id, body, actor);
  }
}
