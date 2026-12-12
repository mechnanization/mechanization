import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import {
  INSPECTOR_PROFILE_ROLES,
  TREASURY_WORK_ROLES,
  WORKING_STAFF_ROLES,
  createStaffUserSchema,
  recordInspectorPayoutSchema,
  staffActiveSchema,
  updateStaffUserSchema,
} from '@mechanization/shared-schemas';
import type { RecordInspectorPayoutInput } from '@mechanization/shared-schemas';
import { StaffService } from '../../application/features/staff/staff.service';
import { Day3atiStaffSyncService } from '../../application/features/day3ati/day3ati-staff-sync.service';
import { Day3atiRolesService } from '../../application/features/day3ati/day3ati-roles.service';
import { StaffPresenceService } from '../../application/features/identity/staff-presence.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentTenant, CurrentUser } from '../decorators/current-user.decorator';
import { CurrentActor } from '../decorators/current-actor.decorator';
import { StaffActor } from '../../application/common/actor';
import { Roles } from '../decorators/roles.decorator';
import { ForbiddenError } from '../../application/common/exceptions';
import type { SessionClaims } from '../../application/features/identity/identity.service';
import type { StaffRole } from '../../domain/entities/user.entity';
import { UuidPipe } from '../pipes/uuid.pipe';
import { sameId } from '../../application/common/ids';
import { CoreFeature, Feature } from '../decorators/feature.decorator';

/**
 * Staff account administration.
 *
 * SUPER_ADMIN at the controller, on every route rather than per-method:
 * creating accounts *is* the privilege escalation path in this system, and an
 * AUDITOR reading the list would also be reading the shape of who can approve
 * what. No password hash ever leaves here — the list projection has no such
 * field to accidentally include.
 */
@Roles('SUPER_ADMIN')
@CoreFeature()
@Controller('t/:tenantSlug/staff')
export class StaffController {
  constructor(
    private readonly staff: StaffService,
    private readonly presenceService: StaffPresenceService,
    private readonly day3ati: Day3atiStaffSyncService,
    private readonly day3atiRoles: Day3atiRolesService,
  ) {}

  /**
   * Every staff account, including deactivated ones — not deleted ones.
   * `?include=deleted-earners` adds the deleted accounts that earned or were
   * paid commission, for the earnings roster's totals.
   */
  @Get()
  async list(@Query('include') include?: string) {
    return { items: await this.staff.list({ includeDeletedEarners: include === 'deleted-earners' }) };
  }

  /**
   * «متصل الآن» / «آخر ظهور» for every live account, with the server's clock.
   *
   * What the staff page polls once a minute. Kept apart from `list` because
   * the roster computes every inspector's earnings over every filing they
   * made — not a query to repeat on a timer to learn who is online.
   */
  @Get('presence')
  async presence() {
    return this.presenceService.presence();
  }

  /**
   * The Day3ati roles the staff form offers: the ones Day3ati lets this client give in
   * the municipality's village, kept a few minutes, and why there are none when there
   * are none (`NOT_CONFIGURED`, `NOT_LINKED`, `UNAVAILABLE`). Read only; Day3ati's own
   * names and permissions, no person.
   */
  @Feature('news_complaints')
  @Get('day3ati-roles')
  day3atiRolesList(@CurrentTenant('slug') tenantSlug: string) {
    return this.day3atiRoles.list(tenantSlug);
  }

  /** The accounts a super admin has deleted, to restore one from. */
  @Get('deleted')
  async listDeleted() {
    return { items: await this.staff.listDeleted() };
  }

  /** Brings a deleted account back onto the list, still disabled. */
  @Post(':id/restore')
  async restore(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @CurrentActor() actor: StaffActor,
  ) {
    await this.staff.restore({ tenantSlug, id, actor });
    return { restored: true };
  }

  @Post()
  async create(
    @CurrentTenant('slug') tenantSlug: string,
    @Body(new ZodValidationPipe(createStaffUserSchema))
    body: {
      email: string;
      password: string;
      firstName: string;
      lastName: string;
      role: StaffRole;
      day3atiRole?: string | null;
    },
    @CurrentActor() actor: StaffActor,
  ) {
    return this.staff.create({
      tenantSlug,
      ...body,
      actor,
    });
  }

