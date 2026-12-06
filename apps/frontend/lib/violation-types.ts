'use client';

import { getViolationTypes } from './api-client';
import { useStaffQuery } from './use-staff-query';

/**
 * «أنواع المخالفات» for a screen (0130, BF-41): the active types (the form that records a fine), or every type for the
 * screen that edits them. A reference read: kept for the session and invalidated under `['violation-types', tenant]`
 * after a write.
 */
export function useViolationTypes(
  tenant: string,
  base: string,
  token: string | null,
  options: { includeInactive?: boolean; errorMessage: string },
) {
  const includeInactive = Boolean(options.includeInactive);
  return useStaffQuery({
    queryKey: ['violation-types', tenant, includeInactive ? 'all' : 'active'],
    queryFn: (accessToken, signal) => getViolationTypes(tenant, accessToken, { includeInactive }, signal),
    tenant,
    base,
    token,
    reference: true,
    errorMessage: options.errorMessage,
  });
}
