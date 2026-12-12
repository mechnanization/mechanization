import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import {
  EVERY_STAFF_ROLE,
  changeEmailSchema,
  changePasswordSchema,
  confirmPasswordResetSchema,
  referenceLoginSchema,
  referenceOnlyLoginSchema,
  requestOtpSchema,
  sendResetPasswordEmailSchema,
  type ChangeEmail,
  type ChangePassword,
  type ConfirmPasswordReset,
  type ReferenceLogin,
  type ReferenceOnlyLogin,
  type SendResetPasswordEmail,
  type StaffLogin,
  staffLoginSchema,
  totpEnrolmentSchema,
  totpReauthSchema,
  type TotpReauth,
  verifyOtpSchema,
} from '@mechanization/shared-schemas';
import { IdentityService } from '../../application/features/identity/identity.service';
import { ZodValidationPipe } from '../../application/common/pipes/zod-validation.pipe';
import { CurrentTenant, CurrentUser } from '../decorators/current-user.decorator';
import { SelfService } from '../decorators/self-service.decorator';
import { CountPerStaffAccount } from '../decorators/count-per-staff-account.decorator';
import { ForbiddenError } from '../../application/common/exceptions';
import { Public } from '../decorators/public.decorator';
import { Roles } from '../decorators/roles.decorator';
import type { SessionClaims } from '../../application/features/identity/identity.service';
import { APP_CONFIG } from '../../application/common/app.config';
import { TrustedOriginGuard } from '../guards/trusted-origin.guard';
import {
  clearStaffRefreshCookie,
  readCookie,
  setStaffRefreshCookie,
} from '../http/staff-refresh-cookie';
import { CoreFeature } from '../decorators/feature.decorator';

/**
 * The throttle on refresh and sign-out, counted per `Authorization` header.
 *
 * Per address is not enough here even with `trust proxy` set (SEC-04): the
 * clerks of one municipality sit behind one office address, so one tab stuck in
 * a refresh loop would spend every colleague's refreshes. The header is what
 * tells tabs apart. Hashed so the bucket key never holds a bearer token.
 *
 * A caller can mint new buckets by varying the header, and that is acceptable
 * for what this protects: a header that is not a token this service signed is
 * refused before any database work, so the requests it lets through are only
 * as expensive as a signature check. Anything costlier needs a real staff
 * token, and each real token has exactly one bucket. The limit is
 * `APP_CONFIG.throttle.staffSession`; each route has its own count.
 */
const STAFF_SESSION_THROTTLE = {
  default: {
    limit: APP_CONFIG.throttle.staffSession.limit,
    ttl: APP_CONFIG.throttle.staffSession.ttlSeconds * 1000,
    getTracker: (request: Record<string, unknown>) => {
      const headers = request.headers as Record<string, string | string[] | undefined>;
      const authorization = headers.authorization;
      const key = typeof authorization === 'string' ? authorization : `ip:${String(request.ip)}`;
      return `staff-session:${createHash('sha256').update(key).digest('hex')}`;
    },
  },
};

/**
 * The throttle on the own-account writes that check the current password, counted
 * per `Authorization` header as `STAFF_SESSION_THROTTLE` is (one bucket per
 * session, not one for everyone behind nginx), at `APP_CONFIG.throttle.ownAccount`.
 */
const OWN_ACCOUNT_THROTTLE = {
  default: {
    limit: APP_CONFIG.throttle.ownAccount.limit,
    ttl: APP_CONFIG.throttle.ownAccount.ttlSeconds * 1000,
    getTracker: STAFF_SESSION_THROTTLE.default.getTracker,
  },
};

/** The bearer token on the request, if there is one. Absent is not an error here. */
function bearer(request: Request): string | undefined {
  const [scheme, value] = (request.header('authorization') ?? '').split(' ');
  return scheme?.toLowerCase() === 'bearer' && value ? value : undefined;
}

/**
 * One controller for both kinds of sign-in — the routes differ, the token they
 * produce does not.
 */
@CoreFeature()
@Controller('t/:tenantSlug/auth')
export class AuthController {
  constructor(private readonly identity: IdentityService) {}

  // ────────────────────────────  Staff  ────────────────────────────

