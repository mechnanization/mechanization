import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  COMPLAINTS_OFFICER_ROLES,
  complaintReorderSchema,
  complaintSettingsSchema,
  complaintTeamSchema,
  createComplaintCategorySchema,
  createComplaintStatusSchema,
  updateComplaintCategorySchema,
  updateComplaintStatusSchema,
  type ComplaintReorderInput,
  type ComplaintSettingsInput,
  type ComplaintTeamInput,
  type CreateComplaintCategoryInput,
  type CreateComplaintStatusInput,
  type UpdateComplaintCategoryInput,
  type UpdateComplaintStatusInput,
} from '@mechanization/shared-schemas';
import { StaffActor } from '../../application/common/actor';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { ComplaintsSetupService } from '../../application/features/complaints/complaints-setup.service';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { CurrentTenant } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ComplaintsOfficerGuard } from '../guards/complaints-officer.guard';
import { UuidPipe } from '../pipes/uuid.pipe';
import { complaintsActor, day3atiLanguage } from './complaints-query';
import { optionalOneOf } from './query-params';
import { Feature } from '../decorators/feature.decorator';

/**
 * «الشكاوى»: what reports are set up with on Day3ati — the problem types, the
 * statuses, the teams and the reporting settings (D3-401 to D3-403, D3-408).
 *
 * Complaints officers only (`COMPLAINTS_OFFICER_ROLES` plus the account's own
 * switch), each call made on Day3ati as the person signed in, in their own
 * municipality's village. Nothing is stored here and no route takes a village or
 * a tenant from the client. A team member is named by their Day3ati id
 * (`GET complaints/officers`). `?lang=` is the language of Day3ati's messages.
 */
@Feature('news_complaints')
@Controller('t/:tenantSlug/complaints')
@Roles(...COMPLAINTS_OFFICER_ROLES)
@UseGuards(ComplaintsOfficerGuard)
export class ComplaintsSetupController {
  constructor(private readonly setup: ComplaintsSetupService) {}

  @Get('categories')
  listCategories(@CurrentTenant('slug') tenantSlug: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.setup.listCategories(complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Post('categories')
  createCategory(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(createComplaintCategorySchema)) body: CreateComplaintCategoryInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.createCategory(body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  /** Declared before `categories/:id`, which would otherwise read «order» as an id. */
  @Put('categories/order')
  reorderCategories(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(complaintReorderSchema)) body: ComplaintReorderInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.reorderCategories(body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('categories/:id')
  updateCategory(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateComplaintCategorySchema)) body: UpdateComplaintCategoryInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.updateCategory(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Get('statuses')
  listStatuses(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Query('includeRetired') includeRetired?: string,
    @Query('lang') lang?: string,
  ) {
    return this.setup.listStatuses(
      optionalOneOf(includeRetired, ['true', 'false']) === 'true',
      complaintsActor(tenantSlug, actor),
      day3atiLanguage(lang),
    );
  }

  @Post('statuses')
  createStatus(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(createComplaintStatusSchema)) body: CreateComplaintStatusInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.createStatus(body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  /** Declared before `statuses/:id`. */
  @Put('statuses/order')
  reorderStatuses(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(complaintReorderSchema)) body: ComplaintReorderInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.reorderStatuses(body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('statuses/:id')
  updateStatus(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateComplaintStatusSchema)) body: UpdateComplaintStatusInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.updateStatus(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  /** `?replacementId=` takes its reports when it is in use, or when it is the initial status. */
  @Delete('statuses/:id')
  @HttpCode(204)
  async removeStatus(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('replacementId', new UuidPipe({ optional: true })) replacementId?: string,
    @Query('lang') lang?: string,
  ): Promise<void> {
    await this.setup.removeStatus(id, replacementId, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Get('teams')
  listTeams(@CurrentTenant('slug') tenantSlug: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.setup.listTeams(complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Post('teams')
  createTeam(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(complaintTeamSchema)) body: ComplaintTeamInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.createTeam(body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('teams/:id')
  updateTeam(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(complaintTeamSchema)) body: ComplaintTeamInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.updateTeam(id, body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  /** `memberId` is the member's Day3ati id. */
  @Put('teams/:id/members/:memberId')
  addMember(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Param('memberId', new UuidPipe()) memberId: string,
    @Query('lang') lang?: string,
  ) {
    return this.setup.addMember(id, memberId, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Delete('teams/:id/members/:memberId')
  @HttpCode(204)
  async removeMember(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Param('memberId', new UuidPipe()) memberId: string,
    @Query('lang') lang?: string,
  ): Promise<void> {
    await this.setup.removeMember(id, memberId, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Get('settings')
  settings(@CurrentTenant('slug') tenantSlug: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.setup.settings(complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }

  @Put('settings')
  saveSettings(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(complaintSettingsSchema)) body: ComplaintSettingsInput,
    @Query('lang') lang?: string,
  ) {
    return this.setup.saveSettings(body, complaintsActor(tenantSlug, actor), day3atiLanguage(lang));
  }
}
