'use client';

import { useTranslations } from 'next-intl';
import { buildingTypeName, type BuildingTypeView } from '@mechanization/shared-schemas';
import type { DashboardAnalytics } from '@/lib/api-client';
import { count } from '@/lib/dashboard-figures';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';

/**
 * The building stock, from the census: the same rows «سجل المباني» lists, not filings. The filings are named as such
 * («بطاقة عقارية»), so they are never read as a count of buildings.
 */
export function BuildingsCard({
  data,
  types,
  locale,
}: {
  data: DashboardAnalytics | undefined;
  types: readonly BuildingTypeView[] | undefined;
  locale: string;
}) {
  const t = useTranslations('dashboard.units');
  const tTypes = useTranslations('buildingTypes');
  const census = data?.census;

  /** Each type with its buildings, the list's order; buildings not typed yet last. */
  const counts = census?.buildingsByType ?? {};
  const byType = (types ?? [])
    .filter((type) => (counts[type.id] ?? 0) > 0)
    .map((type) => ({ key: type.id, label: buildingTypeName(type, locale), value: counts[type.id]! }));
  if ((counts.NONE ?? 0) > 0) byType.push({ key: 'NONE', label: tTypes('notTyped'), value: counts.NONE! });

  const duplicates = data?.duplicateFilingsExcluded;

  return (
    <DashboardCard title={t('title')} description={census ? t('summary', { buildings: count(census.buildings), units: count(census.unitsTotal) }) : t('source')}>
      {!data || !census ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-muted-foreground">{t('source')}</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t('filings', {
              filings: count(data.propertyTotal),
              withFilings: count(census.buildingsWithFilings),
              without: count(census.buildings - census.buildingsWithFilings),
            })}
          </p>
          {byType.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold">{tTypes('byType')}</p>
              <SummaryList>
                {byType.map((row) => (
                  <SummaryRow key={row.key} label={row.label}>
                    {count(row.value)}
                  </SummaryRow>
                ))}
              </SummaryList>
            </div>
          ) : null}
          {duplicates && (duplicates.properties > 0 || duplicates.units > 0) ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t('duplicates', { properties: count(duplicates.properties), units: count(duplicates.units) })}
            </p>
          ) : null}
        </div>
      )}
    </DashboardCard>
  );
}
