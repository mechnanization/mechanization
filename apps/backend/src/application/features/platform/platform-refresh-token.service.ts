import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { PLATFORM_REFRESH_TOKEN_REPOSITORY } from '../../../domain/interfaces/base-repository.interface';
import {
  NewPlatformRefreshToken,
  PlatformRefreshTokenRepository,
  PlatformRefreshTokenRow,
} from '../../../domain/interfaces/platform-auth.interface';

/** The label the refresh key is derived under. Bump the suffix to void every outstanding operator refresh token. */
const REFRESH_KEY_LABEL = 'platform-refresh.v1';

/** As for staff: a refresh whose answer was lost may be presented again, three times at most. */
const MAX_RETRIES_PER_TOKEN = 3;

/** 32 random bytes, base64url: a value that cannot be ours is refused before it costs a hash and a query. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{20,200}$/;
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A refresh token as it leaves the service: headed for the operator's cookie, and nowhere else. */
export interface IssuedPlatformRefreshToken {
  token: string;
  familyId: string;
  expiresAt: Date;
}

export type PlatformExchangeResult =
  | { outcome: 'rotated' | 'retried'; next: IssuedPlatformRefreshToken }
  /** The chain had moved past this token, or its retries ran out: the family is revoked. */
  | { outcome: 'reused'; revoked: number }
  /** The family was revoked or expired meanwhile, or the row cannot be exchanged. */
  | { outcome: 'ended' };

/**
 * The platform operator's refresh tokens: `StaffRefreshTokenService`'s rotation,
 * decision for decision, over `platform_refresh_tokens`. Read that class for why
 * each branch is what it is; the rule is the same:
 *
 * **A token can be exchanged again only while nothing it produced has been used,
 * at most three times; presenting a token after the chain has moved past it ends
 * the family.**
 *
 * What differs: the key is derived from `PLATFORM_JWT_SECRET`, not `JWT_SECRET`, so
 * the two realms' hashes and cookies never coincide; there is no «تذكّرني»; and no
 * revocation cache to drop, because the operator's guard reads the registry on
 * every request (docs/platform-admin-plan.md §4.2). Kept a copy rather than shared
 * with the staff class on purpose: generalising it would reach into the staff
 * sign-in, which this change does not touch.
 */
@Injectable()
export class PlatformRefreshTokenService {
  private readonly logger = new Logger(PlatformRefreshTokenService.name);

  constructor(
    @Inject(PLATFORM_REFRESH_TOKEN_REPOSITORY)
    private readonly repository: PlatformRefreshTokenRepository,
    private readonly config: ConfigService,
  ) {}

  /** HMAC(PLATFORM_JWT_SECRET, label): a copy of the table is not a list to test stolen cookies against. */
  private refreshKey(): Buffer {
    return createHmac('sha256', this.config.getOrThrow<string>('PLATFORM_JWT_SECRET'))
      .update(REFRESH_KEY_LABEL)
      .digest();
  }

  private hash(token: string): string {
    return createHmac('sha256', this.refreshKey()).update(token).digest('hex');
  }

  /** Starts a family: the root row, whose id is the family's and the access token's `sid`. */
  async issueFamily(input: { operatorId: string; tokenVersion: number; expiresAt: Date }): Promise<IssuedPlatformRefreshToken> {
    const familyId = randomUUID();
    const token = mintToken();
    await this.repository.create({
      id: familyId,
      operatorId: input.operatorId,
      familyId,
      parentId: null,
      tokenHash: this.hash(token),
      tokenVersion: input.tokenVersion,
      expiresAt: input.expiresAt,
    });
    return { token, familyId, expiresAt: input.expiresAt };
  }

  /** The row a presented token names, or null, a malformed token included. */
  async find(token: string): Promise<PlatformRefreshTokenRow | null> {
    if (!TOKEN_SHAPE.test(token)) return null;
    return this.repository.findByHash(this.hash(token));
  }

  /** The family's root, whose `revokedAt` and `expiresAt` speak for the whole family. */
  async familyRoot(familyId: string): Promise<PlatformRefreshTokenRow | null> {
    if (!UUID_SHAPE.test(familyId)) return null;
    const root = await this.repository.findById(familyId);
    return root && root.familyId === familyId ? root : null;
  }

  /** Exchanges a presented token for its successor, or decides it is a reuse (see the staff class). */
  async exchange(presented: PlatformRefreshTokenRow, now = new Date()): Promise<PlatformExchangeResult> {
    let row: PlatformRefreshTokenRow | null = presented;

    for (let pass = 0; pass < 3 && row; pass++) {
      if (row.supersededAt) {
        const parent = row.parentId ? await this.repository.findById(row.parentId) : null;
        if (!parent) return { outcome: 'ended' };
        return this.retryFrom(parent, now);
      }

      if (row.usedAt === null) {
        const next = this.successorOf(row);
        if (await this.repository.rotate(row.id, next.row, now)) {
          return { outcome: 'rotated', next: { token: next.token, familyId: row.familyId, expiresAt: row.expiresAt } };
        }
        row = await this.repository.findById(row.id);
        if (!row || row.revokedAt || row.expiresAt <= now) return { outcome: 'ended' };
        continue;
      }

      return this.retryFrom(row, now);
    }

    return { outcome: 'ended' };
  }

  async revokeFamily(familyId: string, now = new Date()): Promise<number> {
    return this.repository.revokeFamily(familyId, now);
  }

  private async retryFrom(parent: PlatformRefreshTokenRow, now: Date): Promise<PlatformExchangeResult> {
    const next = this.successorOf(parent);
    const result = await this.repository.retry(parent.id, next.row, now, MAX_RETRIES_PER_TOKEN);

    if (result.kind === 'minted') {
      // Never the token, which would make the log a place to steal a session from.
      this.logger.warn(`Operator refresh retried: operator ${parent.operatorId}, family ${parent.familyId}`);
      return { outcome: 'retried', next: { token: next.token, familyId: parent.familyId, expiresAt: parent.expiresAt } };
    }
    if (result.kind === 'descendant-used') return this.reuse(parent, now);

    const fresh = await this.repository.findById(parent.id);
    if (!fresh || fresh.revokedAt) return { outcome: 'ended' };
    if (fresh.retryCount >= MAX_RETRIES_PER_TOKEN) return this.reuse(parent, now);
    return { outcome: 'ended' };
  }

  private async reuse(row: PlatformRefreshTokenRow, now: Date): Promise<PlatformExchangeResult> {
    const revoked = await this.revokeFamily(row.familyId, now);
    this.logger.warn(`Operator refresh token reuse: operator ${row.operatorId}, family ${row.familyId} ended`);
    return { outcome: 'reused', revoked };
  }

  /** The next token in `row`'s chain; `expiresAt` inherited, so the session cap never moves. */
  private successorOf(row: PlatformRefreshTokenRow): { token: string; row: NewPlatformRefreshToken } {
    const token = mintToken();
    return {
      token,
      row: {
        operatorId: row.operatorId,
        familyId: row.familyId,
        parentId: row.id,
        tokenHash: this.hash(token),
        tokenVersion: row.tokenVersion,
        expiresAt: row.expiresAt,
      },
    };
  }
}

/** 256 bits: guessing one is not a threat model. */
function mintToken(): string {
  return randomBytes(32).toString('base64url');
}
