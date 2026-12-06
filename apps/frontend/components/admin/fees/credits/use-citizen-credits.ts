'use client';

import { useTranslations } from 'next-intl';
import { getCitizenCredits, type CitizenCredits } from '@/lib/api-client';
import { useStaffQuery, type StaffQueryResult } from '@/lib/use-staff-query';

/** The query key every screen reads a person's credits under, so one write refreshes them all. */
function citizenCreditsKey(tenant: string, citizenId: string | null) {
  return ['citizen-credits', tenant, citizenId] as const;
}

/**
 * A person's credits on their file (0131, BF-74): each credit with what became of it, and the open balance per
 * currency. Staff only (`FEE_READ_ROLES`). Waits while `citizenId` or `token` is null.
 */
export function useCitizenCredits({
  tenant,
  base,
  token,
  citizenId,
}: {
  tenant: string;
  base: string;
  token: string | null;
  citizenId: string | null;
}): StaffQueryResult<CitizenCredits> {
  const t = useTranslations('credits');
  return useStaffQuery({
    queryKey: citizenCreditsKey(tenant, citizenId),
    queryFn: (accessToken, signal) => getCitizenCredits(tenant, accessToken, citizenId!, signal),
    tenant,
    base,
    token: citizenId ? token : null,
    errorMessage: t('loadFailed'),
  });
}

/** What a person's open credits hold in one currency; 0 when none is open in it. */
export function creditIn(credits: CitizenCredits | undefined, currency: string): number {
  return credits?.balance.find((entry) => entry.currency === currency)?.balance ?? 0;
}
