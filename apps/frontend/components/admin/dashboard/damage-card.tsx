'use client';

import { useTranslations } from 'next-intl';
import { getLabels, IMPAIRED_DAMAGE_LEVELS, type DashboardDamageStats } from '@mechanization/shared-schemas';
import { count } from '@/lib/dashboard-figures';
import { BarList } from '@/components/admin/dashboard/bar-list';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Skeleton } from '@/components/ui/skeleton';

/** The levels that are damage, least severe first. The others are said in words under the bars. */
const DAMAGED = ['SAFE_MINOR_DAMAGE', 'RESTRICTED_USE', 'UNSAFE_EVACUATE', 'TOTAL_COLLAPSE'] as const;

/**
 * «الأضرار حسب المستوى»: buildings by the level each is at now. The heading counts what «مبانٍ متضررة» on the buildings
 * page counts (restricted use and worse), so the two screens agree.
 */
export function DamageCard({ damage, locale }: { damage: DashboardDamageStats | undefined; locale: string }) {
  const t = useTranslations('dashboard.damage');
  const labels = getLabels(locale).damageLevel;
  const level = (key: keyof typeof labels) => damage?.byLevel[key] ?? 0;
  const impaired = IMPAIRED_DAMAGE_LEVELS.reduce((sum, key) => sum + level(key), 0);
  const buildings = damage ? Object.values(damage.byLevel).reduce((sum, value) => sum + value, damage.neverAssessed) : 0;

  return (
    <DashboardCard title={t('title')} description={damage ? t('damaged', { count: impaired, shown: count(impaired) }) : t('description')}>
      {!damage ? (
        <Skeleton className="h-32 w-full" />
      ) : buildings === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <BarList rows={DAMAGED.map((key) => ({ key, label: labels[key], value: level(key) }))} />
          <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
            <p>{t('uninhabitable', { count: count(damage.uninhabitableUnits) })}</p>
            <p className="flex flex-wrap gap-x-3 gap-y-1">
              <span>
                {labels.NOT_AFFECTED}: {count(level('NOT_AFFECTED'))}
              </span>
              <span>
                {labels.UNCLASSIFIED}: {count(level('UNCLASSIFIED'))}
              </span>
              <span>{t('neverAssessed', { count: count(damage.neverAssessed) })}</span>
            </p>
          </div>
        </>
      )}
    </DashboardCard>
  );
}
