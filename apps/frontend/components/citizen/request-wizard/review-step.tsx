'use client';

import type { useTranslations } from 'next-intl';
import { getLabels, type ApplicantCapacity, type OfferedRequestForm } from '@mechanization/shared-schemas';
import type { CitizenProfileProperty } from '@/lib/api-client';
import { onlineCopy } from '@/lib/online-payment';
import { formName } from '@/components/request-forms/form-renderer';
import type { Paper } from '@/components/citizen/request-wizard/papers-step';
import { Alert } from '@/components/ui/alert';
import { Money } from '@/components/ui/money';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';

/** «المراجعة والإرسال» — the wizard's last step: what will be sent, the fee, and a refusal if the last press had one. */
export function ReviewStep({
  t,
  locale,
  chosenForm,
  asksProperty,
  property,
  propertyLabel,
  asksCapacity,
  capacity,
  papers,
  fee,
  retrying,
  sendError,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  chosenForm: OfferedRequestForm | null;
  asksProperty: boolean;
  property: CitizenProfileProperty | undefined;
  propertyLabel: (card: CitizenProfileProperty) => string;
  asksCapacity: boolean;
  capacity: ApplicantCapacity | '';
  papers: Paper[];
  fee: number;
  retrying: boolean;
  sendError: string | null;
}): React.JSX.Element {
  const labels = getLabels(locale);
  return (
    <div className="space-y-4">
      <SummaryList>
        <SummaryRow label={t('summary.type')}>
          {chosenForm ? formName(chosenForm, locale) : '—'}
        </SummaryRow>
        {asksProperty ? (
          <SummaryRow label={t('summary.property')}>
            {property ? (
              <>
                {propertyLabel(property)}
                {property.propertyNumber ? (
                  <>
                    {' '}
                    <bdi dir="ltr" className="font-mono">
                      {property.propertyNumber}
                    </bdi>
                  </>
                ) : null}
              </>
            ) : (
              t('noProperty')
            )}
          </SummaryRow>
        ) : null}
        {asksCapacity ? <SummaryRow label={t('summary.capacity')}>{capacity ? labels.applicantCapacity[capacity] : '—'}</SummaryRow> : null}
        <SummaryRow label={t('summary.papers')}>{papers.length}</SummaryRow>
        <SummaryRow label={t('summary.fee')}>
          {fee > 0 ? <Money amount={fee} locale={locale} exact /> : t('free')}
        </SummaryRow>
      </SummaryList>
      <p className="text-sm text-muted-foreground">{fee > 0 ? t('afterPaid', onlineCopy()) : t('afterFree')}</p>
      {retrying ? <Alert variant="warning">{t('retrying')}</Alert> : null}
      {sendError ? (
        <Alert variant="destructive" live="alert">
          {sendError}
        </Alert>
      ) : null}
    </div>
  );
}
