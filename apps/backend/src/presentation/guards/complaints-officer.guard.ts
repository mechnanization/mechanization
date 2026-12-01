import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ForbiddenError } from '../../application/common/exceptions';
import { ComplaintsOfficersService } from '../../application/features/complaints/complaints-officers.service';
import type { SessionClaims } from '../../application/features/identity/identity.service';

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
    // `JwtAuthGuard` put the session's claims on the request before this runs.
    const user = context.switchToHttp().getRequest<{ user?: SessionClaims }>().user;
    if (!user || user.kind !== 'STAFF') {
      throw new ForbiddenError({
        code: 'STAFF_ONLY_ACTION',
        message: 'This action is restricted to municipality staff',
      });
    }
    await this.officers.assertOfficer(user.sub);
    return true;
  }
}
