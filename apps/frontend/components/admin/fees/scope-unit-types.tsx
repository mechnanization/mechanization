'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { compareUnitTypes, unitTypeName, type UnitTypeView } from '@mechanization/shared-schemas';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { FieldError, ScopeBox } from '@/components/admin/fees/scope-parts';
import { toMatrix, type NoticeDraft } from '@/lib/fee-notice-draft';
import { useUnitTypes } from '@/lib/unit-types';

const n = (value: number) => value.toLocaleString('en-US');

/** The id of the first box of the list, where a refusal takes the focus. */
export const UNIT_TYPES_FIELD_ID = 'fee-type-mode-selected';

/** Whether a type is offered: a switched-off one only while units still hold it (D1). */
function offered(type: UnitTypeView): boolean {
  return type.isActive || type.unitCount > 0;
}

/**
 * «نوع الوحدة» (BF-32, D1): every type, or the types ticked from the municipality's own list — the same list «أنواع الوحدات»
 * edits, so a type added there is here without a deploy. Ordered as every list of types is (`compareUnitTypes`), searchable
 * (the list can run to hundreds), a switched-off type marked while units hold it. Ticking types means units of **exactly**
 * those types: «مسجد» charges mosques and no office (BF-24).
 */
export function UnitTypesSection({
  values,
  set,
  tenant,
  base,
  token,
  locale,
  error,
}: {
  values: NoticeDraft;
  set: (patch: Partial<NoticeDraft>) => void;
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
  error?: string;
}) {
  const t = useTranslations('fees.scope.types');
  const [term, setTerm] = useState('');
  const selected = values.unitTypeIds !== null;
  const chosen = values.unitTypeIds ?? [];
  const types = useUnitTypes(tenant, base, token, { includeInactive: true, errorMessage: t('failed') });
  const list = useMemo(() => (types.data ?? []).filter(offered).sort(compareUnitTypes), [types.data]);
  const shown = useMemo(() => {
    const needle = term.trim().toLowerCase();
    return needle ? list.filter((type) => `${type.nameAr} ${type.nameEn ?? ''}`.toLowerCase().includes(needle)) : list;
  }, [list, term]);
  // What the bracket table prices (per-type brackets): the bases it names, and the types it names by id. «مطابقة جدول الفئات» ticks the
  // types the table reaches either way — a type with no bracket of its own follows its base.
  const table = useMemo(() => {
    const bases = new Set<string>();
    const ids = new Set<string>();
    if (values.basis === 'TIERED_AREA') {
      for (const bracket of toMatrix(values.matrixBrackets)) {
        for (const base of bracket.unitTypes as readonly string[]) bases.add(base);
        for (const id of bracket.unitTypeIds ?? []) ids.add(id.toLowerCase());
      }
    }
    return { bases, ids };
  }, [values.basis, values.matrixBrackets]);
  const tableMatches = list.filter((type) => table.ids.has(type.id.toLowerCase()) || table.bases.has(type.baseType));

  return (
    <div className="space-y-3">
      <SegmentedControl
        aria-label={t('legend')}
        value={selected ? 'SELECTED' : 'ALL'}
        onChange={(next) => set({ unitTypeIds: next === 'ALL' ? null : [] })}
        fullWidth={false}
        options={[
          { value: 'ALL', label: t('all') },
          { value: 'SELECTED', label: t('selected') },
        ]}
      />
      {selected ? (
        <>
          <p className="text-xs text-muted-foreground">{t('hint')}</p>
          {values.basis === 'TIERED_AREA' ? <p className="text-xs text-muted-foreground">{t('tieredNote')}</p> : null}
          {types.loading ? (
            <LoadingState compact label={t('loading')} />
          ) : types.error && !types.data ? (
            <ErrorState compact offline={types.offline} onRetry={types.refetch} retryLabel={t('retry')} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="search"
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder={t('search')}
                  aria-label={t('search')}
                  className="max-w-xs"
                />
                <span className="text-xs text-muted-foreground" aria-live="polite">
                  {t('count', { chosen: n(chosen.length), total: n(list.length) })}
                </span>
                {values.basis === 'TIERED_AREA' && tableMatches.length > 0 ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => set({ unitTypeIds: tableMatches.map((type) => type.id) })}
                  >
                    {t('matchTable')}
                  </Button>
                ) : null}
                {chosen.length > 0 ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => set({ unitTypeIds: [] })}>
                    {t('clear')}
                  </Button>
                ) : null}
              </div>
              {shown.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('noMatch')}</p>
              ) : (
                <div
                  className="grid max-h-72 grid-cols-1 gap-2 overflow-y-auto rounded-md border p-2 sm:grid-cols-2 lg:grid-cols-3"
                  role="group"
                  aria-label={t('legend')}
                >
                  {shown.map((type, index) => (
                    <ScopeBox
                      key={type.id}
                      id={index === 0 && !term ? UNIT_TYPES_FIELD_ID : `fee-type-${type.id}`}
                      checked={chosen.includes(type.id)}
                      onChange={(on) =>
                        set({ unitTypeIds: on ? [...chosen, type.id] : chosen.filter((id) => id !== type.id) })
                      }
                      title={unitTypeName(type, locale)}
                      hint={
                        type.isActive ? undefined : (
                          <Badge variant="secondary" className="font-normal">
                            {t('inactive', { count: n(type.unitCount) })}
                          </Badge>
                        )
                      }
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : null}
      <FieldError message={error} id="fee-unit-types-error" />
    </div>
  );
}
