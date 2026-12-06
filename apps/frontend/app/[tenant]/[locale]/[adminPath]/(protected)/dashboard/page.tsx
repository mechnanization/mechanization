'use client';

import { use, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Banknote,
  BarChart3,
  Briefcase,
  Building2,
  Car,
  Download,
  Home,
  Layers,
  LayoutDashboard,
  Map as MapIcon,
  Receipt,
  Stethoscope,
  Store,
  TrendingUp,
  Users,
  UsersRound,
  Wallet,
  Warehouse,
} from 'lucide-react';
import { buildingTypeName } from '@mechanization/shared-schemas';
import { getDashboardAnalytics, type DashboardAnalytics } from '@/lib/api-client';
import { useBuildingTypes } from '@/lib/building-types';
import { count, familyBuckets, householdShape, moneyAxis, monthLabels, monthlyTrend } from '@/lib/dashboard-figures';
import { readView } from '@/lib/read-view';
import { useFeatureShown } from '@/lib/tenant-features';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { API_URL } from '@/lib/public-config';
import { formatLbp } from '@/lib/currency';
import { cn } from '@/lib/utils';
import { REGISTER_EXPORT_ROLES, hasRole } from '@/lib/staff-roles';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { buttonVariants } from '@/components/ui/button';
import { Money } from '@/components/ui/money';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { ChartCard, ColumnChart, GroupedColumnChart, type SeriesKey } from '@/components/admin/charts';
import { DetailLink, DetailRow, FoldSection, KpiCard, Shortcut, UnitTile } from '@/components/admin/dashboard/dashboard-parts';
import { InspectorActivity } from '@/components/admin/dashboard/inspector-activity';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { navLabel } from '@/components/admin/nav';

/** Which detail sections start folded, and where that choice is remembered. */
const FOLD_STORAGE_KEY = 'mechanization.dashboard.folds';
const DEFAULT_FOLDED: ReadonlySet<string> = new Set(['units']);

/**
 * The unit cards, in display order; each is worded from `dashboard.units.cards.<key>`.
 *
 * All seven read `census.unitsByType`, keyed by `UnitType`, so the tiles sum
 * to the section header and to «الوحدات الممسوحة» on «سجل المباني». They used
 * to read two different maps — `unitsByType` for شقة/عيادة/محل and
 * `propertiesByType` for مبنى/منزل — and that was the bug this list carried:
 * a property card belongs to one citizen's *file*, so «مبانٍ مسجّلة» counted
 * filings and read 1,236 against the census's 713 on production on
 * 2026-10-16. A block of twelve registered households is one building.
 *
 * Every non-structural `UnitType` has a tile. طابق أعمدة and طابق فارغ are
 * deliberately absent: they are parts of a structure rather than spaces in it,
 * and the census leaves them out of its own totals (migrations 0052 and 0054).
 *
 * The names are municipal-register categories («مستوصفات وعيادات»), which read
 * differently from the single word a citizen picks in a form, so they are not
 * `getLabels().unitType`.
 */
const UNIT_CARDS = [
  { key: 'APARTMENT', icon: Building2 },
  { key: 'INDEPENDENT_HOUSE', icon: Home },
  { key: 'SHOP', icon: Store },
  { key: 'CLINIC', icon: Stethoscope },
  { key: 'WAREHOUSE', icon: Warehouse },
  { key: 'GARAGE', icon: Car },
  { key: 'OFFICE', icon: Briefcase },
] as const;

/**
 * لوحة التحكم — the municipality's analytics overview.
 *
 * What a دفتر البلدية opens on: how many people the municipality serves, what
 * it is owed, what it has collected, and where the review pipeline is
 * congested. The per-record work lives on the pages that own those records,
 * and the shortcuts at the foot of this page are the way into them.
 *
 * Everything on it comes from a single `/dashboard/analytics` read, so the
 * headline tiles and the charts underneath cannot contradict each other. It is
 * a TanStack read (PAGE-07): a failed refresh keeps the figures on screen and
 * says so, and there is no «تحديث» over it.
 *
 * **Layout.** Four KPI cards carry the figures an admin opens this page for,
 * each with the counts that qualify it under a rule beneath it. The two
 * sections below (the unit breakdown, the charts) fold, and remember it per
 * browser, because those are screens tall rather than lines tall.
 */
