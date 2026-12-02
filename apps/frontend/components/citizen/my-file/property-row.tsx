'use client';

import { useTranslations } from 'next-intl';
import { BadgeCheck, DoorClosed, Key, Layers, MapPin, Ruler, Scale, Sun } from 'lucide-react';
import { getLabels, isUnoccupied, OWNER_BILLED_WHILE_ABSENT } from '@mechanization/shared-schemas';
import type { CitizenProfileProperty, CitizenProfileUnit } from '@/lib/api-client';
import { formatDate, formatDay, formatMonthList } from '@/lib/dates';
import { ownerBillingApplies, ownerBillingWording } from '@/lib/owner-billing';
import { Badge } from '@/components/ui/badge';

/**
 * One property in the citizen's own name, as they should be able to check it.
 *
 * The reason this is more than a label and a badge: a per-unit fee is assessed
 * from precisely these rows, and the bill above says «6 محل تجاري × 100,000».
 * Six is checkable only against a list of six. Until now this showed «6 وحدة»
 * and stopped, so the one number a resident could dispute was the one they
 * could not see the workings of.
 */
export function PropertyRow({
  property,
  locale,
}: {
  property: CitizenProfileProperty;
  locale: string;
}) {
  const t = useTranslations('myFile.property');
  const labels = getLabels(locale);

  const facts = [
    property.unitArea ? t('area', { area: property.unitArea }) : null,
    property.floor ? t('floor', { floor: property.floor }) : null,
    property.side,
    property.landType ? (labels.landType[property.landType as never] ?? property.landType) : null,
    property.unitType ? (labels.unitType[property.unitType as never] ?? property.unitType) : null,
    // أسهم — a share of ownership, so it belongs on an owner's card and on no
    // other. A tenant shown «1200/2400» would read it as a claim they own half.
    property.occupancyType === 'OWNER' && property.shares != null
      ? t('shares', { shares: property.shares })
      : null,
    property.tentLocation,
  ].filter(Boolean) as string[];

  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="font-medium">
            {labels.propertyType[property.propertyType as never] ?? property.propertyType}
            {property.buildingName ? ` — ${property.buildingName}` : ''}
          </p>
          {/*
            Both halves of this line can be absent — an officer marks الحي or
            رقم العقار «غير مؤكَّد» when nobody at the door could say. Printed
            unconditionally they produced «· رقم العقار » trailing into nothing,
            which reads as a broken page rather than as a gap the reader can
            close by telling the municipality the number.
          */}
          <p className="text-sm text-muted-foreground">
            {property.neighborhood ? <span>{property.neighborhood}</span> : null}
            {property.neighborhood && property.propertyNumber ? ' · ' : null}
            {property.propertyNumber
              ? t.rich('parcel', {
                  number: property.propertyNumber,
                  mono: (chunks) => (
                    <span className="font-mono" dir="ltr">
                      {chunks}
                    </span>
                  ),
                })
              : null}
            {!property.propertyNumber ? (
              <span className="text-warning">
                {t('noParcelNumber')}
              </span>
            ) : null}
          </p>
        </div>
        <div className="flex w-fit shrink-0 flex-wrap items-center gap-1.5">
          <Badge variant="secondary">
            {labels.occupancyType[property.occupancyType as never] ?? property.occupancyType}
          </Badge>
          {/*
            «متضررة من الحرب وغير مسكونة». Shown to the citizen and not only to
            staff: it is how the municipality has classified the building their
            property is in, and somebody whose home is recorded as uninhabited
            when they are living in it — or as standing when it is not — is the
            only person who can say so.
          */}
          {property.buildingLifecycleStatus === 'WAR_DAMAGED_UNINHABITED' ? (
            <Badge variant="soft-destructive">
              {labels.buildingLifecycle.WAR_DAMAGED_UNINHABITED}
            </Badge>
          ) : null}
        </div>
      </div>

      {facts.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {facts.map((fact) => (
            <span
              key={fact}
              className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
            >
              {fact}
            </span>
          ))}
        </div>
      ) : null}

      {/*
        حالة الوحدة on a card with no units of its own — a house or a flat.

        Shown to the citizen because it is a fact about their property that
        changes what they are billed, and a resident who can see «شاغرة» is a
        resident who can say when it stops being true. That is the only
        correction mechanism this field has.
      */}
      {property.unitStatus ? (
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={unitStatusTone(property.unitStatus)}>
            {labels.unitStatus[property.unitStatus as never] ?? property.unitStatus}
          </Badge>
          {ownerBilledWhileAbsent(property.unitStatus) ? (
            <span className="text-xs text-muted-foreground">{t('seasonalOwnerBilled')}</span>
          ) : null}
        </div>
      ) : null}

      {property.units.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {property.units.map((unit) => (
            <MyUnitRow key={unit.id} unit={unit} locale={locale} />
          ))}
        </ul>
      ) : null}

      {/* A house's flat, or the census flats this card bills through: the same notes, by code when several. */}
      {(property.heldUnits ?? []).length > 0 ? (
        <div className="space-y-1 text-xs">
          {(property.heldUnits ?? []).map((unit) => (
            <UnitBillingNotes
              key={unit.unitId}
              feeExemption={unit.feeExemption}
              feeExemptionValidUntil={unit.feeExemptionValidUntil}
              ownerBilling={unit.ownerBilling}
              unitCode={(property.heldUnits ?? []).length > 1 ? unit.unitCode : undefined}
              locale={locale}
            />
          ))}
        </div>
      ) : null}

      {property.landlordName ? (
        <p className="text-xs text-muted-foreground">
          {t('owner', { name: property.landlordName })}
          {property.landlordPhone ? (
            <>
              {' · '}
              <span className="font-mono" dir="ltr">
                {property.landlordPhone}
              </span>
            </>
          ) : null}
        </p>
      ) : null}
    </li>
  );
}

