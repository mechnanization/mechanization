import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import type { Request } from 'express';
import { featureOf } from '../decorators/feature.decorator';

/**
 * Switches a feature's routes off for a municipality (docs/platform-admin-plan.md §5.1,
 * §5.2). The first global guard, before the throttle and the authentication guards, and
 * for three reasons that all come from one rule: a disabled feature's route answers
 * exactly as a route that does not exist.
 *
 * - For an unmatched route Nest runs no guard at all, so even a request with no token
 *   gets its 404. Were this guard after `JwtAuthGuard`, a disabled route would answer
 *   401 to a request with no token and 404 to a missing one, and the difference would
 *   say which features a municipality has.
 * - It throws the same exception, built the same way (`Cannot <METHOD> <url>`, with
 *   `originalUrl`), and not a `DomainError`, so `DomainExceptionFilter` gives the same body.
 * - Guards run before pipes, so no validation error can answer first either.
 *
 * What it decides: a route outside `t/:tenantSlug` (no `request.tenant`: health, metrics,
 * the operator's console) passes. Under it, `@CoreFeature()` passes, `@Feature(...)`
 * passes when every key it names is on, and a route that declares nothing is refused as
 * disabled, so a forgotten decorator takes a route away rather than leaving it open;
 * `route-inventory.spec.ts` keeps that from happening.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const tenant = request.tenant;
    if (!tenant) return true;

    const declared = featureOf(context.getHandler(), context.getClass());
    const open =
      declared.core && declared.keys === undefined
        ? true
        : declared.keys !== undefined && !declared.core && declared.keys.every((key) => tenant.features?.includes(key) === true);
    if (open) return true;

    throw new NotFoundException(`Cannot ${request.method} ${request.originalUrl}`);
  }
}
