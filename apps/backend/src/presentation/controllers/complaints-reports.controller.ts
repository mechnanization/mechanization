import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  COMPLAINTS_OFFICER_ROLES,
  COMPLAINT_CURSOR_MAX,
  COMPLAINT_PHOTO_MAX_BYTES,
  COMPLAINT_PRIORITY,
  COMPLAINT_REPORTS_PAGE_DEFAULT,
  COMPLAINT_REPORTS_PAGE_MAX,
  COMPLAINT_SEARCH_MAX,
  COMPLAINT_STAGE,
  assignComplaintSchema,
  changeComplaintStatusSchema,
  complaintReplySchema,
  editComplaintSchema,
  mergeComplaintSchema,
  type AssignComplaintInput,
  type ChangeComplaintStatusInput,
  type ComplaintReplyInput,
  type EditComplaintInput,
  type MergeComplaintInput,
} from '@mechanization/shared-schemas';
import { StaffActor } from '../../application/common/actor';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { ComplaintsReportsService } from '../../application/features/complaints/complaints-reports.service';
import { ValidationError } from '../../domain/errors/domain-error';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { CurrentTenant } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ComplaintsOfficerGuard } from '../guards/complaints-officer.guard';
import { UuidPipe } from '../pipes/uuid.pipe';
import { complaintsActor, day3atiLanguage } from './complaints-query';
import { optionalOneOf, queryLimit } from './query-params';
import { Feature } from '../decorators/feature.decorator';

/**
 * One photo per request, read into memory: capped here a little above the
 * photo's own limit, so a photo just over it is refused by the service with the
 * code the screen words, and anything far larger is cut before it is read whole.
 */
const PHOTO_UPLOAD = FileInterceptor('photo', {
  limits: { fileSize: COMPLAINT_PHOTO_MAX_BYTES + 1024 * 1024, files: 1, fields: 0, parts: 1 },
});

/**
 * «الشكاوى»: the residents' reports, on Day3ati (D3-404 to D3-407, and the
 * statistics of D3-408).
 *
 * Complaints officers only (`COMPLAINTS_OFFICER_ROLES` plus the account's own
 * switch), each call made on Day3ati as the person signed in. Nothing is stored
 * here: the report, its words and its photos stay on Day3ati. `?lang=` is the
 * language of Day3ati's messages.
 */
@Feature('news_complaints')
@Controller('t/:tenantSlug/complaints')
@Roles(...COMPLAINTS_OFFICER_ROLES)
@UseGuards(ComplaintsOfficerGuard)
export class ComplaintsReportsController {
  constructor(private readonly reports: ComplaintsReportsService) {}

  /** `from` and `to` are days (`YYYY-MM-DD`) on the municipality's calendar. */
  @Get('stats')
  stats(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('lang') lang?: string,
  ) {
    return this.reports.stats({ from, to }, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Get('reports')
  list(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Query('stage') stage?: string,
    @Query('statusId', new UuidPipe({ optional: true })) statusId?: string,
    @Query('categoryId', new UuidPipe({ optional: true })) categoryId?: string,
    @Query('teamId', new UuidPipe({ optional: true })) teamId?: string,
    @Query('assigneeId', new UuidPipe({ optional: true })) assigneeId?: string,
    @Query('priority') priority?: string,
    @Query('overdue') overdue?: string,
    @Query('q') q?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('lang') lang?: string,
  ) {
    const onlyOverdue = optionalOneOf(overdue, ['true', 'false']);
    return this.reports.list(
      {
        stage: optionalOneOf(stage, COMPLAINT_STAGE),
        statusId,
        categoryId,
        teamId,
        assigneeId,
        priority: optionalOneOf(priority, COMPLAINT_PRIORITY),
        overdue: onlyOverdue === undefined ? undefined : onlyOverdue === 'true',
        q: optionalSearch(q),
        cursor: optionalCursor(cursor),
        limit: queryLimit(limit, COMPLAINT_REPORTS_PAGE_DEFAULT, COMPLAINT_REPORTS_PAGE_MAX),
      },
      complaintsActor(tenantSlug, actor),
      day3atiLanguage(lang),
    );
  }

  /** Declared before `reports/:id`, which would otherwise read «counts» as an id. */
  @Get('reports/counts')
  counts(@CurrentTenant('slug') tenantSlug: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.reports.counts(complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Get('reports/:id')
  get(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('lang') lang?: string,
  ) {
    return this.reports.get(id, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Get('reports/:id/nearby')
  nearby(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('lang') lang?: string,
  ) {
    return this.reports.nearby(id, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('reports/:id')
  edit(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(editComplaintSchema)) body: EditComplaintInput,
    @Query('lang') lang?: string,
  ) {
    return this.reports.edit(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('reports/:id/status')
  changeStatus(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(changeComplaintStatusSchema)) body: ChangeComplaintStatusInput,
    @Query('lang') lang?: string,
  ) {
    return this.reports.changeStatus(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('reports/:id/assignment')
  assign(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(assignComplaintSchema)) body: AssignComplaintInput,
    @Query('lang') lang?: string,
  ) {
    return this.reports.assign(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Post('reports/:id/replies')
  @HttpCode(200)
  reply(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(complaintReplySchema)) body: ComplaintReplyInput,
    @Query('lang') lang?: string,
  ) {
    return this.reports.reply(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Post('reports/:id/merge')
  @HttpCode(200)
  merge(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(mergeComplaintSchema)) body: MergeComplaintInput,
    @Query('lang') lang?: string,
  ) {
    return this.reports.merge(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  /** Multipart, the file under `photo`. 202: Day3ati prepares it in the background. */
  @Post('reports/:id/photos')
  @HttpCode(202)
  @UseInterceptors(PHOTO_UPLOAD)
  addPhoto(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Query('lang') lang?: string,
  ) {
    return this.reports.addPhoto(id, file?.buffer, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }
}

/** A search, trimmed and bounded; empty is no search. */
function optionalSearch(value: string | undefined): string | undefined {
  const search = value?.trim();
  if (!search) return undefined;
  if (search.length > COMPLAINT_SEARCH_MAX) {
    throw new ValidationError({ code: 'INVALID_QUERY_VALUE', message: 'The search is longer than the queue takes' });
  }
  return search;
}

/** Day3ati's cursor is opaque: only bounded and free of control characters before it is sent back. */
function optionalCursor(value: string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  // eslint-disable-next-line no-control-regex
  if (value.length > COMPLAINT_CURSOR_MAX || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new ValidationError({ code: 'INVALID_QUERY_VALUE', message: 'The page cursor is not one this list gave' });
  }
  return value;
}
