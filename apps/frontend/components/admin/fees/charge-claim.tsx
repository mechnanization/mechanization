'use client';

import { Pencil } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { BillTypeSelect } from '@/components/admin/bill-type-select';
import { CitizenPicker, type PickedCitizen } from '@/components/admin/citizen-picker';
import { FormSection } from '@/components/admin/fees/form-section';
import { LatePenaltyFields, LatePenaltyText } from '@/components/admin/fees/late-penalty-fields';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formatTypedAmount } from '@/lib/currency';
import { formatDay } from '@/lib/dates';
import { typedAmount } from '@/lib/fee-notice-draft';
import type { ChargeDraft, ChargeField } from '@/lib/claim-draft';

/** Where a refused charge field takes the focus. */
export const CHARGE_FIELD_ID: Record<ChargeField, string> = {
  citizenId: 'charge-citizen',
  title: 'charge-title',
  amount: 'charge-amount',
  dueDate: 'charge-due',
  latePenaltyPercent: 'charge-late-rate',
};

/**
 * «تكليف مباشر»'s step «المكلَّف والمبلغ»: one charge on one citizen, with nothing
 * behind it (a penalty, a certificate fee, a correction), so no frequency and no
 * scope. The money box is the one the fee's step uses (`CurrencyInput`, read by
 * `typedAmount`), not a second one of its own.
 */
export function ChargeFields({
  charge,
  set,
  tenant,
  token,
  locale,
  chosen,
  onPick,
  existingTitles,
  fieldError,
}: {
  charge: ChargeDraft;
  set: (patch: Partial<ChargeDraft>) => void;
  tenant: string;
  token: string | null;
  locale: string;
  chosen: PickedCitizen | null;
  onPick: (citizen: PickedCitizen | null) => void;
  existingTitles: string[];
  fieldError: (field: ChargeField) => string | undefined;
}) {
  const t = useTranslations('fees.charge');
  const tForm = useTranslations('fees.issueForm');
  return (
    <div className="divide-y">
      <FormSection title={t('section.title')} description={t('section.hint')}>
        <Field
          label={t('citizen')}
          htmlFor={CHARGE_FIELD_ID.citizenId}
          required
          error={fieldError('citizenId')}
          errorElsewhere
          className="md:max-w-xl"
        >
          <CitizenPicker
            id={CHARGE_FIELD_ID.citizenId}
            tenant={tenant}
            token={token}
            value={chosen}
            onChange={(citizen) => {
              onPick(citizen);
              set({ citizenId: citizen?.id ?? '' });
            }}
          />
        </Field>

        <Field
          label={t('billType')}
          htmlFor={CHARGE_FIELD_ID.title}
          required
          error={fieldError('title')}
          errorElsewhere
        >
          <BillTypeSelect
            id={CHARGE_FIELD_ID.title}
            locale={locale}
            value={charge.title}
            onChange={(title) => set({ title })}
            existingTitles={existingTitles}
            placeholder={t('billTypePlaceholder')}
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label={t('amount')}
            htmlFor={CHARGE_FIELD_ID.amount}
            required
            error={fieldError('amount')}
            errorElsewhere
          >
            <CurrencyInput
              id={CHARGE_FIELD_ID.amount}
              unit={tForm('lbp')}
              placeholder="250,000"
              value={charge.amount}
              invalid={Boolean(fieldError('amount'))}
              inputClassName="text-lg font-semibold sm:text-lg"
              onChange={(raw) => set({ amount: formatTypedAmount(raw, 0) })}
            />
          </Field>
          <Field
            label={t('dueDate')}
            htmlFor={CHARGE_FIELD_ID.dueDate}
            required
            error={fieldError('dueDate')}
            errorElsewhere
          >
            <DatePicker
              id={CHARGE_FIELD_ID.dueDate}
              value={charge.dueDate}
              onChange={(dueDate) => set({ dueDate })}
              locale={locale === 'en' ? 'en' : 'ar'}
            />
          </Field>
        </div>

        {/* Art. 109 (BF-90): a charge has no type, so nothing locks the box; it starts ticked at the municipality's rate. */}
        <LatePenaltyFields choice={charge} set={set} idPrefix="charge" lockedBy={null} rateError={fieldError('latePenaltyPercent')} />
      </FormSection>
    </div>
  );
}

/** What «تكليف مباشر» is about to record, read back as the fee's review reads its own, with a «تعديل» to its step. */
export function ChargeReview({
  charge,
  chosen,
  onEdit,
}: {
  charge: ChargeDraft;
  chosen: PickedCitizen | null;
  onEdit: () => void;
}) {
  const t = useTranslations('fees.charge');
  const tForm = useTranslations('fees.issueForm');
  const tLate = useTranslations('fees.latePenalty');
  const amount = typedAmount(charge.amount);
  const section = tForm('steps.charge');
  return (
    <div className="divide-y">
      <FormSection
        title={section}
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onEdit}
            aria-label={tForm('review.editSection', { section })}
          >
            <Pencil className="size-3.5" aria-hidden />
            {tForm('review.edit')}
          </Button>
        }
      >
        <SummaryList>
          <SummaryRow label={t('citizen')}>
            {chosen ? `${chosen.fullName} — ${chosen.referenceNumber ?? '—'}` : '—'}
          </SummaryRow>
          <SummaryRow label={t('billType')}>{charge.title.trim() || '—'}</SummaryRow>
          <SummaryRow label={t('amount')}>
            <span dir="ltr" className="tabular-nums">
              {amount ? amount.toLocaleString('en-US') : '—'}
            </span>{' '}
            <span className="font-normal text-muted-foreground">{tForm('lbp')}</span>
          </SummaryRow>
          <SummaryRow label={t('dueDate')}>{charge.dueDate ? formatDay(charge.dueDate) : '—'}</SummaryRow>
          <SummaryRow label={tLate('review.label')}>
            <LatePenaltyText choice={charge} />
          </SummaryRow>
        </SummaryList>
      </FormSection>
    </div>
  );
}
