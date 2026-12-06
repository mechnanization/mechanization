'use client';

import { useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  SUBSCRIPTION_CURRENCIES,
  SUBSCRIPTION_CYCLE,
  SUBSCRIPTION_PAYMENT_MODEL,
  getLabels,
  municipalToday,
  type SubscriptionCurrency,
  type SubscriptionCycle,
  type SubscriptionPaymentModel,
  type SubscriptionPlanVersionView,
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
import { createPlatformPlan } from '@/lib/platform-api';
import { CONSOLE_KEY_STORE } from '@/lib/platform-paths';
import { PLAN_FIELD_OF_CODE, emptyPlanDraft, planDraftFrom, planInForce, planPayload, planProblems, type PlanDraft, type PlanField } from '@/lib/platform-subscription';
import { heldKey, keyIsSpent, outcomeInDoubt, spendKey } from '@/lib/request-id';

/**
 * «نسخة جديدة من خطة الاشتراك»: the payment model, the currency, the setup fee and the recurring amount with its
 * cycle, from a day. A version is written once, never edited: a mistake is corrected by entering it again.
 *
 * The model decides what is asked (a one-time plan has no cycle or recurring amount; a recurring plan has no setup
 * fee), and what is typed is sent as typed, never rounded. The form starts as a copy of the version in force, so a
 * change of price is one field. The retry key is held across every failure and spent only when the server confirms
 * the act exists (`PLATFORM_REQUEST_KEY_REUSED` among them), so a lost answer followed by another press records one
 * version, not two; an answer that never arrived is said as such.
 */
export function PlanDialog({
  tenantId,
  statement,
  open,
  onOpenChange,
  onSaved,
}: {
  tenantId: string;
  statement: Pick<SubscriptionStatementView, 'plans' | 'asOf'>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (plan: SubscriptionPlanVersionView) => void;
}) {
  const t = useTranslations('platform.tenants.planDialog');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <PlanForm tenantId={tenantId} statement={statement} onClose={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function PlanForm({
  tenantId,
  statement,
  onClose,
  onSaved,
}: {
  tenantId: string;
  statement: Pick<SubscriptionStatementView, 'plans' | 'asOf'>;
  onClose: () => void;
  onSaved: (plan: SubscriptionPlanVersionView) => void;
}) {
  const t = useTranslations('platform.tenants.planDialog');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const toast = useToast();
  const today = municipalToday();
  const [draft, setDraft] = useState<PlanDraft>(() => {
    const current = planInForce(statement.plans, today);
    return current ? planDraftFrom(current, today) : emptyPlanDraft(today);
  });
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ message: string; field: PlanField | null; unknown: boolean } | null>(null);
  const inFlight = useRef(false);
  const scope = `platform-plan:${tenantId}` as const;

  const problems = planProblems(draft);
  const set = <K extends keyof PlanDraft>(key: K, value: PlanDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setRefusal(null);
  };
  const error = (field: PlanField): string | undefined => {
    if (refusal?.field === field) return refusal.message;
    return submitted && problems[field] ? t(`invalid.${field}`) : undefined;
  };
  const oneTime = draft.paymentModel === 'SETUP_ONLY';
  const recurringOnly = draft.paymentModel === 'RECURRING_ONLY';

  async function submit() {
    if (inFlight.current) return;
    setSubmitted(true);
    if (Object.keys(problems).length > 0) return;
    inFlight.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const saved = await createPlatformPlan(tenantId, planPayload(draft, heldKey(CONSOLE_KEY_STORE, scope)));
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
        field: caught instanceof ApiRequestError ? (PLAN_FIELD_OF_CODE[caught.code] ?? null) : null,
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
        <Field label={t('effectiveFrom')} htmlFor="plan-from" required error={error('effectiveFrom')}>
          <DatePicker id="plan-from" value={draft.effectiveFrom} onChange={(value) => set('effectiveFrom', value)} locale={language === 'en' ? 'en' : 'ar'} />
        </Field>
        <Field label={t('currency')} htmlFor="plan-currency" required error={error('currency')}>
          <SegmentedControl
            aria-label={t('currency')}
            size="field"
            value={draft.currency}
            onChange={(value) => set('currency', value as SubscriptionCurrency)}
            options={SUBSCRIPTION_CURRENCIES.map((value) => ({ value, label: value }))}
          />
        </Field>
      </div>

      <Field label={t('paymentModel')} htmlFor="plan-model" required error={error('paymentModel')}>
        <SegmentedControl
          aria-label={t('paymentModel')}
          // The three labels begin alike: stacked on a phone so each is read whole, in a row from `sm`.
          className="flex-col items-stretch sm:flex-row"
          value={draft.paymentModel}
          onChange={(value) => set('paymentModel', value as SubscriptionPaymentModel)}
          options={SUBSCRIPTION_PAYMENT_MODEL.map((value) => ({ value, label: labels.subscriptionPaymentModel[value] }))}
        />
      </Field>

      {!oneTime ? (
        <Field label={t('cycle')} htmlFor="plan-cycle" required error={error('cycle')}>
          <SegmentedControl
            aria-label={t('cycle')}
            value={draft.cycle}
            onChange={(value) => set('cycle', value as SubscriptionCycle)}
            options={SUBSCRIPTION_CYCLE.map((value) => ({ value, label: labels.subscriptionCycle[value] }))}
          />
        </Field>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {!recurringOnly ? (
          <Field label={t('setupFee')} htmlFor="plan-setup" required error={error('setupFee')}>
            <Input id="plan-setup" inputMode="decimal" dir="ltr" className="text-start" autoComplete="off" value={draft.setupFee} aria-invalid={Boolean(error('setupFee'))} onChange={(event) => set('setupFee', event.target.value)} />
          </Field>
        ) : null}
        {!oneTime ? (
          <Field label={t('recurringAmount')} htmlFor="plan-recurring" required error={error('recurringAmount')}>
            <Input id="plan-recurring" inputMode="decimal" dir="ltr" className="text-start" autoComplete="off" value={draft.recurringAmount} aria-invalid={Boolean(error('recurringAmount'))} onChange={(event) => set('recurringAmount', event.target.value)} />
          </Field>
        ) : null}
      </div>

      <Field label={t('note')} htmlFor="plan-note" error={error('note')}>
        <Textarea id="plan-note" rows={2} maxLength={500} value={draft.note} onChange={(event) => set('note', event.target.value)} />
      </Field>

      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={busy} className="w-full sm:w-auto">
          {busy ? t('submitting') : t('submit')}
        </Button>
      </DialogFooter>
    </form>
  );
}
