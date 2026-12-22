import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { HomeContentAvailabilityService } from '../../application/features/home-content/home-content-availability.service';
import { signedInStaffId } from './signed-in-staff';

/**
 * The second half of who may use the Home content routes, after `RolesGuard` has
 * admitted the role: the account's Day3ati role holds `community.manage`
 * (`HomeContentAvailabilityService.assertEditor`). `route-inventory.spec.ts` holds
 * every Home content route but `availability` to it.
 */
@Injectable()
export class HomeContentEditorGuard implements CanActivate {
  constructor(private readonly homeContent: HomeContentAvailabilityService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    await this.homeContent.assertEditor(signedInStaffId(context));
    return true;
  }
}
