'use client';

import { useTranslations } from 'next-intl';
import { Filter, MapPinOff, X } from 'lucide-react';
import {
  buildingTypeName,
  getLabels,
  type BuildingLifecycle,
  type BuildingTypeView,
  type DamageLevel,
  type StructureType,
  type SurveyStatus,
} from '@mechanization/shared-schemas';
import type { BuildingFilterOptions, ZoneSummary } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { FilterInput, FilterSelect } from '@/components/ui/filter-controls';

/** The ledger's filters as the URL holds them; the parcel box is the typed value, debounced by the page. */
export interface BuildingFilterValues {
  zoneId: string;
  structureType: StructureType | '';
  buildingTypeId: string;
  lifecycleStatus: BuildingLifecycle | '';
  surveyStatus: SurveyStatus | '';
  damageLevel: DamageLevel | '';
  withoutEntrance: boolean;
  parcelInput: string;
}

/** One select's change, in the URL's own names and types; `''` is «الكل». */
export interface BuildingFilterPatch {
  zone?: string;
  structure?: StructureType | '';
  type?: string;
  lifecycle?: BuildingLifecycle | '';
  survey?: SurveyStatus | '';
  damage?: DamageLevel | '';
}

/**
 * «سجل المباني»'s filter bar (PAGE-09: moved out of `buildings/page.tsx` unchanged, its words in
 * `buildingsLedger.filter`). What each select offers is read off the census (`getBuildingFilterOptions`), never the
 * enum, so a choice can never empty the ledger for a value the municipality does not hold.
 */
export function BuildingFilterBar({
  locale,
  values,
  zones,
  sectorShown,
  filterOptions,
  types,
  activeFilters,
  onFilter,
  onToggleEntrance,
  onParcelInput,
  onClear,
}: {
  locale: string;
  values: BuildingFilterValues;
  zones: readonly ZoneSummary[];
  /** Sectors are Cadastre's (D3-201): the filter is drawn only while the platform has it on. */
  sectorShown: boolean;
  filterOptions: BuildingFilterOptions | undefined;
  types: readonly BuildingTypeView[];
  activeFilters: number;
  onFilter: (patch: BuildingFilterPatch) => void;
  onToggleEntrance: () => void;
  onParcelInput: (value: string) => void;
  onClear: () => void;
}): React.JSX.Element {
  const t = useTranslations('buildingsLedger.filter');
  const tTypes = useTranslations('buildingTypes');
  const labels = getLabels(locale);

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:flex md:flex-wrap md:items-center">
        <div className="hidden items-center gap-1.5 pe-1 text-xs font-medium text-muted-foreground xl:flex">
          <Filter className="size-3.5 text-muted-foreground" aria-hidden />
          <span>{t('label')}</span>
        </div>

        {sectorShown ? (
          <FilterSelect
            label={t('sector')}
            value={values.zoneId}
            onChange={(value) => onFilter({ zone: value })}
            options={zones.map((zone) => ({ value: zone.id, label: zone.name }))}
            allLabel={t('allSectors')}
          />
        ) : null}
        <FilterSelect
          label={t('structure')}
          value={values.structureType}
          onChange={(value) => onFilter({ structure: value })}
          options={(filterOptions?.structureTypes ?? []).map((value) => ({
            value,
            label: labels.structureType[value],
          }))}
          allLabel={t('allStructures')}
        />
        <FilterSelect
          label={tTypes('filter')}
          value={values.buildingTypeId}
          onChange={(value) => onFilter({ type: value })}
          options={(filterOptions?.buildingTypeIds ?? []).flatMap((id) => {
            const type = types.find((candidate) => candidate.id === id);
            return type ? [{ value: id, label: buildingTypeName(type, locale) }] : [];
          })}
          allLabel={tTypes('allTypes')}
        />
        <FilterSelect
          label={t('construction')}
          value={values.lifecycleStatus}
          onChange={(value) => onFilter({ lifecycle: value })}
          options={(filterOptions?.lifecycleStatuses ?? []).map((value) => ({
            value,
            label: labels.buildingLifecycle[value],
          }))}
          allLabel={t('anyConstruction')}
        />
        <FilterSelect
          label={t('survey')}
          value={values.surveyStatus}
          onChange={(value) => onFilter({ survey: value })}
          options={(filterOptions?.surveyStatuses ?? []).map((value) => ({
            value,
            label: labels.surveyStatus[value],
          }))}
          allLabel={t('anySurvey')}
        />
        <FilterSelect
          label={t('condition')}
          value={values.damageLevel}
          onChange={(value) => onFilter({ damage: value })}
          options={(filterOptions?.damageLevels ?? []).map((value) => ({
            value,
            label: labels.damageLevel[value],
          }))}
          allLabel={t('anyCondition')}
        />

        <FilterInput
          label={t('parcel')}
          value={values.parcelInput}
          onChange={onParcelInput}
          placeholder={t('parcelPlaceholder')}
          clearLabel={t('parcelClear')}
          inputMode="numeric"
          dir="ltr"
        />

        {/* Without entrance toggle */}
        <button
          type="button"
          onClick={onToggleEntrance}
          aria-pressed={values.withoutEntrance}
          className={cn(
            'flex h-9 w-full items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors sm:w-auto',
            values.withoutEntrance
              ? 'border-primary/60 bg-primary/10 text-primary'
              : 'border-input bg-background text-muted-foreground hover:bg-accent/50 hover:text-foreground',
          )}
        >
          <MapPinOff className="size-3.5" aria-hidden />
          {t('noEntrance')}
        </button>

        {/* Reset filters shortcut button right inside filterBar */}
        {activeFilters > 0 ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            className="h-9 gap-1 px-2.5 text-xs text-muted-foreground transition-colors hover:text-destructive"
          >
            <X className="size-3.5" aria-hidden />
            {t('reset')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
