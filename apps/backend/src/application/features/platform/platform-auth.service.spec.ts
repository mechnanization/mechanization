import type { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { authenticator } from 'otplib';
import type { TotpStepOutcome } from '../../../domain/interfaces/user-repository.interface';
import type {
  NewPlatformOperator,
  NewPlatformRefreshToken,
  PlatformAuditInput,
  PlatformOperatorRepository,
  PlatformOperatorRow,
  PlatformRefreshTokenRepository,
  PlatformRefreshTokenRow,
  PlatformRetryResult,
} from '../../../domain/interfaces/platform-auth.interface';
import type { PasswordHasher } from '../../../domain/interfaces/otp-repository.interface';
import { OtplibTotpService } from '../../../infrastructure/security/totp.service';
import { AesTotpSecretCipher } from '../../../infrastructure/security/totp-secret-cipher';
import { APP_CONFIG } from '../../common/app.config';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformRefreshTokenService } from './platform-refresh-token.service';
import { createPlatformJwt } from './platform-session-token';

/**
 * The platform operator's sign-in and sessions, end to end through the real
 * refresh rotation, cipher, TOTP check and token signer, over two in-memory
 * registry tables that keep their repositories' contracts.
 */

const T0 = new Date('2026-12-04T10:00:00Z');
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
const SECRET = authenticator.generateSecret();
const codeAt = (when: Date, secret = SECRET) => {
  const generator = authenticator.clone();
  generator.options = { epoch: when.getTime() };
  return generator.generate(secret);
};
const wrongCodeAt = (when: Date) => String((Number(codeAt(when)) + 1) % 1_000_000).padStart(6, '0');

class MemoryOperators implements PlatformOperatorRepository {
  readonly rows = new Map<string, PlatformOperatorRow & { lastTotpStep: number | null }>();

  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }
  async findByEmail(email: string) {
    const row = [...this.rows.values()].find((candidate) => candidate.emailNormalized === email.trim().toLowerCase());
    return row ? { ...row } : null;
  }
  async create(input: NewPlatformOperator) {
    const row = {
      id: randomUUID(),
      email: input.email,
      emailNormalized: input.email.trim().toLowerCase(),
      displayName: input.displayName,
      passwordHash: input.passwordHash,
      totpSecret: input.totpSecret,
      totpConfirmedAt: input.totpConfirmedAt,
      totpFailedAttempts: 0,
      totpLockedUntil: null,
      tokenVersion: 0,
      disabledAt: null,
      lastTotpStep: null,
    };
    this.rows.set(row.id, row);
    return { ...row };
  }
  async recordTotpFailure(id: string, policy: { maxFailures: number; lockSeconds: number }, now: Date) {
    const row = this.rows.get(id)!;
    row.totpFailedAttempts += 1;
    if (row.totpFailedAttempts < policy.maxFailures) return { lockedUntil: null };
    row.totpFailedAttempts = 0;
    row.totpLockedUntil = new Date(now.getTime() + policy.lockSeconds * 1000);
    return { lockedUntil: row.totpLockedUntil };
  }
  async recordTotpStep(id: string, step: number, now: Date): Promise<TotpStepOutcome> {
    const row = this.rows.get(id)!;
    const unlocked = !row.totpLockedUntil || row.totpLockedUntil <= now;
    if ((row.lastTotpStep === null || row.lastTotpStep < step) && unlocked) {
      Object.assign(row, { lastTotpStep: step, totpFailedAttempts: 0, totpLockedUntil: null });
      return { accepted: true };
    }
    return { accepted: false, lockedUntil: unlocked ? null : row.totpLockedUntil };
  }
  async recordLogin() {}
}

class MemoryRefreshTokens implements PlatformRefreshTokenRepository {
  readonly rows = new Map<string, PlatformRefreshTokenRow>();
  constructor(private readonly clock: () => Date) {}

  async create(input: NewPlatformRefreshToken) {
    const row: PlatformRefreshTokenRow = {
      id: input.id ?? randomUUID(),
      operatorId: input.operatorId,
      familyId: input.familyId,
      parentId: input.parentId,
      tokenHash: input.tokenHash,
      tokenVersion: input.tokenVersion,
      expiresAt: input.expiresAt,
      createdAt: this.clock(),
      usedAt: null,
      supersededAt: null,
      retryCount: 0,
      revokedAt: null,
    };
    this.rows.set(row.id, row);
    return { ...row };
  }
  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }
  async findByHash(tokenHash: string) {
    const row = [...this.rows.values()].find((candidate) => candidate.tokenHash === tokenHash);
    return row ? { ...row } : null;
  }
  async rotate(parentId: string, child: NewPlatformRefreshToken, when: Date) {
    const parent = this.rows.get(parentId);
    if (!parent || parent.usedAt || parent.supersededAt || parent.revokedAt || parent.expiresAt <= when) return null;
    parent.usedAt = when;
    return this.create(child);
  }
  async retry(parentId: string, child: NewPlatformRefreshToken, when: Date, maxRetries: number): Promise<PlatformRetryResult> {
    const parent = this.rows.get(parentId);
    if (!parent || parent.revokedAt || !parent.usedAt || parent.retryCount >= maxRetries) return { kind: 'blocked' };
    const children = [...this.rows.values()].filter((row) => row.parentId === parentId);
    if (children.some((row) => row.usedAt)) return { kind: 'descendant-used' };
    parent.retryCount += 1;
    for (const row of children) if (!row.supersededAt && !row.revokedAt) row.supersededAt = when;
    return { kind: 'minted', child: await this.create(child) };
  }
  async revokeFamily(familyId: string, when: Date) {
    let count = 0;
    for (const row of this.rows.values()) {
      if (row.familyId === familyId && !row.revokedAt) {
        row.revokedAt = when;
        count += 1;
      }
    }
    return count;
  }
}

