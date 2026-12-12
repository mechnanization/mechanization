import { JwtService } from '@nestjs/jwt';

/**
 * How the platform operator's access token is signed and read
 * (docs/platform-admin-plan.md §4.2). Every layer of it differs from a staff or
 * citizen session token, so neither can ever be taken for the other:
 *
 * - its own secret, `PLATFORM_JWT_SECRET` (`envSchema` refuses it equal to
 *   `JWT_SECRET`), held by a `JwtService` of its own, never the module's;
 * - its own issuer and audience, **required from the first token** (there is no old
 *   session to keep, unlike `session-token.ts`'s two-phase rollout);
 * - `typ: 'platform-operator'`, and no `tenantSlug`, `kind` or `role`.
 *
 * A staff token presented here fails the signature; were the secrets ever the same,
 * it would still fail the audience and the `typ`. An operator token presented to
 * `JwtAuthGuard` fails `JWT_SECRET`'s signature, and carries no `tenantSlug`.
 */

/** The `JwtService` built for `PLATFORM_JWT_SECRET`, or null while the realm is not configured. */
export const PLATFORM_JWT = Symbol('PLATFORM_JWT');

const PLATFORM_TOKEN_ALGORITHM = 'HS256' as const;
export const PLATFORM_TOKEN_ISSUER = 'mechanization-platform';
export const PLATFORM_TOKEN_AUDIENCE = 'mechanization-platform-console';
const PLATFORM_TOKEN_TYPE = 'platform-operator' as const;

export interface PlatformClaims {
  /** The operator's id. */
  sub: string;
  typ: typeof PLATFORM_TOKEN_TYPE;
  /** `platform_operators.tokenVersion` when signed: a bump ends every session. */
  tokenVersion: number;
  /** The refresh family this token belongs to: signing out ends it. */
  sid: string;
}

/** A `JwtService` for the operator's tokens alone, or null when `PLATFORM_JWT_SECRET` is unset. */
export function createPlatformJwt(secret: string | undefined): JwtService | null {
  if (!secret) return null;
  return new JwtService({
    secret,
    signOptions: { algorithm: PLATFORM_TOKEN_ALGORITHM },
    verifyOptions: { algorithms: [PLATFORM_TOKEN_ALGORITHM] },
  });
}

export function signPlatformToken(
  jwt: JwtService,
  claims: Omit<PlatformClaims, 'typ'>,
  expiresInSeconds: number,
): string {
  return jwt.sign(
    { sub: claims.sub, typ: PLATFORM_TOKEN_TYPE, tokenVersion: claims.tokenVersion, sid: claims.sid },
    {
      algorithm: PLATFORM_TOKEN_ALGORITHM,
      issuer: PLATFORM_TOKEN_ISSUER,
      audience: PLATFORM_TOKEN_AUDIENCE,
      expiresIn: expiresInSeconds,
    },
  );
}

/**
 * The claims of a valid operator token, or throws. HS256 only, the issuer and
 * audience required (`jsonwebtoken` refuses a token missing either when they are
 * asked for), and the claims shaped as this file signs them.
 */
export function verifyPlatformToken(jwt: JwtService, token: string): PlatformClaims {
  const payload = jwt.verify<Record<string, unknown>>(token, {
    algorithms: [PLATFORM_TOKEN_ALGORITHM],
    issuer: PLATFORM_TOKEN_ISSUER,
    audience: PLATFORM_TOKEN_AUDIENCE,
  });
  if (
    payload.typ !== PLATFORM_TOKEN_TYPE ||
    typeof payload.sub !== 'string' ||
    typeof payload.sid !== 'string' ||
    !Number.isInteger(payload.tokenVersion)
  ) {
    throw new Error('Not a platform operator token');
  }
  return { sub: payload.sub, typ: PLATFORM_TOKEN_TYPE, tokenVersion: payload.tokenVersion as number, sid: payload.sid };
}

const UNIT_SECONDS: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86_400 };

/** `10m`, `8h`: the shape `envSchema` admits for the `PLATFORM_*_TTL` settings, in seconds. */
export function durationSeconds(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) throw new Error(`Not a duration: ${value}`);
  return Number(match[1]) * UNIT_SECONDS[match[2]!]!;
}
