'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  VIOLATION_FINE_AMOUNT_MAX,
  VIOLATION_TYPE_NAME_MAX,
  VIOLATION_TYPE_TEXT_MAX,
  createViolationTypeSchema,
  updateViolationTypeSchema,
  type ViolationTypeView,
} from '@mechanization/shared-schemas';
import { createViolationType, logApiError, updateViolationType } from '@/lib/api-client';
import { formatTypedAmount } from '@/lib/currency';
import { typedAmount } from '@/lib/fee-notice-draft';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/**
 * Adds a violation type, or edits one (0130, BF-41). The manager's; the server refuses anyone else. Beside «أنواع الرسوم»'s
 * dialog: a name, its legal basis, the amount a fine of this type starts at, the revenue line it reports under, the order.
 */
export function ViolationTypeDialog({
  tenant,
  token,
  editing,
  onClose,
}: {
  tenant: string;
  token: string;
  /** The type being edited, or null to add one. */
  editing: ViolationTypeView | null;
  onClose: () => void;
}) {
  const t = useTranslations('violationTypes');
  const queryClient = useQueryClient();
  const [nameAr, setNameAr] = useState(editing?.nameAr ?? '');
  const [nameEn, setNameEn] = useState(editing?.nameEn ?? '');
  const [legalBasis, setLegalBasis] = useState(editing?.legalBasis ?? '');
  const [amount, setAmount] = useState(editing?.defaultAmount ? editing.defaultAmount.toLocaleString('en-US') : '');
  const [revenueArticle, setRevenueArticle] = useState(editing?.revenueArticle ?? '');
  const [sortOrder, setSortOrder] = useState(String(editing?.sortOrder ?? 100));
  const [nameError, setNameError] = useState<string | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (inFlight.current) return;
    // An edit sends null for a cleared text; a new type leaves it out.
    const cleared = (value: string) => (editing ? value.trim() || null : value.trim() || undefined);
    const typed = typedAmount(amount);
    if (amount.trim() && !typed) {
      setAmountError(t('amountInvalid'));
      document.getElementById('violation-type-amount')?.focus();
      return;
    }
    const body = {
      nameAr,
      nameEn: cleared(nameEn),
      legalBasis: cleared(legalBasis),
      defaultAmount: typed || (editing ? null : undefined),
      revenueArticle: cleared(revenueArticle),
      sortOrder: Number(sortOrder) || 0,
    };
    const parsed = editing ? updateViolationTypeSchema.safeParse(body) : createViolationTypeSchema.safeParse(body);
    if (!parsed.success) {
      const onAmount = parsed.error.issues.some((issue) => issue.path[0] === 'defaultAmount');
      setNameError(onAmount ? null : t('nameRequired'));
      setAmountError(onAmount ? t('amountInvalid') : null);
      document.getElementById(onAmount ? 'violation-type-amount' : 'violation-type-name')?.focus();
      return;
    }
    setNameError(null);
    setAmountError(null);
    setFormError(null);
    inFlight.current = true;
    setBusy(true);
    try {
      if (editing) await updateViolationType(tenant, token, editing.id, parsed.data as never);
      else await createViolationType(tenant, token, parsed.data as never);
      await queryClient.invalidateQueries({ queryKey: ['violation-types', tenant] });
      onClose();
    } catch (caught) {
      logApiError(caught);
      // Already the localised text for the code (TXT-6).
      setFormError(caught instanceof Error ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open || busy ? undefined : onClose())}>
      <DialogContent className="max-w-lg" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{editing ? t('editTitle') : t('addTitle')}</DialogTitle>
          <DialogDescription>{t('dialogDescription')}</DialogDescription>
        </DialogHeader>

        <form noValidate className="space-y-4" onSubmit={submit}>
          <Field htmlFor="violation-type-name" label={t('nameAr')} error={nameError ?? undefined} required>
            <Input
              id="violation-type-name"
              value={nameAr}
              maxLength={VIOLATION_TYPE_NAME_MAX}
              placeholder={t('nameArPlaceholder')}
              invalid={Boolean(nameError)}
              onChange={(event) => {
                setNameAr(event.target.value);
                setNameError(null);
              }}
            />
          </Field>
          <Field htmlFor="violation-type-name-en" label={t('nameEn')}>
            <Input
              id="violation-type-name-en"
              dir="ltr"
              value={nameEn}
              maxLength={VIOLATION_TYPE_NAME_MAX}
              onChange={(event) => setNameEn(event.target.value)}
            />
          </Field>
          <Field htmlFor="violation-type-legal-basis" label={t('legalBasis')}>
            <Input
              id="violation-type-legal-basis"
              value={legalBasis}
              maxLength={VIOLATION_TYPE_TEXT_MAX}
              placeholder={t('legalBasisPlaceholder')}
              onChange={(event) => setLegalBasis(event.target.value)}
            />
          </Field>
          <Field htmlFor="violation-type-amount" label={t('defaultAmount')} error={amountError ?? undefined}>
            <CurrencyInput
              id="violation-type-amount"
              unit={t('lbp')}
              value={amount}
              invalid={Boolean(amountError)}
              onChange={(raw) => {
                setAmount(formatTypedAmount(raw, 0));
                setAmountError(null);
              }}
            />
          </Field>
          <p className="text-xs text-muted-foreground">{t('defaultAmountHint', { max: VIOLATION_FINE_AMOUNT_MAX.toLocaleString('en-US') })}</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="violation-type-article" label={t('revenueArticle')}>
              <Input
                id="violation-type-article"
                dir="ltr"
                value={revenueArticle}
                maxLength={VIOLATION_TYPE_TEXT_MAX}
                onChange={(event) => setRevenueArticle(event.target.value)}
              />
            </Field>
            <Field htmlFor="violation-type-order" label={t('sortOrder')}>
              <Input
                id="violation-type-order"
                inputMode="numeric"
                dir="ltr"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value.replace(/[^\d]/g, ''))}
              />
            </Field>
          </div>

          {formError ? (
            <Alert variant="destructive" live="alert">
              {formError}
            </Alert>
          ) : null}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={busy} className="w-full sm:w-auto">
              {busy ? t('saving') : editing ? t('save') : t('add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
