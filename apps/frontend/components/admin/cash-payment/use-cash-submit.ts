'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  ApiRequestError,
  type CitizenProfilePayment,
  logApiError,
  settlePayment,
} from '@/lib/api-client';
import { formatLbp } from '@/lib/currency';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import { useToast } from '@/components/ui/toast';
import { type RecordedMovement } from '@/components/admin/payment-receipt';
import type { CashTender } from '@/components/admin/cash-payment/use-cash-tender';
import type { SharedBillPayer } from '@/components/admin/cash-payment/use-shared-bill-payer';

/**
 * «سجّل الدفعة»: the press, its held key and its in-flight ref, the refusals that say the bill moved, and the receipt it
 * opens. Moved out of the cash page unchanged (PAGE-08).
 */
export function useCashSubmit({
  tenant,
  token,
  payment,
  paymentId,
  citizenId,
  today,
  locale,
  tender,
  payer,
  profile,
}: {
  tenant: string;
  token: string | null;
  payment: CitizenProfilePayment | null;
  paymentId: string;
  citizenId: string;
  today: string;
  locale: string;
  tender: CashTender;
  payer: SharedBillPayer;
  /** The file's read: a re-read that failed after a refusal holds the press (`billStale`). */
  profile: { error: string | null };
}) {
  const t = useTranslations('counterPayment');
  const queryClient = useQueryClient();
  const toast = useToast();
  const { problem, local, foreign, foreignCurrency, rateOverridden, exchangeRate, paidOn, needsReason, reason, note, credit, change } = tender;
  const { payerBlocked, paidByCitizenId } = payer;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<RecordedMovement | null>(null);
  /** A refusal said the key's payment exists, so the bill on screen was read before it. */
  const [billMoved, setBillMoved] = useState(false);
  /** …and reading it again failed: the balance shown is not the bill's, so nothing is judged against it. */
  const billStale = billMoved && Boolean(profile.error);

  /*
    Double submission: `busy` disables the button after React re-renders, but
    a fast second press lands before that. The ref stops it synchronously.

    The retry key (STA-4, `keyIsSpent`) is held in `lib/request-id.ts` as
    `settle:<paymentId>`, the same key the counter settle page holds for this
    bill, so it outlives this page. It is kept across every failure and every
    edit: a refusal proves only that this attempt took nothing, never that an
    earlier one with the key did not. The server binds the key to its act
    (finance audit B6): this bill, the method and these notes. A retry after a
    lost answer that sends the same notes is answered with the first receipt,
    and the page says so (`replayed`); the rate is not compared, so its ليرة
    credit can differ from the preview when the official rate moved meanwhile,
    and the receipt prints the server's. A retry with other notes is refused
    (`PAYMENT_IDEMPOTENCY_KEY_REUSED`): the earlier payment was taken, so the
    key is spent and the bill is read again before the button is released.
    Once the server has answered with a 2xx the key is spent and the page is
    done: the receipt opens, and nothing here records again.
  */
  const inFlight = useRef(false);
  const keyScope = `settle:${paymentId}` as const;

  /** The words for a failed press: the localised text for the code (TXT-6), or this page's own for an earlier receipt. */
  const failureText = (caught: unknown): string => {
    if (caught instanceof ApiRequestError) {
      const number = caught.payload.params?.receiptNumber;
      if (number && caught.code === 'TRANSACTION_ALREADY_REVERSED') return t('earlierReversed', { number: String(number) });
      if (number && caught.code === 'PAYMENT_IDEMPOTENCY_KEY_REUSED') return t('earlierRecorded', { number: String(number) });
      return caught.message;
    }
    return t('cash.failed');
  };

  const submit = async () => {
    if (!token || !payment || problem || payerBlocked || receipt || billStale || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    let result: Awaited<ReturnType<typeof settlePayment>>;
    try {
      result = await settlePayment(tenant, token, payment.id, {
        method: 'CASH',
        tendered: {
          local,
          foreign,
          foreignCurrency,
          // Omitted at the official rate, so the server takes its own figure.
          ...(rateOverridden ? { exchangeRate } : {}),
        },
        // Only when it was not today, so a same-day payment keeps its real time.
        ...(paidOn !== today ? { paidOn } : {}),
        ...(needsReason ? { adjustmentReason: reason.trim() } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
        /*
          A shared unit bill (0099) is paid by one of its debtors, named: the one
          chosen above, this file's citizen unless the clerk chose another (the
          ledger checks they are one). On any other bill, someone other than its
          citizen when «دفعها شخص آخر» names them (BF-79); else nobody, and the
          citizen is the payer. The retry key is bound to the payer (F18).
        */
        ...(paidByCitizenId ? { paidByCitizenId } : {}),
        clientRequestId: heldKey(tenant, keyScope),
        /*
          The credit and the change this page shows (finding F18). The server
          works both out again under the bill's lock, at the rate committed
          then, and refuses the press when either moved — another desk took part
          of the bill, or the official rate changed — rather than hand back other
          change than was counted out.
        */
        expected: { credit, change },
      });
    } catch (caught) {
      logApiError(caught);
      setError(failureText(caught));
      if (caught instanceof ApiRequestError && caught.code === 'PAYMENT_FIGURES_CHANGED') {
        // Nothing was written and the key is kept: the bill and the rate are read again, and the preview with them.
        void queryClient.invalidateQueries({ queryKey: ['municipality-settings', tenant] });
        void queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
      }
      // A key whose act exists is spent; every other failure keeps it, so a retry is answered from the first.
      if (keyIsSpent(caught)) {
        spendKey(tenant, keyScope);
        /*
          That payment was taken, so the balance on screen is from before it,
          and so is every treasury figure. The button stays held (`inFlight`,
          `busy`) until the bill is read again — and stays off after, while
          that read has failed (`billStale`) — so the next press is never
          judged against the old balance.
        */
        setBillMoved(true);
        void queryClient.invalidateQueries({ queryKey: ['treasury', tenant] });
        await queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
      }
      inFlight.current = false;
      setBusy(false);
      return;
    }

    // Recorded: `inFlight` stays held and `receipt` keeps the button off, until the page moves on.
    spendKey(tenant, keyScope);
    setBusy(false);
    // The cash is in a wallet now, so every treasury balance read before it is stale.
    void queryClient.invalidateQueries({ queryKey: ['treasury', tenant] });
    void queryClient.invalidateQueries({ queryKey: ['payment-transactions', tenant, paymentId] });
    if (result.replayed) {
      toast.warning(t('replayedTitle', { number: result.receiptNumber }), {
        description: t('replayedBody', { amount: formatLbp(result.received, locale) }),
      });
    }
    setReceipt({
      receiptNumber: result.receiptNumber,
      occurredAt: result.occurredAt,
      received: result.received,
      remaining: result.remaining,
      changeGiven: result.changeGiven,
      /*
        The notes handed over are this form's, which describe the first attempt
        only when this one recorded it. A replayed receipt prints none rather
        than notes that may not be the ones taken.
      */
      tender:
        foreign > 0 && !result.replayed
          ? {
              local,
              foreign,
              foreignCurrency,
              exchangeRate: result.exchangeRate ?? exchangeRate,
              officialExchangeRate: result.officialExchangeRate,
            }
          : null,
      // This movement's method, so the receipt does not print an earlier movement's.
      method: 'CASH',
    });
  };

  return { busy, error, receipt, billStale, submit };
}
