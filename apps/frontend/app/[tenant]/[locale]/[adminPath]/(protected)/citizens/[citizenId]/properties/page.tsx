'use client';

import { use, useMemo } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Home,
  IdCard,
} from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import {
  getBuilding,
  getCitizenProfile,
  type BuildingDetail,
  type CitizenProfileProperty,
} from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { CITIZEN_RECORD_EDIT_ROLES, LANDLORD_LINK_ANSWER_ROLES, hasRole } from '@/lib/staff-roles';
import { param, useUrlState } from '@/lib/use-url-state';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { buttonVariants } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { PropertyBlock } from '@/components/admin/citizen-properties/property-block';

const FILTERS = ['all', 'owned', 'occupied', 'ended'] as const;
type Filter = (typeof FILTERS)[number];

/** Which cards are shown, as `?filter=` — a reload or a link to «المنتهية» keeps it. */
const URL_STATE = { filter: param.oneOf(FILTERS, 'all') };

/**
 * How many dwellings or premises a card stands for. A building's card lists
 * its flats; a house or a tent *is* one, with no unit rows under it — which
 * is how a citizen with a house used to read «0 وحدات». Land holds none.
 */
function unitsOf(property: CitizenProfileProperty): number {
  if (property.propertyType === 'LAND') return 0;
  const live = property.units.filter((unit) => !unit.endedAt).length;
  return live || property.unitCount || 1;
}

/**
 * «عقارات المواطن» — everything a citizen holds or lives in, one block each.
 *
 * Its own page rather than a dialog: a household with a building, a shop and a
 * plot of land is three cards with a unit list each, and a dialog over the
 * register made that a scroll inside a scroll. A page also has an address, so
 * a collector can be sent straight to it.
 *
 * Read from the same profile the citizen's file reads, flattened across
 * filings, plus the census record of each building — which is what lets a
 * block draw the actual building with the citizen's flats lit in it.
 */
