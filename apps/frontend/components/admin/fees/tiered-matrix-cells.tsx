'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getLabels } from '@mechanization/shared-schemas';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  presetOf,
  PRICED_UNIT_TYPES,
  UNIT_TYPE_PRESET_KEYS,
  UNIT_TYPE_PRESETS,
  type BracketDraft,
  type BracketField,
  type UnitTypePreset,
} from '@/lib/fee-notice-draft';
import { cn } from '@/lib/utils';

/*
  «جدول الفئات»'s cells and their ids (PAGE-11, cleanup sprint, 2026-12-01: moved out of `tiered-matrix-editor.tsx`
  unchanged): where a bracket's field is, the unit-type menu, a value an extension row mirrors from its base, and the
  few words a row's unit types are said in, which the preview reads too.
*/

const FIELD_SUFFIX: Record<BracketField, string> = {
  code: 'code',
  labelAr: 'label',
  minArea: 'min',
  maxArea: 'max',
  levels: 'levels',
  amount: 'amount',
  // The button that opens the row's unit types.
  unitTypes: 'types',
};

/** The id of one bracket's field, so the wizard can put the focus on the one to fix (FRM-2). */
export function bracketFieldId(key: string, field: BracketField): string {
  return `${key}-${FIELD_SUFFIX[field]}`;
}

/** Puts the focus on a bracket's field after the paint that drew it. */
export function focusField(key: string, field: BracketField) {
  requestAnimationFrame(() => document.getElementById(bracketFieldId(key, field))?.focus());
}

/**
 * A row's unit types in a few words: the group's name when they are one —
 * «جميع الوحدات», «سكني فقط» — or the types themselves. The menu's button and an
 * extension row both say it, so a duplex reads as its base does, and the review reads the sent table with it.
 */
export function typesSummary(
  unitTypes: BracketDraft['unitTypes'],
  locale: string,
  t: ReturnType<typeof useTranslations<'fees.matrix'>>,
): string {
  const preset = presetOf(unitTypes);
  if (preset) return t(`preset.${preset}`);
  const labels = getLabels(locale);
  return unitTypes.length > 0 ? unitTypes.map((type) => labels.unitType[type]).join(t('separator')) : t('noTypes');
}

/** A value an extension row takes from its base: read, not typed, at a field's height so the row stays in line. */
export function Mirrored({ children, numeric, title }: { children: React.ReactNode; numeric?: boolean; title?: string }) {
  return (
    <span
      title={title}
      className={cn(
        'flex h-10 items-center text-sm text-muted-foreground',
        numeric && 'tabular-nums',
        title && 'block max-w-36 truncate leading-10',
      )}
    >
      {numeric ? <bdi dir="ltr">{children}</bdi> : children}
    </span>
  );
}

/**
 * A row's unit types: a button naming the choice — the group's name, or the
 * types themselves — that opens the groups (`UNIT_TYPE_PRESETS`) and each type
 * on its own. The menu stays open while the clerk ticks, so several types are
 * one visit.
 */
export function UnitTypesMenu({
  id,
  value,
  invalid,
  describedBy,
  locale,
  onChange,
}: {
  id: string;
  value: BracketDraft;
  invalid: boolean;
  describedBy?: string;
  locale: string;
  onChange: (unitTypes: BracketDraft['unitTypes']) => void;
}) {
  const t = useTranslations('fees.matrix');
  const labels = getLabels(locale);
  const preset = presetOf(value.unitTypes);
  const summary = typesSummary(value.unitTypes, locale, t);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          title={summary}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className={cn('w-36 justify-between font-normal', invalid && 'border-destructive')}
        >
          <span className={cn('truncate', value.unitTypes.length === 0 && 'text-muted-foreground')}>{summary}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>{t('presets')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preset ?? ''}
          onValueChange={(key) => onChange([...UNIT_TYPE_PRESETS[key as UnitTypePreset]])}
        >
          {UNIT_TYPE_PRESET_KEYS.map((key) => (
            <DropdownMenuRadioItem key={key} value={key} onSelect={(event) => event.preventDefault()}>
              {t(`preset.${key}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('typesOneByOne')}</DropdownMenuLabel>
        {PRICED_UNIT_TYPES.map((type) => (
          <DropdownMenuCheckboxItem
            key={type}
            checked={value.unitTypes.includes(type)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(next) =>
              onChange(
                next === true ? [...value.unitTypes, type] : value.unitTypes.filter((chosen) => chosen !== type),
              )
            }
          >
            {labels.unitType[type]}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

