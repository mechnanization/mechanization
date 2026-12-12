'use client';

import { useTranslations } from 'next-intl';
import {
  type ZoneSummary,
} from '@/lib/api-client';
import { ChipGroup } from '@/components/ui/segmented-control';
import { StepField } from './step-field';

/**
 * «القطاع»: a way into the map, never a stored field.
 *
 * Moved out of `BuildingEditor` (GOD-21, phase 2) with its JSX unchanged: what it
 * read from the editor's scope is a prop under the same name.
 */
export function SectorSection({
  editing,
  zones,
  zoneId,
  setZoneId,
}: {
  editing: boolean;
  zones: ZoneSummary[];
  zoneId: string;
  setZoneId: React.Dispatch<React.SetStateAction<string>>;
}): React.JSX.Element {
  const t = useTranslations('buildingEditor.sector');
  return (
    <>
      {/*
        ── 1. القطاع ──────────────────────────────────────────────

        First, and not stored anywhere.

        A building's sector is derived from its parcel's membership at
        read time (D13) — `Zone.parcelNumbers` is the one statement of
        which عقار belongs where — so this control cannot and must not
        write it. What it does is narrow the map from the whole
        municipality to a few hundred parcels somebody can actually aim
        at, which is what makes the rest of this step possible.

        Offered only while creating, and only when the register has
        sectors to offer. A correction already knows its parcel, so it
        knows its sector, and asking would be a question whose answer is
        printed two fields down.
      */}
      {!editing && zones.length > 0 ? (
        <StepField
          ordinal={1}
          title={t('sector')}

        >
          {/*
            «كل البلدة» is the empty value — the default, and the way back. One
            scrolling row on a phone, wrapping from `sm`; the row scrolls inside
            itself so the page never does (FX-13).
          */}
          <ChipGroup
            aria-label={t('sector')}
            value={zoneId}
            onChange={setZoneId}
            className="flex-nowrap overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible [&>button]:shrink-0"
            options={[
              { value: '', label: t('allTown') },
              ...zones.map((zone) => ({
                value: zone.id,
                label: `${zone.code} · ${zone.name}`,
                swatch: zone.color,
              })),
            ]}
          />
        </StepField>
      ) : null}
    </>
  );
}
