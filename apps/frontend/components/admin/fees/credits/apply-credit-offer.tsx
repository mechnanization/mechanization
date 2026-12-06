'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { PiggyBank } from 'lucide-react';
import { applyCredit, logApiError, type ApplyCreditResult } from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { creditIn, useCitizenCredits } from './use-citizen-credits';

/**
 * «استعمال الرصيد الدائن» at the counter (0131, BF-74): when the bill's own citizen holds a credit in its currency,
 * the counter offers it before any cash is counted. The credits, oldest first, pay the bill's open charges; no receipt
 * is written and no money moves. Then the page re-reads the bill, and the cash form judges what is typed against what
 * is left (it refuses more than the bill still owes, so an amount typed before can never be taken twice).
 *
 * Not offered on a shared unit bill (no one person's credit pays it), a bill under a citizen's claim, or one with
 * nothing left. Carries a retry key per bill (`credit:apply:<billId>`), spent once the server confirms the use.
 */
export function ApplyCreditOffer({
  tenant,
  base,
  token,
  locale,
  citizenId,
  bill,
  disabled,
  onApplied,
}: {
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
  /** The bill's own citizen: their credits are the ones it may use. */
  citizenId: string;
  bill: { id: string; remaining: number; currency?: string | null; paymentStatus: string; shared: boolean };
  /** A payment is being recorded or was: nothing else is offered meanwhile. */
  disabled?: boolean;
  /** The credit was used: re-read the bill. */
  onApplied: (result: ApplyCreditResult) => Promise<void> | void;
}): React.JSX.Element | null {
  const t = useTranslations('credits.apply');
  const queryClient = useQueryClient();
  const currency = bill.currency ?? 'LBP';
  const eligible = !bill.shared && bill.remaining > 0 && bill.paymentStatus !== 'PENDING_REVIEW';
  const credits = useCitizenCredits({ tenant, base, token: eligible ? token : null, citizenId });
  const [open, setOpen] = useState(false);

  const balance = creditIn(credits.data, currency);
  if (!eligible || balance <= 0) return null;
  const uses = Math.min(balance, bill.remaining);

  const confirm = async (): Promise<void> => {
    if (!token) return;
    const scope = `credit:apply:${bill.id}` as const;
    let result: ApplyCreditResult;
    try {
      result = await applyCredit(tenant, token, bill.id, { clientRequestId: heldKey(tenant, scope) });
    } catch (caught) {
      logApiError(caught);
      if (keyIsSpent(caught)) spendKey(tenant, scope);
      throw caught;
    }
    spendKey(tenant, scope);
    setOpen(false);
    void queryClient.invalidateQueries({ queryKey: ['citizen-credits', tenant, citizenId] });
    await onApplied(result);
  };

  return (
    <>
      <Alert variant="info" icon={PiggyBank} title={t('title')}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            {t('body', {
              balance: formatMoney(balance, currency, locale),
              uses: formatMoney(uses, currency, locale),
            })}
          </p>
          <Button type="button" size="sm" variant="outline" disabled={disabled || !token} onClick={() => setOpen(true)}>
            {t('action', { amount: formatMoney(uses, currency, locale) })}
          </Button>
        </div>
      </Alert>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('confirmTitle')}
        description={t('confirmBody', { amount: formatMoney(uses, currency, locale) })}
        confirmLabel={t('confirm')}
        cancelLabel={t('keep')}
        busyLabel={t('busy')}
        destructive={false}
        onConfirm={confirm}
      />
    </>
  );
}
