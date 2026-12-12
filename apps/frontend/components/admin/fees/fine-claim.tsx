'use client';

import { useMemo } from 'react';
import { Pencil } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getLabels, municipalToday, violationTypeName, type FeeCitizenUnit } from '@mechanization/shared-schemas';
import { CitizenPicker, type PickedCitizen } from '@/components/admin/citizen-picker';
import { FormSection } from '@/components/admin/fees/form-section';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { Textarea } from '@/components/ui/textarea';
import { getCitizenFeeUnits } from '@/lib/api-client';
import { formatTypedAmount } from '@/lib/currency';
import { formatDay } from '@/lib/dates';
import { typedAmount } from '@/lib/fee-notice-draft';
import type { FineDraft, FineField } from '@/lib/claim-draft';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useViolationTypes } from '@/lib/violation-types';

/** Where a refused fine field takes the focus. */
export const FINE_FIELD_ID: Record<FineField, string> = {
  citizenId: 'fine-citizen',
  violationTypeId: 'fine-type',
  amount: 'fine-amount',
  referenceNumber: 'fine-reference',
  referenceDate: 'fine-reference-date',
  violationDate: 'fine-violation-date',
  reason: 'fine-reason',
  unitId: 'fine-unit',
  propertyNumber: 'fine-parcel',
};

/** The «no property» item of the unit select: Radix refuses an empty value for an item. */
const NO_UNIT = 'none';

const count = (value: number) => value.toLocaleString('en-US');

/**
 * «غرامة مخالفة»'s step (BF-41, docs/billing-charges-plan.md §7): one fine on one citizen, from a municipal-police
 * «محضر ضبط» or a council or court decision. Recorded, it owes nothing: the manager's approval raises its bill. The reference
 * is required, so a fine always says what it rests on; the property is optional and either one of his units, from his file, or a
 * رقم العقار he holds. The money box is the fee's own (`CurrencyInput`, read by `typedAmount`).
 */
