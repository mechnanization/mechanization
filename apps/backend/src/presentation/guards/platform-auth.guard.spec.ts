import { ExecutionContext, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PlatformAuthService } from '../../application/features/platform/platform-auth.service';
import { PlatformRoute } from '../decorators/platform-route.decorator';
import { Public } from '../decorators/public.decorator';
import { PlatformAuthGuard } from './platform-auth.guard';

/**
 * What the operator's guard decides before any token is read: which routes are its
 * own, what an unconfigured realm looks like from outside, and that a platform route
 * behind TenantMiddleware is a mistake it refuses.
 */
@PlatformRoute()
class PlatformRoutes {
  open() {}
  @Public()
  signIn() {}
}

class StaffRoutes {
  open() {}
}

const OPERATOR = { id: '11111111-1111-4111-8111-111111111111', email: 'op@example.org', displayName: 'Operator' };

function contextFor(controller: new () => object, handler: string, request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => (controller.prototype as Record<string, unknown>)[handler],
    getClass: () => controller,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function requestWith(headers: Record<string, string> = {}, extra: Record<string, unknown> = {}) {
  return {
    method: 'GET',
    path: '/api/v1/platform/auth/me',
    originalUrl: '/api/v1/platform/auth/me',
    header: (name: string) => headers[name.toLowerCase()],
    ...extra,
  } as Record<string, unknown>;
}

function guardWith(configured: boolean) {
  const auth = {
    isConfigured: jest.fn(() => configured),
    authenticate: jest.fn(async (token: string) => {
      if (token !== 'operator-token') throw new Error('refused');
      return OPERATOR;
    }),
  };
  return { guard: new PlatformAuthGuard(new Reflector(), auth as unknown as PlatformAuthService), auth };
}

describe('PlatformAuthGuard', () => {
  it('passes every route that is not the operator\'s, without asking the realm anything', async () => {
    const { guard, auth } = guardWith(false);
    await expect(guard.canActivate(contextFor(StaffRoutes, 'open', requestWith()))).resolves.toBe(true);
    expect(auth.isConfigured).not.toHaveBeenCalled();
  });

  it('answers an unconfigured realm as Nest answers a route that does not exist, public routes included', async () => {
    const { guard } = guardWith(false);
    for (const handler of ['open', 'signIn']) {
      const refusal = guard.canActivate(contextFor(PlatformRoutes, handler, requestWith()));
      await expect(refusal).rejects.toBeInstanceOf(NotFoundException);
      await expect(guard.canActivate(contextFor(PlatformRoutes, handler, requestWith()))).rejects.toThrow(
        'Cannot GET /api/v1/platform/auth/me',
      );
    }
  });

  it('refuses a platform route that ran behind TenantMiddleware', async () => {
    const { guard } = guardWith(true);
    const request = requestWith({ authorization: 'Bearer operator-token' }, { tenant: { slug: 'albazourieh' } });
    await expect(guard.canActivate(contextFor(PlatformRoutes, 'open', request))).rejects.toThrow(/behind TenantMiddleware/);
  });

  it('lets a public platform route through with no token', async () => {
    const { guard, auth } = guardWith(true);
    await expect(guard.canActivate(contextFor(PlatformRoutes, 'signIn', requestWith()))).resolves.toBe(true);
    expect(auth.authenticate).not.toHaveBeenCalled();
  });

  it('asks for a bearer token on the others', async () => {
    const { guard } = guardWith(true);
    const sent: Record<string, string>[] = [{}, { authorization: 'operator-token' }, { authorization: 'Basic operator-token' }];
    for (const headers of sent) {
      await expect(guard.canActivate(contextFor(PlatformRoutes, 'open', requestWith(headers)))).rejects.toMatchObject({
        code: 'AUTHENTICATION_REQUIRED',
      });
    }
  });

  it('puts the operator on the request, read through the realm, and passes nothing it refuses', async () => {
    const { guard } = guardWith(true);
    const request = requestWith({ authorization: 'Bearer operator-token' });
    await expect(guard.canActivate(contextFor(PlatformRoutes, 'open', request))).resolves.toBe(true);
    expect(request.platformOperator).toEqual(OPERATOR);

    const other = requestWith({ authorization: 'Bearer staff-token' });
    await expect(guard.canActivate(contextFor(PlatformRoutes, 'open', other))).rejects.toThrow('refused');
    expect(other.platformOperator).toBeUndefined();
  });
});
