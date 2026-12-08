'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ADJUSTMENT_REASON_MIN, municipalToday, writeOffBillSchema } from '@mechanization/shared-schemas';
import { logApiError, writeOffBill, writeOffCharge, type WriteOffBillResult } from '@/lib/api-client';
import { formatLbp } from '@/lib/currency';
import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

/**
 * «شطب» — the manager writes off what is left on a bill on a council decision
 * (0107, docs/old-debts-plan.md decision 10, docs/finance.md §3.8). Not
 * «إلغاء الفاتورة»: the debt was real, so what was paid stays paid and only the
 * rest is forgiven. The reason, the decision number and its date are required;
 * the reason as long as a cancellation's (`ADJUSTMENT_REASON_MIN`). The amount
 * is not typed: the server writes off what is left when it looks.
 *
 * A refusal is thrown on, so `ConfirmDialog` shows the server's coded words
 * beside the action and stays open.
 *
 * With `charge`, one line of the bill is written off instead (BF-79): the same
 * decision fields and roles, what is left on that line alone, and the rest of the
 * bill stays owed (`writeOffCharge`). A late penalty is such a line (BF-44), named as the
 * penalty it is.
 */
export function WriteOffBillDialog({
  open,
  onOpenChange,
  tenant,
  token,
  locale,
  bill,
  charge,
  requestNumber,
  onWrittenOff,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenant: string;
  token: string | null;
  locale: string;
  bill: { id: string; remaining: number; paidAmount: number; currency: string };
  /**
   * One line of the bill to write off, and where it falls, or absent for the bill's rest. `penalty` marks a late
   * penalty (BF-44), which the dialog names as such.
   */
  charge?: { chargeId: string; owed: number; place: React.ReactNode; penalty?: boolean } | null;
  /** The municipal request this bill is the fee of, when it is one: writing it off sends that request to review. */
  requestNumber: string | null;
  /**
   * Called once the server has written it off, with the request it moved on and the bill as it now stands (a line
   * that was the last still owing writes the bill's rest off with it): the page re-reads the bill.
   */
  onWrittenOff: (settledRequest: WriteOffBillResult['settledRequest'], result: WriteOffBillResult) => Promise<void> | void;
}) {
  const t = useTranslations('counterPayment.writeOff');
  const today = useMemo(() => municipalToday(), []);
  const [reason, setReason] = useState('');
  const [decisionRef, setDecisionRef] = useState('');
  const [decisionDate, setDecisionDate] = useState('');

  const reasonShort = reason.trim().length < ADJUSTMENT_REASON_MIN;
  const input = writeOffBillSchema.safeParse({ reason, decisionRef, decisionDate });
  const ready = input.success && !reasonShort && decisionDate <= today;

  const confirm = async (): Promise<void> => {
    if (!token || !input.success || !ready) return;
    let result: WriteOffBillResult;
    try {
      result = charge
        ? await writeOffCharge(tenant, token, charge.chargeId, input.data)
        : await writeOffBill(tenant, token, bill.id, input.data);
    } catch (caught) {
      logApiError(caught);
      throw caught;
    }
    setReason('');
    setDecisionRef('');
    setDecisionDate('');
    await onWrittenOff(result.settledRequest, result);
  };

  const figure = charge ? charge.owed : bill.remaining;
  const copy = charge?.penalty
    ? ({ title: 'penaltyTitle', description: 'penaltyDescription', confirm: 'penaltyConfirm' } as const)
    : charge
      ? ({ title: 'chargeTitle', description: 'chargeDescription', confirm: 'chargeConfirm' } as const)
      : ({ title: 'title', description: 'description', confirm: 'confirm' } as const);
  const amount = bill.currency === 'LBP' ? formatLbp(figure, locale) : `${figure} ${bill.currency}`;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(copy.title)}
      description={t(copy.description)}
      confirmLabel={t(copy.confirm)}
      cancelLabel={t('keep')}
      busyLabel={t('busy')}
      destructive
      confirmDisabled={!ready}
      onConfirm={confirm}
    >
      <Alert variant="warning">
        {charge ? (
          <>
            {charge.place ? <span className="block font-medium">{charge.place}</span> : null}
            {t(charge.penalty ? 'penaltyAmount' : 'chargeAmount', { amount })}
          </>
        ) : bill.paidAmount > 0 ? (
          t('amountPartPaid', { amount })
        ) : (
          t('amount', { amount })
        )}
      </Alert>
      {requestNumber && !charge ? (
        <Alert variant="info">
          {t.rich('requestNote', {
            number: requestNumber,
            code: (chunks) => (
              <bdi dir="ltr" className="font-mono">
                {chunks}
              </bdi>
            ),
          })}
        </Alert>
      ) : null}
      <Field
        label={t('reason', { min: ADJUSTMENT_REASON_MIN })}
        htmlFor="write-off-reason"
        required
        error={reason && reasonShort ? t('reasonTooShort', { min: ADJUSTMENT_REASON_MIN }) : undefined}
      >
        <Textarea
          id="write-off-reason"
          value={reason}
          maxLength={500}
          placeholder={t('reasonPlaceholder')}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('decisionRef')} htmlFor="write-off-decision-ref" required>
          <Input
            id="write-off-decision-ref"
            value={decisionRef}
            maxLength={100}
            placeholder={t('decisionRefPlaceholder')}
            onChange={(event) => setDecisionRef(event.target.value)}
          />
        </Field>
        <Field label={t('decisionDate')} htmlFor="write-off-decision-date" required>
          <DatePicker
            id="write-off-decision-date"
            value={decisionDate}
            onChange={setDecisionDate}
            max={today}
            locale={locale === 'en' ? 'en' : 'ar'}
          />
        </Field>
      </div>
    </ConfirmDialog>
  );
}
