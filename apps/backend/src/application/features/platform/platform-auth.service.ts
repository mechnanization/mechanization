import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import type { PlatformLoginInput, PlatformOperatorSelf, PlatformSession } from '@mechanization/shared-schemas';
import {
  PASSWORD_HASHER,
  PLATFORM_AUDIT_REPOSITORY,
  PLATFORM_OPERATOR_REPOSITORY,
  TOTP_SECRET_CIPHER,
  TOTP_SERVICE,
} from '../../../domain/interfaces/base-repository.interface';
import type { PasswordHasher, TotpService } from '../../../domain/interfaces/otp-repository.interface';
import type {
  PlatformAuditRepository,
  PlatformOperatorRepository,
  PlatformOperatorRow,
  TotpSecretCipher,
} from '../../../domain/interfaces/platform-auth.interface';
import { ForbiddenError, UnauthorizedError } from '../../common/exceptions';
import { APP_CONFIG } from '../../common/app.config';
import { IssuedPlatformRefreshToken, PlatformRefreshTokenService } from './platform-refresh-token.service';
import { PLATFORM_JWT, durationSeconds, signPlatformToken, verifyPlatformToken } from './platform-session-token';

/** Who is asking, for the audit row only. */
export interface PlatformClient {
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** What a sign-in or a refresh produces: the body the console reads, and the token its cookie carries. */
export interface PlatformSignIn {
  session: PlatformSession;
  refresh: IssuedPlatformRefreshToken;
}

/** Every wrong part of a sign-in gets this, never a word about which part it was. */
function loginInvalid(): UnauthorizedError {
  return new UnauthorizedError({ code: 'PLATFORM_LOGIN_INVALID', message: 'Operator sign-in refused' });
}

function sessionInvalid(): UnauthorizedError {
  return new UnauthorizedError({ code: 'SESSION_INVALID', message: 'Invalid or expired session' });
}

/** As the staff sign-in words it: the minutes left, rounded up. Only ever after a right password. */
function totpLocked(until: Date, now: Date): ForbiddenError {
  return new ForbiddenError({
    code: 'TOTP_LOCKED',
    message: 'Too many wrong TOTP codes; the operator account is locked for a while',
    params: { minutes: Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 60_000)) },
  });
}

/**
 * The platform operator's sign-in and sessions (docs/platform-admin-plan.md §4.4).
 *
 * One step: email, password and the current TOTP code together, and one refusal,
 * `PLATFORM_LOGIN_INVALID`, for every wrong part, an unknown email included (whose
 * password is still checked against a throwaway hash, so the answer takes as long).
 * The one exception is the lockout, which the staff sign-in also names, and only
 * after a right password: the person who reached it holds the password.
 *
 * The TOTP rules are the staff ones (`IdentityService.acceptTotpCode`): the code's
 * own step is burned once, and `APP_CONFIG.totp.maxFailures` wrong codes in a row
 * lock the second factor for `lockSeconds`. The secret is decrypted for the check
 * and never kept.
 *
 * Every request reads the operator and the family's root from the registry, with
 * no cache (`authenticate`): there is one operator and few requests, so disabling
 * one, bumping their `tokenVersion` or signing out stops the next request on every
 * process at once.
 *
 * Every sign-in, refusal, lockout, sign-out and ended session is a row of
 * `platform_audit_log`. Nothing the person typed is in it.
 */
@Injectable()
export class PlatformAuthService {
  private dummyHash: Promise<string> | null = null;

  constructor(
    @Inject(PLATFORM_OPERATOR_REPOSITORY) private readonly operators: PlatformOperatorRepository,
    @Inject(PLATFORM_AUDIT_REPOSITORY) private readonly audit: PlatformAuditRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(TOTP_SERVICE) private readonly totp: TotpService,
    @Inject(TOTP_SECRET_CIPHER) private readonly cipher: TotpSecretCipher,
    @Inject(PLATFORM_JWT) private readonly jwt: JwtService | null,
    private readonly refreshTokens: PlatformRefreshTokenService,
    private readonly config: ConfigService,
  ) {}

  /** Whether the realm is set up: both its secrets present. Otherwise every platform route is answered as missing. */
  isConfigured(): boolean {
    return this.jwt !== null && this.cipher.isConfigured();
  }

  async login(input: PlatformLoginInput, client: PlatformClient, now = new Date()): Promise<PlatformSignIn> {
    const operator = await this.operators.findByEmail(input.email);
    const passwordOk = operator
      ? await this.hasher.verify(input.password, operator.passwordHash)
      : (await this.hasher.verify(input.password, await this.throwawayHash()), false);

    if (!operator || !passwordOk || operator.disabledAt || !operator.totpSecret || !operator.totpConfirmedAt) {
      await this.record('platform.login.refused', operator?.id ?? null, client, { reason: 'credentials' });
      throw loginInvalid();
    }

    if (operator.totpLockedUntil && operator.totpLockedUntil > now) throw totpLocked(operator.totpLockedUntil, now);

    const step = this.totp.matchStep(input.totpCode, this.cipher.decrypt(operator.totpSecret), now);
    if (step === null) {
      const { lockedUntil } = await this.operators.recordTotpFailure(operator.id, APP_CONFIG.totp, now);
      if (lockedUntil) {
        await this.record('platform.totp.locked', operator.id, client, { until: lockedUntil.toISOString() });
        throw totpLocked(lockedUntil, now);
      }
      await this.record('platform.login.refused', operator.id, client, { reason: 'code' });
      throw loginInvalid();
    }

    const outcome = await this.operators.recordTotpStep(operator.id, step, now);
    if (!outcome.accepted) {
      if (outcome.lockedUntil) throw totpLocked(outcome.lockedUntil, now);
      await this.record('platform.login.refused', operator.id, client, { reason: 'code-reused' });
      throw loginInvalid();
    }

    await this.operators.recordLogin(operator.id, now);
    const expiresAt = new Date(now.getTime() + this.seconds('PLATFORM_SESSION_TTL') * 1000);
    const refresh = await this.refreshTokens.issueFamily({
      operatorId: operator.id,
      tokenVersion: operator.tokenVersion,
      expiresAt,
    });
    await this.record('platform.login', operator.id, client, { familyId: refresh.familyId });
    return { session: this.sessionFor(operator, refresh, now), refresh };
  }

