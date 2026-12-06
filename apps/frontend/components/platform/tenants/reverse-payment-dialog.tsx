'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { SubscriptionLedgerEntryView } from '@mechanization/shared-schemas';
import { SubscriptionAmount } from '@/components/platform/subscription-amount';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { formatDay } from '@/lib/dates';
import { reversePlatformPayment } from '@/lib/platform-api';
import { CONSOLE_KEY_STORE } from '@/lib/platform-paths';
import { reversalPayload, reversalProblem } from '@/lib/platform-subscription';
import { heldKey, keyIsSpent, outcomeInDoubt, spendKey } from '@/lib/request-id';

/**
 * «عكس الدفعة»: a required reason, and nothing to edit — the entry is never changed or deleted, a reversal of the
 * same amount is recorded and is final. The retry key is the entry's own (`platform-reverse:<entryId>`), held until
 * the server confirms the reversal exists (`SUBSCRIPTION_PAYMENT_ALREADY_REVERSED` and `PLATFORM_REQUEST_KEY_REUSED`
 * among them), so a lost answer and a second press record one reversal. The refusal is shown in place with the
 * dialog still open; an answer that never arrived says the reversal may exist.
 */
export function ReversePaymentDialog({
  tenantId,
  entry,
  onOpenChange,
  onDone,
}: {
  tenantId: string;
  /** The payment to reverse; null while the dialog is closed. */
  entry: SubscriptionLedgerEntryView | null;
  onOpenChange: (open: boolean) => void;
  onDone: (reversal: SubscriptionLedgerEntryView) => void;
}) {
  const t = useTranslations('platform.tenants.reverseDialog');
  const toast = useToast();
  const [reason, setReason] = useState('');

  return (
    <ConfirmDialog
      open={entry !== null}
      onOpenChange={(next) => {
        if (!next) setReason('');
        onOpenChange(next);
      }}
      destructive
      title={t('title')}
      description={
        <>
          {t('description')}
          {entry ? (
            <span className="mt-2 flex flex-wrap items-baseline gap-x-2 font-medium text-foreground">
              <SubscriptionAmount amount={entry.amount} currency={entry.currency} />
              <span>{t('entry', { date: formatDay(entry.receivedOn) })}</span>
            </span>
          ) : null}
        </>
      }
      confirmLabel={t('confirm')}
      cancelLabel={t('cancel')}
      busyLabel={t('busy')}
      confirmDisabled={reversalProblem(reason)}
      onConfirm={async () => {
        if (!entry) return;
        const scope = `platform-reverse:${entry.id}` as const;
        try {
          const done = await reversePlatformPayment(tenantId, entry.id, reversalPayload(reason, heldKey(CONSOLE_KEY_STORE, scope)));
          spendKey(CONSOLE_KEY_STORE, scope);
          toast.success(t('done'));
          setReason('');
          onDone(done);
        } catch (caught) {
          logApiError(caught);
          if (keyIsSpent(caught)) spendKey(CONSOLE_KEY_STORE, scope);
          if (caught instanceof ApiRequestError && caught.code !== 'PLATFORM_REQUEST_KEY_REUSED' && !outcomeInDoubt(caught)) throw caught;
          // The reversal may exist (an answer that never arrived), or an earlier attempt of this form recorded one.
          throw new Error(caught instanceof ApiRequestError && caught.code === 'PLATFORM_REQUEST_KEY_REUSED' ? caught.message : t('unknownOutcome'));
        }
      }}
    >
      <Field label={t('reason')} htmlFor="reverse-reason" required>
        <Textarea id="reverse-reason" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}
