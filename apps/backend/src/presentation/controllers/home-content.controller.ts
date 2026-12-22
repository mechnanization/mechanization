import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  DAY3ATI_STAFF_ROLES,
  homeNoticeSchema,
  homePollSchema,
  usefulNumberSchema,
  type HomeNoticeInput,
  type HomePollInput,
  type UsefulNumberInput,
} from '@mechanization/shared-schemas';
import type { StaffActor } from '../../application/common/actor';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { HomeContentAvailabilityService } from '../../application/features/home-content/home-content-availability.service';
import { HOME_NOTICES, HOME_POLLS, USEFUL_NUMBERS } from '../../application/features/home-content/home-content.resources';
import { HomeContentService, type HomeContentActor } from '../../application/features/home-content/home-content.service';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { CurrentTenant } from '../decorators/current-user.decorator';
import { Feature } from '../decorators/feature.decorator';
import { Roles } from '../decorators/roles.decorator';
import { HomeContentEditorGuard } from '../guards/home-content-editor.guard';
import { UuidPipe } from '../pipes/uuid.pipe';
import { day3atiLanguage } from './complaints-query';

/**
 * «واجهة التطبيق»: the Home content of Day3ati's residents' app — urgent notices,
 * useful numbers and polls (MECH Sprint 6).
 *
 * Called by a working role whose Day3ati role holds `community.manage`
 * (`HomeContentEditorGuard`), and made on Day3ati as that person, in their own
 * municipality's village: no route takes a village or a tenant from the client,
 * and nothing is stored here.
 */
@Feature('news_complaints')
@Roles(...DAY3ATI_STAFF_ROLES)
@Controller('t/:tenantSlug/home-content')
export class HomeContentController {
  constructor(
    private readonly content: HomeContentService,
    private readonly availability: HomeContentAvailabilityService,
  ) {}

  /** Whether the screens are offered to the signed-in account: what hides them, so it asks no guard itself. */
  @Get('availability')
  isAvailable(@CurrentTenant('slug') tenantSlug: string, @CurrentActor() actor: StaffActor) {
    return this.availability.forStaff(tenantSlug, actor.id);
  }

  /* ── Urgent notices ── */

  @UseGuards(HomeContentEditorGuard)
  @Get('notices')
  listNotices(@CurrentTenant('slug') tenant: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.content.list(HOME_NOTICES, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Post('notices')
  createNotice(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(homeNoticeSchema)) body: HomeNoticeInput,
    @Query('lang') lang?: string,
  ) {
    return this.content.create(HOME_NOTICES, body, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Put('notices/:id')
  updateNotice(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(homeNoticeSchema)) body: HomeNoticeInput,
    @Query('lang') lang?: string,
  ) {
    return this.content.update(HOME_NOTICES, id, body, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Delete('notices/:id')
  @HttpCode(204)
  removeNotice(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('lang') lang?: string,
  ) {
    return this.content.remove(HOME_NOTICES, id, who(tenant, actor, lang));
  }

  /* ── Useful numbers ── */

  @UseGuards(HomeContentEditorGuard)
  @Get('useful-numbers')
  listNumbers(@CurrentTenant('slug') tenant: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.content.list(USEFUL_NUMBERS, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Post('useful-numbers')
  createNumber(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(usefulNumberSchema)) body: UsefulNumberInput,
    @Query('lang') lang?: string,
  ) {
    return this.content.create(USEFUL_NUMBERS, body, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Put('useful-numbers/:id')
  updateNumber(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(usefulNumberSchema)) body: UsefulNumberInput,
    @Query('lang') lang?: string,
  ) {
    return this.content.update(USEFUL_NUMBERS, id, body, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Delete('useful-numbers/:id')
  @HttpCode(204)
  removeNumber(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('lang') lang?: string,
  ) {
    return this.content.remove(USEFUL_NUMBERS, id, who(tenant, actor, lang));
  }

  /* ── Polls ── */

  @UseGuards(HomeContentEditorGuard)
  @Get('polls')
  listPolls(@CurrentTenant('slug') tenant: string, @CurrentActor() actor: StaffActor, @Query('lang') lang?: string) {
    return this.content.list(HOME_POLLS, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Post('polls')
  createPoll(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Body(new ZodValidationPipe(homePollSchema)) body: HomePollInput,
    @Query('lang') lang?: string,
  ) {
    return this.content.create(HOME_POLLS, body, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Put('polls/:id')
  updatePoll(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(homePollSchema)) body: HomePollInput,
    @Query('lang') lang?: string,
  ) {
    return this.content.update(HOME_POLLS, id, body, who(tenant, actor, lang));
  }

  /** Ends the poll now, as it stands. */
  @UseGuards(HomeContentEditorGuard)
  @Post('polls/:id/close')
  @HttpCode(200)
  closePoll(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('lang') lang?: string,
  ) {
    return this.content.closePoll(id, who(tenant, actor, lang));
  }

  @UseGuards(HomeContentEditorGuard)
  @Delete('polls/:id')
  @HttpCode(204)
  removePoll(
    @CurrentTenant('slug') tenant: string,
    @CurrentActor() actor: StaffActor,
    @Param('id', new UuidPipe()) id: string,
    @Query('lang') lang?: string,
  ) {
    return this.content.remove(HOME_POLLS, id, who(tenant, actor, lang));
  }
}

const who = (tenantSlug: string, actor: StaffActor, lang: string | undefined): HomeContentActor => ({
  ...actor,
  tenantSlug,
  language: day3atiLanguage(lang),
});
