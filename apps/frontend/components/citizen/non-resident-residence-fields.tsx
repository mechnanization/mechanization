'use client';

import { useId } from 'react';
import { useTranslations } from 'next-intl';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/**
 * Where a non-resident lives, and whether that is outside Lebanon («مغترب»).
 * Shared by the form and «تغيير الإقامة»; the two word the question differently.
 */
export function NonResidentResidenceFields({
  label,
  placeholder,
  path,
  error,
  maxLength,
  place,
  livesAbroad,
  onPlaceChange,
  onLivesAbroadChange,
}: {
  label: string;
  placeholder: string;
  /** The form's field path, for «غير مؤكَّد»; the dialog has none. */
  path?: string;
  error?: string;
  maxLength?: number;
  place: string;
  livesAbroad: boolean;
  onPlaceChange: (place: string) => void;
  onLivesAbroadChange: (livesAbroad: boolean) => void;
}) {
  const t = useTranslations('nonResidentResidence');
  const id = useId();
  const abroadId = useId();

  return (
    <div>
      <Field label={label} htmlFor={id} path={path} required error={error}>
        <Input
          id={id}
          value={place}
          maxLength={maxLength}
          placeholder={placeholder}
          invalid={Boolean(error)}
          onChange={(event) => onPlaceChange(event.target.value)}
        />
      </Field>
      <label htmlFor={abroadId} className="flex min-h-touch cursor-pointer select-none items-center gap-2.5 text-sm">
        <Checkbox
          id={abroadId}
          checked={livesAbroad}
          onCheckedChange={(checked) => onLivesAbroadChange(checked === true)}
        />
        {t('livesAbroad')}
      </label>
    </div>
  );
}
