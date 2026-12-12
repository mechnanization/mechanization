import { ExecutionContext, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

export const PLATFORM_ROUTE_KEY = 'platformRoute';

/**
 * Marks a controller of the System Admin console: the platform operator's realm,
 * under `/api/v1/platform/…`, authenticated by `PlatformAuthGuard` and never by the
 * staff and citizen guards (docs/platform-admin-plan.md §4.3).
 *
 * Put on the class of every controller whose path starts with `platform/`, and on
 * no other: `route-inventory.spec.ts` fails either way. `JwtAuthGuard` and
 * `RolesGuard` step aside for a marked route only when `TenantMiddleware` did not
 * run, so the marker put on a `t/:tenantSlug` controller by mistake is still
 * authenticated as staff, and `PlatformAuthGuard` then refuses it outright.
 */
export const PlatformRoute = () => SetMetadata(PLATFORM_ROUTE_KEY, true);

export function isPlatformRoute(reflector: Reflector, context: ExecutionContext): boolean {
  return (
    reflector.getAllAndOverride<boolean>(PLATFORM_ROUTE_KEY, [context.getHandler(), context.getClass()]) === true
  );
}
