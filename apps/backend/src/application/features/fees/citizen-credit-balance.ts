import type { CitizenCreditBalance } from '@mechanization/shared-schemas';
import type { Prisma } from '../../../generated/tenant-client';

/**
 * What the open credits of several people hold, per person and currency (BF-74): a credit's amount less its uses,
 * a use taken back counting negative. One query for any number of people; a person with nothing open is absent.
 *
 * Shared by `CitizenCreditsService.balance` (one file) and `ParcelDuesService` (everyone with a bill on a parcel),
 * which is built by hand in a dozen suites and so takes the query rather than the service.
 */
export async function openCreditBalances(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  S: Prisma.Sql,
  citizenIds: readonly string[],
): Promise<Map<string, CitizenCreditBalance>> {
  const balances = new Map<string, CitizenCreditBalance>();
  if (citizenIds.length === 0) return balances;
  const rows = await db.$queryRaw<Array<{ citizenId: string; currency: string; balance: string }>>`
    SELECT c."citizenId", c."currency", SUM(c."amount" - COALESCE(u."used", 0))::text AS "balance"
      FROM ${S}citizen_credits c
      LEFT JOIN (SELECT "creditId", SUM("amount") AS "used" FROM ${S}citizen_credit_uses GROUP BY "creditId") u
        ON u."creditId" = c."id"
     WHERE c."citizenId" = ANY(${[...new Set(citizenIds)]}::uuid[])
     GROUP BY c."citizenId", c."currency"
    HAVING SUM(c."amount" - COALESCE(u."used", 0)) > 0
     ORDER BY c."citizenId", c."currency"
  `;
  for (const row of rows) {
    const list = balances.get(row.citizenId) ?? [];
    list.push({ currency: row.currency, balance: Number(row.balance) });
    balances.set(row.citizenId, list);
  }
  return balances;
}
