'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Building2,
  DoorOpen,
  ExternalLink,
  House,
  KeyRound,
  MapPin,
  Unlink,
} from 'lucide-react';
import {
  type BuildingDetail,
  type CitizenProfileProperty,
} from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { mapHref } from '@/lib/map-link';
import { useFeatureShown } from '@/lib/tenant-features';
import { formatPhone } from '@/lib/phone';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChipGroup } from '@/components/ui/segmented-control';
import { StatItem } from '@/components/ui/stat-strip';
import { SummaryRow } from '@/components/ui/summary-list';
import { EndOwnershipDialog } from '@/components/admin/end-ownership-dialog';
import { EndTenancyDialog } from '@/components/admin/end-tenancy-dialog';
import { LandlordUnlinkDialog } from '@/components/admin/landlord-unlink-dialog';
import { PropertyScene, type PropertyTone } from '@/components/admin/property-illustrations';
import {
  CardPanel,
  CardPanels,
  PROPERTY_ICON,
  PropertyCardFrame,
  UNIT_ICON,
  UnitStatusLine,
} from '@/components/admin/property-card-frame';
import { areaUnit, floorText, labelOf, type Labels } from '@/components/admin/citizen-properties/property-text';
import { HeldUnitBilling, OwnerList, UnitRows } from '@/components/admin/citizen-properties/unit-rows';

/**
 * One property as a block: a picture of it, what and where it is, the
 * citizen's standing in it, and each of their units — every fact on its own
 * line, so a long list reads down rather than across.
 */