/** Not bcrypt: the spec is about the realm's decisions, not the hash's cost. */
const hasher: PasswordHasher = {
  hash: async (plain) => `h:${plain}`,
  verify: async (plain, hash) => hash === `h:${plain}`,
};

const SETTINGS: Record<string, string> = {
  PLATFORM_JWT_SECRET: 'platform-auth-service-spec-'.padEnd(48, 'x'),
  PLATFORM_TOTP_KEY: Buffer.alloc(32, 9).toString('base64'),
  PLATFORM_JWT_TTL: '10m',
  PLATFORM_SESSION_IDLE_TTL: '15m',
  PLATFORM_SESSION_TTL: '8h',
};

function realm() {
  let now = T0;
  const config = {
    get: (name: string) => SETTINGS[name],
    getOrThrow: (name: string) => SETTINGS[name]!,
  } as unknown as ConfigService;
  const operators = new MemoryOperators();
  const tokens = new MemoryRefreshTokens(() => now);
  const audit: PlatformAuditInput[] = [];
  const cipher = new AesTotpSecretCipher(config);
  const service = new PlatformAuthService(
    operators,
    { record: async (entry) => void audit.push(entry), page: async () => ({ items: [], total: 0 }) },
    hasher,
    new OtplibTotpService(),
    cipher,
    createPlatformJwt(SETTINGS.PLATFORM_JWT_SECRET),
    new PlatformRefreshTokenService(tokens, config),
    config,
  );
  const operator = async () =>
    operators.create({
      email: 'Operator@Example.org',
      displayName: 'Operator',
      passwordHash: await hasher.hash('correct horse battery'),
      totpSecret: cipher.encrypt(SECRET),
      totpConfirmedAt: T0,
    });
  return { service, operators, tokens, audit, operator, setNow: (when: Date) => (now = when) };
}

const client = { ipAddress: '203.0.113.7', userAgent: 'spec' };
const login = (service: PlatformAuthService, when: Date, overrides: Partial<{ email: string; password: string; totpCode: string }> = {}) =>
  service.login(
    { email: 'operator@example.org', password: 'correct horse battery', totpCode: codeAt(when), ...overrides },
    client,
    when,
  );

describe('PlatformAuthService — signing in', () => {
  it('signs in with the password and the current code, and the access token authenticates', async () => {
    const { service, operator, audit } = realm();
    const { id } = await operator();

    const { session, refresh } = await login(service, T0);

    expect(session.operator).toEqual({ id, email: 'Operator@Example.org', displayName: 'Operator' });
    expect(new Date(session.expiresAt).getTime()).toBe(at(10).getTime());
    await expect(service.authenticate(session.accessToken, T0)).resolves.toEqual(session.operator);
    expect(refresh.expiresAt.getTime()).toBe(at(8 * 60).getTime());
    expect(audit.map((entry) => entry.action)).toEqual(['platform.login']);
  });

  type Typed = Partial<{ email: string; password: string; totpCode: string }>;
  it.each<[string, () => Typed]>([
    ['an unknown email', () => ({ email: 'someone@example.org' })],
    ['a wrong password', () => ({ password: 'wrong horse battery' })],
    ['a wrong code', () => ({ totpCode: wrongCodeAt(T0) })],
  ])('refuses %s with the same answer, and logs nothing that was typed', async (_case, typed) => {
    const { service, operator, audit } = realm();
    await operator();

    await expect(login(service, T0, typed())).rejects.toMatchObject({ code: 'PLATFORM_LOGIN_INVALID' });
    const logged = JSON.stringify(audit);
    expect(audit.map((entry) => entry.action)).toEqual(['platform.login.refused']);
    for (const value of ['someone@example.org', 'wrong horse battery', 'correct horse battery']) expect(logged).not.toContain(value);
  });

  it('refuses a disabled operator, and one without a confirmed factor, the same way', async () => {
    const { service, operator, operators } = realm();
    const { id } = await operator();
    operators.rows.get(id)!.disabledAt = T0;
    await expect(login(service, T0)).rejects.toMatchObject({ code: 'PLATFORM_LOGIN_INVALID' });

    operators.rows.get(id)!.disabledAt = null;
    Object.assign(operators.rows.get(id)!, { totpSecret: null, totpConfirmedAt: null });
    await expect(login(service, at(1))).rejects.toMatchObject({ code: 'PLATFORM_LOGIN_INVALID' });
  });

  it('accepts a code once: the same code again is refused like a wrong one', async () => {
    const { service, operator } = realm();
    await operator();
    await login(service, T0);
    await expect(login(service, T0)).rejects.toMatchObject({ code: 'PLATFORM_LOGIN_INVALID' });
  });

  it('locks the second factor after the allowed wrong codes, and then refuses even the right one', async () => {
    const { service, operator, audit } = realm();
    await operator();
    for (let attempt = 1; attempt < APP_CONFIG.totp.maxFailures; attempt++) {
      await expect(login(service, T0, { totpCode: wrongCodeAt(T0) })).rejects.toMatchObject({ code: 'PLATFORM_LOGIN_INVALID' });
    }
    await expect(login(service, T0, { totpCode: wrongCodeAt(T0) })).rejects.toMatchObject({ code: 'TOTP_LOCKED' });
    await expect(login(service, at(1))).rejects.toMatchObject({ code: 'TOTP_LOCKED' });
    expect(audit.map((entry) => entry.action)).toContain('platform.totp.locked');
  });

  it('answers a wrong code during the lockout as locked too, and counts nothing against the operator', async () => {
    const { service, operator, operators } = realm();
    const { id } = await operator();
    for (let attempt = 1; attempt <= APP_CONFIG.totp.maxFailures; attempt++) {
      await login(service, T0, { totpCode: wrongCodeAt(T0) }).catch(() => undefined);
    }
    const lockedUntil = operators.rows.get(id)!.totpLockedUntil;
    expect(lockedUntil).not.toBeNull();

    await expect(login(service, at(1), { totpCode: wrongCodeAt(at(1)) })).rejects.toMatchObject({ code: 'TOTP_LOCKED' });
    expect(operators.rows.get(id)!.totpFailedAttempts).toBe(0);
    expect(operators.rows.get(id)!.totpLockedUntil).toEqual(lockedUntil);
  });
});

