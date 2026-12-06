import { Controller, Get, UseGuards } from '@nestjs/common';
import { COMPLAINTS_OFFICER_ROLES } from '@mechanization/shared-schemas';
import { ComplaintsAvailabilityService } from '../../application/features/complaints/complaints-availability.service';
import { ComplaintsOfficersService } from '../../application/features/complaints/complaints-officers.service';
import type { SessionClaims } from '../../application/features/identity/identity.service';
import { CurrentTenant, CurrentUser } from '../decorators/current-user.decorator';
import { Roles } from '../decorators/roles.decorator';
import { ComplaintsOfficerGuard } from '../guards/complaints-officer.guard';
import { Feature } from '../decorators/feature.decorator';

/**
 * «الشكاوى» on Day3ati: whether it is on, and who handles it here. The reports
 * and the setup have their own controllers.
 */
@Feature('news_complaints')
@Controller('t/:tenantSlug/complaints')
export class ComplaintsController {
  constructor(
    private readonly availability: ComplaintsAvailabilityService,
    private readonly officers: ComplaintsOfficersService,
  ) {}

  /**
   * Whether Complaints is on for this municipality (its Day3ati village lists the
   * module) and for the signed-in account: what hides the screens, and what shows
   * the switch on the staff page. Open to every role that may be switched on, so
   * it asks no switch itself.
   */
  @Roles(...COMPLAINTS_OFFICER_ROLES)
  @Get('availability')
  isAvailable(@CurrentTenant('slug') tenantSlug: string, @CurrentUser() user: SessionClaims) {
    return this.availability.forStaff(tenantSlug, user.sub);
  }

  /** The accounts switched on to handle complaints: a team's candidates. */
  @Roles(...COMPLAINTS_OFFICER_ROLES)
  @UseGuards(ComplaintsOfficerGuard)
  @Get('officers')
  async listOfficers() {
    return { items: await this.officers.list() };
  }
}