  @Public()
  @Post('staff/login')
  @UseGuards(TrustedOriginGuard)
  @Throttle({
    default: {
      limit: APP_CONFIG.throttle.staffLogin.limit,
      ttl: APP_CONFIG.throttle.staffLogin.ttlSeconds * 1000,
    },
  })
  // And per account, whatever the address (`APP_CONFIG.throttle.staffLoginAccount`; SEC-04).
  @CountPerStaffAccount()
  /**
   * The pipe sits on `@Body()` specifically rather than on `@UsePipes()` at the
   * method: a method-level pipe runs against every parameter of the handler,
   * so `staffLoginSchema` would also validate `tenantSlug` — a plain string —
   * and fail every login with "Expected object, received string" before the
   * password was ever checked.
   *
   * The body is the access token exactly as before; the refresh token goes
   * only into the cookie. A TOTP challenge is not a sign-in, so it sets
   * nothing. `passthrough` keeps Nest serialising the return value — the
   * response object is used for the header and nothing else.
   */
  async loginStaff(
    @CurrentTenant('slug') tenantSlug: string,
    @Body(new ZodValidationPipe(staffLoginSchema))
    body: StaffLogin,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.identity.loginStaff({
      tenantSlug,
      email: body.email,
      password: body.password,
      totpToken: body.totpToken,
      remember: body.remember,
      context: { ip: request.ip, userAgent: request.header('user-agent') },
    });

    if ('status' in result) return result;

    setStaffRefreshCookie(response, result.refresh.cookieName, result.refresh);
    return result.session;
  }

  /**
   * Renews a staff session: the refresh cookie is the credential, the tab's own
   * access token (usually expired) says which account it is for. See
   * `IdentityService.refreshStaffSession` for why both are needed.
   *
   * `@Public()` is load-bearing and is *not* a hole. The guard cannot run here
   * for the reason the route exists: the access token presented is usually
   * expired, and the guard rejects expired tokens by design. Every check that
   * matters — the cookie, the family, the account, its `tokenVersion` and
   * whether it is still active — happens inside the service.
   *
   * A refusal is returned rather than thrown so the cookie can be cleared
   * first; the `Set-Cookie` survives the throw because `DomainExceptionFilter`
   * only sets the status and the body. An unexpected error is thrown straight
   * through and leaves the cookie alone, so a database blip does not sign
   * anyone out.
   *
   * The access token travels in the `Authorization` header rather than the
   * body, so a refresh looks like every other authenticated call to anything
   * sitting in front of this — a proxy log, a WAF rule, the browser's own
   * devtools.
   */
  @Public()
  @Post('staff/refresh')
  @UseGuards(TrustedOriginGuard)
  @Throttle(STAFF_SESSION_THROTTLE)
  async refreshStaff(
    @CurrentTenant('slug') tenantSlug: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const outcome = await this.identity.refreshStaffSession({
      accessToken: bearer(request),
      tenantSlug,
      readCookie: (name) => readCookie(request, name),
    });

    if (!outcome.ok) {
      if (outcome.clearCookie) clearStaffRefreshCookie(response, outcome.clearCookie);
      throw outcome.error;
    }

    setStaffRefreshCookie(response, outcome.grant.refresh.cookieName, outcome.grant.refresh);
    return outcome.grant.session;
  }

  /**
   * Ends this tab's sign-in on the server: the refresh family is revoked, which
   * stops both the cookie and — through `sid` in the guard — the access token.
   *
   * `@Public()` for the same reason as refresh: a clerk signing out after lunch
   * holds an expired token, and must still be able to end the session behind
   * it. Answers 200 with the same body whether or not there was anything to
   * end — no binding, no cookie, a family already revoked — because the portal
   * clears its own storage either way, and a sign-out that reports failure for
   * a session that is already over is one the user cannot finish.
   */
  @Public()
  @Post('staff/logout')
  @HttpCode(200)
  @UseGuards(TrustedOriginGuard)
  @Throttle(STAFF_SESSION_THROTTLE)
  async logoutStaff(
    @CurrentTenant('slug') tenantSlug: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.identity.logoutStaff({
      accessToken: bearer(request),
      tenantSlug,
      readCookie: (name) => readCookie(request, name),
    });

    if (result.clearCookie) clearStaffRefreshCookie(response, result.clearCookie);
    return { signedOut: true };
  }

  /**
   * Enrolment is authenticated: an admin who has not yet set up TOTP can still
   * sign in only if their role does not require it, and a SUPER_ADMIN's first
   * secret is issued by a colleague who already has access (see seed.ts).
   * The session is not enough on its own (audit SEC-02): the body carries the
   * current password, and the current code while a factor is confirmed. The
   * own-account throttle, like the other routes that check a password.
   */
  @SelfService("a staff member's own second factor")
  @Post('staff/totp/enrol')
  @Throttle(OWN_ACCOUNT_THROTTLE)
  async beginTotpEnrolment(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentUser() user: SessionClaims,
    @Body(new ZodValidationPipe(totpReauthSchema)) body: TotpReauth,
  ) {
    return this.identity.beginTotpEnrolment(user.sub, tenantSlug, body);
  }

