'use client';

import type { useTranslations } from 'next-intl';
import { APPLICANT_CAPACITY, getLabels, type ApplicantCapacity } from '@mechanization/shared-schemas';
import type { CitizenProfileProperty } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { ChoiceCard, Field } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

/** «العقار والصفة» — the wizard's property step: which card, its unit, the capacity and the purpose, as the form asks. */
export function PropertyStep({
  t,
  locale,
  asksProperty,
  needsProperty,
  properties,
  propertyEntryId,
  pickProperty,
  propertyLabel,
  property,
  units,
  buildingUnitId,
  setBuildingUnitId,
  asksCapacity,
  capacity,
  setCapacity,
  setStepError,
  asksPurpose,
  purpose,
  setPurpose,
}: {
  t: ReturnType<typeof useTranslations<'citizenRequests.wizard'>>;
  locale: string;
  asksProperty: boolean;
  needsProperty: boolean;
  properties: CitizenProfileProperty[];
  propertyEntryId: string;
  pickProperty: (id: string) => void;
  propertyLabel: (card: CitizenProfileProperty) => string;
  property: CitizenProfileProperty | undefined;
  units: CitizenProfileProperty['units'];
  buildingUnitId: string;
  setBuildingUnitId: (id: string) => void;
  asksCapacity: boolean;
  capacity: ApplicantCapacity | '';
  setCapacity: (value: ApplicantCapacity) => void;
  setStepError: (value: string | null) => void;
  asksPurpose: boolean;
  purpose: string;
  setPurpose: (value: string) => void;
}): React.JSX.Element {
  const labels = getLabels(locale);
  return (
    <div className="space-y-5">
      {asksProperty ? (
        needsProperty && properties.length === 0 ? (
          <Alert variant="warning">{t('noCardsNeeded')}</Alert>
        ) : (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">
              {needsProperty ? t('propertyNeeded') : t('propertyOptional')}
            </legend>
            <div role="radiogroup" className="grid gap-2">
              {!needsProperty ? (
                <ChoiceCard
                  name="request-property"
                  value=""
                  checked={propertyEntryId === ''}
                  onChange={() => pickProperty('')}
                  title={t('noProperty')}
                  className="min-h-touch"
                />
              ) : null}
              {properties.map((card) => (
                <ChoiceCard
                  key={card.id}
                  name="request-property"
                  value={card.id}
                  checked={propertyEntryId === card.id}
                  onChange={pickProperty}
                  title={propertyLabel(card)}
                  description={
                    <>
                      {card.propertyNumber ? (
                        <>
                          {t('propertyNumber')}{' '}
                          <bdi dir="ltr" className="font-mono">
                            {card.propertyNumber}
                          </bdi>
                        </>
                      ) : (
                        t('propertyNoNumber')
                      )}
                      {card.neighborhood ? ` · ${card.neighborhood}` : null}
                      {card.buildingName ? ` · ${card.buildingName}` : null}
                    </>
                  }
                  className="min-h-touch"
                />
              ))}
            </div>
          </fieldset>
        )
      ) : null}

      {asksProperty && property && units.length > 0 ? (
        <Field htmlFor="request-unit" label={t('unit')} optionalLabel={t('optional')}>
          {/* Keyed on the card, so a unit cleared above is cleared in Radix too (docs/gotchas.md). */}
          <Select
            key={property.id}
            value={buildingUnitId || 'WHOLE'}
            onValueChange={(value) => setBuildingUnitId(value === 'WHOLE' ? '' : value)}
          >
            <SelectTrigger id="request-unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="WHOLE">{t('wholeProperty')}</SelectItem>
              {units.map((unit) => (
                <SelectItem key={unit.id} value={unit.id}>
                  {unit.unitCode ?? t('unitNoCode')}
                  {unit.floor ? ` · ${t('floor', { floor: unit.floor })}` : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {asksCapacity ? (
        <Field htmlFor="request-capacity" label={t('capacity')} required>
          <Select
            value={capacity}
            onValueChange={(value) => {
              setCapacity(value as ApplicantCapacity);
              setStepError(null);
            }}
          >
            <SelectTrigger id="request-capacity">
              <SelectValue placeholder={t('capacityPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              {APPLICANT_CAPACITY.map((value) => (
                <SelectItem key={value} value={value}>
                  {labels.applicantCapacity[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      ) : null}

      {asksPurpose ? (
        <Field htmlFor="request-purpose" label={t('purpose')} optionalLabel={t('optional')}>
          <Textarea
            id="request-purpose"
            rows={2}
            maxLength={500}
            value={purpose}
            placeholder={t('purposePlaceholder')}
            onChange={(event) => setPurpose(event.target.value)}
          />
        </Field>
      ) : null}
    </div>
  );
}
