import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ComplaintsOfficersService } from '../../application/features/complaints/complaints-officers.service';
import { signedInStaffId } from './signed-in-staff';

/**
 * The second half of who may use the complaints routes, after `RolesGuard` has
 * admitted the role: the account itself is switched on to handle complaints and
 * Day3ati has accepted it (`ComplaintsOfficersService.assertOfficer`). Read
 * from the row on every call, so an administrator's switch takes effect at
 * once. `route-inventory.spec.ts` holds every complaints route but
 * `availability` to it.
 */
@Injectable()
export class ComplaintsOfficerGuard implements CanActivate {
  constructor(private readonly officers: ComplaintsOfficersService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.officers.assertOfficer(signedInStaffId(context));
    return true;
  }
}