  @SelfService("a staff member's own second factor")
  @Post('staff/totp/confirm')
  async confirmTotpEnrolment(
    @CurrentUser() user: SessionClaims,
    @Body(new ZodValidationPipe(totpEnrolmentSchema)) body: { token: string },
  ) {
    await this.identity.confirmTotpEnrolment(user.sub, body.token);
    return { confirmed: true };
  }

  @SelfService("a staff member's own second factor")
  @Post('staff/totp/disable')
  @Throttle(OWN_ACCOUNT_THROTTLE)
  async disableTotp(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentUser() user: SessionClaims,
    @Body(new ZodValidationPipe(totpReauthSchema)) body: TotpReauth,
  ) {
    await this.identity.disableTotp(user.sub, tenantSlug, body);
    return { disabled: true };
  }

  /**
   * «أمان الحساب»: the caller's own staff account — email, role, and whether a
   * second factor is confirmed. Every staff role, because every staff member
   * has that screen; scoped by the token's `sub`, with no id in the path.
   */
  @Roles(...EVERY_STAFF_ROLE)
  @Get('staff/me')
  staffMe(@CurrentUser() user: SessionClaims) {
    return this.identity.staffSelf(user.sub);
  }

  @SelfService("the caller's own password")
  @Post('staff/change-password')
  @Throttle(OWN_ACCOUNT_THROTTLE)
  async changePassword(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentUser() user: SessionClaims,
    @Body(new ZodValidationPipe(changePasswordSchema))
    body: ChangePassword,
  ) {
    await this.identity.changeStaffPassword(user.sub, tenantSlug, body.currentPassword, body.newPassword);
    return { changed: true };
  }

  @SelfService("the caller's own email")
  @Post('staff/change-email')
  @Throttle(OWN_ACCOUNT_THROTTLE)
  async changeEmail(
    @CurrentTenant('slug') tenantSlug: string,
    @CurrentUser() user: SessionClaims,
    @Body(new ZodValidationPipe(changeEmailSchema))
    body: ChangeEmail,
  ) {
    const result = await this.identity.changeStaffEmail(user.sub, tenantSlug, body.newEmail, body.currentPassword);
    return result;
  }

  @SelfService("the caller's own reset email")
  @Post('staff/send-reset-password-email')
  async sendResetPasswordEmail(
    @CurrentUser() user: SessionClaims,
    @Body(new ZodValidationPipe(sendResetPasswordEmailSchema)) body: SendResetPasswordEmail,
  ) {
    return this.identity.sendStaffPasswordResetEmail(user.sub, body.redirectTo);
  }

  /**
   * Public: reached from the reset-password landing page, before any session
   * exists. `accessToken` is the token this service signed into the reset
   * link it mailed — not a session, and not a third party's. It names the
   * account and carries the `tokenVersion` current when it was minted, so it
   * expires, it is single-use, and nothing here is resolved from anything the
   * caller chose; see `IdentityService.confirmStaffPasswordReset`.
   */
  @Public()
  @Post('staff/confirm-password-reset')
  @Throttle({
    default: {
      limit: APP_CONFIG.throttle.staffLogin.limit,
      ttl: APP_CONFIG.throttle.staffLogin.ttlSeconds * 1000,
    },
  })
  async confirmPasswordReset(
    @Body(new ZodValidationPipe(confirmPasswordResetSchema))
    body: ConfirmPasswordReset,
  ) {
    await this.identity.confirmStaffPasswordReset(body.accessToken, body.newPassword);
    return { confirmed: true };
  }

  // ───────────────────────────  Citizens  ───────────────────────────

  @Public()
  @Post('citizen/otp/request')
  @Throttle({
    default: {
      limit: APP_CONFIG.throttle.otpRequest.limit,
      ttl: APP_CONFIG.throttle.otpRequest.ttlSeconds * 1000,
    },
  })
  async requestOtp(
    @Body(new ZodValidationPipe(requestOtpSchema)) body: { phone: string; attempt: number },
  ) {
    const result = await this.identity.requestOtp(body.phone, body.attempt);

    return {
      // Never echo whether the phone is known — that would turn this endpoint
      // into a way to test which numbers have registered with the municipality.
      sent: true,
      /**
       * Whether the login page should ask for a code at all. Reported rather
       * than assumed by the client: the switch lives in the server's
       * environment, and a page guessing wrong either strands the citizen on a
       * code screen no SMS will ever answer, or skips a step that is still
       * enforced.
       */
      otpRequired: this.identity.otpRequired,
      channel: result.channel,
      expiresAt: result.expiresAt.toISOString(),
      resendAvailableAt: result.resendAvailableAt.toISOString(),
      ...(result.devCode ? { devCode: result.devCode } : {}),
    };
  }

