'use client';

import { Fragment, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Building,
  Building2,
  CircleAlert,
  CircleCheck,
  DoorOpen,
  House,
  KeyRound,
} from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import { askableFields, type CitizenFormValues } from '@/components/admin/citizen-form';
import {
  OpenQuestionList,
  displayValue,
  type OpenItem,
  type RecordCompletion,
} from '@/components/admin/complete-record-dialog';
import { Badge } from '@/components/ui/badge';
import { SummaryRow } from '@/components/ui/summary-list';
import { StatItem } from '@/components/ui/stat-strip';
import { cn } from '@/lib/utils';
import {
  PropertyScene,
  type ElevationBuilding,
  type PropertyTone,
} from '@/components/admin/property-illustrations';
import {
  CardPanel,
  CardPanels,
  PROPERTY_ICON,
  PropertyCardFrame,
  UNIT_ICON,
  UnitStatusLine,
} from '@/components/admin/property-card-frame';
import { BuildingCensusSummary } from '@/components/admin/building-census-summary';
import { controlFor } from '@/lib/citizen-field-controls';
import { flagFieldLabel } from '@/lib/field-flags';
import { formatPhone } from '@/lib/phone';
import type { CitizenFormData } from '@/lib/api-client';

type PropertyRef = NonNullable<CitizenFormData['propertyRefs']>[number];

/**
 * «محلول» / «غير محلول» — whether the questions here still hold the record in
 * the queue, as of what has been typed in this sitting (`stillOpen`, the
 * rule the save summary counts by). «محلول» says the save will close it; it
 * never claims the record is closed before it is saved. A word and an icon,
 * not colour alone (COL-3).
 */
export function SolvedBadge({ open, size = 'sm' }: { open: number; size?: 'sm' | 'lg' }) {
  const t = useTranslations('reviewFile');
  const solved = open === 0;
  const Icon = solved ? CircleCheck : CircleAlert;
  return (
    <Badge
      variant={solved ? 'soft-success' : 'soft-warning'}
      className={cn('gap-1.5 tabular-nums', size === 'lg' && 'h-9 px-3 text-sm')}
    >
      <Icon className={size === 'lg' ? 'size-4' : 'size-3'} aria-hidden />
      {solved
        ? size === 'lg'
          ? t('card.solvedSaveToClose')
          : t('card.solved')
        : t('card.unsolved', { count: open })}
    </Badge>
  );
}

/**
 * One property under review, as the citizen's properties page shows it
 * (`PropertyCardFrame`, UX-1): the drawing in its side panel with this
 * citizen's unit lit, the title and figures, and a switch between
 *
 *  - «الوحدات» — each flat on the card, its census code, type, floor, side,
 *    area and status;
 *  - «العقار» — what the card says, from the form's own list
 *    (`askableFields`, plus the building name a linked card carries);
 *  - «المبنى» — what the census says (`BuildingCensusSummary`).
 *
 * An open field is answered in its own row, where its value would be: the
 * label, «غير مؤكَّد» and the officer's reason at the start, the box at the
 * end (`OpenQuestion` `row`) — said once, not as a row and then again as a
 * block. Every panel keeps the tallest one's height, so switching tab never
 * changes the card's size; the card opens on the tab that holds the open
 * field, and turns to the one a refused save points at.
 */