export default function StaffDashboard({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  // What the platform has switched off is not drawn (D3-201): the fee figures follow Fees, the census section Buildings, the map and sectors Cadastre.
  const feesShown = useFeatureShown('fees');
  const buildingsShown = useFeatureShown('buildings');
  const cadastreShown = useFeatureShown('cadastre');
  const t = useTranslations('dashboard');
  const tCommon = useTranslations('common');
  const tTypes = useTranslations('buildingTypes');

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
  const loading = view.state === 'loading';

  const [foldedSections, setFoldedSections] = useState<ReadonlySet<string>>(DEFAULT_FOLDED);

  // Read in an effect rather than in the `useState` initialiser: the initialiser
  // also runs on the server, where there is no localStorage.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(FOLD_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      setFoldedSections(new Set(parsed.filter((entry): entry is string => typeof entry === 'string')));
    } catch {
      /* the defaults above hold */
    }
  }, []);

  const toggleSection = useCallback((id: string) => {
    setFoldedSections((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      try {
        localStorage.setItem(FOLD_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        /* the fold still holds for this page load */
      }
      return next;
    });
  }, []);

  /** Household sizes, bucketed, ordered, and zero-filled so gaps show as gaps; worded in the page's language. */
  const buckets = useMemo(
    () =>
      familyBuckets(data?.familySizes).map((bucket) => ({
        label: bucket.label,
        title: t(bucket.capped ? 'analytics.familyBucketCapped' : 'analytics.familyBucket', { size: bucket.size }),
        value: bucket.value,
      })),
    [data, t],
  );
  const household = useMemo(() => householdShape(data?.familySizes), [data]);

  const monthly = useMemo(
    () =>
      (data?.monthly ?? []).map((entry) => {
        const { short, long } = monthLabels(entry.month, locale);
        // Collected first, so it sits on the reader's starting side.
        return { label: short, title: long, values: [entry.collected, entry.overdue] };
      }),
    [data, locale],
  );
  const moneyScale = useMemo(() => moneyAxis(Math.max(...monthly.flatMap((m) => m.values), 0)), [monthly]);
  const moneyUnit = t(`moneyUnit.${moneyScale.unit}`);

  const trendOf = useCallback(
    (key: 'collected' | 'overdue', goodWhenUp: boolean) => {
      const trend = monthlyTrend(data?.monthly, key, goodWhenUp, locale);
      return trend ? { pct: trend.pct, goodWhenUp, caption: t('trendCaption', { current: trend.current, previous: trend.previous }) } : null;
    },
    [data, locale, t],
  );
  const collectedTrend = useMemo(() => trendOf('collected', true), [trendOf]);
  const overdueTrend = useMemo(() => trendOf('overdue', false), [trendOf]);

  const typesQuery = useBuildingTypes(tenant, base, token, { includeInactive: true, errorMessage: tTypes('loadError') });
  /** Each type with its buildings, the list's order; buildings not typed yet last. */
  const buildingsByType = useMemo(() => {
    const counts = data?.census.buildingsByType ?? {};
    const rows = (typesQuery.data ?? [])
      .filter((type) => (counts[type.id] ?? 0) > 0)
      .map((type) => ({ key: type.id, label: buildingTypeName(type, locale), count: counts[type.id]! }));
    if ((counts.NONE ?? 0) > 0) rows.push({ key: 'NONE', label: tTypes('notTyped'), count: counts.NONE! });
    return rows;
  }, [data, typesQuery.data, locale, tTypes]);

  const collectionRate = data && data.billedTotal > 0 ? data.collectedTotal / data.billedTotal : 0;
  const collectionPercent = Math.round(collectionRate * 100);
  /** What share of everything billed has gone past its due date. */
  const overduePercent = data && data.billedTotal > 0 ? Math.round((data.overdueTotal / data.billedTotal) * 100) : 0;

  const trendSeries: SeriesKey[] = [
    { label: t('analytics.collected'), color: 'var(--viz-series-1)' },
    { label: t('analytics.overdue'), color: 'var(--viz-series-2)' },
  ];

  if (!token) return null;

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
          A background refresh holds the figures at reduced opacity instead of
          dropping back to skeletons — a dashboard that flashes empty reads as
          broken, and the layout jump loses the reader's place.
        */
        <div className={cn('space-y-10 transition-opacity', query.fetching && data && 'opacity-60')}>
          {/* ── The four figures ──────────────────────────────────────── */}
          <section aria-label={t('keyMetrics')} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label={t('kpiPopulation')}
              icon={Users}
              value={data ? count(data.populationTotal) : '—'}
              loading={loading}
              alert={
                data && data.householdsWithoutSize > 0
                  ? t('householdsWithoutSize', { count: data.householdsWithoutSize, shown: count(data.householdsWithoutSize) })
                  : null
              }
            >
              <dl className="space-y-2.5">
                <DetailRow label={t('kpiFamilies')} value={count(data?.citizenRecords)} />
                <DetailRow label={t('kpiAvgFamily')} value={household ? t('members', { value: household.average }) : '—'} />
                <DetailRow label={t('kpiCommonFamily')} value={household ? t('members', { value: household.mode }) : '—'} />
                <DetailRow label={t('kpiGrossRegistered')} value={count(data?.grossRegisteredTotal)} />
              </dl>
              {data && data.householdsWithoutSize > 0 ? (
                <p className="text-xs leading-relaxed text-muted-foreground">{t('householdsZeroNote')}</p>
              ) : null}
              <DetailLink href={`${base}/citizens`}>{t('citizensShortcut')}</DetailLink>
            </KpiCard>

            {feesShown ? (
              <>
                <KpiCard label={t('kpiFees')} icon={Receipt} value={data ? <Money amount={data.billedTotal} locale={locale} /> : '—'} loading={loading}>
                  <dl className="space-y-2.5">
                    <DetailRow label={t('kpiProperties')} value={count(data?.propertyTotal)} />
                    <DetailRow label={t('kpiUnits')} value={count(data?.unitTotal)} />
                    <DetailRow label={t('kpiUnpaid')} value={data ? formatLbp(data.outstandingTotal, locale) : '—'} />
                  </dl>
                  <DetailLink href={`${base}/fees`}>{t('feesShortcut')}</DetailLink>
                </KpiCard>

                <KpiCard
                  label={t('kpiOverdue')}
                  icon={Banknote}
                  tone="destructive"
                  value={data ? <Money amount={data.overdueTotal} locale={locale} /> : '—'}
                  loading={loading}
                  trend={overdueTrend}
                >
                  <dl className="space-y-2.5">
                    <DetailRow label={t('overdueInvoices')} value={count(data?.overdueCount)} />
                    <DetailRow label={t('overdueShare')} value={data ? `${overduePercent}%` : '—'} />
                    <DetailRow label={t('overdueOfBilled')} value={data ? formatLbp(data.billedTotal, locale) : '—'} />
                  </dl>
                  <DetailLink href={`${base}/fees`}>{t('feesShortcut')}</DetailLink>
                </KpiCard>

                <KpiCard
                  label={t('kpiCollected')}
                  icon={Wallet}
                  tone="success"
                  value={data ? <Money amount={data.collectedTotal} locale={locale} /> : '—'}
                  loading={loading}
                  trend={collectedTrend}
                  extra={
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-muted-foreground">{t('kpiCollectionRate')}</span>
                        {loading ? <Skeleton className="h-3 w-8" /> : <span className="font-semibold tabular-nums">{collectionPercent}%</span>}
                      </div>
                      <div
                        role="meter"
                        aria-valuenow={collectionPercent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={t('kpiCollectionRate')}
                        className="h-2 w-full overflow-hidden rounded-full"
                        style={{ background: 'var(--viz-step-1)' }}
                      >
                        <div
                          className="h-full rounded-full transition-[width] duration-500"
                          style={{ width: `${Math.max(collectionRate * 100, 0)}%`, background: 'var(--viz-step-4)' }}
                        />
                      </div>
                    </div>
                  }
                >
                  <dl className="space-y-2.5">
                    <DetailRow label={t('kpiUnpaid')} value={data ? formatLbp(data.outstandingTotal, locale) : '—'} />
                    <DetailRow label={t('kpiPendingReview')} value={count(data?.pendingReviewCount)} />
                  </dl>
                  <DetailLink href={`${base}/fees`}>{t('feesShortcut')}</DetailLink>
                </KpiCard>
              </>
            ) : null}
          </section>

          {/* ── Municipal units ───────────────────────────────────────── */}
          {buildingsShown ? (
            <FoldSection
              id="units"
              title={t('units.title')}
              icon={Building2}
              summary={
                loading
                  ? t('units.loading')
                  : t('units.summary', { buildings: count(data?.census.buildings), units: count(data?.census.unitsTotal) })
              }
              open={!foldedSections.has('units')}
              onToggle={() => toggleSection('units')}
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {UNIT_CARDS.map((card) => (
                  <UnitTile
                    key={card.key}
                    label={t(`units.cards.${card.key}`)}
                    value={data?.census.unitsByType?.[card.key] ?? 0}
                    icon={card.icon}
                    loading={loading}
                  />
                ))}
              </div>

              {/*
                Says what these figures are, because the obvious reading is wrong:
                they count *structures and units*, from the census — the same rows
                «سجل المباني» lists — not filings.
              */}
              <p className="text-xs leading-relaxed text-muted-foreground">{t('units.source')}</p>
              {/*
                Coverage, which is the question the filing counts actually answer:
                «how much of the town has registered». Named as filings — «بطاقة
                عقارية» — so it can never again be read as a count of buildings.
              */}
              {data ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('units.filings', {
                    filings: count(data.propertyTotal),
                    withFilings: count(data.census.buildingsWithFilings),
                    without: count(data.census.buildings - data.census.buildingsWithFilings),
                  })}
                </p>
              ) : null}
              {/* «أنواع المباني» (0106): every structure by its type, summing to the count above. */}
              {buildingsByType.length > 0 ? (
                <div className="space-y-1">
                  <p className="text-xs font-semibold">{tTypes('byType')}</p>
                  <SummaryList>
                    {buildingsByType.map((row) => (
                      <SummaryRow key={row.key} label={row.label}>
                        {count(row.count)}
                      </SummaryRow>
                    ))}
                  </SummaryList>
                </div>
              ) : null}
              {data && (data.duplicateFilingsExcluded.properties > 0 || data.duplicateFilingsExcluded.units > 0) ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t('units.duplicates', {
                    properties: count(data.duplicateFilingsExcluded.properties),
                    units: count(data.duplicateFilingsExcluded.units),
                  })}
                </p>
              ) : null}
            </FoldSection>
          ) : null}

          {/* ── Charts ────────────────────────────────────────────────── */}
          <FoldSection
            id="analytics"
            title={t('analytics.title')}
            icon={BarChart3}
            summary={t('analytics.summary')}
            open={!foldedSections.has('analytics')}
            onToggle={() => toggleSection('analytics')}
          >
            <div className="grid gap-4 lg:grid-cols-2">
              <ChartCard
                title={t('analytics.familyTitle')}
                description={t('analytics.familyDescription')}
                icon={UsersRound}
                table={{
                  columns: [t('analytics.familySize'), t('analytics.familyHouseholds')],
                  rows: buckets.map((bucket) => [bucket.title, count(bucket.value)]),
                }}
              >
                <ColumnChart
                  data={buckets}
                  color="var(--viz-series-1)"
                  yLabel={t('analytics.familyHouseholds')}
                  formatValue={(value) => count(value)}
                />
              </ChartCard>

              {feesShown ? (
                <ChartCard
                  title={t('analytics.monthlyTitle')}
                  description={t('analytics.monthlyDescription', { unit: moneyUnit })}
                  icon={TrendingUp}
                  series={trendSeries}
                  table={{
                    columns: [t('analytics.month'), t('analytics.collected'), t('analytics.overdue')],
                    rows: (data?.monthly ?? []).map((entry) => [
                      monthLabels(entry.month, locale).long,
                      formatLbp(entry.collected, locale),
                      formatLbp(entry.overdue, locale),
                    ]),
                  }}
                >
                  <GroupedColumnChart
                    data={monthly}
                    series={trendSeries}
                    yLabel={t('analytics.amountsIn', { unit: moneyUnit })}
                    formatValue={(value) => formatLbp(value, locale)}
                    formatTick={(value) => (value / moneyScale.divisor).toLocaleString('en-US', { maximumFractionDigits: 1 })}
                  />
                </ChartCard>
              ) : null}
            </div>
          </FoldSection>

          {/* ── Shortcuts ─────────────────────────────────────────────── */}
          <section aria-label={t('quickAccess')} className="space-y-3">
            <h2 className="text-sm font-semibold text-muted-foreground">{t('quickAccess')}</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Shortcut href={`${base}/citizens`} icon={Users} title={t('shortcuts.citizens')} description={t('shortcuts.citizensDescription')} />
              {feesShown ? <Shortcut href={`${base}/fees`} icon={Receipt} title={t('shortcuts.fees')} description={t('shortcuts.feesDescription')} /> : null}
              {cadastreShown ? <Shortcut href={`${base}/map`} icon={MapIcon} title={t('shortcuts.map')} description={t('shortcuts.mapDescription')} /> : null}
              {cadastreShown ? <Shortcut href={`${base}/zones`} icon={Layers} title={t('shortcuts.zones')} description={t('shortcuts.zonesDescription')} /> : null}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
