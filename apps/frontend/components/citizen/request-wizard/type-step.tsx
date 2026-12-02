'use client';

import type { useTranslations } from 'next-intl';
import type { OfferedRequestForm } from '@mechanization/shared-schemas';
import { formName, wording } from '@/components/request-forms/form-renderer';
import { Alert } from '@/components/ui/alert';
import { ChoiceCard } from '@/components/ui/field';
import { Money } from '@/components/ui/money';

/** «ماذا تطلب؟» — the wizard's first step: which form, and a warning when the file lacks what it copies. */
export function TypeStep({
  t,
  locale,
  forms,
  chosenId,
  choose,
  blocked,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  forms: OfferedRequestForm[];
  chosenId: string | null;
  choose: (next: { kind: 'form'; id: string }) => void;
  blocked: Parameters<typeof wording>[0][];
}): React.JSX.Element {
  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label={t('steps.type')} className="grid gap-2 sm:grid-cols-2">
        {forms.map((form) => (
          <ChoiceCard
            key={form.id}
            name="request-type"
            value={`form:${form.id}`}
            checked={chosenId === form.id}
            onChange={() => choose({ kind: 'form', id: form.id })}
            title={formName(form, locale)}
            description={form.feeAmount > 0 ? <Money amount={form.feeAmount} locale={locale} exact /> : t('free')}
            className="min-h-touch"
          />
        ))}
      </div>
      {blocked.length > 0 ? (
        <Alert variant="warning" live="alert">
          {t('fileIncomplete', { field: blocked.map((field) => wording(field, locale)).join('، ') })}
        </Alert>
      ) : null}
    </div>
  );
}
