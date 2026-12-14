'use client';

import { useTranslations } from 'next-intl';
import { unitTypeName, type UnitTypeView } from '@mechanization/shared-schemas';
import { BarList } from '@/components/admin/dashboard/bar-list';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';

/**
 * «أنواع الوحدات»: the census units by the municipality's own types (0109), largest first. A type with no unit is left
 * out. The counts are keyed by the type's id, so the names come from the list, switched-off types included.
 */
export function UnitTypesCard({
  counts,
  types,
  error,
  onRetry,
  locale,
}: {
  /** Undefined while the figures load. */
  counts: Record<string, number> | undefined;
  /** Undefined while the list loads, or when it failed and nothing is held. */
  types: readonly UnitTypeView[] | undefined;
  error: string | null;
  onRetry: () => void;
  locale: string;
}) {
  const t = useTranslations('dashboard.unitTypes');
  const tUnitTypes = useTranslations('unitTypes');
  const tTypes = useTranslations('buildingTypes');
  const tCommon = useTranslations('common');

  const names = new Map((types ?? []).map((type) => [type.id, unitTypeName(type, locale)]));
  const rows = Object.entries(counts ?? {})
    .filter(([, value]) => value > 0)
    .sort(([, a], [, b]) => b - a)
    // `NONE` only if a base had no system type (dashboard-statistics.md).
    .map(([id, value]) => ({ key: id, label: id === 'NONE' ? tTypes('notTyped') : (names.get(id) ?? '—'), value }));

  return (
    <DashboardCard title={tUnitTypes('title')} description={t('description')}>
      {!types && error ? (
        <ErrorState compact description={error} onRetry={onRetry} retryLabel={tCommon('retry')} />
      ) : !counts || !types ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <BarList rows={rows} />
      )}
    </DashboardCard>
  );
}
