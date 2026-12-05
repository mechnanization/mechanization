'use client';

import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { getLabels, type PlatformTenantView } from '@mechanization/shared-schemas';
import { TenantAuditList } from '@/components/platform/tenants/tenant-audit-list';
import { TenantStatus } from '@/components/platform/tenants/tenant-status';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formatDateTime } from '@/lib/dates';
import { consoleHref } from '@/lib/platform-paths';
import { tenantStatusOf } from '@/lib/platform-tenants';
import type { Locale } from '@/i18n/routing';

/**
 * The «نظرة عامة» tab: who the municipality is, the state it is in and how it got there, the features it has
 * (read-only: the Features tab changes them) and its latest changes. Read from the municipality the page
 * already holds, so opening the tab asks the server only for the log.
 */
export function OverviewTab({ tenant, locale }: { tenant: PlatformTenantView; locale: Locale }) {
  const t = useTranslations('platform.tenants');
  const tDetail = useTranslations('platform.tenants.detail');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const none = '—';

  return (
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
              <TenantStatus status={tenantStatusOf(tenant)} />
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

      <Card>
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

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{tDetail('latest.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <TenantAuditList tenantId={tenant.id} />
          <Link
            href={consoleHref(locale, `/audit?tenantId=${tenant.id}`)}
            className="mt-3 inline-block rounded-sm text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tDetail('latest.viewAll')}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
