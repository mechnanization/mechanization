'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { getLabels, unitTypeName, type FeeCitizenUnit } from '@mechanization/shared-schemas';
import { Checkbox } from '@/components/ui/checkbox';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { FieldError } from '@/components/admin/fees/scope-parts';
import { getCitizenFeeUnits } from '@/lib/api-client';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useUnitTypes } from '@/lib/unit-types';
import { cn } from '@/lib/utils';

const n = (value: number) => value.toLocaleString('en-US');

/**
 * «وحداته» (BF-25, BF-32): the units one person holds, from his file as billing reads it, each with its code, type, area,
 * his capacity and its state, to tick all or some. Ticking all is `null` (every unit he holds, today and as the file changes);
 * a subset is the list of ids, which a notice then charges and no others.
 */
export function PersonUnits({
  tenant,
  base,
  token,
  citizenId,
  unitIds,
  onChange,
  locale,
  error,
}: {
  tenant: string;
  base: string;
  token: string | null;
  citizenId: string;
  /** The chosen units, or null for every unit he holds. */
  unitIds: string[] | null;
  onChange: (unitIds: string[] | null) => void;
  locale: string;
  error?: string;
}) {
  const t = useTranslations('fees.scope.units');
  const labels = getLabels(locale);
  const units = useStaffQuery({
    queryKey: ['fee-citizen-units', tenant, citizenId],
    queryFn: (accessToken, signal) => getCitizenFeeUnits(tenant, accessToken, citizenId, signal),
    tenant,
    base,
    token,
    errorMessage: t('failed'),
  });
  const types = useUnitTypes(tenant, base, token, { includeInactive: true, errorMessage: t('failed') });
  const typeById = useMemo(() => new Map((types.data ?? []).map((type) => [type.id, type])), [types.data]);
  const rows = useMemo(() => units.data?.items ?? [], [units.data]);
  const chosen = unitIds ?? rows.map((row) => row.id);
  const allChosen = unitIds === null || (rows.length > 0 && rows.every((row) => chosen.includes(row.id)));

  /** A subset that is every unit goes back to «all»: a unit he gains later is then charged too, as it was before. */
  const choose = (next: string[]) => onChange(rows.length > 0 && rows.every((row) => next.includes(row.id)) ? null : next);

  const typeOf = (unit: FeeCitizenUnit) => {
    const named = unit.unitTypeId ? typeById.get(unit.unitTypeId) : undefined;
    if (named) return unitTypeName(named, locale);
    return unit.unitType ? labels.unitType[unit.unitType as keyof typeof labels.unitType] ?? unit.unitType : labels.propertyType[unit.propertyType as keyof typeof labels.propertyType] ?? unit.propertyType;
  };

  if (units.loading) return <LoadingState compact label={t('loading')} />;
  if (units.error && !units.data) {
    return <ErrorState compact offline={units.offline} description={units.refusal ?? undefined} onRetry={units.refetch} retryLabel={t('retry')} />;
  }
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;

  return (
    <div className="space-y-2">
      <label className="flex w-fit cursor-pointer select-none items-center gap-2 text-sm font-medium">
        <Checkbox
          id="fee-units-all"
          checked={allChosen ? true : chosen.length > 0 ? 'indeterminate' : false}
          onCheckedChange={(next) => onChange(next === true ? null : [])}
        />
        {t('all')}
        <span className="text-xs font-normal text-muted-foreground" aria-live="polite">
          {t('count', { chosen: n(chosen.length), total: n(rows.length) })}
        </span>
      </label>
      <ul className="divide-y rounded-md border" aria-label={t('legend')}>
        {rows.map((unit) => {
          const on = chosen.includes(unit.id);
          const id = `fee-unit-${unit.id}`;
          return (
            <li key={unit.id}>
              <label
                htmlFor={id}
                className={cn('flex cursor-pointer select-none items-start gap-3 p-2.5 text-sm transition-colors', on ? 'bg-primary/5' : 'hover:bg-accent')}
              >
                <Checkbox
                  id={id}
                  className="mt-0.5"
                  checked={on}
                  onCheckedChange={(next) => choose(next === true ? [...chosen, unit.id] : chosen.filter((item) => item !== unit.id))}
                />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block font-medium">
                    {typeOf(unit)}
                    {unit.unitCode ? <span className="ms-2 font-normal text-muted-foreground" dir="ltr">{unit.unitCode}</span> : null}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {[
                      unit.propertyNumber ? t('parcel', { number: unit.propertyNumber }) : null,
                      unit.area ? t('area', { area: n(unit.area) }) : null,
                      labels.occupancyType[unit.capacity as keyof typeof labels.occupancyType] ?? unit.capacity,
                      labels.unitStatus[unit.state as keyof typeof labels.unitStatus] ?? unit.state,
                    ]
                      .filter(Boolean)
                      .join(t('separator'))}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <FieldError message={error} id="fee-units-error" />
    </div>
  );
}
