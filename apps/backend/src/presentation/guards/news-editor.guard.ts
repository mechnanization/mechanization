import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { NewsAvailabilityService } from '../../application/features/news/news-availability.service';
import { signedInStaffId } from './signed-in-staff';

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
    await this.news.assertEditor(signedInStaffId(context));
    return true;
  }
}
