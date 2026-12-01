'use client';

import type { useTranslations } from 'next-intl';
import { getLabels, type RequestType } from '@mechanization/shared-schemas';
import { ChoiceCard } from '@/components/ui/field';
import { Money } from '@/components/ui/money';
import type { RequestTypeSettingView } from '@/lib/requests-api';

/** «ما الذي تحتاجه؟» — the wizard's first step: which paper or service. */
export function TypeStep({
  t,
  locale,
  types,
  requestType,
  onChange,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  types: RequestTypeSettingView[];
  requestType: RequestType | '';
  onChange: (value: RequestType) => void;
}): React.JSX.Element {
  const labels = getLabels(locale);
  return (
    <div role="radiogroup" aria-label={t('steps.type')} className="grid gap-2 sm:grid-cols-2">
      {types.map((setting) => (
        <ChoiceCard
          key={setting.requestType}
          name="request-type"
          value={setting.requestType}
          checked={requestType === setting.requestType}
          onChange={(value) => onChange(value as RequestType)}
          title={labels.requestType[setting.requestType]}
          description={setting.feeAmount > 0 ? <Money amount={setting.feeAmount} locale={locale} exact /> : t('free')}
          className="min-h-touch"
        />
      ))}
    </div>
  );
}
