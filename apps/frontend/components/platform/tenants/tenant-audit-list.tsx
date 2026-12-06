'use client';

import { useTranslations } from 'next-intl';
import { AuditAction } from '@/components/platform/audit-action';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { formatDateTime } from '@/lib/dates';
import { listPlatformAudit } from '@/lib/platform-api';
import { usePlatformQuery } from '@/lib/use-platform-query';

/** How many of a municipality's latest changes its overview shows. */
const LATEST = 5;

/**
 * A municipality's latest changes, newest first, from the console's log (`GET platform/audit?tenantId=`): what
 * was done, by whom and when. Its key sits under `['platform', 'tenants']`, so every write on the municipality
 * re-reads it. The full log, with its filters and before-and-after, is the audit page's.
 */
export function TenantAuditList({ tenantId }: { tenantId: string }) {
  const t = useTranslations('platform.tenants.detail.latest');
  const tAudit = useTranslations('platform.audit');
  const query = usePlatformQuery({
    queryKey: ['tenants', 'audit', tenantId, LATEST],
    queryFn: (signal) => listPlatformAudit({ tenantId, limit: LATEST, offset: 0 }, signal),
    errorMessage: t('loadError'),
  });

  if (query.loading) return <LoadingState compact label={t('title')} />;
  if (!query.data) return <ErrorState compact offline={query.offline} title={query.refusal ?? query.error ?? t('loadError')} onRetry={query.refetch} />;
  if (query.data.items.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;

  return (
    <ul className="divide-y divide-border/60">
      {query.data.items.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5">
          <span className="min-w-0 text-sm font-medium">
            <AuditAction action={entry.action} />
          </span>
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-3 text-xs text-muted-foreground">
            <span>{tAudit('by', { who: entry.operator?.displayName ?? tAudit('system') })}</span>
            <time dateTime={entry.createdAt} dir="ltr">
              {formatDateTime(entry.createdAt)}
            </time>
          </span>
        </li>
      ))}
    </ul>
  );
}