export default function CitizenPropertiesPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string; citizenId: string }>;
}) {
  const { tenant, locale, adminPath, citizenId } = use(params);
  const en = locale === 'en';
  const t = useTranslations('citizenProperties');
  const labels = getLabels(locale);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const queryClient = useQueryClient();

  const { token, user } = useStaffSession(tenant, base);
  const [{ filter: chosen }, setUrl] = useUrlState(URL_STATE);
  /*
   * Ending an ownership or a tenancy is `REGISTER_WRITE_ROLES`
   * (`CITIZEN_RECORD_EDIT_ROLES`), the collector included; unlinking a
   * landlord is the narrower `LANDLORD_LINK_ANSWER_ROLES`, which does not
   * admit the collector — one gate used to cover both and over-offered the
   * second to a role the server refuses (DRY-12).
   */
  const auth =
    token && user
      ? { token, canEdit: hasRole(CITIZEN_RECORD_EDIT_ROLES, user.role), canUnlink: hasRole(LANDLORD_LINK_ANSWER_ROLES, user.role) }
      : null;

  const profile = useStaffQuery({
    queryKey: ['citizen-profile', tenant, citizenId],
    queryFn: (tok) => getCitizenProfile(tenant, tok, citizenId),
    tenant,
    base,
    token,
    errorMessage: t('page.loadFailed'),
  });
  /*
    A failed re-read — after a card is ended here, or a payment elsewhere invalidates the file — keeps the cards on
    screen and says so (STA-1): the error used to replace the page, and any dialog open on it, whenever there was one.
  */
  const view = readView(profile.data, profile.error);
  const citizen = view.state === 'ready' ? view.data : null;

  const properties = useMemo(
    () => citizen?.registrations.flatMap((registration) => registration.properties) ?? [],
    [citizen],
  );
  /*
    The drawings, fetched after the cards and never in their way: a building
    that fails to load keeps its block, drawn generically. One request per
    building the citizen holds in — usually one or two.
  */
  const buildingIds = useMemo(
    () => [...new Set(properties.map((property) => property.buildingId).filter((id): id is string => Boolean(id)))].sort(),
    [properties],
  );
  const drawings = useStaffQuery({
    queryKey: ['citizen-property-buildings', tenant, citizenId, buildingIds.join(',')],
    queryFn: async (tok) => {
      const results = await Promise.allSettled(buildingIds.map((id) => getBuilding(tenant, tok, id)));
      const loaded = new Map<string, BuildingDetail>();
      for (const result of results) if (result.status === 'fulfilled') loaded.set(result.value.id, result.value);
      return loaded as ReadonlyMap<string, BuildingDetail>;
    },
    tenant,
    base,
    token: citizen && buildingIds.length > 0 ? token : null,
    errorMessage: t('page.drawingsFailed'),
  });
  const buildings = drawings.data ?? new Map<string, BuildingDetail>();

  /** After an action changes the file, its cards and drawings are read again. */
  const reload = () => {
    void queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
    void queryClient.invalidateQueries({ queryKey: ['citizen-property-buildings', tenant, citizenId] });
  };

  const current = properties.filter((property) => !property.endedAt);
  const counts = {
    all: properties.length,
    owned: current.filter((property) => property.occupancyType === 'OWNER').length,
    occupied: current.filter((property) => property.occupancyType !== 'OWNER').length,
    ended: properties.length - current.length,
  };
  const unitsHeld = current.reduce((total, property) => total + unitsOf(property), 0);
  /*
    A filter with nothing under it is not offered below, so one arriving from
    the URL — a stale link, or the last card of its kind just ended — reads as
    «الكل» rather than an empty page with no option selected to leave it.
  */
  const filter: Filter = chosen !== 'all' && counts[chosen] === 0 ? 'all' : chosen;

  const shown = properties.filter((property) => {
    if (filter === 'owned') return !property.endedAt && property.occupancyType === 'OWNER';
    if (filter === 'occupied') return !property.endedAt && property.occupancyType !== 'OWNER';
    if (filter === 'ended') return Boolean(property.endedAt);
    return true;
  });

  const profileHref = `${base}/citizens/${encodeURIComponent(citizenId)}`;
  // A tenant and a free occupant both live in someone else's property; the label says both.
  const occupiedLabel = t('page.occupied');

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/citizens`} label={t('page.back')} />

      {view.state === 'failed' ? (
        <ErrorState description={view.error} offline={profile.offline} onRetry={() => void profile.refetch()} retryLabel={t('page.tryAgain')} />
      ) : !citizen ? (
        <LoadingState fullHeight label={t('page.loading')} />
      ) : (
        <>
          <PageHeader
            icon={Building2}
            title={citizen.fullName}
            actions={
              <Link href={profileHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                <IdCard className="size-4" aria-hidden />
                {t('page.citizenFile')}
              </Link>
            }
          />

          {view.state === 'ready' && view.refreshFailed ? (
            <RefreshFailedAlert message={view.refreshFailed} onRetry={profile.refetch} />
          ) : null}

          {/* ── The household's holdings at a glance ─────────────── */}
          <StatStrip>
            <StatItem value={current.length} label={t('page.properties')} />
            <StatItem value={unitsHeld} label={t('page.units')} />
            <StatItem value={counts.owned} label={t('page.owned')} />
            <StatItem value={counts.occupied} label={occupiedLabel} />
          </StatStrip>

          {properties.length === 0 ? (
            <EmptyState
              icon={Home}
              title={t('page.emptyTitle')}
              description={
                t('page.emptyHint')
              }
            />
          ) : (
            <>
              {/* Only the filters that would show something; the counts are in the strip above. */}
              {counts.owned + counts.occupied + counts.ended > 1 ? (
                <SegmentedControl
                  size="sm"
                  aria-label={t('page.show')}
                  value={filter}
                  onChange={(next) => setUrl({ filter: next as Filter })}
                  options={(
                    [
                      ['all', t('page.all')],
                      ['owned', t('page.owned')],
                      ['occupied', occupiedLabel],
                      ['ended', t('page.ended')],
                    ] as const
                  )
                    .filter(([key]) => key === 'all' || counts[key] > 0)
                    .map(([key, text]) => ({ value: key, label: text }))}
                />
              ) : null}

              <div className="flex flex-col gap-5">
                {shown.map((property) => (
                  <PropertyBlock
                    key={property.id}
                    property={property}
                    building={property.buildingId ? (buildings.get(property.buildingId) ?? null) : null}
                    citizenId={citizen.id}
                    labels={labels}
                    en={en}
                    base={base}
                    tenant={tenant}
                    locale={locale}
                    auth={auth}
                    onChanged={reload}
                  />
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