export function FineFields({
  fine,
  set,
  tenant,
  base,
  token,
  locale,
  chosen,
  onPick,
  fieldError,
}: {
  fine: FineDraft;
  set: (patch: Partial<FineDraft>) => void;
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
  chosen: PickedCitizen | null;
  onPick: (citizen: PickedCitizen | null) => void;
  fieldError: (field: FineField) => string | undefined;
}) {
  const t = useTranslations('fees.fine');
  const tForm = useTranslations('fees.issueForm');
  const labels = getLabels(locale);
  const types = useViolationTypes(tenant, base, token, { errorMessage: t('typeFailed') });
  const active = types.data ?? [];
  const units = useStaffQuery({
    queryKey: ['fee-citizen-units', tenant, fine.citizenId],
    queryFn: (accessToken, signal) => getCitizenFeeUnits(tenant, accessToken, fine.citizenId, signal),
    tenant,
    base,
    token: fine.citizenId ? token : null,
    errorMessage: t('property.failed'),
  });
  const held = units.data?.items ?? [];
  /** A violation and its document are not dated ahead (the server's rule, read on the municipality's calendar). */
  const today = useMemo(() => municipalToday(), []);

  /** A type the clerk picks starts the amount at the type's own, over an amount not yet typed. */
  const pickType = (id: string) => {
    const type = active.find((candidate) => candidate.id === id);
    set({
      violationTypeId: id,
      ...(type?.defaultAmount && !fine.amount ? { amount: formatTypedAmount(String(type.defaultAmount), 0) } : {}),
    });
  };
  const unitLine = (unit: FeeCitizenUnit) =>
    [
      unit.unitType ? labels.unitType[unit.unitType as keyof typeof labels.unitType] ?? unit.unitType : labels.propertyType[unit.propertyType as keyof typeof labels.propertyType] ?? unit.propertyType,
      unit.unitCode,
      unit.propertyNumber ? t('property.parcel', { number: unit.propertyNumber }) : null,
      unit.area ? t('property.area', { area: count(unit.area) }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="divide-y">
      <FormSection title={t('section.title')} description={t('section.hint')}>
        <Field label={t('citizen')} htmlFor={FINE_FIELD_ID.citizenId} required error={fieldError('citizenId')} errorElsewhere className="md:max-w-xl">
          <CitizenPicker
            id={FINE_FIELD_ID.citizenId}
            tenant={tenant}
            token={token}
            value={chosen}
            onChange={(citizen) => {
              onPick(citizen);
              set({ citizenId: citizen?.id ?? '' });
            }}
          />
        </Field>

        <Field label={t('type')} htmlFor={FINE_FIELD_ID.violationTypeId} required error={fieldError('violationTypeId')} errorElsewhere className="md:max-w-xl">
          <Select value={fine.violationTypeId} onValueChange={pickType} disabled={active.length === 0}>
            <SelectTrigger id={FINE_FIELD_ID.violationTypeId}>
              <SelectValue placeholder={t('typePlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {active.map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  {violationTypeName(type, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {types.error ? (
          <p className="text-sm text-muted-foreground" data-readout="fineTypeFailed">
            {types.error}
          </p>
        ) : !types.loading && active.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-readout="fineTypeNone">
            {t('typeNone')}
          </p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('amount')} htmlFor={FINE_FIELD_ID.amount} required error={fieldError('amount')} errorElsewhere>
            <CurrencyInput
              id={FINE_FIELD_ID.amount}
              unit={tForm('lbp')}
              placeholder="750,000"
              value={fine.amount}
              invalid={Boolean(fieldError('amount'))}
              inputClassName="text-lg font-semibold sm:text-lg"
              onChange={(raw) => set({ amount: formatTypedAmount(raw, 0) })}
            />
          </Field>
          <Field label={t('violationDate')} htmlFor={FINE_FIELD_ID.violationDate} required error={fieldError('violationDate')} errorElsewhere>
            <DatePicker
              id={FINE_FIELD_ID.violationDate}
              value={fine.violationDate}
              max={today}
              onChange={(violationDate) => set({ violationDate })}
              locale={locale === 'en' ? 'en' : 'ar'}
            />
          </Field>
        </div>
      </FormSection>

      <FormSection title={t('reference.title')} description={t('reference.hint')}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('reference.number')} htmlFor={FINE_FIELD_ID.referenceNumber} required error={fieldError('referenceNumber')} errorElsewhere>
            <Input
              id={FINE_FIELD_ID.referenceNumber}
              value={fine.referenceNumber}
              invalid={Boolean(fieldError('referenceNumber'))}
              onChange={(event) => set({ referenceNumber: event.target.value })}
              placeholder={t('reference.placeholder')}
              maxLength={80}
            />
          </Field>
          <Field label={t('reference.date')} htmlFor={FINE_FIELD_ID.referenceDate} error={fieldError('referenceDate')} errorElsewhere>
            <DatePicker
              id={FINE_FIELD_ID.referenceDate}
              value={fine.referenceDate}
              max={today}
              onChange={(referenceDate) => set({ referenceDate })}
              locale={locale === 'en' ? 'en' : 'ar'}
              clearable
            />
          </Field>
        </div>
        <Field label={t('reason')} htmlFor={FINE_FIELD_ID.reason} error={fieldError('reason')} errorElsewhere>
          <Textarea
            id={FINE_FIELD_ID.reason}
            value={fine.reason}
            onChange={(event) => set({ reason: event.target.value })}
            rows={3}
            maxLength={500}
          />
        </Field>
      </FormSection>

      <FormSection title={t('property.title')} description={t('property.hint')}>
        {!fine.citizenId ? (
          <p className="text-sm text-muted-foreground">{t('property.chooseCitizen')}</p>
        ) : (
          <>
            <Field label={t('property.unit')} htmlFor={FINE_FIELD_ID.unitId} error={fieldError('unitId')} errorElsewhere className="md:max-w-xl">
              <Select value={fine.unitId || NO_UNIT} onValueChange={(next) => set({ unitId: next === NO_UNIT ? '' : next })} disabled={units.loading}>
                <SelectTrigger id={FINE_FIELD_ID.unitId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_UNIT}>{t('property.none')}</SelectItem>
                  {held.map((unit) => (
                    <SelectItem key={unit.id} value={unit.id}>
                      {unitLine(unit)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {units.error && !units.data ? <p className="text-sm text-muted-foreground">{units.error}</p> : null}
            <Field label={t('property.number')} htmlFor={FINE_FIELD_ID.propertyNumber} error={fieldError('propertyNumber')} errorElsewhere className="md:max-w-xs">
              <Input
                id={FINE_FIELD_ID.propertyNumber}
                value={fine.propertyNumber}
                invalid={Boolean(fieldError('propertyNumber'))}
                onChange={(event) => set({ propertyNumber: event.target.value })}
                placeholder="1553"
                dir="ltr"
                maxLength={40}
              />
            </Field>
            <p className="text-xs text-muted-foreground">{t('property.blocks')}</p>
          </>
        )}
      </FormSection>
    </div>
  );
}

/** What «غرامة مخالفة» is about to record, read back as the fee's review reads its own, with a «تعديل» to its step. */
export function FineReview({
  fine,
  chosen,
  typeName,
  onEdit,
}: {
  fine: FineDraft;
  chosen: PickedCitizen | null;
  /** The chosen type's name in the page's language, or null while it is not read. */
  typeName: string | null;
  onEdit: () => void;
}) {
  const t = useTranslations('fees.fine');
  const tForm = useTranslations('fees.issueForm');
  const amount = typedAmount(fine.amount);
  const section = tForm('steps.fine');
  return (
    <div className="divide-y">
      <FormSection
        title={section}
        action={
          <Button type="button" variant="outline" size="sm" onClick={onEdit} aria-label={tForm('review.editSection', { section })}>
            <Pencil className="size-3.5" aria-hidden />
            {tForm('review.edit')}
          </Button>
        }
      >
        <SummaryList>
          <SummaryRow label={t('citizen')}>
            {chosen ? (
              <>
                <bdi>{chosen.fullName}</bdi> — <bdi dir="ltr">{chosen.referenceNumber ?? '—'}</bdi>
              </>
            ) : (
              '—'
            )}
          </SummaryRow>
          <SummaryRow label={t('type')}>{typeName ?? '—'}</SummaryRow>
          <SummaryRow label={t('amount')}>
            <span dir="ltr" className="tabular-nums">
              {amount ? amount.toLocaleString('en-US') : '—'}
            </span>{' '}
            <span className="font-normal text-muted-foreground">{tForm('lbp')}</span>
          </SummaryRow>
          <SummaryRow label={t('violationDate')}>{fine.violationDate ? formatDay(fine.violationDate) : '—'}</SummaryRow>
          <SummaryRow label={t('reference.number')}>{fine.referenceNumber.trim() || '—'}</SummaryRow>
          {fine.referenceDate ? <SummaryRow label={t('reference.date')}>{formatDay(fine.referenceDate)}</SummaryRow> : null}
          {fine.reason.trim() ? <SummaryRow label={t('reason')}>{fine.reason.trim()}</SummaryRow> : null}
          <SummaryRow label={t('property.title')}>
            {fine.unitId ? t('property.aUnit') : fine.propertyNumber.trim() ? t('property.parcel', { number: fine.propertyNumber.trim() }) : t('property.none')}
          </SummaryRow>
        </SummaryList>
        <p className="text-sm text-muted-foreground" data-readout="fineOwesNothing">
          {t('owesNothing')}
        </p>
      </FormSection>
    </div>
  );
}
