'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { Download, LayoutDashboard } from 'lucide-react';
import { DASHBOARD_STATS_ROLES } from '@mechanization/shared-schemas';
import { getDashboardAnalytics, type DashboardAnalytics } from '@/lib/api-client';
import { useBuildingTypes } from '@/lib/building-types';
import { readView } from '@/lib/read-view';
import { useFeatureShown } from '@/lib/tenant-features';
import { useUnitTypes } from '@/lib/unit-types';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { API_URL } from '@/lib/public-config';
import { cn } from '@/lib/utils';
import { REGISTER_EXPORT_ROLES, hasRole } from '@/lib/staff-roles';
import { buttonVariants } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState } from '@/components/ui/states';
import { ArrearsCard } from '@/components/admin/dashboard/arrears-card';
import { BuildingsCard } from '@/components/admin/dashboard/buildings-card';
import { CollectionByYearCard } from '@/components/admin/dashboard/collection-by-year-card';
import { DamageCard } from '@/components/admin/dashboard/damage-card';
import { HeadlineFigures } from '@/components/admin/dashboard/headline-figures';
import { HeatmapCard } from '@/components/admin/heatmap/heatmap-card';
import { HouseholdsCard } from '@/components/admin/dashboard/households-card';
import { InspectorActivity } from '@/components/admin/dashboard/inspector-activity';
import { MonthlyCollectionCard } from '@/components/admin/dashboard/monthly-collection-card';
import { RequestsCard } from '@/components/admin/dashboard/requests-card';
import { SurveyCard } from '@/components/admin/dashboard/survey-card';
import { TreasuryCard } from '@/components/admin/dashboard/treasury-card';
import { UnitStatusCard } from '@/components/admin/dashboard/unit-status-card';
import { UnitTypesCard } from '@/components/admin/dashboard/unit-types-card';
import { VisitsCard } from '@/components/admin/dashboard/visits-card';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { navLabel } from '@/components/admin/nav';

/**
 * لوحة التحكم — the municipality's analytics overview: four headline figures, then a grid of cards. The per-record
 * work lives on the pages that own those records.
 *
 * This page reads; each card under `components/admin/dashboard/` draws. The figures come from a single
 * `/dashboard/analytics` read, so the strip and the cards cannot contradict each other. It is a TanStack read
 * (PAGE-07): a failed refresh keeps the figures on screen and says so, and there is no «تحديث» over it.
 */
