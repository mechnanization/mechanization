'use client';

import { use, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Ban, Building2, Pencil, RotateCcw } from 'lucide-react';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { PageTabs } from '@/components/admin/page-tabs';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { EditTenantDialog } from '@/components/platform/tenants/edit-tenant-dialog';
import { FeaturesTab } from '@/components/platform/tenants/features-tab';
import { OverviewTab } from '@/components/platform/tenants/overview-tab';
import { ProvisioningProgress } from '@/components/platform/tenants/provisioning-progress';
import { SubscriptionTab } from '@/components/platform/tenants/subscription-tab';
import { DeactivateTenantDialog, ReactivateTenantDialog } from '@/components/platform/tenants/tenant-state-dialogs';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { PageHeader } from '@/components/ui/page-header';
import { getPlatformTenant } from '@/lib/platform-api';
import { consoleHref } from '@/lib/platform-paths';
import { readView } from '@/lib/read-view';
import { usePlatformQuery } from '@/lib/use-platform-query';
import { param, useUrlState } from '@/lib/use-url-state';
import { defaultLocale, isLocale } from '@/i18n/routing';

/** The sections of a municipality's page; the open one is `?tab=`, so a link, a reload and the back button keep it. */
const TABS = ['overview', 'features', 'subscription'] as const;
const PAGE_URL = { tab: param.oneOf(TABS, 'overview') };

/**
 * One municipality: a header with the writes an operator may make on it (edit, deactivate, reactivate; a failed
 * set-up is retried from its own card), and tabs under it — the overview (who it is, its state, how it got there,
 * its latest changes), the features and the subscription (D3-200). Every write goes out with the `updatedAt` of the copy on this
 * page. A stale refusal re-reads the municipality (`onStale`), so the dialog that was refused is compared against
 * what it is now. A failed re-read keeps what was on screen and says so (`readView`, `RefreshFailedAlert`).
 */
export default function TenantPage({ params }: { params: Promise<{ locale: string; tenantId: string }> }) {
  const { locale: requested, tenantId } = use(params);
  const locale = isLocale(requested) ? requested : defaultLocale;
  const tDetail = useTranslations('platform.tenants.detail');
  const language = useLocale();
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<'edit' | 'deactivate' | 'reactivate' | null>(null);
  const [url, setUrl] = useUrlState(PAGE_URL);

  const query = usePlatformQuery({
    queryKey: ['tenants', 'detail', tenantId],
    queryFn: (signal) => getPlatformTenant(tenantId, signal),
    errorMessage: tDetail('loadError'),
  });
  const view = readView(query.data, query.error);
  const tenant = query.data;
  const backHref = consoleHref(locale, '/tenants');

  const changed = () => void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });

  if (!tenant) {
    return (
      <div className="space-y-6">
        <HeaderBackLink fallbackHref={backHref} label={tDetail('back')} />
        {query.loading ? (
          <LoadingState label={tDetail('loading')} />
        ) : (
          <ErrorState offline={query.offline} title={query.refusal ?? query.error ?? tDetail('loadError')} onRetry={query.refetch} />
        )}
      </div>
    );
  }

  const settled = tenant.provisioning.status === 'READY';
  const name = language === 'en' ? tenant.name : tenant.nameAr;

  return (
    <div className="space-y-6">
      <HeaderBackLink fallbackHref={backHref} label={tDetail('back')} />
      <PageHeader
        icon={Building2}
        title={<bdi>{name}</bdi>}
        actions={
          <>
            <Button variant="outline" onClick={() => setDialog('edit')}>
              <Pencil className="size-4" aria-hidden />
              {tDetail('edit')}
            </Button>
            {settled && tenant.isActive ? (
              <Button variant="outline" onClick={() => setDialog('deactivate')} className="text-destructive hover:text-destructive">
                <Ban className="size-4" aria-hidden />
                {tDetail('deactivate')}
              </Button>
            ) : null}
            {settled && !tenant.isActive ? (
              <Button variant="outline" onClick={() => setDialog('reactivate')}>
                <RotateCcw className="size-4 rtl:-scale-x-100" aria-hidden />
                {tDetail('reactivate')}
              </Button>
            ) : null}
          </>
        }
      />

      {view.state === 'ready' && view.refreshFailed ? <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} /> : null}

      {!settled ? (
        <Card>
          <CardContent className="p-4 sm:p-6">
            <ProvisioningProgress tenant={tenant} locale={locale} />
          </CardContent>
        </Card>
      ) : null}

      <PageTabs
        tab={url.tab}
        onSelect={(next) => setUrl({ tab: next as (typeof TABS)[number] })}
        locale={locale}
        label={tDetail('tabs.label')}
        tabs={[
          { id: 'overview', label: tDetail('tabs.overview'), panel: <OverviewTab tenant={tenant} locale={locale} /> },
          { id: 'features', label: tDetail('tabs.features'), panel: <FeaturesTab tenantId={tenant.id} /> },
          { id: 'subscription', label: tDetail('tabs.subscription'), panel: <SubscriptionTab tenantId={tenant.id} /> },
        ]}
      />

      <EditTenantDialog tenant={tenant} open={dialog === 'edit'} onOpenChange={(open) => setDialog(open ? 'edit' : null)} onSaved={changed} onStale={query.refetch} />
      <DeactivateTenantDialog tenant={tenant} open={dialog === 'deactivate'} onOpenChange={(open) => setDialog(open ? 'deactivate' : null)} onDone={changed} onStale={query.refetch} />
      <ReactivateTenantDialog tenant={tenant} open={dialog === 'reactivate'} onOpenChange={(open) => setDialog(open ? 'reactivate' : null)} onDone={changed} onStale={query.refetch} />
    </div>
  );
}
