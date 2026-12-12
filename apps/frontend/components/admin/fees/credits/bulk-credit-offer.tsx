'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { PiggyBank } from 'lucide-react';
import { applyCredit, logApiError } from '@/lib/api-client';
import type { SelectedBill } from '@/lib/bulk-settle';
import { formatMoney } from '@/lib/currency';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { creditIn, useCitizenCredits } from './use-citizen-credits';

/**
 * «استعمال الرصيد الدائن» in «تسديد الفواتير المحددة» (0131, BF-74): when the citizen holds a credit in the
 * currency of the ticked bills, it is offered before the notes are counted. Pressed, it is used on the bills in the
 * order the settlement pays them (`ordered`, oldest first), one bill at a time, each with its own retry key
 * (`credit:apply:<billId>`), until the credit is spent. No receipt, no money moves.
 *
 * Then the list is read again (`onApplied`, the dialog's `onStale`): a bill the credit paid in full drops out of the
 * selection and the others take their new figures (`reconcileSelection`), so the consolidated settlement is judged on
 * what is left. A refusal part way stops there; what was used stays used, and the list is read again all the same.
 */
export function BulkCreditOffer({
  tenant,
  base,
  token,
  locale,
  ordered,
  disabled,
  onApplied,
}: {
  tenant: string;
  base: string;
  token: string;
  locale: string;
  /** The ticked bills, all one citizen's, in the order the settlement pays them. */
  ordered: readonly SelectedBill[];
  /** A settlement is being recorded, was, or is in doubt: the set must not change under it. */
  disabled: boolean;
  onApplied: () => void;
}): React.JSX.Element | null {
  const t = useTranslations('credits.bulk');
  const queryClient = useQueryClient();
  const citizenId = ordered[0]?.citizenId ?? null;
  const credits = useCitizenCredits({ tenant, base, token, citizenId });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const inFlight = useRef(false);

  /** What the credit would pay, per currency the ticked bills are in. */
  const offers = [...new Set(ordered.map((bill) => bill.currency))]
    .map((currency) => {
      const due = ordered.filter((bill) => bill.currency === currency).reduce((sum, bill) => sum + bill.remaining, 0);
      return { currency, uses: Math.min(creditIn(credits.data, currency), due) };
    })
    .filter((offer) => offer.uses > 0);
  if (offers.length === 0) return null;
  const amounts = offers.map((offer) => formatMoney(offer.uses, offer.currency, locale)).join(' · ');

  const use = async (): Promise<void> => {
    if (inFlight.current || !citizenId) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    const left = new Map(offers.map((offer) => [offer.currency, offer.uses]));
    try {
      for (const bill of ordered) {
        if ((left.get(bill.currency) ?? 0) <= 0 || bill.remaining <= 0) continue;
        const scope = `credit:apply:${bill.id}` as const;
        try {
          const result = await applyCredit(tenant, token, bill.id, { clientRequestId: heldKey(tenant, scope) });
          spendKey(tenant, scope);
          left.set(bill.currency, (left.get(bill.currency) ?? 0) - result.applied);
        } catch (caught) {
          logApiError(caught);
          if (keyIsSpent(caught)) spendKey(tenant, scope);
          setFailure(caught instanceof Error ? caught.message : t('failed'));
          break;
        }
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ['citizen-credits', tenant, citizenId] });
      onApplied();
    }
  };

  return (
    <Alert variant="info" icon={PiggyBank} title={t('title')}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{t('body', { amount: amounts })}</p>
          <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => void use()}>
            {busy ? t('busy') : t('action', { amount: amounts })}
          </Button>
        </div>
        {failure ? <p className="text-destructive">{failure}</p> : null}
      </div>
    </Alert>
  );
}
