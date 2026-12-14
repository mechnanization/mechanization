import { Prisma } from '../../../generated/tenant-client';

/**
 * The note on the visit that registering a household writes for itself
 * (`CensusSyncService`). It is also the row's only mark, so the two uses share it:
 * rows already stored carry this exact text, and changing it would turn them all back
 * into door visits.
 */
export const REGISTRATION_VISIT_NOTE = 'تسجيل أسرة عبر نموذج التسجيل';

/**
 * Whether a `unit_visits` row is a registration and not a visit logged at a door.
 * Never null. A logged visit carries the retry key of its form (0117), so an officer who
 * types the same note is still counted at the door.
 */
export function registrationVisitSql(visit: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`(${visit}.notes IS NOT DISTINCT FROM ${REGISTRATION_VISIT_NOTE} AND ${visit}."clientRequestId" IS NULL)`;
}
