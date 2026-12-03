import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ForbiddenError } from '../../application/common/exceptions';
import { NewsAvailabilityService } from '../../application/features/news/news-availability.service';
import type { SessionClaims } from '../../application/features/identity/identity.service';

/**
 * The second half of who may use the News routes, after `RolesGuard` has
 * admitted the role: the account's Day3ati role writes News
 * (`NewsAvailabilityService.assertEditor`, `isNewsEditor`, 0124). Read from the
 * row on every call, so a role an administrator changes in the staff form takes
 * effect at once. `route-inventory.spec.ts` holds every News route but
 * `availability` to it.
 */
@Injectable()
export class NewsEditorGuard implements CanActivate {
  constructor(private readonly news: NewsAvailabilityService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // `JwtAuthGuard` put the session's claims on the request before this runs.
    const user = context.switchToHttp().getRequest<{ user?: SessionClaims }>().user;
    if (!user || user.kind !== 'STAFF') {
      throw new ForbiddenError({
        code: 'STAFF_ONLY_ACTION',
        message: 'This action is restricted to municipality staff',
      });
    }
    await this.news.assertEditor(user.sub);
    return true;
  }
}
