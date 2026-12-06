import { Body, Controller, Delete, Get, Param, Post, Put } from '@nestjs/common';
import {
  REQUEST_READ_ROLES,
  REQUEST_SETTINGS_ROLES,
  createRequestFormSchema,
  saveRequestFormDraftSchema,
  updateRequestFormSchema,
  type CreateRequestFormInput,
  type SaveRequestFormDraftInput,
  type UpdateRequestFormInput,
} from '@mechanization/shared-schemas';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { RequestFormsService } from '../../application/features/request-forms/request-forms.service';
import { StaffActor } from '../../application/common/actor';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { Roles } from '../decorators/roles.decorator';
import { UuidPipe } from '../pipes/uuid.pipe';
import { Feature } from '../decorators/feature.decorator';

/**
 * «نماذج الإفادات» — the request forms the manager defines (migrations 0120, 0121; docs/request-forms-plan.md §5).
 *
 * Read by the staff who read requests (`REQUEST_READ_ROLES`: the papers' answers are theirs to see anyway) and written by the
 * manager alone (`REQUEST_SETTINGS_ROLES`, F5), every handler pinned in `route-inventory.spec.ts`. A form is deleted only while
 * nothing was filed on it (F7); otherwise it is archived. A citizen reaches a form through `requests/mine/forms`, never here.
 */
@Feature('requests')
@Controller('t/:tenantSlug/request-forms')
export class RequestFormsController {
  constructor(private readonly forms: RequestFormsService) {}

  @Roles(...REQUEST_READ_ROLES)
  @Get()
  list() {
    return this.forms.list();
  }

  @Roles(...REQUEST_READ_ROLES)
  @Get(':id')
  get(@Param('id', new UuidPipe()) id: string) {
    return this.forms.get(id);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Post()
  create(
    @Body(new ZodValidationPipe(createRequestFormSchema)) body: CreateRequestFormInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.forms.create(body, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Put(':id')
  update(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateRequestFormSchema)) body: UpdateRequestFormInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.forms.update(id, body, actor);
  }

  /** «تعديل النموذج»: the draft to edit, started from the published version when there is none. */
  @Roles(...REQUEST_SETTINGS_ROLES)
  @Post(':id/draft')
  startDraft(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.forms.startDraft(id, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Put(':id/draft')
  saveDraft(
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(saveRequestFormDraftSchema)) body: SaveRequestFormDraftInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.forms.saveDraft(id, body, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Post(':id/publish')
  publish(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.forms.publish(id, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Post(':id/enable')
  enable(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.forms.setEnabled(id, true, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Post(':id/disable')
  disable(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.forms.setEnabled(id, false, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Post(':id/archive')
  archive(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    return this.forms.archive(id, actor);
  }

  @Roles(...REQUEST_SETTINGS_ROLES)
  @Delete(':id')
  async remove(@Param('id', new UuidPipe()) id: string, @CurrentActor() actor: StaffActor) {
    await this.forms.remove(id, actor);
    return { id };
  }
}