  @Patch(':id')
  async update(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(updateStaffUserSchema))
    body: {
      email?: string;
      password?: string;
      firstName?: string;
      lastName?: string;
      role?: StaffRole;
      day3atiRole?: string | null;
    },
    @CurrentActor() actor: StaffActor,
  ) {
    await this.staff.update({
      tenantSlug,
      id,
      ...body,
      actor,
    });
    return { updated: true };
  }

  /**
   * «مزامنة مع دعيتي»: sends the account's Day3ati role now (the one chosen in the
   * staff form, or none) and answers what happened, so an account that is not ready
   * says why. Day3ati's PUT and DELETE are safe to repeat.
   */
  @Feature('news_complaints')
  @Post(':id/day3ati-sync')
  @HttpCode(200)
  syncDay3ati(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.day3ati.bringInStep(tenantSlug, id, actor);
  }

  /** Soft delete, and its undo — one route because they are one decision. */
  @Patch(':id/active')
  async setActive(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(staffActiveSchema)) body: { isActive: boolean },
    @CurrentActor() actor: StaffActor,
  ) {
    await this.staff.setActive({
      tenantSlug,
      id,
      isActive: body.isActive,
      actor,
    });
    return { isActive: body.isActive };
  }

  /** Hides the account — off the list and signed out, its row and history kept. */
  @Delete(':id')
  async remove(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @CurrentActor() actor: StaffActor,
  ) {
    await this.staff.remove({
      tenantSlug,
      id,
      actor,
    });
    return { deleted: true };
  }

  /**
   * Field Inspector self-service dashboard: stats, $1 commission earnings,
   * balance breakdown, recent registrations, and payout history.
   */
  @Roles(...WORKING_STAFF_ROLES)
  @Get('inspector/me/profile')
  async getMyProfile(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentUser() user: SessionClaims,
  ) {
    return this.staff.getInspectorProfile(tenantSlug, user.sub);
  }

  /**
   * Super Admin (or the Inspector themselves) viewing an inspector's dashboard.
   */
  @Roles(...INSPECTOR_PROFILE_ROLES)
  @Get('inspectors/:id/profile')
  async getInspectorProfile(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @CurrentUser() user: SessionClaims,
  ) {
    if (user.role !== 'SUPER_ADMIN' && !sameId(user.sub, id)) {
      throw new ForbiddenError({
        code: 'INSPECTOR_PROFILE_FORBIDDEN',
        message: 'You do not have permission to view this inspector profile',
      });
    }
    return this.staff.getInspectorProfile(tenantSlug, id);
  }

  /**
   * «صرف عمولة» — a commission payout to a field inspector.
   *
   * The treasury's working roles, as a salary is (docs/finance.md §5.6, §9;
   * decision D9). Once the treasury is live this writes a «PV-» voucher and a
   * ledger debit: the manager's payout is the order, and an accountant's is
   * paid on the art. 35 urgent path and waits for the manager's regularisation.
   * Before go-live it is a figure that lowers what the inspector is owed, and
   * stays the manager's. `StaffService.recordInspectorPayout` holds those rules
   * and refuses an accountant's own commission; it names no owed figure to a
   * caller who may not read the profile above. Pinned in route-inventory.spec.ts.
   */
  @Roles(...TREASURY_WORK_ROLES)
  @Feature('treasury')
  @Post('inspectors/:id/payouts')
  async recordPayout(
    @CurrentTenant('slug') tenantSlug: string,
    @Param('id', new UuidPipe()) id: string,
    @Body(new ZodValidationPipe(recordInspectorPayoutSchema))
    body: RecordInspectorPayoutInput,
    @CurrentActor() actor: StaffActor,
  ) {
    return this.staff.recordInspectorPayout({
      tenantSlug,
      inspectorId: id,
      payload: body,
      actor,
    });
  }
}
