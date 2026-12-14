import type { PrismaClient as TenantPrismaClient } from '../../../../generated/tenant-client';

/** What a statistics query needs of the tenant client. */
export type StatsDb = Pick<TenantPrismaClient, '$queryRaw'>;