  /**
   * Exchanges the refresh cookie for a new access token and a new cookie. Refused
   * once the family is revoked or past its cap, once the operator is disabled or
   * their `tokenVersion` has moved, and once the presented token is older than the
   * idle limit (`PLATFORM_SESSION_IDLE_TTL`): a console left open ends on its own.
   */
  async refresh(token: string | undefined, client: PlatformClient, now = new Date()): Promise<PlatformSignIn> {
    const row = token ? await this.refreshTokens.find(token) : null;
    if (!row) throw sessionInvalid();

    const root = await this.refreshTokens.familyRoot(row.familyId);
    if (!root || root.revokedAt || root.expiresAt <= now) throw sessionInvalid();

    const idleMs = this.seconds('PLATFORM_SESSION_IDLE_TTL') * 1000;
    if (row.usedAt === null && now.getTime() - row.createdAt.getTime() > idleMs) {
      await this.refreshTokens.revokeFamily(row.familyId, now);
      await this.record('platform.session.idle', row.operatorId, client, { familyId: row.familyId });
      throw sessionInvalid();
    }

    const operator = await this.operators.findById(row.operatorId);
    if (!operator || operator.disabledAt || operator.tokenVersion !== row.tokenVersion) {
      await this.refreshTokens.revokeFamily(row.familyId, now);
      throw sessionInvalid();
    }

    const result = await this.refreshTokens.exchange(row, now);
    if (result.outcome === 'reused') {
      await this.record('platform.session.reused', operator.id, client, { familyId: row.familyId });
      throw sessionInvalid();
    }
    if (result.outcome === 'ended') throw sessionInvalid();
    return { session: this.sessionFor(operator, result.next, now), refresh: result.next };
  }

  /** Ends the session the cookie names. Never refuses: a missing or unknown cookie is already signed out. */
  async logout(token: string | undefined, client: PlatformClient, now = new Date()): Promise<void> {
    const row = token ? await this.refreshTokens.find(token) : null;
    if (!row) return;
    await this.refreshTokens.revokeFamily(row.familyId, now);
    await this.record('platform.logout', row.operatorId, client, { familyId: row.familyId });
  }

  /**
   * The operator behind an access token, read fresh, or `SESSION_INVALID`: a bad or
   * expired token, a disabled operator, a moved `tokenVersion`, or an ended family.
   */
  async authenticate(accessToken: string, now = new Date()): Promise<PlatformOperatorSelf> {
    if (!this.jwt) throw sessionInvalid();
    let claims;
    try {
      claims = verifyPlatformToken(this.jwt, accessToken);
    } catch {
      throw sessionInvalid();
    }

    const operator = await this.operators.findById(claims.sub);
    if (!operator || operator.disabledAt || operator.tokenVersion !== claims.tokenVersion) throw sessionInvalid();

    const root = await this.refreshTokens.familyRoot(claims.sid);
    if (!root || root.revokedAt || root.expiresAt <= now || root.operatorId !== operator.id) throw sessionInvalid();

    return selfOf(operator);
  }

  /** The access token for a family: its own lifetime, never past the family's cap. */
  private sessionFor(operator: PlatformOperatorRow, refresh: IssuedPlatformRefreshToken, now: Date): PlatformSession {
    if (!this.jwt) throw sessionInvalid();
    const capSeconds = Math.floor((refresh.expiresAt.getTime() - now.getTime()) / 1000);
    const expiresIn = Math.max(1, Math.min(this.seconds('PLATFORM_JWT_TTL'), capSeconds));
    return {
      accessToken: signPlatformToken(this.jwt, { sub: operator.id, tokenVersion: operator.tokenVersion, sid: refresh.familyId }, expiresIn),
      expiresAt: new Date(now.getTime() + expiresIn * 1000).toISOString(),
      operator: selfOf(operator),
    };
  }

  private seconds(name: 'PLATFORM_JWT_TTL' | 'PLATFORM_SESSION_IDLE_TTL' | 'PLATFORM_SESSION_TTL'): number {
    return durationSeconds(this.config.getOrThrow<string>(name));
  }

  /** A hash of nothing anyone knows, made once with the real cost, so an unknown email takes a password check's time. */
  private throwawayHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash(randomBytes(24).toString('base64url'));
    return this.dummyHash;
  }

  private async record(action: string, operatorId: string | null, client: PlatformClient, after: Record<string, unknown>) {
    await this.audit.record({
      operatorId,
      action,
      entityType: 'PlatformOperator',
      entityId: operatorId,
      after,
      ipAddress: client.ipAddress ?? null,
      userAgent: client.userAgent ? client.userAgent.slice(0, 500) : null,
    });
  }
}

function selfOf(operator: PlatformOperatorRow): PlatformOperatorSelf {
  return { id: operator.id, email: operator.email, displayName: operator.displayName };
}
