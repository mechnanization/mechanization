'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { SlidersHorizontal } from 'lucide-react';
import { navLabel } from '@/components/admin/nav';
import { CategoriesPanel } from '@/components/admin/complaints/categories-panel';
import { ComplaintsGate } from '@/components/admin/complaints/complaints-gate';
import { ReportingPanel } from '@/components/admin/complaints/reporting-panel';
import { StatusesPanel } from '@/components/admin/complaints/statuses-panel';
import { TeamsPanel } from '@/components/admin/complaints/teams-panel';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { PageTabs } from '@/components/admin/page-tabs';
import { PageHeader } from '@/components/ui/page-header';
import { param } from '@/lib/url-state';
import { useUrlState } from '@/lib/use-url-state';

const TABS = ['categories', 'statuses', 'teams', 'reporting'] as const;
const FILTERS = { tab: param.oneOf(TABS, 'categories') };

/**
 * «إعدادات الشكاوى» on Day3ati: the problem types, statuses, teams and reporting
 * settings (D3-401 to D3-403, D3-408). Opened from the queue's header; reached
 * as the queue is.
 */
export default function ComplaintSettingsPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('complaints');
  const [filters, setFilters] = useUrlState(FILTERS);

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/complaints`} label={t('back')} />
      <PageHeader icon={SlidersHorizontal} title={navLabel('complaintSettings', locale)} />
      <ComplaintsGate tenant={tenant} base={base}>
        {({ token }) => {
          const panel = { tenant, base, token, locale };
          return (
            <PageTabs
              tab={filters.tab}
              onSelect={(tab) => setFilters({ tab: tab as (typeof TABS)[number] })}
              locale={locale}
              label={t('settings.tabsLabel')}
              tabs={[
                { id: 'categories', label: t('settings.tabs.categories'), panel: <CategoriesPanel {...panel} /> },
                { id: 'statuses', label: t('settings.tabs.statuses'), panel: <StatusesPanel {...panel} /> },
                { id: 'teams', label: t('settings.tabs.teams'), panel: <TeamsPanel {...panel} /> },
                { id: 'reporting', label: t('settings.tabs.reporting'), panel: <ReportingPanel {...panel} /> },
              ]}
            />
          );
        }}
      </ComplaintsGate>
    </div>
  );
}