/**
 * One unit inside a building on the citizen's file.
 *
 * Every field is nullable and null means «لم تُسجَّل», never zero — a per-unit
 * «غير مؤكَّد» flag blanks the field it excuses. So each is rendered only where
 * there is something to render; a row that printed «الطابق » with nothing after
 * it would be telling the reader their file is broken when it is merely
 * incomplete, and the incompleteness is already named on the card above.
 */
function MyUnitRow({ unit, locale }: { unit: CitizenProfileUnit; locale: string }) {
  const t = useTranslations('myFile.property');
  /** The page's own comma between a flat's shared rights: «،» in Arabic (it was «, » on both). */
  const separator = useTranslations('common')('listSeparator');
  const labels = getLabels(locale);
  /*
    The census's own status wins where it has one — that is the order billing
    reads them in (`unitStatus ?? ownerDeclaredStatus` in the matrix). Showing
    the card's version to a citizen whose bill was computed from the census's
    would be showing them the one that does not decide anything.
  */
  const status = unit.censusUnitStatus ?? unit.unitStatus;
  const months = unit.presenceMonths?.length ? formatMonthList(unit.presenceMonths, locale) : null;

  return (
    <li className="space-y-1 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="font-medium">
          {unit.unitType
            ? (labels.unitType[unit.unitType as never] ?? unit.unitType)
            : t('unit')}
        </span>
        {(unit.unitPostedNumber ?? unit.unitCode) ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <span className="font-mono" dir="ltr">
              {unit.unitPostedNumber ?? unit.unitCode}
            </span>
          </span>
        ) : null}
        {unit.floor ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Layers className="size-3 shrink-0" aria-hidden />
            {t('floor', { floor: unit.floor })}
          </span>
        ) : null}
        {unit.unitArea != null ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Ruler className="size-3 shrink-0" aria-hidden />
            {t('area', { area: unit.unitArea })}
          </span>
        ) : null}
        {unit.side ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <MapPin className="size-3 shrink-0" aria-hidden />
            {unit.side}
          </span>
        ) : null}
        {unit.sharedRights.length > 0 ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Key className="size-3 shrink-0" aria-hidden />
            {unit.sharedRights.join(separator)}
          </span>
        ) : null}
        {status ? (
          <Badge variant={unitStatusTone(status)}>
            {labels.unitStatus[status as never] ?? status}
          </Badge>
        ) : null}
      </div>

      {/*
        A vacancy the municipality has confirmed, said to the person it affects.

        This is why no occupancy fee is falling on this flat, and a confirmation
        recorded in error is corrected by exactly one thing happening: whoever
        actually lives there saying so. Telling them requires telling them it
        exists — and the date, because «منذ آذار» is what makes it checkable.
      */}
      {unit.vacancy ? (
        <p className="flex flex-wrap items-center gap-x-2 rounded-md bg-warning/5 px-2 py-1 text-warning">
          <DoorClosed className="size-3 shrink-0" aria-hidden />
          {t('vacancy', { date: formatDate(unit.vacancy.observedAt) })}
        </p>
      ) : null}

      {status === 'SEASONAL' ? (
        <p className="flex flex-wrap items-center gap-x-2 px-2 text-muted-foreground">
          <Sun className="size-3 shrink-0" aria-hidden />
          <span>{t('seasonalOwnerBilled')}</span>
          {months ? <span>{t('presentMonths', { months })}</span> : null}
        </p>
      ) : null}

      <UnitBillingNotes
        feeExemption={unit.feeExemption}
        feeExemptionValidUntil={unit.feeExemptionValidUntil}
        ownerBilling={unit.ownerBilling}
        locale={locale}
      />
    </li>
  );
}

