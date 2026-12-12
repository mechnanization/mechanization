import type { Prisma } from '../../../generated/tenant-client';

/**
 * A person's credit lock (BF-74): `<schema>:citizen-credit:<citizenId>`, an advisory lock that serialises every
 * read-then-spend of one person's credits. Taken before any row lock, on every path: nothing takes it after one.
 *
 * Several people's are taken in id order, so the two takers of a pair («دمج ملفين» and its undo, which move the
 * credits from one file to the other, BF-83) wait for each other instead of deadlocking.
 */
export async function lockCitizenCredits(
  db: Pick<Prisma.TransactionClient, '$executeRaw'>,
  schemaName: string,
  citizenIds: readonly string[],
): Promise<void> {
  for (const id of [...new Set(citizenIds.map((citizenId) => citizenId.toLowerCase()))].sort()) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`${schemaName}:citizen-credit:${id}`}))`;
  }
}
