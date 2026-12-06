'use client';

import { getPublicHolidays } from './api-client';
import { useStaffQuery } from './use-staff-query';

/**
 * «العطل الرسمية» for a screen (0132, BF-80): the days art. 107's deadline moves past. A reference read: kept for
 * the session and invalidated under `['public-holidays', tenant]` after a write.
 */
export function usePublicHolidays(tenant: string, base: string, token: string | null, options: { errorMessage: string }) {
  return useStaffQuery({
    queryKey: ['public-holidays', tenant],
    queryFn: (accessToken, signal) => getPublicHolidays(tenant, accessToken, signal),
    tenant,
    base,
    token,
    reference: true,
    errorMessage: options.errorMessage,
  });
}
