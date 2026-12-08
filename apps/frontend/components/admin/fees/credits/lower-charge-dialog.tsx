'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ADJUSTMENT_REASON_MIN, lowerChargeSchema, type BillChargeLine } from '@mechanization/shared-schemas';
import { getPaymentById, logApiError, lowerCharge, type LowerChargeResult } from '@/lib/api-client';
import { currencyUnit, formatMoney, formatTypedAmount, parseAmount } from '@/lib/currency';
import { useStaffQuery } from '@/lib/use-staff-query';
import { ChargePlace } from '@/components/bill-charge-lines';
import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CurrencyInput } from '@/components/ui/currency-input';
import { ChoiceCard, Field } from '@/components/ui/field';
import { LoadingState } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';

/** A charge «تخفيض البند» can lower: one still standing, with something to lower (the server's own test). */
function lowerable(charge: BillChargeLine): boolean {
  return (charge.status === 'OPEN' || charge.status === 'PAID') && charge.amount > 0;
}

/**
 * «تخفيض البند» (0131, BF-74; the manager, `CHARGE_LOWER_ROLES`), from «فواتير تأثّرت بتصحيحات»: one charge of the
 * bill takes a new, lower amount, with a reason. The bill's amount drops by the difference. What the charge had been
 * paid above its new amount comes off the bill into a credit on the person's file (the product owner's choice of
 * 2026-12-06): no money moves, and the credit is used on their next bills or paid out by the manager's voucher.
 *
 * The bill is read fresh on opening, for its charges and what each was paid; the figures under the form are that
 * arithmetic, and the server does it again under the bill's lock. A refusal is thrown on, so `ConfirmDialog` shows
 * the server's coded words and stays open.
 */
export function LowerChargeDialog({
  open,
  onOpenChange,
  tenant,
  base,
  token,
  locale,
  billId,
  onLowered,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
  billId: string;
  onLowered: (result: LowerChargeResult) => Promise<void> | void;
}): React.JSX.Element {
  const t = useTranslations('credits.lower');
  const bill = useStaffQuery({
    queryKey: ['fees-payments', tenant, 'bill', billId],
    queryFn: (accessToken) => getPaymentById(tenant, accessToken, billId),
    tenant,
    base,
    token: open ? token : null,
    errorMessage: t('billFailed'),
    fresh: true,
  });
  const charges = (bill.data?.charges ?? []).filter(lowerable);
  const currency = bill.data?.currency ?? 'LBP';
  const decimals = currency === 'LBP' ? 0 : 2;

  const [chargeId, setChargeId] = useState('');
  const [amountRaw, setAmountRaw] = useState('');
  const [reason, setReason] = useState('');

  // One charge is the choice made for the manager.
  useEffect(() => {
    if (!chargeId && charges.length === 1) setChargeId(charges[0].chargeId);
  }, [chargeId, charges]);

  const charge = charges.find((candidate) => candidate.chargeId === chargeId) ?? null;
  const amount = parseAmount(amountRaw);
  const typed = amountRaw.trim() !== '';
  const notBelow = charge !== null && typed && amount >= charge.amount;
  const input = lowerChargeSchema.safeParse({ amount, reason });
  const reasonShort = reason.trim().length < ADJUSTMENT_REASON_MIN;
  const ready = charge !== null && typed && !notBelow && input.success;

  const lowered = charge && typed && !notBelow ? charge.amount - amount : 0;
  const credit = charge && typed && !notBelow ? Math.max(0, charge.paid - amount) : 0;
  const money = (value: number) => formatMoney(value, currency, locale);

  const confirm = async (): Promise<void> => {
    if (!token || !charge || !ready || !input.success) return;
    let result: LowerChargeResult;
    try {
      result = await lowerCharge(tenant, token, charge.chargeId, input.data);
    } catch (caught) {
      logApiError(caught);
      throw caught;
    }
    setChargeId('');
    setAmountRaw('');
    setReason('');
    await onLowered(result);
  };

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('title')}
      description={t('description')}
      confirmLabel={t('confirm')}
      cancelLabel={t('keep')}
      busyLabel={t('busy')}
      confirmDisabled={!ready}
      onConfirm={confirm}
    >
      {bill.loading ? (
        <LoadingState label={t('loading')} />
      ) : bill.error && !bill.data ? (
        <Alert variant="destructive">{bill.error}</Alert>
      ) : charges.length === 0 ? (
        <Alert variant="warning">{t('noCharges')}</Alert>
      ) : (
        <>
          <Field label={t('charge')} htmlFor={`lower-charge-${charges[0].chargeId}`} required>
            <div className="space-y-2">
              {charges.map((candidate) => (
                <ChoiceCard
                  key={candidate.chargeId}
                  id={`lower-charge-${candidate.chargeId}`}
                  name="lower-charge"
                  value={candidate.chargeId}
                  checked={chargeId === candidate.chargeId}
                  onChange={setChargeId}
                  title={`${t('period', { period: candidate.periodKey })} · ${money(candidate.amount)}`}
                  description={
                    <span className="space-x-2 rtl:space-x-reverse">
                      <ChargePlace charge={candidate} />
                      <span>{t('paid', { amount: money(candidate.paid) })}</span>
                    </span>
                  }
                />
              ))}
            </div>
          </Field>
          <Field
            label={t('newAmount')}
            htmlFor="lower-charge-amount"
            required
            error={notBelow && charge ? t('notBelow', { amount: money(charge.amount) }) : undefined}
          >
            <CurrencyInput
              id="lower-charge-amount"
              unit={currencyUnit(currency, locale)}
              value={amountRaw}
              onChange={(raw) => setAmountRaw(formatTypedAmount(raw, decimals))}
              invalid={notBelow}
              disabled={!charge}
            />
          </Field>
          <Field
            label={t('reason', { min: ADJUSTMENT_REASON_MIN })}
            htmlFor="lower-charge-reason"
            required
            error={reason && reasonShort ? t('reasonTooShort', { min: ADJUSTMENT_REASON_MIN }) : undefined}
          >
            <Textarea
              id="lower-charge-reason"
              value={reason}
              maxLength={500}
              placeholder={t('reasonPlaceholder')}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          {lowered > 0 && bill.data ? (
            <Alert variant={credit > 0 ? 'warning' : 'info'} title={t('outcomeTitle')}>
              <ul className="list-disc space-y-0.5 ps-5">
                <li>{t('outcomeBill', { amount: money(bill.data.amount - lowered) })}</li>
                {credit > 0 ? (
                  <li>{t('outcomeCredit', { amount: money(credit) })}</li>
                ) : (
                  <li>{t('outcomeNoCredit')}</li>
                )}
              </ul>
            </Alert>
          ) : null}
        </>
      )}
    </ConfirmDialog>
  );
}
