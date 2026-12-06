import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { UnauthorizedError } from '../../application/common/exceptions';
import type { PlatformActor } from '../../application/features/platform/platform-tenant.plan';

/**
 * The operator acting on a platform route, and where from: what a console write
 * records in its audit row. Set by `PlatformAuthGuard` (`request.platformOperator`);
 * on any route it did not authenticate this throws, rather than hand a service an
 * actor that is nobody.
 */
export const CurrentPlatformActor = createParamDecorator((_data: unknown, context: ExecutionContext): PlatformActor => {
  const request = context.switchToHttp().getRequest<Request>();
  if (!request.platformOperator) {
    throw new UnauthorizedError({ code: 'AUTHENTICATION_REQUIRED', message: 'Authentication required' });
  }
  return {
    operatorId: request.platformOperator.id,
    ipAddress: request.ip ?? null,
    userAgent: request.header('user-agent') ?? null,
  };
});
