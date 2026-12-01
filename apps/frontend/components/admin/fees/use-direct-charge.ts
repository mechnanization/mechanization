'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ApiRequestError, chargeCitizen, logApiError } from '@/lib/api-client';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import type { ChargeValues } from '@/components/admin/charge-citizen-dialog';
import { useToast } from '@/components/ui/toast';

/**
 * «تكليف مباشر»: one charge on one citizen (PAGE-11: moved out of `fees/page.tsx` unchanged). `onCharged` re-reads
 * the register after a bill is raised, or after a refusal that says the key's bill exists.
 */
export function useDirectCharge({
  tenant,
  token,
  onCharged,
}: {
  tenant: string;
  token: string | null;
  onCharged: () => void;
}) {
  const toast = useToast();
  const t = useTranslations('fees.charge');
  const [open, setOpen] = useState(false);
  const [charging, setCharging] = useState(false);
  /*
    Synchronous, unlike `charging`, which lands a render after a fast second
    press — and a second press of «تكليف» raised a second bill (STA-4).
  */
  const chargeInFlight = useRef(false);

  const submit = useCallback(
    async (values: ChargeValues) => {
      if (!token || chargeInFlight.current) return;
      chargeInFlight.current = true;
      setCharging(true);
      try {
        const charged = await chargeCitizen(tenant, token, {
          citizenId: values.citizenId,
          title: values.title,
          amount: Number(values.amount.replace(/\D/g, '')),
          dueDate: values.dueDate,
          /*
            «تكليف مالي»'s retry key (0102), held for the act across every
            failure and edit, so a press repeated after a lost answer is answered
            with the first bill instead of billing the citizen twice. Spent once
            the server confirms the bill exists.
          */
          clientRequestId: heldKey(tenant, 'charge:new'),
        });
        spendKey(tenant, 'charge:new');
        if (charged.replayed) {
          // Answered from the first press: nothing new was billed, and the bill it raised stands.
          toast.warning(t('replayed', { number: charged.invoiceNumber ?? '—' }));
        } else {
          toast.success(t('done'));
        }
        setOpen(false);
        onCharged();
      } catch (caught) {
        logApiError(caught);
        toast.error(caught instanceof ApiRequestError ? caught.message : t('failed'));
        // A key whose charge exists is spent, and the register read again; every other failure keeps it.
        if (keyIsSpent(caught)) {
          spendKey(tenant, 'charge:new');
          onCharged();
        }
      } finally {
        chargeInFlight.current = false;
        setCharging(false);
      }
    },
    [tenant, token, toast, t, onCharged],
  );

  return { open, setOpen, charging, submit };
}
