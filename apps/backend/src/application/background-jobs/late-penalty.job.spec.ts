import { Logger } from '@nestjs/common';
import { LatePenaltyJob } from './late-penalty.job';
import { TenantContextService } from '../../infrastructure/context/tenant-context.service';
import { TenantRunner } from '../../infrastructure/context/tenant-runner';
import type { TenantRepository } from '../../domain/interfaces/tenant-repository.interface';
import type { TenantPrismaFactory } from '../../infrastructure/prisma/tenant-prisma.factory';
import type { LatePenaltyRunResult, LatePenaltyService } from '../features/fees/late-penalty.service';

/**
 * The nightly walk of art. 109 over every municipality (BF-42). What the penalty is, is pinned on PG17
 * (`fees/scenarios/late-penalty.integration.spec.ts`); here, what the walk owes: each municipality judged inside
 * its own scope, one municipality's failure never stopping the others, the night's instant passed on as given,
 * and only what was written counted.
 */
describe('LatePenaltyJob', () => {
  const NIGHT = new Date('2027-04-01T02:30:00.000Z');
  const tenant = (slug: string, features: readonly string[] = ['fees']) => ({
    id: `id-${slug}`,
    slug,
    schemaName: `tenant_${slug}`,
    hasFeature: (key: string) => features.includes(key),
  });

  const outcome = (over: Partial<LatePenaltyRunResult> = {}): LatePenaltyRunResult => ({
    day: '2027-04-01',
    billsConsidered: 0,
    penaltiesRaised: 0,
    penaltiesGrown: 0,
    penaltiesLowered: 0,
    billsChanged: 0,
    billsSettled: 0,
    billsReopened: 0,
    ...over,
  });

  /** The real `TenantContextService`: a stub that only called back would not prove each run is in its own scope. */
  function build(run: jest.Mock, municipalities = [tenant('albazourieh'), tenant('broken'), tenant('zahle')]) {
    const context = new TenantContextService();
    const scopesSeen: Array<string | undefined> = [];
    const tenants = {
      listActive: jest.fn().mockResolvedValue(municipalities),
    } as unknown as TenantRepository;
    const clients = { forSchema: () => ({}) } as unknown as TenantPrismaFactory;
    const penalties = {
      run: (now: Date) => {
        scopesSeen.push(context.peek()?.schemaName);
        return run(now);
      },
    } as unknown as LatePenaltyService;
    return { job: new LatePenaltyJob(tenants, new TenantRunner(context, clients), penalties), scopesSeen };
  }

  let errors: string[];
  beforeEach(() => {
    errors = [];
    jest.spyOn(Logger.prototype, 'error').mockImplementation((message: unknown) => {
      errors.push(String(message));
    });
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('judges every municipality inside its own scope, at the night it is given', async () => {
    const run = jest.fn().mockResolvedValue(outcome());
    const { job, scopesSeen } = build(run);

    await expect(job.runForAllTenants(NIGHT)).resolves.toEqual({ tenants: 3, penaltiesWritten: 0, failures: 0 });
    expect(scopesSeen).toEqual(['tenant_albazourieh', 'tenant_broken', 'tenant_zahle']);
    expect(run.mock.calls.map(([now]) => now)).toEqual([NIGHT, NIGHT, NIGHT]);
    expect(errors).toEqual([]);
  });

  it('leaves a municipality whose fees are switched off alone, and says so', async () => {
    const run = jest.fn().mockResolvedValue(outcome({ penaltiesRaised: 1 }));
    const { job, scopesSeen } = build(run, [tenant('albazourieh'), tenant('nofees', []), tenant('zahle')]);

    await expect(job.runForAllTenants(NIGHT)).resolves.toEqual({ tenants: 3, penaltiesWritten: 2, failures: 0 });
    expect(scopesSeen).toEqual(['tenant_albazourieh', 'tenant_zahle']);
  });

  it('goes on past a municipality that fails, names it, and counts only what the others wrote', async () => {
    const run = jest
      .fn()
      .mockResolvedValueOnce(outcome({ penaltiesRaised: 4, penaltiesGrown: 1, penaltiesLowered: 1 }))
      .mockRejectedValueOnce(new Error('pooler timeout'))
      .mockResolvedValueOnce(outcome({ penaltiesGrown: 2 }));
    const { job, scopesSeen } = build(run);

    await expect(job.runForAllTenants(NIGHT)).resolves.toEqual({ tenants: 3, penaltiesWritten: 8, failures: 1 });
    expect(scopesSeen).toEqual(['tenant_albazourieh', 'tenant_broken', 'tenant_zahle']);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("'broken'");
    expect(errors[0]).toContain('pooler timeout');
  });
});
