import { Injectable } from '@nestjs/common';
import type { FeatureKey, OpenWorkCount } from '@mechanization/shared-schemas';
import type { PrismaClient as TenantPrismaClient } from '../../../generated/tenant-client';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { TenantRunner, type TenantRef } from '../../../infrastructure/context/tenant-runner';
import { readInTenantSnapshot } from '../../../infrastructure/context/tenant-transaction';

/**
 * The work a disable would hide (docs/platform-admin-plan.md §5.4, §8.4, decision P8): for
 * each feature about to be switched off, how many things are still open in the
 * municipality. The operator is shown the counts before the write and confirms them; a
 * count that moved since is a refusal.
 *
 * **Numbers only**: this reads counts in the municipality's schema, in one read-only
 * snapshot, and returns no row, id or name (plan §4.5: the operator never reads a
 * municipality's rows). A feature with nothing open is not listed.
 *
 * Open work that has no counter here (the census, the map, quality, reporting, News and
 * complaints, which Day3ati holds) is not counted: those features hold no obligation to
 * anyone that switching them off leaves hanging.
 */
interface OpenWorkCounter {
  feature: FeatureKey;
  /** What is open, as a code the screen words; matches `openWorkCountSchema`'s `kind`. */
  kind: string;
  count: (db: TenantPrismaClient) => Promise<number>;
}

const COUNTERS: readonly OpenWorkCounter[] = [
  {
    feature: 'fees',
    kind: 'OPEN_BILLS',
    count: (db) => db.citizenPayment.count({ where: { paymentStatus: { in: ['UNPAID', 'PENDING_REVIEW', 'OVERDUE'] } } }),
  },
  {
    feature: 'arrears',
    kind: 'BATCHES_IN_PROGRESS',
    count: (db) => db.arrearsBatch.count({ where: { status: { in: ['DRAFT', 'SUBMITTED'] } } }),
  },
  {
    feature: 'requests',
    kind: 'OPEN_REQUESTS',
    count: (db) => db.citizenRequest.count({ where: { status: { in: ['AWAITING_PAYMENT', 'IN_REVIEW', 'READY_FOR_PICKUP'] } } }),
  },
  {
    feature: 'cases',
    kind: 'OPEN_CASES',
    count: (db) => db.case.count({ where: { status: { in: ['OPEN', 'SCHEDULED'] } } }),
  },
  {
    feature: 'treasury',
    kind: 'PAYMENT_ORDERS_PENDING',
    count: (db) => db.expenseRequest.count({ where: { decidedAt: null } }),
  },
];

@Injectable()
export class OpenWorkReader {
  constructor(
    private readonly runner: TenantRunner,
    private readonly tenantContext: TenantContextService,
  ) {}

  /** The open work of the municipality's features that are about to go off. Empty when there is none, or no schema yet. */
  async read(tenant: TenantRef & { provisionedAt: Date | null }, disabling: readonly FeatureKey[]): Promise<OpenWorkCount[]> {
    const wanted = COUNTERS.filter((counter) => disabling.includes(counter.feature));
    // A municipality never provisioned has no schema, and nothing open in it.
    if (wanted.length === 0 || !tenant.provisionedAt) return [];

    const counts = await this.runner.runAsTenant(tenant, () =>
      readInTenantSnapshot(this.tenantContext, async () => {
        const db = this.tenantContext.prisma;
        const found: OpenWorkCount[] = [];
        for (const counter of wanted) {
          found.push({ feature: counter.feature, kind: counter.kind, count: await counter.count(db) });
        }
        return found;
      }),
    );
    return counts.filter((count) => count.count > 0);
  }
}
