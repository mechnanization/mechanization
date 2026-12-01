'use client';

import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import {
  ApiRequestError,
  getMunicipalitySettings,
  getPaymentById,
  getStaff,
  getTenantConfig,
  logApiError,
} from '@/lib/api-client';
import { readView } from '@/lib/read-view';
import { useStaffQuery } from '@/lib/use-staff-query';

/**
 * What «تسجيل دفعة» reads (PAGE-11: through `useStaffQuery`; it was one `load()` in an effect, with the bill's
 * spinner and error panel its own state):
 *
 * - **the bill**, under `['fees-payments', tenant, 'bill', <id>]`, so the register's invalidation reaches it. A 404 is
 *   an answer, `null` — the page says the bill does not exist rather than that it could not be read;
 * - **the staff list**, for a role that picks the collector, under the staff page's own key (a collector is himself,
 *   and his role cannot read it); a failure is not «no staff» (`collectorsFailed`);
 * - **the municipality's name and office details**, for the receipt, under the keys every screen shares.
 *
 * `rereadBill` is the read after a refusal that says the bill moved (`keyIsSpent`, `PAYMENT_FIGURES_CHANGED`): in
 * place, never the page's spinner, written into the cache; one that fails holds the press (`billStale`) until a
 * retry of the read answers, so nothing is judged against the old balance.
 */
export function useSettleReads({
  tenant,
  base,
  token,
  paymentId,
  locale,
  selfCollector,
}: {
  tenant: string;
  base: string;
  /** Null while the session is not known, or for a role that may not settle: nothing is read. */
  token: string | null;
  paymentId: string;
  locale: string;
  /** A collector settles in his own name and reads no staff list. */
  selfCollector: boolean;
}) {
  const t = useTranslations('counterPayment');
  const queryClient = useQueryClient();
  const billKey = ['fees-payments', tenant, 'bill', paymentId] as const;

  const bill = useStaffQuery({
    queryKey: billKey,
    queryFn: async (accessToken) => {
      try {
        return await getPaymentById(tenant, accessToken, paymentId);
      } catch (caught) {
        if (caught instanceof ApiRequestError && caught.status === 404) return null;
        throw caught;
      }
    },
    tenant,
    base,
    token,
    errorMessage: t('loadError'),
  });

  const staffList = useStaffQuery({
    queryKey: ['staff', tenant],
    queryFn: (accessToken) => getStaff(tenant, accessToken),
    tenant,
    base,
    token: selfCollector ? null : token,
    errorMessage: t('collectorsFailed'),
  });

  const config = useStaffQuery({
    queryKey: ['tenant-config', tenant],
    queryFn: () => getTenantConfig(tenant),
    tenant,
    base,
    token,
    errorMessage: t('loadError'),
  });

  const settingsQuery = useStaffQuery({
    queryKey: ['municipality-settings', tenant],
    queryFn: (accessToken) => getMunicipalitySettings(tenant, accessToken),
    tenant,
    base,
    token,
    errorMessage: t('loadError'),
  });

  const [billStale, setBillStale] = useState(false);
  const rereadBill = useCallback(
    async (accessToken: string) => {
      try {
        queryClient.setQueryData(['fees-payments', tenant, 'bill', paymentId], await getPaymentById(tenant, accessToken, paymentId));
        setBillStale(false);
      } catch (caught) {
        logApiError(caught);
        setBillStale(true);
      }
    },
    [queryClient, tenant, paymentId],
  );

  const name = config.data;
  return {
    view: readView(bill.data, bill.error),
    refetchBill: bill.refetch,
    offline: bill.offline,
    rereadBill,
    billStale,
    collectors: staffList.data?.items ?? [],
    collectorsFailed: staffList.error !== null,
    // The tenant's own slug if its names could not be read, as before.
    municipalityName: name
      ? locale === 'en'
        ? name.name || name.nameAr
        : name.nameAr || name.name
      : config.error
        ? tenant
        : '',
    settings: settingsQuery.data ?? null,
  };
}
