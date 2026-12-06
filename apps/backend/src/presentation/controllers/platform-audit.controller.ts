import { Controller, Get, Query } from '@nestjs/common';
import { platformAuditQuerySchema, type PlatformAuditEntryView, type PlatformAuditQuery } from '@mechanization/shared-schemas';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { PlatformAuditService } from '../../application/features/platform/platform-audit.service';
import { PlatformRoute } from '../decorators/platform-route.decorator';

/** The console's audit log, newest first (docs/platform-admin-plan.md §8.6). Operator token only. */
@PlatformRoute()
@Controller('platform/audit')
export class PlatformAuditController {
  constructor(private readonly audit: PlatformAuditService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(platformAuditQuerySchema)) query: PlatformAuditQuery,
  ): Promise<{ items: PlatformAuditEntryView[]; total: number }> {
    return this.audit.page(query);
  }
}