  @Public()
  @Post('citizen/otp/verify')
  @Throttle({
    default: {
      limit: APP_CONFIG.throttle.otpVerify.limit,
      ttl: APP_CONFIG.throttle.otpVerify.ttlSeconds * 1000,
    },
  })
  async verifyOtp(
    @CurrentTenant('slug') tenantSlug: string,
    @Body(new ZodValidationPipe(verifyOtpSchema))
    body: { phone: string; code?: string; citizenId?: string },
    @Req() request: Request,
  ) {
    return this.identity.verifyOtp({
      tenantSlug,
      phone: body.phone,
      code: body.code,
      citizenId: body.citizenId,
      context: { ip: request.ip, userAgent: request.header('user-agent') },
    });
  }

  /**
   * Sign-in by رقم مرجعي + phone, for the payments portal.
   *
   * Rate-limited like the staff login rather than like the OTP request: this
   * one *is* the credential check, so it is the endpoint worth guessing at.
   */
  @Public()
  @Post('citizen/reference/login')
  @Throttle({
    default: {
      limit: APP_CONFIG.throttle.staffLogin.limit,
      ttl: APP_CONFIG.throttle.staffLogin.ttlSeconds * 1000,
    },
  })
  async loginByReference(
    @CurrentTenant('slug') tenantSlug: string,
    @Body(new ZodValidationPipe(referenceLoginSchema))
    body: ReferenceLogin,
    @Req() request: Request,
  ) {
    return this.identity.loginByReference({
      tenantSlug,
      referenceNumber: body.referenceNumber,
      phone: body.phone,
      context: { ip: request.ip, userAgent: request.header('user-agent') },
    });
  }

  /**
   * Sign-in by رقم مرجعي alone — the citizen landing page.
   *
   * Throttled harder than any other route here: 5 attempts a minute, as the
   * two-factor version gets, is sized for someone mistyping their own number.
   * This one is the whole credential, so it is the only endpoint where a
   * patient attacker with a list is a realistic shape of attack — and at this
   * rate, the reference's 2³⁰ suffix space is unreachable by orders of
   * magnitude.
   */
  @Public()
  @Post('citizen/reference/open')
  @Throttle({
    default: {
      limit: APP_CONFIG.throttle.referenceOnlyLogin.limit,
      ttl: APP_CONFIG.throttle.referenceOnlyLogin.ttlSeconds * 1000,
    },
  })
  async openByReference(
    @CurrentTenant('slug') tenantSlug: string,
    @Body(new ZodValidationPipe(referenceOnlyLoginSchema))
    body: ReferenceOnlyLogin,
    @Req() request: Request,
  ) {
    return this.identity.loginByReferenceOnly({
      tenantSlug,
      referenceNumber: body.referenceNumber,
      context: { ip: request.ip, userAgent: request.header('user-agent') },
    });
  }

  /**
   * «تسجيل الخروج» on the portal, ended on the server (task S14): every
   * session the citizen holds stops working, not only the one in this
   * browser. The citizen's own, by `user.sub`, with no id to choose — a
   * reviewed self-service route (`route-inventory.spec.ts`). Answers the same
   * whatever there was to end, so the portal clears its storage either way.
   */
  @SelfService('a citizen ending their own sessions; refuses staff')
  @Post('citizen/logout')
  @HttpCode(200)
  @Throttle(OWN_ACCOUNT_THROTTLE)
  async logoutCitizen(@CurrentUser() user: SessionClaims) {
    if (user.kind !== 'CITIZEN') {
      throw new ForbiddenError({
        code: 'CITIZENS_ONLY',
        message: 'This is available to citizens only.',
      });
    }
    await this.identity.logoutCitizen(user.sub);
    return { signedOut: true };
  }

  // ────────────────────────────  Shared  ────────────────────────────

  /** Lets the frontend confirm a stored token is still valid on page load. */
  @SelfService('who the caller is')
  @Get('me')
  me(@CurrentUser() user: SessionClaims) {
    return { id: user.sub, kind: user.kind, role: user.role, tenantSlug: user.tenantSlug };
  }
}
