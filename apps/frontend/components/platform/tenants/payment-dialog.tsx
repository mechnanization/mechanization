'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_PAYMENT_METHOD,
  getLabels,
  municipalToday,
  type SubscriptionCurrency,
  type SubscriptionLedgerEntryView,
  type SubscriptionPaymentMethod,
  type SubscriptionStatementView,
} from '@mechanization/shared-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { recordPlatformPayment } from '@/lib/platform-api';
import { CONSOLE_KEY_STORE } from '@/lib/platform-paths';
import { PAYMENT_FIELD_OF_CODE, currencyOn, emptyPaymentDraft, paymentPayload, paymentProblems, type PaymentDraft, type PaymentField } from '@/lib/platform-subscription';
import { heldKey, keyIsSpent, outcomeInDoubt, spendKey } from '@/lib/request-id';

/**
 * «تسجيل دفعة»: what was actually received, the day it arrived, how, and an optional reference and note.
 *
 * The payment must be in the currency of the plan in force on the day it was received (P10), so that currency is
 * **read from the plans, not chosen**: changing the day changes it, and a day with no plan in force says so and
 * holds the button (the server answers `SUBSCRIPTION_NO_PLAN_ON_DATE`). The day cannot be in the future. What is
 * typed is sent as typed, never rounded. The retry key is held across every failure and spent only when the server
 * confirms the act exists, so a lost answer and a second press record one payment, not two; an answer that never
 * arrived is said as such. The note is the ledger's one free-text field, and the form says not to type personal data
 * in it.
 */
export function PaymentDialog({
  tenantId,
  statement,
  open,
  onOpenChange,
  onSaved,
}: {
  tenantId: string;
  statement: Pick<SubscriptionStatementView, 'plans'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (entry: SubscriptionLedgerEntryView) => void;
}) {
  const t = useTranslations('platform.tenants.paymentDialog');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <PaymentForm tenantId={tenantId} statement={statement} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({
  tenantId,
  statement,
  onClose,
  onSaved,
}: {
  tenantId: string;
  statement: Pick<SubscriptionStatementView, 'plans'>;
  onClose: () => void;
  onSaved: (entry: SubscriptionLedgerEntryView) => void;
}) {
  const t = useTranslations('platform.tenants.paymentDialog');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const toast = useToast();
  const today = municipalToday();
  const [draft, setDraft] = useState<PaymentDraft>(() => emptyPaymentDraft(today, currencyOn(statement.plans, today) ?? 'USD'));
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ message: string; field: PaymentField | null; unknown: boolean } | null>(null);
  const inFlight = useRef(false);
  const scope = `platform-payment:${tenantId}` as const;

  // The currency is the plan's on the day received; with no plan then, the draft's own (and the button is held).
  const planCurrency = currencyOn(statement.plans, draft.receivedOn);
  const effective: PaymentDraft = { ...draft, currency: planCurrency ?? draft.currency };
  const problems = paymentProblems(effective);
  const noPlan = planCurrency === null && /^\d{4}-\d{2}-\d{2}$/.test(draft.receivedOn);

  const set = <K extends keyof PaymentDraft>(key: K, value: PaymentDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setRefusal(null);
  };
  const error = (field: PaymentField): string | undefined => {
    if (refusal?.field === field) return refusal.message;
    return submitted && problems[field] ? t(`invalid.${field}`) : undefined;
  };

  async function submit() {
    if (inFlight.current) return;
    setSubmitted(true);
    if (Object.keys(problems).length > 0 || noPlan) return;
    inFlight.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const saved = await recordPlatformPayment(tenantId, paymentPayload(effective, heldKey(CONSOLE_KEY_STORE, scope)));
      spendKey(CONSOLE_KEY_STORE, scope);
      toast.success(t('saved'));
      onSaved(saved);
      onClose();
    } catch (caught) {
      logApiError(caught);
      if (keyIsSpent(caught)) spendKey(CONSOLE_KEY_STORE, scope);
      const keyReused = caught instanceof ApiRequestError && caught.code === 'PLATFORM_REQUEST_KEY_REUSED';
      setRefusal({
        message: keyReused ? t('keyReused') : caught instanceof ApiRequestError ? caught.message : t('failed'),
        field: caught instanceof ApiRequestError ? (PAYMENT_FIELD_OF_CODE[caught.code] ?? null) : null,
        unknown: !keyReused && outcomeInDoubt(caught),
      });
      inFlight.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      // A grid item's minimum is its content: without this a long model label widens the form past the dialog.
      className="min-w-0 space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {refusal && refusal.field === null ? (
        <Alert variant="destructive" live="alert">
          {refusal.message}
          {refusal.unknown ? <p className="mt-1">{t('unknownOutcome')}</p> : null}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('receivedOn')} htmlFor="payment-date" required error={error('receivedOn') ?? (noPlan ? t('noPlanOnDate') : undefined)}>
          <DatePicker id="payment-date" value={draft.receivedOn} onChange={(value) => set('receivedOn', value)} max={today} locale={language === 'en' ? 'en' : 'ar'} />
        </Field>
        <Field label={t('amount')} htmlFor="payment-amount" required error={error('amount')}>
          <Input id="payment-amount" inputMode="decimal" dir="ltr" className="text-start" autoComplete="off" autoFocus value={draft.amount} aria-invalid={Boolean(error('amount'))} onChange={(event) => set('amount', event.target.value)} />
        </Field>
      </div>

      <Field label={t('currency')} htmlFor="payment-currency" required error={error('currency')}>
        <div className="space-y-1.5">
          <SegmentedControl
            aria-label={t('currency')}
            size="field"
            value={effective.currency}
            disabled={planCurrency !== null}
            onChange={(value) => set('currency', value as SubscriptionCurrency)}
            options={SUBSCRIPTION_CURRENCIES.map((value) => ({ value, label: value }))}
          />
          {planCurrency ? <p className="text-xs text-muted-foreground">{t('currencyOnDate', { currency: planCurrency })}</p> : null}
        </div>
      </Field>

      <Field label={t('method')} htmlFor="payment-method" required error={error('method')}>
        <SegmentedControl
          aria-label={t('method')}
          size="field"
          value={draft.method}
          onChange={(value) => set('method', value as SubscriptionPaymentMethod)}
          options={SUBSCRIPTION_PAYMENT_METHOD.map((value) => ({ value, label: labels.subscriptionPaymentMethod[value] }))}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('reference')} htmlFor="payment-reference" error={error('reference')}>
          <Input id="payment-reference" dir="auto" autoComplete="off" maxLength={120} value={draft.reference} aria-invalid={Boolean(error('reference'))} onChange={(event) => set('reference', event.target.value)} />
        </Field>
        <Field label={t('note')} htmlFor="payment-note" error={error('note')}>
          <Textarea id="payment-note" rows={2} maxLength={500} value={draft.note} onChange={(event) => set('note', event.target.value)} />
        </Field>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">{t('noteWarning')}</p>

      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={busy || noPlan} className="w-full sm:w-auto">
          {busy ? t('submitting') : t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
