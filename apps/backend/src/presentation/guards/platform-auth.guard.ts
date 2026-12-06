import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { UnauthorizedError } from '../../application/common/exceptions';
import { PlatformAuthService } from '../../application/features/platform/platform-auth.service';
import { isPlatformRoute } from '../decorators/platform-route.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

/**
 * The platform operator's guard (docs/platform-admin-plan.md §4.3), global, after
 * `JwtAuthGuard` and before `RolesGuard`. It passes every route not marked
 * `@PlatformRoute()`, which the staff and citizen guards handle. On a marked route:
 *
 * - **behind `TenantMiddleware`**: refused outright. A platform route never names a
 *   municipality, so a marked route under `t/:tenantSlug` is a mistake, and failing
 *   it loudly beats deciding which realm it belongs to.
 * - **the realm not configured** (`PLATFORM_JWT_SECRET` and `PLATFORM_TOTP_KEY`
 *   unset): answered exactly as Nest answers a route that does not exist, so an
 *   unconfigured console is indistinguishable from none.
 * - `@Public()` (sign-in, refresh, sign-out): passed.
 * - otherwise: the operator's bearer token, checked against the registry on every
 *   request (`PlatformAuthService.authenticate`). A staff or citizen token fails it.
 */
@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: PlatformAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!isPlatformRoute(this.reflector, context)) return true;

    const request = context.switchToHttp().getRequest<Request>();
    if (request.tenant) {
      throw new Error(`A platform route ran behind TenantMiddleware: ${request.method} ${request.path}`);
    }
    if (!this.auth.isConfigured()) {
      throw new NotFoundException(`Cannot ${request.method} ${request.originalUrl}`);
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const header = request.header('authorization');
    const [scheme, token] = header ? header.split(' ') : [];
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      throw new UnauthorizedError({ code: 'AUTHENTICATION_REQUIRED', message: 'Authentication required' });
    }

    request.platformOperator = await this.auth.authenticate(token);
    return true;
  }
}
