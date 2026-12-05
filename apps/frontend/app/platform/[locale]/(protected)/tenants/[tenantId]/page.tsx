'use client';

import { use, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Ban, Building2, Pencil, RotateCcw } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { EditTenantDialog } from '@/components/platform/tenants/edit-tenant-dialog';
import { ProvisioningProgress } from '@/components/platform/tenants/provisioning-progress';
import { DeactivateTenantDialog, ReactivateTenantDialog } from '@/components/platform/tenants/tenant-state-dialogs';
import { TenantStatus } from '@/components/platform/tenants/tenant-status';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { PageHeader } from '@/components/ui/page-header';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formatDateTime } from '@/lib/dates';
import { getPlatformTenant } from '@/lib/platform-api';
import { consoleHref } from '@/lib/platform-paths';
import { tenantStatusOf } from '@/lib/platform-tenants';
import { readView } from '@/lib/read-view';
import { usePlatformQuery } from '@/lib/use-platform-query';
import { defaultLocale, isLocale } from '@/i18n/routing';

/**
 * One municipality: who it is, what state it is in and how it got there, and the writes an operator may
 * make on it (edit, deactivate, reactivate; a failed set-up is retried from its own card). The features
 * are listed read-only here; changing them is the Features tab's (docs/platform-admin-plan.md §9.5).
 *
 * Every write goes out with the `updatedAt` of the copy on this page. A stale refusal re-reads the
 * municipality (`onStale`), so the dialog that was refused is compared against what it is now. A failed
 * re-read keeps what was on screen and says so (`readView`, `RefreshFailedAlert`).
 */
export default function TenantPage({ params }: { params: Promise<{ locale: string; tenantId: string }> }) {
  const { locale: requested, tenantId } = use(params);
  const locale = isLocale(requested) ? requested : defaultLocale;
  const t = useTranslations('platform.tenants');
  const tDetail = useTranslations('platform.tenants.detail');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<'edit' | 'deactivate' | 'reactivate' | null>(null);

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

  const status = tenantStatusOf(tenant);
  const settled = tenant.provisioning.status === 'READY';
  const name = language === 'en' ? tenant.name : tenant.nameAr;
  const none = '—';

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

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{tDetail('identity')}</CardTitle>
          </CardHeader>
          <CardContent>
            <SummaryList>
              <SummaryRow label={t('create.nameAr')}>{tenant.nameAr}</SummaryRow>
              <SummaryRow label={t('create.name')}>{tenant.name}</SummaryRow>
              <SummaryRow label={t('create.slug')} className="font-mono">
                <span dir="ltr">{tenant.slug}</span>
              </SummaryRow>
              <SummaryRow label={t('create.prefix')} className="font-mono">
                <span dir="ltr">{tenant.referencePrefix}</span>
              </SummaryRow>
              <SummaryRow label={t('edit.supportPhone')}>{tenant.supportPhone ? <span dir="ltr">{tenant.supportPhone}</span> : none}</SummaryRow>
              <SummaryRow label={t('edit.primaryColor')}>{tenant.branding.primaryColor ? <span dir="ltr" className="font-mono">{tenant.branding.primaryColor}</span> : none}</SummaryRow>
              <SummaryRow label={t('edit.accentColor')}>{tenant.branding.accentColor ? <span dir="ltr" className="font-mono">{tenant.branding.accentColor}</span> : none}</SummaryRow>
              <SummaryRow label={t('edit.logoUrl')}>{tenant.branding.logoUrl ? <span dir="ltr" className="break-all font-mono text-xs">{tenant.branding.logoUrl}</span> : none}</SummaryRow>
            </SummaryList>
            {tenant.referencePrefixFrozen ? <p className="mt-3 text-xs text-muted-foreground">{t('edit.prefixFrozen')}</p> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{tDetail('state')}</CardTitle>
          </CardHeader>
          <CardContent>
            <SummaryList>
              <SummaryRow label={t('columns.status')}>
                <TenantStatus status={status} />
              </SummaryRow>
              <SummaryRow label={t('columns.tier')}>{tenant.tier ? labels.tierKey[tenant.tier] : t('tierCustom')}</SummaryRow>
              <SummaryRow label={t('columns.updated')}>
                <span dir="ltr">{formatDateTime(tenant.updatedAt)}</span>
              </SummaryRow>
              <SummaryRow label={tDetail('provisionedAt')}>
                {tenant.provisioning.provisionedAt ? <span dir="ltr">{formatDateTime(tenant.provisioning.provisionedAt)}</span> : none}
              </SummaryRow>
              {tenant.deactivation ? (
                <>
                  <SummaryRow label={tDetail('deactivatedAt')}>
                    <span dir="ltr">{formatDateTime(tenant.deactivation.at)}</span>
                  </SummaryRow>
                  <SummaryRow label={tDetail('deactivatedBy')}>{tenant.deactivation.by?.displayName ?? none}</SummaryRow>
                  <SummaryRow label={tDetail('deactivationReason')}>{tenant.deactivation.reason}</SummaryRow>
                </>
              ) : null}
            </SummaryList>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">{tDetail('features')}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-wrap gap-2">
              {tenant.features.map((feature) => (
                <li key={feature.key}>
                  <Badge variant={feature.enabled ? 'soft-success' : 'soft-muted'}>
                    {labels.featureKey[feature.key]}
                    <span className="sr-only">{feature.enabled ? tDetail('featureOn') : tDetail('featureOff')}</span>
                  </Badge>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <EditTenantDialog tenant={tenant} open={dialog === 'edit'} onOpenChange={(open) => setDialog(open ? 'edit' : null)} onSaved={changed} onStale={query.refetch} />
      <DeactivateTenantDialog tenant={tenant} open={dialog === 'deactivate'} onOpenChange={(open) => setDialog(open ? 'deactivate' : null)} onDone={changed} onStale={query.refetch} />
      <ReactivateTenantDialog tenant={tenant} open={dialog === 'reactivate'} onOpenChange={(open) => setDialog(open ? 'reactivate' : null)} onDone={changed} onStale={query.refetch} />
    </div>
  );
}
