import type { ExecutionContext } from '@nestjs/common';
import { ForbiddenError } from '../../application/common/exceptions';
import type { SessionClaims } from '../../application/features/identity/identity.service';

/** The staff member's id on a request `JwtAuthGuard` has admitted; a citizen's session, or none, is refused. */
export function signedInStaffId(context: ExecutionContext): string {
  const user = context.switchToHttp().getRequest<{ user?: SessionClaims }>().user;
  if (!user || user.kind !== 'STAFF') {
    throw new ForbiddenError({
      code: 'STAFF_ONLY_ACTION',
      message: 'This action is restricted to municipality staff',
    });
  }
  return user.sub;
}
