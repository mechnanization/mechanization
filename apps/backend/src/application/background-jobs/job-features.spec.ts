import 'reflect-metadata';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { FEATURE_KEYS } from '@mechanization/shared-schemas';
import { Tenant, TenantProps } from '../../domain/entities/tenant.entity';
import type { TenantRepository } from '../../domain/interfaces/tenant-repository.interface';
import type { TenantRunner } from '../../infrastructure/context/tenant-runner';
import type { RecurringBillingService } from '../features/fees/recurring-billing.service';
import { JOB_FEATURES } from './job-features';
import { RecurringBillingJob } from './recurring-billing.job';

/**
 * Which feature each scheduled job belongs to (docs/platform-admin-plan.md §5.3): a new
 * job cannot forget to say, and the one job of a switchable feature skips a municipality
 * that has it off.
 */
const SCHEDULE_CRON_OPTIONS = 'SCHEDULE_CRON_OPTIONS'; // @nestjs/schedule's own metadata key

describe('JOB_FEATURES', () => {
  /** Every class in this folder with a method carrying `@Cron`, read off the files on disk. */
  function cronClasses(): string[] {
    const found: string[] = [];
    for (const file of readdirSync(__dirname).filter((name) => name.endsWith('.job.ts'))) {
      const mod = require(join(__dirname, file)) as Record<string, unknown>;
      for (const [name, exported] of Object.entries(mod)) {
        if (typeof exported !== 'function') continue;
        const prototype = (exported as { prototype: Record<string, unknown> }).prototype;
        const scheduled = Object.getOwnPropertyNames(prototype).some(
          (key) => typeof prototype[key] === 'function' && Reflect.getMetadata(SCHEDULE_CRON_OPTIONS, prototype[key] as object) !== undefined,
        );
        if (scheduled) found.push(name);
      }
    }
    return found.sort();
  }

  it('lists every class that holds a @Cron, and nothing else', () => {
    expect(cronClasses().length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(JOB_FEATURES).sort()).toEqual(cronClasses());
  });

  it('gives each job a feature of the catalogue, or core', () => {
    for (const feature of Object.values(JOB_FEATURES)) {
      expect(['core', ...FEATURE_KEYS]).toContain(feature);
    }
    expect(JOB_FEATURES.RecurringBillingJob).toBe('fees');
  });
});

describe('RecurringBillingJob and the fees feature', () => {
  const props = (slug: string, features: string[]): TenantProps => ({
    id: `id-${slug}`,
    slug,
    name: slug,
    nameAr: slug,
    schemaName: `tenant_${slug}`,
    adminPathSegment: 'admin-portal-aaaaaa',
    referencePrefix: 'ABC',
    config: null,
    isActive: true,
    provisionedAt: new Date('2024-01-01T00:00:00.000Z'),
    features,
  });

  function setup(tenants: Tenant[], billing: jest.Mock) {
    const repository = { listActive: async () => tenants } as unknown as TenantRepository;
    const runner = { runAsTenant: (_tenant: unknown, fn: () => unknown) => fn() } as unknown as TenantRunner;
    const recurring = { runRecurringBilling: billing } as unknown as RecurringBillingService;
    return new RecurringBillingJob(repository, runner, recurring);
  }

  it('bills a municipality with fees on, and skips one with fees off, and says so', async () => {
    const billing = jest.fn().mockResolvedValue({ noticesConsidered: 1, invoicesCreated: 3, noticesFailed: 0 });
    const job = setup(
      [Tenant.rehydrate(props('on', ['buildings', 'fees'])), Tenant.rehydrate(props('off', ['buildings'])), Tenant.rehydrate(props('none', []))],
      billing,
    );

    await expect(job.runForAllTenants()).resolves.toEqual({ tenants: 3, invoicesCreated: 3, failures: 0, skippedFeatureOff: 2 });
    expect(billing).toHaveBeenCalledTimes(1);
  });

  it('bills the municipalities it is allowed to even when another one fails', async () => {
    const billing = jest
      .fn()
      .mockRejectedValueOnce(new Error('pooler timeout'))
      .mockResolvedValue({ noticesConsidered: 1, invoicesCreated: 1, noticesFailed: 0 });
    const job = setup([Tenant.rehydrate(props('a', ['fees'])), Tenant.rehydrate(props('b', ['fees']))], billing);

    await expect(job.runForAllTenants()).resolves.toMatchObject({ invoicesCreated: 1, failures: 1, skippedFeatureOff: 0 });
  });
});
