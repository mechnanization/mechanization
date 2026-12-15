'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { Flame } from 'lucide-react';
import { DASHBOARD_STATS_ROLES } from '@mechanization/shared-schemas';
import { AdminNotFoundView } from '@/components/admin/admin-not-found';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { HeatmapView } from '@/components/admin/heatmap/heatmap-view';
import { navLabel } from '@/components/admin/nav';
import { useRoleGate } from '@/components/admin/use-role-gate';
import { PageHeader } from '@/components/ui/page-header';
import { featureShown, useTenantFeatures } from '@/lib/tenant-features';

/** «الخريطة الحرارية»: the dashboard card's full view (DR-19), for the roles that see the card. */
export default function HeatmapPage({ params }: { params: Promise<{ tenant: string; locale: string; adminPath: string }> }) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('dashboard.heatmap');
  const gate = useRoleGate(tenant, base, DASHBOARD_STATS_ROLES, { to: `${base}/dashboard`, reason: 'heatmap' });
  const features = useTenantFeatures();

  // The route needs all three; `dashboard` itself needs only the first.
  if (features.state === 'loading') return null;
  if (!(['reporting', 'buildings', 'cadastre'] as const).every((feature) => featureShown(features, feature))) {
    return <AdminNotFoundView base={base} locale={locale} />;
  }
  if (!gate.token) return null;

  return (
    <div className="w-full space-y-4 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/dashboard`} label={t('back')} />
      <PageHeader icon={Flame} title={navLabel('heatmap', locale)} />
      <HeatmapView
        tenant={tenant}
        base={base}
        token={gate.token}
        locale={locale}
        feesShown={featureShown(features, 'fees')}
      />
    </div>
  );
}
