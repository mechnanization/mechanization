'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { canSpanLevels, compareUnitTypes, getLabels, unitTypeName, type UnitTypeView } from '@mechanization/shared-schemas';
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
  typeNamesOf,
  typeRefOf,
  typesOf,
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
 * A row's unit types in a few words: the bases as the group's name when they are one —
 * «جميع الوحدات», «سكني فقط» — or one by one, then the municipality's own types by name (per-type brackets).
 * The menu's button and an extension row both say it, so a duplex reads as its base does, and the
 * review reads the sent table with it.
 */
export function typesSummary(
  unitTypes: BracketDraft['unitTypes'],
  locale: string,
  t: ReturnType<typeof useTranslations<'fees.matrix'>>,
  /** The municipality's types the bracket names, already in the page's language. */
  typeNames: readonly string[] = [],
): string {
  const labels = getLabels(locale);
  const preset = presetOf(unitTypes);
  const bases =
    unitTypes.length === 0
      ? []
      : [preset ? t(`preset.${preset}`) : unitTypes.map((type) => labels.unitType[type]).join(t('separator'))];
  const parts = [...bases, ...typeNames];
  return parts.length > 0 ? parts.join(t('separator')) : t('noTypes');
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
 * A row's unit types: a button naming the choice — the group's name, or the types themselves —
 * that opens the groups (`UNIT_TYPE_PRESETS`), **the municipality's own types** from «أنواع الوحدات»
 * (per-type brackets: a type added there is here without a deploy, and priced by itself) and each whole
 * category on its own. The menu stays open while the clerk ticks, so several types are one visit.
 *
 * A type priced here is read by itself: its units leave their base's bracket for this one. A
 * category ticked whole prices every unit on it that no bracket names by type.
 */
export function UnitTypesMenu({
  id,
  value,
  invalid,
  describedBy,
  locale,
  types,
  onChange,
}: {
  id: string;
  value: BracketDraft;
  invalid: boolean;
  describedBy?: string;
  locale: string;
  /** The municipality's list, every type; an empty one (still loading, or never read) offers the bases alone. */
  types: readonly UnitTypeView[];
  onChange: (next: Pick<BracketDraft, 'unitTypes' | 'types'>) => void;
}) {
  const t = useTranslations('fees.matrix');
  const labels = getLabels(locale);
  const preset = presetOf(value.unitTypes);
  const named = typesOf(value);
  const summary = typesSummary(value.unitTypes, locale, t, typeNamesOf(value, locale));
  const chosenIds = new Set(named.map((ref) => ref.id.toLowerCase()));
  // More than one level is for dwellings alone: a shop's or an office's type is offered greyed out, not hidden.
  const oneLevelOnly = Number(value.levels) !== 1;
  const offered = types
    .filter((type) => type.isActive || type.unitCount > 0 || chosenIds.has(type.id.toLowerCase()))
    .sort(compareUnitTypes);
  const empty = value.unitTypes.length === 0 && named.length === 0;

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
          <span className={cn('truncate', empty && 'text-muted-foreground')}>{summary}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[min(28rem,var(--radix-dropdown-menu-content-available-height))] w-64 overflow-y-auto"
      >
        <DropdownMenuLabel>{t('presets')}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={preset ?? ''}
          onValueChange={(key) =>
            onChange({ unitTypes: [...UNIT_TYPE_PRESETS[key as UnitTypePreset]], types: [...named] })
          }
        >
          {UNIT_TYPE_PRESET_KEYS.map((key) => (
            <DropdownMenuRadioItem key={key} value={key} onSelect={(event) => event.preventDefault()}>
              {t(`preset.${key}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {offered.length > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>{t('typesFromList')}</DropdownMenuLabel>
            <p className="px-2 pb-1 text-xs leading-snug text-muted-foreground">{t('typesFromListHint')}</p>
            {offered.map((type) => {
              const chosen = chosenIds.has(type.id.toLowerCase());
              return (
                <DropdownMenuCheckboxItem
                  key={type.id}
                  checked={chosen}
                  disabled={oneLevelOnly && !canSpanLevels(type.baseType) && !chosen}
                  onSelect={(event) => event.preventDefault()}
                  onCheckedChange={(next) =>
                    onChange({
                      unitTypes: value.unitTypes,
                      types:
                        next === true
                          ? [...named, typeRefOf(type)]
                          : named.filter((ref) => ref.id.toLowerCase() !== type.id.toLowerCase()),
                    })
                  }
                >
                  <span className="truncate">{unitTypeName(type, locale)}</span>
                  {type.isActive ? null : (
                    <span className="ms-1 shrink-0 text-xs text-muted-foreground">{t('typeSwitchedOff')}</span>
                  )}
                </DropdownMenuCheckboxItem>
              );
            })}
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('typesOneByOne')}</DropdownMenuLabel>
        {offered.length > 0 ? (
          <p className="px-2 pb-1 text-xs leading-snug text-muted-foreground">{t('typesOneByOneHint')}</p>
        ) : null}
        {PRICED_UNIT_TYPES.map((type) => (
          <DropdownMenuCheckboxItem
            key={type}
            checked={value.unitTypes.includes(type)}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(next) =>
              onChange({
                unitTypes: next === true ? [...value.unitTypes, type] : value.unitTypes.filter((chosen) => chosen !== type),
                types: [...named],
              })
            }
          >
            {offered.length > 0 ? t('wholeCategory', { type: labels.unitType[type] }) : labels.unitType[type]}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
