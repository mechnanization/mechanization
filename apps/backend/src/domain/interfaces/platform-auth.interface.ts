import type { TotpStepOutcome } from './user-repository.interface';

/**
 * The platform operator's realm (docs/platform-admin-plan.md §4): ports over the
 * registry, which application code may not reach directly (`RegistryPrismaService`
 * is not on its list of infrastructure imports).
 */

/**
 * One row of `platform_operators`. `totpSecret` is the cipher's output, never the
 * secret itself (`TotpSecretCipher`).
 */
export interface PlatformOperatorRow {
  id: string;
  email: string;
  emailNormalized: string;
  displayName: string;
  passwordHash: string;
  totpSecret: string | null;
  totpConfirmedAt: Date | null;
  totpFailedAttempts: number;
  totpLockedUntil: Date | null;
  tokenVersion: number;
  disabledAt: Date | null;
}

export interface NewPlatformOperator {
  email: string;
  displayName: string;
  passwordHash: string;
  /** Already encrypted. An operator is only ever created with a confirmed factor. */
  totpSecret: string;
  totpConfirmedAt: Date;
}

export interface PlatformOperatorRepository {
  findById(id: string): Promise<PlatformOperatorRow | null>;
  /** By `lower(btrim(email))`, the unique sign-in key. */
  findByEmail(email: string): Promise<PlatformOperatorRow | null>;
  create(input: NewPlatformOperator): Promise<PlatformOperatorRow>;
  /** As the staff `UserRepository.recordTotpFailure`: atomic count, conditional lock. */
  recordTotpFailure(id: string, policy: { maxFailures: number; lockSeconds: number }, now: Date): Promise<{ lockedUntil: Date | null }>;
  /** As the staff `UserRepository.recordTotpStep`: burns the code's step, once, and clears the count. */
  recordTotpStep(id: string, step: number, now: Date): Promise<TotpStepOutcome>;
  recordLogin(id: string, now: Date): Promise<void>;
}

/**
 * One row of `platform_refresh_tokens`: the staff rotation (a family per sign-in,
 * a compare-and-set exchange, retries of a lost answer) without «تذكّرني».
 */
export interface PlatformRefreshTokenRow {
  id: string;
  operatorId: string;
  familyId: string;
  parentId: string | null;
  tokenHash: string;
  tokenVersion: number;
  expiresAt: Date;
  createdAt: Date;
  usedAt: Date | null;
  supersededAt: Date | null;
  retryCount: number;
  revokedAt: Date | null;
}

export interface NewPlatformRefreshToken {
  /** Given only for a root, whose id must equal its `familyId`. */
  id?: string;
  operatorId: string;
  familyId: string;
  parentId: string | null;
  tokenHash: string;
  tokenVersion: number;
  expiresAt: Date;
}

export type PlatformRetryResult =
  | { kind: 'minted'; child: PlatformRefreshTokenRow }
  | { kind: 'descendant-used' }
  | { kind: 'blocked' };

/** The same contract as `StaffRefreshTokenRepository`: see it for the transactions `rotate` and `retry` are. */
export interface PlatformRefreshTokenRepository {
  create(input: NewPlatformRefreshToken): Promise<PlatformRefreshTokenRow>;
  findById(id: string): Promise<PlatformRefreshTokenRow | null>;
  findByHash(tokenHash: string): Promise<PlatformRefreshTokenRow | null>;
  rotate(parentId: string, child: NewPlatformRefreshToken, at: Date): Promise<PlatformRefreshTokenRow | null>;
  retry(parentId: string, child: NewPlatformRefreshToken, at: Date, maxRetries: number): Promise<PlatformRetryResult>;
  revokeFamily(familyId: string, at: Date): Promise<number>;
}

/**
 * One row of `platform_audit_log`. Registry fields only in `before` and `after`:
 * never a municipality's rows, a hash, a secret or anything a person typed into a
 * sign-in form.
 */
export interface PlatformAuditInput {
  operatorId: string | null;
  action: string;
  tenantId?: string | null;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** What the log may be narrowed to; `from` and `to` are instants (the day's bounds, already in Beirut). */
export interface PlatformAuditFilter {
  tenantId?: string;
  operatorId?: string;
  action?: string;
  from?: Date;
  /** Exclusive. */
  to?: Date;
  limit: number;
  offset: number;
}

/** One row of the log as the console reads it. The address and user agent are stored, not read (plan §8.6). */
export interface PlatformAuditRow {
  id: string;
  createdAt: Date;
  action: string;
  operator: { id: string; displayName: string } | null;
  tenant: { id: string; slug: string } | null;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
}

export interface PlatformAuditRepository {
  record(entry: PlatformAuditInput): Promise<void>;
  /** Newest first, ties by id. */
  page(filter: PlatformAuditFilter): Promise<{ items: PlatformAuditRow[]; total: number }>;
}

/**
 * The operator's TOTP secret at rest (docs/platform-admin-plan.md §4.4). A registry
 * dump or the production backup holds the ciphertext; only the server's key opens it.
 */
export interface TotpSecretCipher {
  /** Whether a key is configured. Without one the realm is off and nothing is encrypted. */
  isConfigured(): boolean;
  encrypt(secret: string): string;
  /** Throws on a value it did not produce, or one changed since. */
  decrypt(stored: string): string;
}
