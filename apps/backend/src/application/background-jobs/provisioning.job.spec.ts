import type { TenantProvisioningService } from '../features/platform/tenant-provisioning.service';
import { ProvisioningJob } from './provisioning.job';

/** The minute's pass (docs/platform-admin-plan.md §7): never two at once in a process, and a failure never escapes. */
describe('ProvisioningJob', () => {
  it('does not start a pass while the last one is still running', async () => {
    let release!: () => void;
    // The first pass waits until released; any later one finishes at once.
    const runPending = jest
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ ready: 1, failed: 0, skipped: 0 }))))
      .mockResolvedValue({ ready: 0, failed: 0, skipped: 0 });
    const job = new ProvisioningJob({ runPending } as unknown as TenantProvisioningService);

    const first = job.provisionPending();
    await job.provisionPending();
    expect(runPending).toHaveBeenCalledTimes(1);

    release();
    await first;
    await job.provisionPending();
    expect(runPending).toHaveBeenCalledTimes(2);
  });

  it('swallows a failed pass, so the schedule keeps running, and starts the next one', async () => {
    const runPending = jest.fn().mockRejectedValueOnce(new Error('connect ECONNREFUSED')).mockResolvedValue({ ready: 0, failed: 0, skipped: 0 });
    const job = new ProvisioningJob({ runPending } as unknown as TenantProvisioningService);

    await expect(job.provisionPending()).resolves.toBeUndefined();
    await expect(job.provisionPending()).resolves.toBeUndefined();
    expect(runPending).toHaveBeenCalledTimes(2);
  });
});
