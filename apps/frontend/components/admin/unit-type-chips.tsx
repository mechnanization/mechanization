'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { isStructuralUnitType } from '@mechanization/shared-schemas';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/segmented-control';
import { Input } from '@/components/ui/input';
import type { UnitTypeOption } from '@/lib/unit-types';

/** Premises shown as chips before «أنواع أخرى…» (FX-16, D-2): a 3 × 3 grid. */
const UNIT_TYPE_CHIP_LIMIT = 9;

/** The chips the grid shows: the first nine, and the chosen type takes the ninth place when it falls past it. */
export function visiblePremises(premises: readonly UnitTypeOption[], value: string): UnitTypeOption[] {
  if (premises.length <= UNIT_TYPE_CHIP_LIMIT) return [...premises];
  const head = premises.slice(0, UNIT_TYPE_CHIP_LIMIT);
  if (head.some((option) => option.value === value)) return head;
  const chosen = premises.find((option) => option.value === value);
  return chosen ? [...head.slice(0, UNIT_TYPE_CHIP_LIMIT - 1), chosen] : head;
}

const GRID = 'grid grid-cols-3 gap-2 [&>button]:h-auto [&>button]:min-h-12 [&>button]:w-full [&>button]:text-center';

/**
 * A unit's type as chips (FX-16, D-2). `options` come from `unitTypeOptions` in
 * its order, structural types last; they are split here into the premises (at
 * most nine chips, then a searchable list in the same place) and the structural
 * row, which always shows. Choosing calls `onChange` with the option's value,
 * which the caller turns into `unitType` and `unitTypeId` exactly as the Select did.
 */
export function UnitTypeChips({
  options,
  value,
  onChange,
  id,
}: {
  options: readonly UnitTypeOption[];
  value: string;
  onChange: (value: string) => void;
  id?: string;
}): React.JSX.Element {
  const t = useTranslations('unitTypePicker');
  const searchId = useId();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const moreRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Focus follows the switch, but not on the first paint.
  const switched = useRef(false);

  const premises = options.filter((option) => !(isStructuralUnitType(option.unitType) && !option.unitTypeId));
  const structural = options.filter((option) => isStructuralUnitType(option.unitType) && !option.unitTypeId);
  const hasMore = premises.length > UNIT_TYPE_CHIP_LIMIT;

  useEffect(() => {
    if (!switched.current) return;
    if (searching) searchRef.current?.focus();
    else moreRef.current?.focus();
  }, [searching]);

  const close = (): void => {
    switched.current = true;
    setSearching(false);
    setQuery('');
  };

  if (searching) {
    const needle = query.trim().toLowerCase();
    const found = needle ? premises.filter((option) => option.label.toLowerCase().includes(needle)) : premises;
    return (
      <div id={id} className="space-y-3">
        <div className="flex items-center gap-2">
          <Input
            ref={searchRef}
            id={searchId}
            type="search"
            role="searchbox"
            aria-label={t('search')}
            placeholder={t('search')}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="h-12 flex-1 text-base md:text-sm"
          />
          <Button type="button" variant="outline" className="h-12" onClick={close}>
            {t('back')}
          </Button>
        </div>
        {found.length > 0 ? (
          <ChipGroup
            aria-label={t('label')}
            value={value}
            options={found.map(({ value: v, label }) => ({ value: v, label }))}
            onChange={(next) => {
              onChange(next);
              close();
            }}
            className="grid grid-cols-1 gap-2 [&>button]:h-auto [&>button]:min-h-12 [&>button]:w-full [&>button]:justify-start"
          />
        ) : (
          <p className="text-sm text-muted-foreground" role="status">
            {t('noMatch')}
          </p>
        )}
      </div>
    );
  }

  const shown = visiblePremises(premises, value);
  return (
    <div id={id} className="space-y-3">
      <ChipGroup
        aria-label={t('label')}
        value={value}
        options={shown.map(({ value: v, label }) => ({ value: v, label }))}
        onChange={onChange}
        className={GRID}
      />
      {hasMore ? (
        <Button
          ref={moreRef}
          type="button"
          variant="outline"
          className="h-12 w-full"
          onClick={() => {
            switched.current = true;
            setSearching(true);
          }}
        >
          {t('more')}
        </Button>
      ) : null}
      {structural.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">{t('structural')}</p>
          <ChipGroup
            aria-label={t('structural')}
            value={value}
            options={structural.map(({ value: v, label }) => ({ value: v, label }))}
            onChange={onChange}
            className={GRID}
          />
        </div>
      ) : null}
    </div>
  );
}
