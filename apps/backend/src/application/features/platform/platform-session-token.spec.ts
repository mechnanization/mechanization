import { JwtService } from '@nestjs/jwt';
import { sessionSignOptions, verifySessionToken } from '../identity/session-token';
import {
  PLATFORM_TOKEN_AUDIENCE,
  PLATFORM_TOKEN_ISSUER,
  createPlatformJwt,
  durationSeconds,
  signPlatformToken,
  verifyPlatformToken,
} from './platform-session-token';

/**
 * An operator token and a staff or citizen token can never be taken for each other
 * (docs/platform-admin-plan.md §4.2): each wrong pairing fails on its own, whatever
 * else happens to match.
 */
const PLATFORM_SECRET = 'platform-session-token-spec-'.padEnd(48, 'p');
const STAFF_SECRET = 'staff-session-token-spec-'.padEnd(48, 's');
const CLAIMS = { sub: '11111111-1111-4111-8111-111111111111', tokenVersion: 0, sid: '22222222-2222-4222-8222-222222222222' };

const platform = createPlatformJwt(PLATFORM_SECRET)!;
const staff = new JwtService({ secret: STAFF_SECRET, signOptions: { algorithm: 'HS256' }, verifyOptions: { algorithms: ['HS256'] } });

describe('the platform operator token', () => {
  it('reads back what it signed', () => {
    expect(verifyPlatformToken(platform, signPlatformToken(platform, CLAIMS, 600))).toEqual({ ...CLAIMS, typ: 'platform-operator' });
  });

  it('refuses a staff session token: another secret', () => {
    const token = staff.sign({ sub: CLAIMS.sub, tenantSlug: 'albazourieh', kind: 'STAFF', role: 'SUPER_ADMIN', tokenVersion: 0 }, sessionSignOptions(600));
    expect(() => verifyPlatformToken(platform, token)).toThrow();
  });

  it('refuses a staff-shaped token even under its own secret: the issuer and audience are wrong', () => {
    const token = platform.sign({ ...CLAIMS, typ: 'platform-operator' }, sessionSignOptions(600));
    expect(() => verifyPlatformToken(platform, token)).toThrow(/audience|issuer/);
  });

  it('refuses a token without issuer and audience: they are required from the first token', () => {
    const token = platform.sign({ ...CLAIMS, typ: 'platform-operator' }, { algorithm: 'HS256', expiresIn: 600 });
    expect(() => verifyPlatformToken(platform, token)).toThrow();
  });

  it('refuses a token of another type, or one missing a claim', () => {
    const options = { algorithm: 'HS256' as const, issuer: PLATFORM_TOKEN_ISSUER, audience: PLATFORM_TOKEN_AUDIENCE, expiresIn: 600 };
    expect(() => verifyPlatformToken(platform, platform.sign({ ...CLAIMS, typ: 'staff' }, options))).toThrow(/Not a platform/);
    expect(() => verifyPlatformToken(platform, platform.sign({ sub: CLAIMS.sub, typ: 'platform-operator', tokenVersion: 0 }, options))).toThrow(
      /Not a platform/,
    );
  });

  it('refuses another algorithm', () => {
    const token = platform.sign(
      { ...CLAIMS, typ: 'platform-operator' },
      { algorithm: 'HS512', issuer: PLATFORM_TOKEN_ISSUER, audience: PLATFORM_TOKEN_AUDIENCE, expiresIn: 600 },
    );
    expect(() => verifyPlatformToken(platform, token)).toThrow();
  });

  it('is refused by the staff realm', () => {
    expect(() => verifySessionToken(staff, signPlatformToken(platform, CLAIMS, 600))).toThrow();
  });

  it('has no JwtService while the realm is not configured', () => {
    expect(createPlatformJwt(undefined)).toBeNull();
    expect(createPlatformJwt('')).toBeNull();
  });
});

describe('durationSeconds', () => {
  it.each([
    ['45s', 45],
    ['10m', 600],
    ['8h', 28_800],
    ['7d', 604_800],
  ])('reads %s', (value, seconds) => {
    expect(durationSeconds(value)).toBe(seconds);
  });

  it.each(['8 hours', '10', 'm', '1.5h'])('refuses %s', (value) => {
    expect(() => durationSeconds(value)).toThrow();
  });
});