export function PropertyBlock({
  property,
  building,
  citizenId,
  labels,
  en,
  base,
  tenant,
  locale,
  auth,
  onChanged,
}: {
  property: CitizenProfileProperty;
  building: BuildingDetail | null;
  citizenId: string;
  labels: Labels;
  en: boolean;
  base: string;
  tenant: string;
  locale: string;
  auth: { token: string; canEdit: boolean; canUnlink: boolean } | null;
  onChanged: () => void;
}) {
  /*
    The card's own corrections — they left the citizen file with its property
    cards and live here now: ending an ownership (a sale, a transfer), ending a
    tenancy (they moved out), and unlinking a landlord recorded in error. Each
    is the dialog the file used, with its own preview and audit.
  */
  const t = useTranslations('citizenProperties');
  const tCommon = useTranslations('common');
  // D3-201: the map is Cadastre's and the building's matrix is Buildings'; a link to a page the platform has not enabled is not drawn.
  const cadastreShown = useFeatureShown('cadastre');
  const buildingsShown = useFeatureShown('buildings');
  const [dialog, setDialog] = useState<'ownership' | 'tenancy' | 'unlink' | null>(null);
  const editable = Boolean(auth?.canEdit) && !property.endedAt;
  const unlinkable = Boolean(auth?.canUnlink) && !property.endedAt;
  const owner = property.occupancyType === 'OWNER';
  // Shares are a share *of ownership*: legacy tenant cards still carry a number that means nothing here.
  const shares = owner ? property.shares : null;
  /*
    Gated as the citizen file gates them: an owner's card ends an ownership;
    a tenant's ends a tenancy and a free occupant's an occupancy (the law's
    words differ, so the label does); and only a non-owner's card has a
    landlord to unlink — by its own, narrower role check (DRY-12).
  */
  const actions = [
    ...(editable
      ? owner
        ? [{ key: 'ownership' as const, label: t('block.endOwnership'), icon: KeyRound }]
        : property.occupancyType === 'FREE_OCCUPANT'
          ? [{ key: 'tenancy' as const, label: t('block.endOccupancy'), icon: DoorOpen }]
          : [{ key: 'tenancy' as const, label: t('block.endTenancy'), icon: DoorOpen }]
      : []),
    ...(unlinkable && !owner && property.landlordCitizenId
      ? [{ key: 'unlink' as const, label: t('block.unlinkLandlord'), icon: Unlink }]
      : []),
  ];

  const tone: PropertyTone = owner ? 'owner' : 'occupant';
  const ended = Boolean(property.endedAt);
  const typeText = labelOf(labels.propertyType, property.propertyType);
  const roleText = labelOf(labels.occupancyType, property.occupancyType);
  const lifecycle = property.buildingLifecycleStatus ?? building?.lifecycleStatus ?? null;
  const troubled = lifecycle && lifecycle !== 'IN_USE';

  /*
    The census units that are this citizen's: the ones their card lines link
    to, and any the census itself records them in now. Both, because a card
    filed before its building was surveyed links to nothing, and an owner
    recorded from the matrix may have no card line yet.
  */
  const highlight = useMemo(() => {
    const ids = new Set<string>();
    for (const unit of property.units) if (unit.unitId && !unit.endedAt) ids.add(unit.unitId);
    for (const unit of building?.units ?? []) {
      if (unit.occupants.some((occupant) => occupant.citizenId === citizenId && !occupant.toDate)) ids.add(unit.id);
    }
    return ids;
  }, [property.units, building, citizenId]);

  const litUnits = building?.units.filter((unit) => highlight.has(unit.id)) ?? [];

  /*
    The units in the order their codes run — 0203 before 0303 before 0602 —
    and one shown at a time. A household holding eight flats in one block
    used to be eight full cards down the page; now it is one, picked from
    the drawing, the chips or the arrows.
  */
  const units = useMemo(
    () =>
      [...property.units].sort((a, b) =>
        (a.unitCode ?? a.unitPostedNumber ?? '').localeCompare(b.unitCode ?? b.unitPostedNumber ?? '', 'en', {
          numeric: true,
        }),
      ),
    [property.units],
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  /*
    One section at a time. Units, the property and its building stacked
    one under another made a single household's block several screens tall;
    as tabs, a block is its picture, its title and one short panel.
  */
  const hasBuilding = Boolean(building || property.buildingCode);
  const [tab, setTab] = useState<'units' | 'property' | 'building'>(
    property.units.length > 0 ? 'units' : 'property',
  );
  const index = Math.min(selectedIndex, Math.max(0, units.length - 1));
  const selectedUnit = units[index] ?? null;
  /** The lines still held — what the counts and the area describe. Ended ones stay listable. */
  const liveUnits = units.filter((unit) => !unit.endedAt);
  /*
    Co-owners are read from the units, never stored on the card (they change
    with the register). Only the current lines count.
  */
  const recordedOwners = liveUnits
    .flatMap((unit) => unit.owners ?? [])
    .filter(
      (person, at, all) =>
        all.findIndex((other) => (other.citizenId ?? other.name) === (person.citizenId ?? person.name)) === at,
    );
  const linkedIsOwner = recordedOwners.some((person) => person.citizenId === property.landlordCitizenId);
  /** A lit unit pressed in the drawing opens the card line linked to it, if there is one. */
  const selectFromDrawing = (censusUnitId: string) => {
    const at = units.findIndex((unit) => unit.unitId === censusUnitId);
    if (at >= 0) setSelectedIndex(at);
  };
  /*
    What this card is a picture *of*. A building of several units is drawn as
    itself, with the citizen's lit. A card that is one unit — a house, or a
    single shop, garage or flat — is drawn as that unit's type, from the card
    or, failing that, from the census.
  */
  const soleType =
    property.unitType ??
    (units.length === 1 ? units[0]!.unitType : null) ??
    (litUnits.length === 1 ? litUnits[0]!.unitType : null) ??
    (building?.units.length === 1 ? building.units[0]!.unitType : null);
  const manyUnits = Boolean(building && building.units.length > 1);
  /** The units the drawing cannot open — see the fallback under the panels. */
  const unreachable =
    units.length > 1
      ? units.filter((unit) => !(manyUnits && unit.unitId && highlight.has(unit.unitId)))
      : [];

  const scene = (
    <PropertyScene
      propertyType={property.propertyType}
      building={building}
      highlight={highlight}
      tone={tone}
      soleType={soleType}
      selected={selectedUnit?.unitId ?? null}
      onSelect={units.length > 0 ? selectFromDrawing : undefined}
      locale={locale}
    />
  );

  const TypeIcon = manyUnits
    ? Building2
    : soleType
      ? (UNIT_ICON[soleType] ?? House)
      : (PROPERTY_ICON[property.propertyType] ?? Building2);
  const title =
    property.buildingName ||
    building?.name ||
    (property.propertyNumber ? t('block.parcel', { number: property.propertyNumber }) : typeText);
  const area =
    property.unitArea ??
    (liveUnits.length ? liveUnits.reduce((sum, unit) => sum + (unit.unitArea ?? 0), 0) || null : null);
  const neighbourhood = property.neighborhood || property.tentLocation;
  // Said once: a zone named the same as the neighbourhood adds nothing.
  const zone = building?.zoneName && building.zoneName !== neighbourhood ? building.zoneName : null;

  return (
    <PropertyCardFrame
      picture={scene}
      grayscale={ended}
      badgeStart={
        <Badge variant={owner ? 'soft-success' : 'soft-info'} className="backdrop-blur">
          {owner ? <KeyRound className="size-3" aria-hidden /> : <DoorOpen className="size-3" aria-hidden />}
          {roleText}
        </Badge>
      }
      badgesEnd={
        <>
          {troubled ? (
            <Badge variant={lifecycle === 'UNDER_CONSTRUCTION' || lifecycle === 'PERMITTED' ? 'soft-warning' : 'soft-destructive'}>
              {labelOf(labels.buildingLifecycle, lifecycle)}
            </Badge>
          ) : null}
          {ended ? (
            <Badge variant="soft-muted">
              {t('block.ended')} {property.endedAt ? formatDate(property.endedAt) : ''}
            </Badge>
          ) : null}
        </>
      }
      icon={TypeIcon}
      tone={tone}
      title={title}
      neighbourhood={neighbourhood}
      zone={zone}
      stats={
        <>
          {liveUnits.length > 0 ? (
            <StatItem
              value={liveUnits.length}
              label={owner ? (t('block.unitsOwned')) : t('block.units')}
              className={owner ? 'text-success' : 'text-info'}
            />
          ) : null}
          {building ? <StatItem value={building.floorsCount} label={t('block.floors')} /> : null}
          {building && building.unitsTotal > 1 ? (
            <StatItem value={building.unitsTotal} label={t('block.unitsInBuilding')} />
          ) : null}
          {area ? <StatItem value={area} unit={areaUnit(t)} label={t('block.area')} /> : null}
          {shares != null ? (
            <StatItem value={Math.round((shares / 2400) * 100)} unit="%" label={t('block.ofPlot')} />
          ) : null}
        </>
      }
      tabs={[
        ...(units.length > 0
          ? [{ value: 'units', label: t('block.unitsTab', { count: liveUnits.length }) }]
          : []),
        { value: 'property', label: t('block.property') },
        ...(hasBuilding ? [{ value: 'building', label: t('block.building') }] : []),
      ]}
      tab={tab}
      onTab={(next) => setTab(next as typeof tab)}
      locale={locale}
    >
      <CardPanels>
      <CardPanel active={tab === 'property'}>
        <SummaryRow label={t('block.propertyType')}>{typeText}</SummaryRow>
        <SummaryRow label={t('block.standing')}>{roleText}</SummaryRow>
        {property.neighborhood ? (
          <SummaryRow label={t('block.neighbourhood')}>{property.neighborhood}</SummaryRow>
        ) : null}
        {building?.zoneName ? <SummaryRow label={t('block.zone')}>{building.zoneName}</SummaryRow> : null}
        <SummaryRow label={t('block.parcelNo')}>
          {property.propertyNumber ? (
            <bdi dir="ltr" className="font-mono">
              {property.propertyNumber}
            </bdi>
          ) : (
            // Said, not hidden: a card with no confirmed parcel is a thing to fix.
            <span className="text-warning">{t('block.unverified')}</span>
          )}
        </SummaryRow>
        {property.tentLocation ? (
          <SummaryRow label={t('block.tentLocation')}>{property.tentLocation}</SummaryRow>
        ) : null}
        {area ? (
          <SummaryRow label={t('block.area')} className="tabular-nums">
            {area} {areaUnit(t)}
          </SummaryRow>
        ) : null}
        {property.landType ? (
          <SummaryRow label={t('block.landType')}>{labelOf(labels.landType, property.landType)}</SummaryRow>
        ) : null}
        {shares != null ? (
          <SummaryRow label={t('block.shares')} className="tabular-nums">
            <bdi dir="ltr">
              {shares} / 2400 ({Math.round((shares / 2400) * 100)}%)
            </bdi>
          </SummaryRow>
        ) : null}
        {property.sharedRights.length > 0 ? (
          <SummaryRow label={t('block.sharedRights')}>{property.sharedRights.join(tCommon('listSeparator'))}</SummaryRow>
        ) : null}
        {/* A house or tent is its own unit: its type, floor, side and state are the card's. */}
        {units.length === 0 && property.propertyType !== 'LAND' ? (
          <>
            {property.unitType ? (
              <SummaryRow label={t('block.unitType')}>{labelOf(labels.unitType, property.unitType)}</SummaryRow>
            ) : null}
            {property.floor ? <SummaryRow label={t('block.floor')}>{floorText(property.floor, t)}</SummaryRow> : null}
            {property.side ? <SummaryRow label={t('block.side')}>{property.side}</SummaryRow> : null}
            {property.unitStatus ? (
              <SummaryRow label={t('block.status')}>
                <UnitStatusLine status={property.unitStatus} locale={locale} />
              </SummaryRow>
            ) : null}
          </>
        ) : null}
        {/*
          The census flats this card bills through: a house's one flat, or a
          block's flats this person is on. The server chooses the cards as
          billing does (`billedBareCards`) — one whose every line has ended
          included — so this shows whatever it sends.
        */}
        {(property.heldUnits ?? []).map((unit) => (
          <HeldUnitBilling
            key={unit.unitId}
            unit={unit}
            labels={labels}
            en={en}
            tone={tone}
            showCode={(property.heldUnits ?? []).length > 1}
          />
        ))}
        {!owner && property.landlordName ? (
          <SummaryRow label={t('block.landlord')}>
            {property.landlordCitizenId ? (
              <Link
                href={`${base}/citizens/${encodeURIComponent(property.landlordCitizenId)}/properties`}
                className="text-primary hover:underline"
              >
                {property.landlordName}
              </Link>
            ) : (
              property.landlordName
            )}
          </SummaryRow>
        ) : null}
        {/*
          The owner's name is derived from their file once linked; what the
          tenant actually said is kept and shown (a recorded user decision), so
          a link made to the wrong person can be seen to be wrong.
        */}
        {!owner &&
        property.landlordCitizenId &&
        property.landlordNameAsTyped &&
        property.landlordNameAsTyped !== property.landlordName ? (
          <SummaryRow label={t('block.asTypedByTenant')}>{property.landlordNameAsTyped}</SummaryRow>
        ) : null}
        {!owner && property.landlordPhone ? (
          <SummaryRow label={t('block.landlordPhone')}>
            <a href={`tel:${property.landlordPhone}`} dir="ltr" className="text-primary tabular-nums hover:underline">
              {formatPhone(property.landlordPhone)}
            </a>
          </SummaryRow>
        ) : null}
        {/*
          Everyone the building register records as owning these flats — a
          tenancy names the one owner the tenant deals with; heirs may be
          several. With the two warnings the file carried: a linked landlord who
          is not among them, and a tenancy linked to none of them.
        */}
        {!owner && !ended && recordedOwners.length > 0 ? (
          <SummaryRow label={t('block.ownersInRegister')}>
            <span className="flex flex-col items-end gap-1">
              <OwnerList owners={recordedOwners} base={base} />
              {property.landlordCitizenId && !linkedIsOwner ? (
                <span className="text-xs text-warning">
                  {t('block.landlordNotOwner')}
                </span>
              ) : !property.landlordCitizenId ? (
                <span className="text-xs text-muted-foreground">
                  {t('block.notLinked')}
                </span>
              ) : null}
            </span>
          </SummaryRow>
        ) : null}
        {ended ? (
          <>
            <SummaryRow label={t('block.endedOn')}>{formatDate(property.endedAt!)}</SummaryRow>
            {property.endReason ? (
              <SummaryRow label={t('block.reason')}>
                {labelOf(labels.occupancyEndReason, property.endReason)}
              </SummaryRow>
            ) : null}
          </>
        ) : null}
      </CardPanel>

      {/* ── The building it stands in, from the census ───────────── */}
      {hasBuilding ? (
        <CardPanel active={tab === 'building'}>
          {property.buildingCode ? (
            <SummaryRow label={t('block.buildingCode')} className="font-mono">
              <bdi dir="ltr">{property.buildingCode}</bdi>
            </SummaryRow>
          ) : null}
          {property.buildingPostedNumber || building?.postedNumber ? (
            <SummaryRow label={t('block.postedNumber')} className="font-mono">
              <bdi dir="ltr">{property.buildingPostedNumber || building?.postedNumber}</bdi>
            </SummaryRow>
          ) : null}
          {building?.name ? <SummaryRow label={t('block.buildingName')}>{building.name}</SummaryRow> : null}
          {building ? (
            <>
              <SummaryRow label={t('block.structure')}>
                {labelOf(labels.structureType, building.structureType)}
              </SummaryRow>
              <SummaryRow label={t('block.condition')}>
                {labelOf(labels.buildingLifecycle, building.lifecycleStatus)}
              </SummaryRow>
              <SummaryRow label={t('block.floorsRow')}>
                {building.floorsCount}
                {building.basementsCount ? ` + ${t('block.basements', { count: building.basementsCount })}` : ''}
              </SummaryRow>
              <SummaryRow label={t('block.unitsInBuilding')}>
                {building.unitsTotal}
                <span className="ms-1 text-xs text-muted-foreground">
                  ({t('block.surveyed', { count: building.unitsSurveyed })})
                </span>
              </SummaryRow>
            </>
          ) : null}
        </CardPanel>
      ) : null}

      {/* ── The units: one table each, picked from the drawing ───── */}
      {units.map((unit, at) => (
        <CardPanel key={unit.id} active={tab === 'units' && at === index}>
          <UnitRows unit={unit} labels={labels} en={en} tone={tone} base={base} ended={ended || Boolean(unit.endedAt)} />
        </CardPanel>
      ))}
      </CardPanels>

      {/*
        Picking is done on the drawing. A unit the drawing cannot show — an
        ended one, a card line never linked to the census, or a building that
        did not load — would otherwise be unreachable, so those, and only
        those, get a code to tap.
      */}
      {tab === 'units' && unreachable.length > 0 ? (
        <div className="mx-4 mb-3">
          <ChipGroup
            size="sm"
            aria-label={t('block.otherUnits')}
            value={selectedUnit?.id}
            onChange={(id) => setSelectedIndex(units.findIndex((unit) => unit.id === id))}
            options={unreachable.map((unit) => ({
              value: unit.id,
              label: unit.unitCode ?? unit.unitPostedNumber ?? '—',
            }))}
          />
        </div>
      ) : null}

      {(buildingsShown && property.buildingId) || actions.length > 0 || (cadastreShown && property.latitude != null) ? (
        <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t bg-muted/20 px-4 py-2.5">
          <div className="flex flex-wrap gap-2">
            {actions.map(({ key, label, icon: Icon }) => (
              <Button key={key} type="button" variant="outline" size="sm" onClick={() => setDialog(key)}>
                <Icon className="size-4" aria-hidden />
                {label}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {cadastreShown && property.latitude != null ? (
              <Link
                href={mapHref(base, property)}
                className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
              >
                <MapPin className="size-3.5" aria-hidden />
                {t('block.viewMap')}
              </Link>
            ) : null}
            {buildingsShown && property.buildingId ? (
              // The building's page is its matrix — there is no /buildings/:id page of its own.
              <Link
                href={`${base}/buildings/${encodeURIComponent(property.buildingId)}/matrix`}
                className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-primary hover:underline"
              >
                <Building2 className="size-3.5" aria-hidden />
                {t('block.openInRegister')}
                <ExternalLink className="size-3 rtl:-scale-x-100" aria-hidden />
              </Link>
            ) : null}
          </div>
        </footer>
      ) : null}

      {auth && editable ? (
        <>
          {property.occupancyType === 'OWNER' ? (
            <EndOwnershipDialog
              tenant={tenant}
              token={auth.token}
              source={{ kind: 'card', propertyEntryId: property.id }}
              open={dialog === 'ownership'}
              onOpenChange={(open) => setDialog(open ? 'ownership' : null)}
              onEnded={onChanged}
              locale={locale}
            />
          ) : (
            <EndTenancyDialog
              tenant={tenant}
              token={auth.token}
              propertyEntryId={property.id}
              open={dialog === 'tenancy'}
              onOpenChange={(open) => setDialog(open ? 'tenancy' : null)}
              onEnded={onChanged}
              locale={locale}
            />
          )}
          {property.landlordCitizenId ? (
            <LandlordUnlinkDialog
              tenant={tenant}
              token={auth.token}
              propertyEntryId={property.id}
              open={dialog === 'unlink'}
              onOpenChange={(open) => setDialog(open ? 'unlink' : null)}
              onUnlinked={onChanged}
              locale={locale}
            />
          ) : null}
        </>
      ) : null}
    </PropertyCardFrame>
  );
}
