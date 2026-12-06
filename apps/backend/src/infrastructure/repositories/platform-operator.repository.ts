import { Injectable } from '@nestjs/common';
import type { PlatformOperator, Prisma } from '../../generated/registry-client';
import type { TotpStepOutcome } from '../../domain/interfaces/user-repository.interface';
import {
  NewPlatformOperator,
  PlatformOperatorRepository,
  PlatformOperatorRow,
} from '../../domain/interfaces/platform-auth.interface';
import { RegistryPrismaService } from '../prisma/registry-prisma.service';

/**
 * The platform operator, in the registry. The TOTP writes are the staff ones
 * (`PrismaUserRepository.recordTotpFailure` / `recordTotpStep`) over this table, so
 * the operator's code is burned once and wrong codes lock the account the same way.
 */
@Injectable()
export class PrismaPlatformOperatorRepository implements PlatformOperatorRepository {
  constructor(private readonly registry: RegistryPrismaService) {}

  async findById(id: string): Promise<PlatformOperatorRow | null> {
    const row = await this.registry.platformOperator.findUnique({ where: { id } });
    return row ? toRow(row) : null;
  }

  async findByEmail(email: string): Promise<PlatformOperatorRow | null> {
    const row = await this.registry.platformOperator.findUnique({
      where: { emailNormalized: email.trim().toLowerCase() },
    });
    return row ? toRow(row) : null;
  }

  async create(input: NewPlatformOperator): Promise<PlatformOperatorRow> {
    const data: Prisma.PlatformOperatorCreateInput = {
      email: input.email.trim(),
      emailNormalized: input.email.trim().toLowerCase(),
      displayName: input.displayName.trim(),
      passwordHash: input.passwordHash,
      totpSecret: input.totpSecret,
      totpConfirmedAt: input.totpConfirmedAt,
    };
    return toRow(await this.registry.platformOperator.create({ data }));
  }

  /**
   * Counts a wrong code and locks the account on the one that reaches the limit:
   * an atomic increment, then a conditional lock that starts the count again.
   */
  async recordTotpFailure(
    id: string,
    policy: { maxFailures: number; lockSeconds: number },
    now: Date,
  ): Promise<{ lockedUntil: Date | null }> {
    const { totpFailedAttempts } = await this.registry.platformOperator.update({
      where: { id },
      data: { totpFailedAttempts: { increment: 1 } },
      select: { totpFailedAttempts: true },
    });
    if (totpFailedAttempts < policy.maxFailures) return { lockedUntil: null };

    const lockedUntil = new Date(now.getTime() + policy.lockSeconds * 1000);
    await this.registry.platformOperator.updateMany({
      where: { id, totpFailedAttempts: { gte: policy.maxFailures } },
      data: { totpFailedAttempts: 0, totpLockedUntil: lockedUntil },
    });
    return { lockedUntil };
  }

  /** Burns the code's step: one conditional write, so two sign-ins with one code cannot both win. */
  async recordTotpStep(id: string, step: number, now: Date): Promise<TotpStepOutcome> {
    const { count } = await this.registry.platformOperator.updateMany({
      where: {
        id,
        AND: [
          { OR: [{ lastTotpStep: null }, { lastTotpStep: { lt: BigInt(step) } }] },
          { OR: [{ totpLockedUntil: null }, { totpLockedUntil: { lte: now } }] },
        ],
      },
      data: { lastTotpStep: BigInt(step), totpFailedAttempts: 0, totpLockedUntil: null },
    });
    if (count === 1) return { accepted: true };

    const row = await this.registry.platformOperator.findUnique({
      where: { id },
      select: { totpLockedUntil: true },
    });
    const lockedUntil =
      row?.totpLockedUntil && row.totpLockedUntil.getTime() > now.getTime() ? row.totpLockedUntil : null;
    return { accepted: false, lockedUntil };
  }

  async recordLogin(id: string, now: Date): Promise<void> {
    await this.registry.platformOperator.update({ where: { id }, data: { lastLoginAt: now } });
  }
}

function toRow(row: PlatformOperator): PlatformOperatorRow {
  return {
    id: row.id,
    email: row.email,
    emailNormalized: row.emailNormalized,
    displayName: row.displayName,
    passwordHash: row.passwordHash,
    totpSecret: row.totpSecret,
    totpConfirmedAt: row.totpConfirmedAt,
    totpFailedAttempts: row.totpFailedAttempts,
    totpLockedUntil: row.totpLockedUntil,
    tokenVersion: row.tokenVersion,
    disabledAt: row.disabledAt,
  };
}
