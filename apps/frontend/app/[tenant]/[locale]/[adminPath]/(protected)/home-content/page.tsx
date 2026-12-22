'use client';

import { use } from 'react';
import { useTranslations } from 'next-intl';
import { RefreshCw, Smartphone } from 'lucide-react';
import { NoticesPanel } from '@/components/admin/home-content/notices-panel';
import { NumbersPanel } from '@/components/admin/home-content/numbers-panel';
import { PollsPanel } from '@/components/admin/home-content/polls-panel';
import { navLabel } from '@/components/admin/nav';
import { PageTabs } from '@/components/admin/page-tabs';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useHomeContentAvailability, type HomeContentSession } from '@/lib/home-content';
import { param } from '@/lib/url-state';
import { useStaffSession } from '@/lib/use-staff-session';
import { useUrlState } from '@/lib/use-url-state';

const TABS = ['notices', 'useful-numbers', 'polls'] as const;
const FILTERS = { tab: param.oneOf(TABS, 'notices') };

/**
 * «واجهة التطبيق»: what residents see on the Home screen of Day3ati's app — urgent
 * notices, useful numbers and polls (MECH Sprint 6). For an account whose Day3ati
 * role manages it; anyone else is told why not (D3-502). The server holds the same
 * rule on every call.
 */
export default function HomeContentPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('homeContent');
  const { token, user } = useStaffSession(tenant, base);
  const availability = useHomeContentAvailability(tenant, base, token, user?.role, t('gate.loadError'));
  const [filters, setFilters] = useUrlState(FILTERS);

  const body = (): React.JSX.Element => {
    if (availability.error && !availability.data) {
      return (
        <ErrorState
          title={t('gate.loadError')}
          description={availability.refusal ?? undefined}
          offline={availability.offline}
          onRetry={availability.refetch}
        />
      );
    }
    if (!token || !availability.data) return <LoadingState />;
    if (!availability.data.enabled) {
      return (
        <EmptyState
          icon={Smartphone}
          title={t('gate.title')}
          description={t(`gate.reason.${availability.data.reason ?? 'NOT_AN_EDITOR'}`)}
          action={
            <Button variant="outline" size="sm" onClick={availability.refetch} disabled={availability.fetching}>
              <RefreshCw className="size-4" aria-hidden />
              {t('gate.checkAgain')}
            </Button>
          }
        />
      );
    }
    const session: HomeContentSession = { tenant, base, token, locale: locale === 'en' ? 'en' : 'ar' };
    return (
      <PageTabs
        tab={filters.tab}
        onSelect={(tab) => setFilters({ tab: tab as (typeof TABS)[number] })}
        locale={locale}
        label={t('tabsLabel')}
        tabs={[
          { id: 'notices', label: t('tabs.notices'), panel: <NoticesPanel session={session} /> },
          { id: 'useful-numbers', label: t('tabs.useful-numbers'), panel: <NumbersPanel session={session} /> },
          { id: 'polls', label: t('tabs.polls'), panel: <PollsPanel session={session} /> },
        ]}
      />
    );
  };

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader icon={Smartphone} title={navLabel('homeContent', locale)} />
      {body()}
    </div>
  );
}