export default function StaffDashboard({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  // What the platform has switched off is not drawn (D3-201): the fee figures follow Fees, the census cards Buildings.
  const feesShown = useFeatureShown('fees');
  const buildingsShown = useFeatureShown('buildings');
  const requestsShown = useFeatureShown('requests');
  const arrearsShown = useFeatureShown('arrears');
  const treasuryShown = useFeatureShown('treasury');
  const reportingShown = useFeatureShown('reporting');
  const cadastreShown = useFeatureShown('cadastre');
  const t = useTranslations('dashboard');
  const tCommon = useTranslations('common');
  const tTypes = useTranslations('buildingTypes');
  const tUnitTypes = useTranslations('unitTypes');

  const { token, user: staffUser } = useStaffSession(tenant, base);
  const role = staffUser?.role || undefined;

  const query = useStaffQuery<DashboardAnalytics>({
    queryKey: ['dashboard', tenant, 'analytics'],
    queryFn: (accessToken) => getDashboardAnalytics(tenant, accessToken),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });
  /** A failed refresh keeps the figures and says so; the error takes the page only while nothing has loaded (STA-1). */
  const view = readView(query.data, query.error);
  const data = view.state === 'ready' ? view.data : undefined;

  // Both lists name the census cards' counts, switched-off types included.
  const censusToken = buildingsShown ? token : null;
  const buildingTypes = useBuildingTypes(tenant, base, censusToken, { includeInactive: true, errorMessage: tTypes('loadError') });
  const unitTypes = useUnitTypes(tenant, base, censusToken, { includeInactive: true, errorMessage: tUnitTypes('loadError') });

  /** The manager's cards: for its roles only, and a part the API leaves out once loaded draws no card. */
  const statsReader = hasRole(DASHBOARD_STATS_ROLES, role);
  const manager = data?.manager;
  const drawn = (shown: boolean, part: object | undefined) => statsReader && shown && (!data || part !== undefined);

  const heatmapShown = statsReader && reportingShown && buildingsShown && cadastreShown;

  if (!token) return null;

  const unitCards = (
    <>
      {drawn(buildingsShown, manager?.units) ? <UnitStatusCard units={manager?.units} locale={locale} feesShown={feesShown} /> : null}
      {buildingsShown ? (
        <UnitTypesCard
          counts={data?.census?.unitsByTypeId}
          types={unitTypes.data}
          error={unitTypes.error}
          onRetry={unitTypes.refetch}
          locale={locale}
        />
      ) : null}
    </>
  );

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={LayoutDashboard}
        title={navLabel('dashboard', locale)}
        actions={
          // `REGISTER_EXPORT_ROLES`, as the route: not «مشاهد فقط», whose account reads on screen and takes nothing away.
          // No «تحديث»: the read is TanStack's, which re-reads on its own (contract item 2).
          hasRole(REGISTER_EXPORT_ROLES, role) ? (
            <a href={`${API_URL}/t/${tenant}/dashboard/export.csv`} className={buttonVariants({ variant: 'outline' })}>
              <Download className="size-4" aria-hidden />
              {tCommon('exportCsv')}
            </a>
          ) : null
        }
      />

      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}

      {/* The inspector's own figures read for themselves, whatever the municipality's read does. */}
      {role === 'FIELD_INSPECTOR' && staffUser ? (
        <InspectorActivity tenant={tenant} base={base} token={token} inspectorId={staffUser.id} />
      ) : null}

      {view.state === 'failed' ? (
        <ErrorState description={view.error} offline={query.offline} onRetry={query.refetch} retryLabel={tCommon('retry')} />
      ) : (
        /*
          A background refresh holds the figures at reduced opacity instead of dropping back to skeletons — a
          dashboard that flashes empty reads as broken, and the layout jump loses the reader's place.
        */
        <div className={cn('space-y-4 transition-opacity', query.fetching && data && 'opacity-60')}>
          <HeadlineFigures data={data} base={base} locale={locale} feesShown={feesShown} buildingsShown={buildingsShown}
            nonResidents={statsReader ? manager?.nonResidents : undefined}
          />

          <h2 className="sr-only">{t('analytics.title')}</h2>
          {/* An odd last card takes the whole row, so a hidden card leaves no hole. */}
          <div className="grid gap-4 lg:grid-cols-2 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
            {heatmapShown ? (
              <>
                <HeatmapCard tenant={tenant} base={base} token={token} locale={locale} feesShown={feesShown} />
                {/* The map's card is as tall as two of the others, so both unit cards stand beside it. */}
                <div className="flex min-w-0 flex-col gap-4 [&>*:last-child]:flex-1">{unitCards}</div>
              </>
            ) : (
              unitCards
            )}
            {drawn(feesShown, manager?.collection) ? <CollectionByYearCard collection={manager?.collection} locale={locale} /> : null}
            {drawn(requestsShown, manager?.requests) ? <RequestsCard requests={manager?.requests} locale={locale} /> : null}
            {drawn(buildingsShown, manager?.survey) ? <SurveyCard survey={manager?.survey} /> : null}
            {drawn(arrearsShown, manager?.arrears) ? <ArrearsCard arrears={manager?.arrears} locale={locale} /> : null}
            {drawn(treasuryShown, manager?.treasury) ? <TreasuryCard treasury={manager?.treasury} locale={locale} /> : null}
            {drawn(buildingsShown, manager?.damage) ? <DamageCard damage={manager?.damage} locale={locale} /> : null}
            {drawn(buildingsShown, manager?.visits) ? <VisitsCard visits={manager?.visits} locale={locale} /> : null}
            {buildingsShown ? <BuildingsCard data={data} types={buildingTypes.data} locale={locale} /> : null}
            <HouseholdsCard data={data} />
            {feesShown ? <MonthlyCollectionCard data={data} locale={locale} /> : null}
          </div>
        </div>
      )}
    </div>
  );
}