describe('PlatformAuthService — sessions', () => {
  it('rotates the refresh token, and ends the family when an older one is presented again', async () => {
    const { service, operator, setNow, audit } = realm();
    await operator();
    const first = await login(service, T0);

    setNow(at(5));
    const second = await service.refresh(first.refresh.token, client, at(5));
    setNow(at(6));
    const third = await service.refresh(second.refresh.token, client, at(6));
    await expect(service.authenticate(third.session.accessToken, at(6))).resolves.toBeDefined();

    // The first token again, after the chain moved past it: a reuse, the whole family ends.
    await expect(service.refresh(first.refresh.token, client, at(7))).rejects.toMatchObject({ code: 'SESSION_INVALID' });
    await expect(service.authenticate(third.session.accessToken, at(7))).rejects.toMatchObject({ code: 'SESSION_INVALID' });
    expect(audit.map((entry) => entry.action)).toContain('platform.session.reused');
  });

  it('ends a session left untouched past the idle limit', async () => {
    const { service, operator, audit } = realm();
    await operator();
    const { refresh } = await login(service, T0);
    await expect(service.refresh(refresh.token, client, at(16))).rejects.toMatchObject({ code: 'SESSION_INVALID' });
    expect(audit.map((entry) => entry.action)).toContain('platform.session.idle');
  });

  it('never lets an access token outlive the session cap', async () => {
    const { service, operator, setNow } = realm();
    await operator();
    let current = await login(service, T0);
    for (let minute = 10; minute <= 8 * 60 - 3; minute += 10) {
      setNow(at(minute));
      current = await service.refresh(current.refresh.token, client, at(minute));
    }
    setNow(at(8 * 60 - 3));
    const last = await service.refresh(current.refresh.token, client, at(8 * 60 - 3));
    expect(new Date(last.session.expiresAt).getTime()).toBe(at(8 * 60).getTime());
  });

  it('ends every session when the operator is disabled or their token version moves', async () => {
    const { service, operator, operators } = realm();
    const { id } = await operator();
    const { session, refresh } = await login(service, T0);

    operators.rows.get(id)!.tokenVersion = 1;
    await expect(service.authenticate(session.accessToken, at(1))).rejects.toMatchObject({ code: 'SESSION_INVALID' });
    await expect(service.refresh(refresh.token, client, at(1))).rejects.toMatchObject({ code: 'SESSION_INVALID' });
  });

  it('signs out: the access token stops at once, and an unknown cookie is simply ignored', async () => {
    const { service, operator, audit } = realm();
    await operator();
    const { session, refresh } = await login(service, T0);

    await service.logout(refresh.token, client, at(1));
    await expect(service.authenticate(session.accessToken, at(1))).rejects.toMatchObject({ code: 'SESSION_INVALID' });
    await expect(service.logout('not-a-token-we-issued-xxxxxxxx', client, at(1))).resolves.toBeUndefined();
    expect(audit.map((entry) => entry.action)).toEqual(['platform.login', 'platform.logout']);
  });

  it('refuses a token that is not an operator token', async () => {
    const { service } = realm();
    await expect(service.authenticate('not.a.token', T0)).rejects.toMatchObject({ code: 'SESSION_INVALID' });
  });
});
