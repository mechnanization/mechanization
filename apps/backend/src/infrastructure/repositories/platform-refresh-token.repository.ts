import { Injectable } from '@nestjs/common';
import type { PlatformRefreshToken } from '../../generated/registry-client';
import {
  NewPlatformRefreshToken,
  PlatformRefreshTokenRepository,
  PlatformRefreshTokenRow,
  PlatformRetryResult,
} from '../../domain/interfaces/platform-auth.interface';
import { RegistryPrismaService } from '../prisma/registry-prisma.service';

/** As `PrismaStaffRefreshTokenRepository`'s: a handful of single-row statements, failing well inside a refresh's wait. */
const EXCHANGE_TRANSACTION = { maxWait: 5_000, timeout: 10_000 } as const;

/** Thrown inside `retry` to roll back what it wrote. Private to this file. */
class RetryRefused extends Error {
  constructor(readonly outcome: 'descendant-used' | 'blocked') {
    super(outcome);
  }
}

/**
 * The operator's refresh tokens, in the registry. The same two transactions as
 * `PrismaStaffRefreshTokenRepository`, statement for statement, so the reasoning in
 * its class comment holds here unchanged: each exchange starts with a conditional
 * update of the row it exchanges, which takes that row's lock, so two requests
 * presenting one token queue and the second matches nothing.
 */
@Injectable()
export class PrismaPlatformRefreshTokenRepository implements PlatformRefreshTokenRepository {
  constructor(private readonly registry: RegistryPrismaService) {}

  async create(input: NewPlatformRefreshToken): Promise<PlatformRefreshTokenRow> {
    return toRow(await this.registry.platformRefreshToken.create({ data: toData(input) }));
  }

  async findById(id: string): Promise<PlatformRefreshTokenRow | null> {
    const row = await this.registry.platformRefreshToken.findUnique({ where: { id } });
    return row ? toRow(row) : null;
  }

  async findByHash(tokenHash: string): Promise<PlatformRefreshTokenRow | null> {
    const row = await this.registry.platformRefreshToken.findUnique({ where: { tokenHash } });
    return row ? toRow(row) : null;
  }

  async rotate(parentId: string, child: NewPlatformRefreshToken, at: Date): Promise<PlatformRefreshTokenRow | null> {
    return this.registry.$transaction(async (tx) => {
      const { count } = await tx.platformRefreshToken.updateMany({
        where: { id: parentId, usedAt: null, supersededAt: null, revokedAt: null, expiresAt: { gt: at } },
        data: { usedAt: at },
      });
      if (count !== 1) return null;
      return toRow(await tx.platformRefreshToken.create({ data: toData(child) }));
    }, EXCHANGE_TRANSACTION);
  }

  async retry(
    parentId: string,
    child: NewPlatformRefreshToken,
    at: Date,
    maxRetries: number,
  ): Promise<PlatformRetryResult> {
    try {
      return await this.registry.$transaction(async (tx) => {
        // (1) Claims one retry and takes the parent's row lock.
        const claimed = await tx.platformRefreshToken.updateMany({
          where: { id: parentId, revokedAt: null, usedAt: { not: null }, retryCount: { lt: maxRetries } },
          data: { retryCount: { increment: 1 } },
        });
        if (claimed.count !== 1) throw new RetryRefused('blocked');

        // (2) A used child means the chain went on without this caller.
        const usedChild = { parentId, usedAt: { not: null } };
        if (await tx.platformRefreshToken.findFirst({ where: usedChild, select: { id: true } })) {
          throw new RetryRefused('descendant-used');
        }

        // (3) The children nobody used are the answers that never arrived.
        await tx.platformRefreshToken.updateMany({
          where: { parentId, usedAt: null, supersededAt: null, revokedAt: null },
          data: { supersededAt: at },
        });

        // (4) A child rotated before (3) reached it shows up here as used.
        if (await tx.platformRefreshToken.findFirst({ where: usedChild, select: { id: true } })) {
          throw new RetryRefused('descendant-used');
        }

        // (5)
        const created = await tx.platformRefreshToken.create({ data: toData(child) });
        return { kind: 'minted' as const, child: toRow(created) };
      }, EXCHANGE_TRANSACTION);
    } catch (error) {
      if (error instanceof RetryRefused) return { kind: error.outcome };
      throw error;
    }
  }

  async revokeFamily(familyId: string, at: Date): Promise<number> {
    const { count } = await this.registry.platformRefreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: at },
    });
    return count;
  }
}

function toData(input: NewPlatformRefreshToken) {
  return {
    ...(input.id ? { id: input.id } : {}),
    operatorId: input.operatorId,
    familyId: input.familyId,
    parentId: input.parentId,
    tokenHash: input.tokenHash,
    tokenVersion: input.tokenVersion,
    expiresAt: input.expiresAt,
  };
}

function toRow(row: PlatformRefreshToken): PlatformRefreshTokenRow {
  return {
    id: row.id,
    operatorId: row.operatorId,
    familyId: row.familyId,
    parentId: row.parentId,
    tokenHash: row.tokenHash,
    tokenVersion: row.tokenVersion,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    usedAt: row.usedAt,
    supersededAt: row.supersededAt,
    retryCount: row.retryCount,
    revokedAt: row.revokedAt,
  };
}
