import { LATE_PENALTY_PERCENT_DEFAULT } from '@mechanization/shared-schemas';
import type { Prisma } from '../../../generated/tenant-client';
import { ValidationError } from '../../common/exceptions';

/** What a billing fixes at issue about art. 109 (0134): whether its bills draw the penalty, and at what rate. */
export interface LatePenaltyTerms {
  lateFeeApplies: boolean;
  /** % a month. Stored whether or not the penalty applies (the column is NOT NULL); read only when it does. */
  latePenaltyPercent: number;
}

/**
 * A billing's art. 109 terms, from what the clerk sent and what stands (BF-89, decided 2026-12-09):
 *  - the choice: sent, else the fee type's switch, else (a typeless notice, «تكليف مباشر») the penalty applies;
 *  - a type whose switch is off keeps it off: sending `true` under it is refused (`FEE_LATE_PENALTY_TYPE_OFF`), so
 *    no notice carries a penalty its type's legal basis does not allow;
 *  - the rate: sent, else the municipality's setting (`system_settings.latePenaltyPercent`), else 0134's default.
 * Read once at issue and written onto the notice and its bills, never read again from here: the setting moving later
 * does not reach a bill already issued.
 */
export async function latePenaltyTermsOf(
  client: Prisma.TransactionClient,
  requested: { lateFeeApplies?: boolean; latePenaltyPercent?: number },
  feeTypeId: string | null,
): Promise<LatePenaltyTerms> {
  const type = feeTypeId
    ? await client.feeType.findUnique({ where: { id: feeTypeId }, select: { nameAr: true, lateFeeApplies: true } })
    : null;
  if (type && !type.lateFeeApplies && requested.lateFeeApplies === true) {
    throw new ValidationError({
      code: 'FEE_LATE_PENALTY_TYPE_OFF',
      message: 'This fee type carries no late penalty, so a notice of it cannot.',
      params: { name: type.nameAr },
    });
  }
  const lateFeeApplies = requested.lateFeeApplies ?? type?.lateFeeApplies ?? true;
  const latePenaltyPercent =
    requested.latePenaltyPercent ??
    Number(
      (await client.systemSettings.findFirst({ where: { singleton: true }, select: { latePenaltyPercent: true } }))
        ?.latePenaltyPercent ?? LATE_PENALTY_PERCENT_DEFAULT,
    );
  return { lateFeeApplies, latePenaltyPercent };
}