/**
 * What changes a unit's bill beyond its status: «معفاة من الرسوم» (0077), and
 * how a flat this person owns with others is divided (0075) — their own part,
 * never who else pays, and only while the unit is billed at all. On a unit
 * line, and on a house or a census flat whose card has no unit lines (`heldUnits`).
 */
function UnitBillingNotes({
  feeExemption,
  feeExemptionValidUntil,
  ownerBilling,
  unitCode,
  locale,
}: Pick<CitizenProfileUnit, 'feeExemption' | 'feeExemptionValidUntil' | 'ownerBilling'> & {
  unitCode?: string;
  locale: string;
}) {
  const labels = getLabels(locale);
  const tFeeExemption = useTranslations('feeExemption');
  const code = unitCode ? (
    <bdi dir="ltr" className="font-mono">
      {unitCode}
    </bdi>
  ) : null;

  return (
    <>
      {feeExemption ? (
        <p className="flex flex-wrap items-center gap-x-2 px-2 text-success">
          <BadgeCheck className="size-3 shrink-0" aria-hidden />
          {code}
          <span>
            {/* Its last day, when it has one (0104): after it the unit is billed again. */}
            {feeExemptionValidUntil
              ? tFeeExemption('fileValueUntil', {
                  reason: labels.feeExemptionReason[feeExemption],
                  date: formatDay(feeExemptionValidUntil),
                })
              : tFeeExemption('fileValue', { reason: labels.feeExemptionReason[feeExemption] })}
          </span>
        </p>
      ) : null}
      {/* An exempt unit is billed to no owner: no part to tell them (`ownerBillingApplies`). */}
      {ownerBilling && ownerBillingApplies({ feeExemption }) ? (
        <p className="flex flex-wrap items-center gap-x-2 px-2 text-muted-foreground">
          <Scale className="size-3 shrink-0" aria-hidden />
          {code}
          {/* Worded to the owner reading it, the way the staff file words it (`ownerBillingWording`). */}
          <span>{ownerBillingWording(ownerBilling, locale, 'mine').line}</span>
        </p>
      ) : null}
    </>
  );
}

/**
 * Vacant and under-construction wear the warning tone; «مسكن موسمي» does not.
 *
 * It sits in neither `UNOCCUPIED_UNIT_STATUS` nor `OCCUPIED_BY_OTHERS`
 * deliberately (`OWNER_BILLED_WHILE_ABSENT`) — nobody lives there most of the
 * year *and the owner is still billed* — so the amber that means "no fee is
 * falling here" would be saying the opposite of what is true.
 */
function unitStatusTone(status: string): 'warning' | 'soft-info' | 'secondary' {
  if ((OWNER_BILLED_WHILE_ABSENT as readonly string[]).includes(status)) return 'soft-info';
  return isUnoccupied(status) ? 'warning' : 'secondary';
}

/**
 * Whether to say why a home nobody lives in is still billed — in the second person,
 * `myFile.property.seasonalOwnerBilled`.
 *
 * A building is presumed occupied until a تصريح بالشغور is filed (هيئة التشريع
 * والاستشارات 725/2003) and the fee is owed on actual occupancy (Law 60/1988,
 * Art. 11). Most owners of a seasonal home do not know the declaration exists,
 * and the bill is the moment they most want to.
 */
function ownerBilledWhileAbsent(status: string): boolean {
  return (OWNER_BILLED_WHILE_ABSENT as readonly string[]).includes(status);
}