export function ReviewPropertyCard({
  values,
  index,
  items,
  census,
  state,
  base,
  citizenId,
  locale,
  jumpTo,
}: {
  values: CitizenFormValues;
  index: number;
  /** This card's open questions. */
  items: OpenItem[];
  /** The field «الحقل التالي» is taking the clerk to — its tab is opened if it is here. */
  jumpTo: { path: string; at: number } | null;
  /** This card's census codes and building, from `propertyRefs`. */
  census: PropertyRef | undefined;
  state: RecordCompletion;
  base: string;
  citizenId: string;
  locale: string;
}) {
  const t = useTranslations('reviewFile');
  const tCommon = useTranslations('common');
  const labels = getLabels(locale);
  const fieldLabels = labels.citizenField as Record<string, string>;
  const card = values.properties[index];
  const prefix = `properties.${index}.`;
  const open = new Set(items.map((item) => item.path));
  const leafLabel = (path: string) => {
    const leaf = path.split('.').at(-1) ?? '';
    return fieldLabels[leaf] ?? flagFieldLabel(path, locale);
  };
  const owner = card?.occupancyType === 'OWNER';
  const tone: PropertyTone = owner ? 'owner' : 'occupant';

  // The card's own facts: the form's list, the census-held building name first when there is one.
  const fields = askableFields(values).filter(
    (field) => field.path.startsWith(prefix) && field.path.split('.').length === 3,
  );
  if (!fields.some((field) => field.field === 'buildingName') && displayValue(values, `${prefix}buildingName`, locale)) {
    fields.unshift({ path: `${prefix}buildingName`, field: 'buildingName', section: 'properties', propertyIndex: index });
  }
  const detailFields = fields.filter((field) => !['propertyNumber', 'units'].includes(field.field));
  const shown = detailFields.filter((field) => open.has(field.path) || displayValue(values, field.path, locale));
  const blank = detailFields.filter((field) => !open.has(field.path) && !displayValue(values, field.path, locale));

  const propertyNumber = displayValue(values, `${prefix}propertyNumber`, locale);
  const numberOpen = open.has(`${prefix}propertyNumber`);
  const units = card?.units ?? [];
  const censusUnits = census?.building?.units ?? [];
  const unitCodeAt = (unitIndex: number) =>
    census?.units.find((entry) => entry.id === units[unitIndex]?.id)?.unitCode ?? null;

  /*
    This citizen's census units, lit in the drawing — the flats on this card
    that the census links. A card with no flat lines (a house) on a building
    of exactly one unit is that unit.
  */
  const lit = new Set((census?.units ?? []).map((unit) => unit.unitId).filter((id): id is string => Boolean(id)));
  if (lit.size === 0 && units.length === 0 && censusUnits.length === 1) lit.add(censusUnits[0]!.id);
  const litUnits = censusUnits.filter((unit) => lit.has(unit.id));
  const soleType =
    (units.length === 1 ? units[0]!.unitType : null) ??
    (litUnits.length === 1 ? litUnits[0]!.unitType : null) ??
    (censusUnits.length === 1 ? censusUnits[0]!.unitType : null);
  const manyUnits = censusUnits.length > 1;

  const typeText = card?.propertyType ? labels.propertyType[card.propertyType] : null;
  const roleText = card?.occupancyType ? labels.occupancyType[card.occupancyType] : null;
  const TypeIcon = manyUnits
    ? Building2
    : soleType
      ? (UNIT_ICON[soleType] ?? House)
      : (PROPERTY_ICON[card?.propertyType ?? ''] ?? Building2);
  const title =
    displayValue(values, `${prefix}buildingName`, locale) ||
    (propertyNumber ? t('card.parcelTitle', { number: propertyNumber }) : typeText) ||
    t('card.propertyTitle', { index: index + 1 });
  const neighbourhood = displayValue(values, `${prefix}neighborhood`, locale);
  const zoneName = census?.building?.zoneName ?? null;
  const zone = zoneName && zoneName !== neighbourhood ? zoneName : null;
  const area =
    displayValue(values, `${prefix}unitArea`, locale) ??
    (units.length
      ? units.reduce((sum, unit) => sum + (Number(unit.unitArea) || 0), 0) || null
      : null);

  const unitItems = items.filter((item) => item.path.split('.').length === 5);
  const cardItems = items.filter((item) => item.path.split('.').length === 3);
  const tabs = [
    ...(units.length > 0
      ? [{ value: 'units', label: t('card.unitsTab', { count: units.length }) }]
      : []),
    { value: 'property', label: t('card.property') },
    ...(census?.building ? [{ value: 'building', label: t('card.building') }] : []),
  ];
  // Open where the open field is.
  const tabOf = (path: string) => (path.split('.').length === 5 ? 'units' : 'property');
  const [tab, setTab] = useState(unitItems.length > 0 && cardItems.length === 0 ? 'units' : 'property');
  /*
    A closed panel is invisible, so a refused answer in one would be out of
    sight: the card turns to the tab holding the first field the save
    refused, where the focus is about to land.
  */
  const firstRefused = items.find((item) => item.path in state.fieldErrors)?.path ?? null;
  useEffect(() => {
    if (firstRefused) setTab(tabOf(firstRefused));
  }, [firstRefused]);
  useEffect(() => {
    if (jumpTo && items.some((item) => item.path === jumpTo.path)) setTab(tabOf(jumpTo.path));
    // `at` is in the key so a second jump to the same field still opens it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo?.path, jumpTo?.at]);

  /** An open field, answered in its own row of the read-back. */
  const answerRow = (path: string, label: string) => {
    const item = items.find((entry) => entry.path === path);
    if (!item) return null;
    return (
      <OpenQuestionList
        key={path}
        state={state}
        items={[item]}
        base={base}
        citizenId={citizenId}
        locale={locale}
        variant="row"
        labelFor={() => label}
      />
    );
  };
  const placed = new Set<string>();

  const unitValue = (unitIndex: number, field: string) => {
    const path = `${prefix}units.${unitIndex}.${field}`;
    const value = displayValue(values, path, locale);
    if (!value) return <span className="font-normal text-muted-foreground">—</span>;
    if (field === 'unitArea') return <span className="tabular-nums">{t('card.areaValue', { value })}</span>;
    if (field === 'unitStatus') return <UnitStatusLine status={readRaw(values, path)} locale={locale} />;
    return value;
  };

  return (
    <PropertyCardFrame
      picture={
        <PropertyScene
          propertyType={card?.propertyType}
          building={census?.building as ElevationBuilding | null | undefined}
          highlight={lit}
          tone={tone}
          soleType={soleType}
          locale={locale}
        />
      }
      badgeStart={
        <Badge variant={owner ? 'soft-success' : 'soft-info'} className="backdrop-blur">
          {owner ? <KeyRound className="size-3" aria-hidden /> : <DoorOpen className="size-3" aria-hidden />}
          {roleText}
        </Badge>
      }
      badgesEnd={<SolvedBadge open={items.filter(state.stillOpen).length} />}
      icon={TypeIcon}
      tone={tone}
      title={title}
      neighbourhood={neighbourhood}
      zone={zone}
      stats={
        units.length > 0 || census?.building || area ? (
          <>
            {units.length > 0 ? (
              <StatItem
                value={units.length}
                label={owner ? (t('card.unitsOwned')) : t('card.units')}
                className={owner ? 'text-success' : 'text-info'}
              />
            ) : null}
            {census?.building ? (
              <StatItem value={census.building.floorsCount} label={t('card.floors')} />
            ) : null}
            {census?.building && census.building.unitsTotal > 1 ? (
              <StatItem value={census.building.unitsTotal} label={t('card.unitsInBuilding')} />
            ) : null}
            {area ? <StatItem value={area} unit={t('card.squareMetres')} label={t('card.area')} /> : null}
          </>
        ) : null
      }
      tabs={tabs}
      tab={tab}
      onTab={setTab}
      locale={locale}
    >
      <CardPanels>
        {units.length > 0 ? (
          <CardPanel active={tab === 'units'}>
            {units.map((unit, unitIndex) => {
              const UnitIcon = (unit.unitType && UNIT_ICON[unit.unitType]) || Building;
              const code = unitCodeAt(unitIndex);
              const fact = (field: string, label: string, value: React.ReactNode) => {
                const path = `${prefix}units.${unitIndex}.${field}`;
                if (open.has(path)) {
                  placed.add(path);
                  return answerRow(path, label);
                }
                return <SummaryRow key={path} label={label}>{value}</SummaryRow>;
              };
              return (
                <Fragment key={unit.id ?? unitIndex}>
                  <SummaryRow label={t('card.unit')} className="font-mono">
                    {code ?? t('card.unitTitle', { index: unitIndex + 1 })}
                  </SummaryRow>
                  {fact(
                    'unitType',
                    t('card.unitType'),
                    <span className="inline-flex items-center gap-1.5">
                      <UnitIcon className={cn('size-4', owner ? 'text-success' : 'text-info')} aria-hidden />
                      {unitValue(unitIndex, 'unitType')}
                    </span>,
                  )}
                  {fact('floor', leafLabel('floor'), unitValue(unitIndex, 'floor'))}
                  {fact('side', leafLabel('side'), unitValue(unitIndex, 'side'))}
                  {fact('unitArea', leafLabel('unitArea'), unitValue(unitIndex, 'unitArea'))}
                  {fact('unitStatus', leafLabel('unitStatus'), unitValue(unitIndex, 'unitStatus'))}
                </Fragment>
              );
            })}
          </CardPanel>
        ) : null}

        <CardPanel active={tab === 'property'}>
          <SummaryRow label={t('card.propertyType')}>{typeText ?? '—'}</SummaryRow>
          <SummaryRow label={t('card.standing')}>{roleText ?? '—'}</SummaryRow>
          {numberOpen ? (
            (placed.add(`${prefix}propertyNumber`), answerRow(`${prefix}propertyNumber`, labels.citizenField.propertyNumber))
          ) : (
            <SummaryRow label={labels.citizenField.propertyNumber} className="font-mono">
              {propertyNumber ?? '—'}
            </SummaryRow>
          )}
          {shown.map((field) => {
            if (open.has(field.path)) {
              placed.add(field.path);
              return answerRow(field.path, leafLabel(field.path));
            }
            const value = displayValue(values, field.path, locale) ?? '';
            const kind = controlFor(field.path).kind;
            return (
              <SummaryRow
                key={field.path}
                label={leafLabel(field.path)}
                className={kind === 'number' || kind === 'phone' ? 'tabular-nums' : undefined}
              >
                {field.field === 'unitStatus' ? (
                  <UnitStatusLine status={readRaw(values, field.path)} locale={locale} />
                ) : kind === 'phone' ? (
                  formatPhone(value)
                ) : (
                  value
                )}
              </SummaryRow>
            );
          })}
        </CardPanel>

        {census?.building ? (
          <CardPanel active={tab === 'building'}>
            <BuildingCensusSummary building={census.building} code={census.buildingCode} bare locale={locale} />
          </CardPanel>
        ) : null}
      </CardPanels>

      {/*
        What no row holds — a flag on a whole list of flats, «سجل مشابه» — and
        the fields simply left blank, named once.
      */}
      <div className="mx-4 mb-4 space-y-3 empty:hidden">
        {(() => {
          const rest = items.filter((item) => !placed.has(item.path));
          return rest.length > 0 ? (
            <OpenQuestionList
              state={state}
              items={rest}
              base={base}
              citizenId={citizenId}
              locale={locale}
              variant="inline"
              labelFor={(item) => leafLabel(item.path)}
            />
          ) : null;
        })()}
        {blank.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {t('card.leftBlank', { fields: blank.map((field) => leafLabel(field.path)).join(tCommon('listSeparator')) })}
          </p>
        ) : null}
      </div>
    </PropertyCardFrame>
  );
}

/** The stored code at a path (an enum's value, not its label) — for a status dot. */
function readRaw(values: CitizenFormValues, path: string): string | null {
  const parts = path.split('.');
  const card = values.properties[Number(parts[1])] as unknown as Record<string, unknown> | undefined;
  const holder =
    parts.length === 5
      ? ((card?.units as Array<Record<string, unknown>> | undefined)?.[Number(parts[3])] ?? undefined)
      : card;
  const value = holder?.[parts.at(-1) ?? ''];
  return typeof value === 'string' && value ? value : null;
}
