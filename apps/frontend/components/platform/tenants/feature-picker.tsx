'use client';

import { useId } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { FEATURE_CATALOGUE, FEATURE_KEYS, getLabels, type FeatureKey } from '@mechanization/shared-schemas';
import { Checkbox } from '@/components/ui/checkbox';
import { toggleFeature } from '@/lib/platform-tenants';
import { cn } from '@/lib/utils';

/**
 * Which features a new municipality starts with: one box per feature of the catalogue, each saying what it
 * needs. The set is kept whole: ticking one ticks what it requires, and unticking one unticks what requires
 * it (`toggleFeature`), so what the form holds is always a set the server accepts — it never has to refuse
 * `PLATFORM_FEATURE_SET_INVALID` for a form that cannot produce one. The change is said in a live line, so a
 * screen reader hears that a second box moved.
 */
export function FeaturePicker({
  label,
  value,
  onChange,
  disabled,
  error,
}: {
  /** The group's name, read by a screen reader as the box set's legend. */
  label: string;
  value: readonly FeatureKey[];
  onChange: (next: FeatureKey[]) => void;
  disabled?: boolean;
  error?: string;
}) {
  const t = useTranslations('platform.tenants.features');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar').featureKey;
  const prefix = useId();

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-2" aria-invalid={Boolean(error) || undefined}>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {FEATURE_KEYS.map((key) => {
          const id = `${prefix}-${key}`;
          const on = value.includes(key);
          const requires = FEATURE_CATALOGUE[key].requires as readonly FeatureKey[];
          return (
            <label
              key={key}
              htmlFor={id}
              className={cn(
                'flex cursor-pointer select-none items-start gap-2.5 rounded-md border p-2.5 text-sm transition-colors',
                on ? 'border-primary/50 bg-primary/5' : 'hover:bg-accent',
              )}
            >
              <Checkbox id={id} className="mt-0.5" checked={on} onCheckedChange={(next) => onChange(toggleFeature(value, key, next === true))} />
              <span className="min-w-0 space-y-0.5">
                <span className="block font-medium">{labels[key]}</span>
                {requires.length > 0 ? (
                  <span className="block text-xs text-muted-foreground">{t('needs', { names: requires.map((name) => labels[name]).join(t('separator')) })}</span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p role="status" className="text-xs text-muted-foreground">{t('hint', { count: value.length, total: FEATURE_KEYS.length })}</p>
    </fieldset>
  );
}
