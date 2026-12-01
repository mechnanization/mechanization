'use client';

import type { useTranslations } from 'next-intl';
import { getLabels, type ApplicantCapacity, type RequestType } from '@mechanization/shared-schemas';
import type { CitizenProfileProperty } from '@/lib/api-client';
import { onlineCopy } from '@/lib/online-payment';
import type { Paper } from '@/components/citizen/request-wizard/papers-step';
import type { RequestTypeSettingView } from '@/lib/requests-api';
import { Alert } from '@/components/ui/alert';
import { Money } from '@/components/ui/money';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';

/** «قبل الإصدار» — the wizard's last step: what will be sent, and the fee. */
export function ReviewStep({
  t,
  locale,
  requestType,
  property,
  propertyLabel,
  capacity,
  papers,
  chosenType,
  retrying,
  sendError,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  requestType: RequestType | '';
  property: CitizenProfileProperty | undefined;
  propertyLabel: (card: CitizenProfileProperty) => string;
  capacity: ApplicantCapacity | '';
  papers: Paper[];
  chosenType: RequestTypeSettingView | undefined;
  retrying: boolean;
  sendError: string | null;
}): React.JSX.Element {
  const labels = getLabels(locale);
  return (
    <div className="space-y-4">
      <SummaryList>
        <SummaryRow label={t('summary.type')}>{requestType ? labels.requestType[requestType] : '—'}</SummaryRow>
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
        <SummaryRow label={t('summary.capacity')}>{capacity ? labels.applicantCapacity[capacity] : '—'}</SummaryRow>
        <SummaryRow label={t('summary.papers')}>{papers.length}</SummaryRow>
        <SummaryRow label={t('summary.fee')}>
          {chosenType && chosenType.feeAmount > 0 ? <Money amount={chosenType.feeAmount} locale={locale} exact /> : t('free')}
        </SummaryRow>
      </SummaryList>
      <p className="text-sm text-muted-foreground">
        {chosenType && chosenType.feeAmount > 0 ? t('afterPaid', onlineCopy()) : t('afterFree')}
      </p>
      {retrying ? <Alert variant="warning">{t('retrying')}</Alert> : null}
      {sendError ? (
        <Alert variant="destructive" live="alert">
          {sendError}
        </Alert>
      ) : null}
    </div>
  );
}
