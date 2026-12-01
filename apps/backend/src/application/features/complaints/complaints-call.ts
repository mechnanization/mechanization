import type { Logger } from '@nestjs/common';
import type { Day3atiLanguage } from '../../../domain/interfaces/day3ati-integration.interface';
import { ConflictError } from '../../../domain/errors/domain-error';
import type { ComplaintsActor } from './complaints-changes';

/** Day3ati's complaints paths for staff. */
export const COMPLAINTS_MANAGE = '/api/v1/complaints/manage';

/** What every Day3ati call of an officer carries. */
export function officerCall(who: ComplaintsActor, language: Day3atiLanguage) {
  return { tenantSlug: who.tenantSlug, userId: who.id, language };
}

/** An answer that is not what the contract says is Complaints being unavailable, never a half-read list. */
export function readOrUnavailable<T>(logger: Logger, value: T | null, what: string): T {
  if (value !== null) return value;
  logger.error(`Day3ati answered a ${what} in a form this build does not read`);
  throw new ConflictError({
    code: 'COMPLAINTS_UNAVAILABLE',
    message: `Day3ati answered a ${what} in an unreadable form`,
  });
}
