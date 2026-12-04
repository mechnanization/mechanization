'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  FEE_BASIS,
  FEE_BEARER,
  FEE_FREQUENCY,
  FEE_TYPE_LEGAL_BASIS_MAX,
  FEE_TYPE_NAME_MAX,
  FEE_TYPE_REVENUE_ARTICLE_MAX,
  createFeeTypeSchema,
  getLabels,
  updateFeeTypeSchema,
  type FeeBasis,
  type FeeBearer,
  type FeeFrequency,
  type FeeTypeView,
} from '@mechanization/shared-schemas';
import { createFeeType, logApiError, updateFeeType } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** The basis select's value for "no default": a Radix select holds no empty string. */
const NO_BASIS = 'NONE';

/**
 * Adds a fee type, or edits one (0127, BF-28). The manager's; the server refuses
 * anyone else. A type a notice was issued for keeps its frequency (S5): the
 * select is shown fixed, and the server and the trigger refuse it anyway.
 */
export function FeeTypeDialog({
  tenant,
  token,
  locale,
  editing,
  onClose,
}: {
  tenant: string;
  token: string;
  locale: string;
  /** The type being edited, or null to add one. */
  editing: FeeTypeView | null;
  onClose: () => void;
}) {
  const t = useTranslations('feeTypes');
  const labels = getLabels(locale);
  const queryClient = useQueryClient();
  const [nameAr, setNameAr] = useState(editing?.nameAr ?? '');
  const [nameEn, setNameEn] = useState(editing?.nameEn ?? '');
  const [legalBasis, setLegalBasis] = useState(editing?.legalBasis ?? '');
  const [frequency, setFrequency] = useState<FeeFrequency>(editing?.frequency ?? 'ANNUALLY');
  const [bearer, setBearer] = useState<FeeBearer>(editing?.defaultBearer ?? 'OCCUPANT');
  const [basis, setBasis] = useState<FeeBasis | typeof NO_BASIS>(editing?.defaultBasis ?? NO_BASIS);
  const [lateFeeApplies, setLateFeeApplies] = useState(editing?.lateFeeApplies ?? true);
  const [revenueArticle, setRevenueArticle] = useState(editing?.revenueArticle ?? '');
  const [sortOrder, setSortOrder] = useState(String(editing?.sortOrder ?? 100));
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const frequencyFixed = Boolean(editing && editing.noticeCount > 0);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (inFlight.current) return;
    // An edit sends null for a cleared text; a new type leaves it out.
    const cleared = (value: string) => (editing ? value.trim() || null : value.trim() || undefined);
    const body = {
      nameAr,
      nameEn: cleared(nameEn),
      legalBasis: cleared(legalBasis),
      ...(frequencyFixed ? {} : { frequency }),
      defaultBearer: bearer,
      defaultBasis: basis === NO_BASIS ? null : basis,
      lateFeeApplies,
      revenueArticle: cleared(revenueArticle),
      sortOrder: Number(sortOrder) || 0,
    };
    const parsed = editing ? updateFeeTypeSchema.safeParse(body) : createFeeTypeSchema.safeParse(body);
    if (!parsed.success) {
      setNameError(t('nameRequired'));
      document.getElementById('fee-type-name')?.focus();
      return;
    }
    setNameError(null);
    setFormError(null);
    inFlight.current = true;
    setBusy(true);
    try {
      if (editing) await updateFeeType(tenant, token, editing.id, parsed.data as never);
      else await createFeeType(tenant, token, parsed.data as never);
      await queryClient.invalidateQueries({ queryKey: ['fee-types', tenant] });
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
          <Field htmlFor="fee-type-name" label={t('nameAr')} error={nameError ?? undefined} required>
            <Input
              id="fee-type-name"
              value={nameAr}
              maxLength={FEE_TYPE_NAME_MAX}
              placeholder={t('nameArPlaceholder')}
              invalid={Boolean(nameError)}
              onChange={(event) => {
                setNameAr(event.target.value);
                setNameError(null);
              }}
            />
          </Field>
          <Field htmlFor="fee-type-name-en" label={t('nameEn')}>
            <Input
              id="fee-type-name-en"
              dir="ltr"
              value={nameEn}
              maxLength={FEE_TYPE_NAME_MAX}
              placeholder={t('nameEnPlaceholder')}
              onChange={(event) => setNameEn(event.target.value)}
            />
          </Field>
          <Field htmlFor="fee-type-legal-basis" label={t('legalBasis')}>
            <Input
              id="fee-type-legal-basis"
              value={legalBasis}
              maxLength={FEE_TYPE_LEGAL_BASIS_MAX}
              placeholder={t('legalBasisPlaceholder')}
              onChange={(event) => setLegalBasis(event.target.value)}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="fee-type-frequency" label={t('frequency')} required>
              <Select
                value={frequency}
                disabled={frequencyFixed}
                onValueChange={(value) => setFrequency(value as FeeFrequency)}
              >
                <SelectTrigger id="fee-type-frequency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FEE_FREQUENCY.map((value) => (
                    <SelectItem key={value} value={value}>
                      {labels.feeFrequency[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field htmlFor="fee-type-bearer" label={t('defaultBearer')} required>
              <Select value={bearer} onValueChange={(value) => setBearer(value as FeeBearer)}>
                <SelectTrigger id="fee-type-bearer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FEE_BEARER.map((value) => (
                    <SelectItem key={value} value={value}>
                      {labels.feeBearer[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {frequencyFixed ? (
            <p className="text-xs text-muted-foreground">{t('frequencyFixed', { count: editing?.noticeCount ?? 0 })}</p>
          ) : null}

          <Field htmlFor="fee-type-basis" label={t('defaultBasis')}>
            <Select value={basis} onValueChange={(value) => setBasis(value as FeeBasis | typeof NO_BASIS)}>
              <SelectTrigger id="fee-type-basis">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_BASIS}>{t('basisOnNotice')}</SelectItem>
                {FEE_BASIS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {labels.feeBasis[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="fee-type-article" label={t('revenueArticle')}>
              <Input
                id="fee-type-article"
                dir="ltr"
                value={revenueArticle}
                maxLength={FEE_TYPE_REVENUE_ARTICLE_MAX}
                onChange={(event) => setRevenueArticle(event.target.value)}
              />
            </Field>
            <Field htmlFor="fee-type-order" label={t('sortOrder')}>
              <Input
                id="fee-type-order"
                inputMode="numeric"
                dir="ltr"
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value.replace(/[^\d]/g, ''))}
              />
            </Field>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-sm">
            <Checkbox
              id="fee-type-late-fee"
              checked={lateFeeApplies}
              onCheckedChange={(checked) => setLateFeeApplies(checked === true)}
              className="mt-0.5"
            />
            <span className="space-y-0.5">
              <span className="block font-medium">{t('lateFeeApplies')}</span>
              <span className="block text-xs text-muted-foreground">{t('lateFeeHint')}</span>
            </span>
          </label>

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
