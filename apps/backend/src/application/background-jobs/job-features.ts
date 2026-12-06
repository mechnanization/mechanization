import type { FeatureKey } from '@mechanization/shared-schemas';

/**
 * The feature each scheduled job belongs to (docs/platform-admin-plan.md §5.3), or
 * `core` when it serves no switchable module. Every class in this folder that holds a
 * `@Cron` is listed, and `job-features.spec.ts` fails on one that is missing: a new job
 * cannot forget to say whether switching a feature off should stop it.
 *
 * Deactivating a municipality already stops every job for it (each starts from
 * `TenantRepository.listActive()`). This is the finer rule: a municipality that is
 * served but has a feature switched off is skipped by that feature's jobs, and only by
 * those. The cleanup jobs serve core features; `ProvisioningJob` walks the registry's
 * waiting municipalities and so belongs to the platform, not to a municipality's features.
 */
export const JOB_FEATURES = {
  OtpCleanupJob: 'core',
  RecurringBillingJob: 'fees',
  LatePenaltyJob: 'fees',
  StaffRefreshTokenCleanupJob: 'core',
  ProvisioningJob: 'core',
} as const satisfies Record<string, FeatureKey | 'core'>;
