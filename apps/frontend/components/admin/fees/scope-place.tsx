'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';
import { FieldError, ScopeBox } from '@/components/admin/fees/scope-parts';
import { getZones, type ZoneSummary } from '@/lib/api-client';
import { parcelList, type NoticeDraft } from '@/lib/fee-notice-draft';
import { useStaffQuery } from '@/lib/use-staff-query';

const n = (value: number) => value.toLocaleString('en-US');

/** Where a refusal of the place takes the focus. */
export const PLACE_FIELD_ID = { zoneIds: 'fee-zones-first', propertyNumbers: 'fee-parcels' } as const;

/**
 * «المكان» (BF-26, BF-32; D12): sectors from the map's zones, and a pasted list of أرقام عقارات. Together they are one place
 * the notice is aimed at, on top of the kinds and types: «محل» in this sector. The pavement and sewer fee of Law 60/1988
 * art. 78 falls on a street or a sector, not on a kind of unit. A parcel typed that nobody holds is told in the review,
 * not refused here: a typo and a parcel not yet surveyed look alike.
 */
export function PlaceSection({
  values,
  set,
  tenant,
  base,
  token,
  errors,
}: {
  values: NoticeDraft;
  set: (patch: Partial<NoticeDraft>) => void;
  tenant: string;
  base: string;
  token: string | null;
  errors: { zoneIds?: string; propertyNumbers?: string };
}) {
  const t = useTranslations('fees.scope.place');
  // The sectors every screen shares (`['zones', tenant]`): a return visit draws them at once.
  const zones = useStaffQuery({
    queryKey: ['zones', tenant],
    queryFn: (accessToken) => getZones(tenant, accessToken),
    tenant,
    base,
    token,
    errorMessage: t('failed'),
    reference: true,
  });
  const list: ZoneSummary[] = useMemo(() => zones.data?.zones ?? [], [zones.data]);
  const parcels = parcelList(values.parcels);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">{t('zones')}</p>
        {zones.loading ? (
          <LoadingState compact label={t('loading')} />
        ) : zones.error && !zones.data ? (
          <ErrorState compact offline={zones.offline} onRetry={zones.refetch} retryLabel={t('retry')} />
        ) : list.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('noZones')}</p>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" role="group" aria-label={t('zones')}>
            {list.map((zone, index) => (
              <ScopeBox
                key={zone.id}
                id={index === 0 ? PLACE_FIELD_ID.zoneIds : `fee-zone-${zone.id}`}
                checked={values.zoneIds.includes(zone.id)}
                onChange={(on) =>
                  set({ zoneIds: on ? [...values.zoneIds, zone.id] : values.zoneIds.filter((id) => id !== zone.id) })
                }
                title={zone.name}
                // The code is Latin inside an Arabic line: its own run, so the line reads in order in both directions.
                hint={
                  <>
                    {t('parcelCount', { count: n(zone.parcelCount) })} · <bdi>{zone.code}</bdi>
                  </>
                }
              />
            ))}
          </div>
        )}
        <FieldError message={errors.zoneIds} id="fee-zones-error" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor={PLACE_FIELD_ID.propertyNumbers} className="text-xs font-medium text-muted-foreground">
          {t('parcels')}
        </label>
        <Textarea
          id={PLACE_FIELD_ID.propertyNumbers}
          value={values.parcels}
          onChange={(event) => set({ parcels: event.target.value })}
          placeholder={t('parcelsPlaceholder')}
          rows={3}
          className="md:max-w-xl"
          aria-describedby="fee-parcels-help"
          aria-invalid={errors.propertyNumbers ? true : undefined}
          dir="auto"
        />
        <p id="fee-parcels-help" className="text-xs text-muted-foreground" aria-live="polite">
          {parcels.length > 0 ? t('parcelsCount', { count: n(parcels.length) }) : t('parcelsHelp')}
        </p>
        <FieldError message={errors.propertyNumbers} id="fee-parcels-error" />
      </div>
    </div>
  );
}
