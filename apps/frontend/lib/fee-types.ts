'use client';

import { getFeeTypes } from './api-client';
import { useStaffQuery } from './use-staff-query';

/**
 * «أنواع الرسوم» for a screen (0127, BF-28): the active types (the notice
 * wizard's picker, BF-29), or every type for the screen that edits them. A
 * reference read: kept for the session and invalidated under
 * `['fee-types', tenant]` after a write.
 */
export function useFeeTypes(
  tenant: string,
  base: string,
  token: string | null,
  options: { includeInactive?: boolean; errorMessage: string },
) {
  const includeInactive = Boolean(options.includeInactive);
  return useStaffQuery({
    queryKey: ['fee-types', tenant, includeInactive ? 'all' : 'active'],
    queryFn: (accessToken, signal) => getFeeTypes(tenant, accessToken, { includeInactive }, signal),
    tenant,
    base,
    token,
    reference: true,
    errorMessage: options.errorMessage,
  });
}
