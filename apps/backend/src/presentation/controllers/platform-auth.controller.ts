import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  platformLoginSchema,
  type PlatformLoginInput,
  type PlatformOperatorSelf,
  type PlatformSession,
} from '@mechanization/shared-schemas';
import { APP_CONFIG } from '../../application/common/app.config';
import { UnauthorizedError } from '../../application/common/exceptions';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { PlatformAuthService, PlatformClient } from '../../application/features/platform/platform-auth.service';
import { PlatformRoute } from '../decorators/platform-route.decorator';
import { Public } from '../decorators/public.decorator';
import { TrustedOriginGuard } from '../guards/trusted-origin.guard';
import {
  clearPlatformRefreshCookie,
  readPlatformRefreshCookie,
  setPlatformRefreshCookie,
} from '../http/platform-refresh-cookie';

/** Per address, as the staff sign-in: the operator's three cookie routes (`APP_CONFIG.throttle.platformLogin`). */
const PLATFORM_AUTH_THROTTLE = {
  default: {
    limit: APP_CONFIG.throttle.platformLogin.limit,
    ttl: APP_CONFIG.throttle.platformLogin.ttlSeconds * 1000,
  },
};

function clientOf(request: Request): PlatformClient {
  return { ipAddress: request.ip ?? null, userAgent: request.header('user-agent') ?? null };
}

/**
 * The platform operator's sign-in (docs/platform-admin-plan.md §8.2). The access
 * token travels in the body and is kept in the console's memory; the refresh token
 * only ever in `platform_refresh` (`platform-refresh-cookie.ts`). Sign-in,
 * refresh and sign-out are public (the cookie or the credentials are what they
 * check), throttled per address and held to the portal's origins.
 */
@PlatformRoute()
@Controller('platform/auth')
export class PlatformAuthController {
  constructor(private readonly auth: PlatformAuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @UseGuards(TrustedOriginGuard)
  @Throttle(PLATFORM_AUTH_THROTTLE)
  async login(
    @Body(new ZodValidationPipe(platformLoginSchema)) body: PlatformLoginInput,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PlatformSession> {
    const { session, refresh } = await this.auth.login(body, clientOf(request));
    setPlatformRefreshCookie(response, refresh.token);
    return session;
  }

  /** A refused refresh also clears the cookie, so a dead one is not presented again. */
  @Public()
  @Post('refresh')
  @HttpCode(200)
  @UseGuards(TrustedOriginGuard)
  @Throttle(PLATFORM_AUTH_THROTTLE)
  async refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<PlatformSession> {
    try {
      const { session, refresh } = await this.auth.refresh(readPlatformRefreshCookie(request), clientOf(request));
      setPlatformRefreshCookie(response, refresh.token);
      return session;
    } catch (error) {
      clearPlatformRefreshCookie(response);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @UseGuards(TrustedOriginGuard)
  @Throttle(PLATFORM_AUTH_THROTTLE)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response): Promise<void> {
    await this.auth.logout(readPlatformRefreshCookie(request), clientOf(request));
    clearPlatformRefreshCookie(response);
  }

  @Get('me')
  me(@Req() request: Request): PlatformOperatorSelf {
    if (!request.platformOperator) {
      throw new UnauthorizedError({ code: 'AUTHENTICATION_REQUIRED', message: 'Authentication required' });
    }
    return request.platformOperator;
  }
}
