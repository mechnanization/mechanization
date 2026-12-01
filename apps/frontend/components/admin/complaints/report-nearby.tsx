'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { GitMerge } from 'lucide-react';
import type { ComplaintNearbyReport, ComplaintReportDetail } from '@mechanization/shared-schemas';
import { logApiError, mergeComplaint } from '@/lib/api-client';
import { useApplyReport, useNearbyComplaints } from '@/lib/complaints';
import { formatRelative } from '@/lib/dates';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ComplaintStatusBadge } from './report-badges';

/**
 * Open reports within about 100 m, likely the same problem (D3-428). Merging
 * closes this report into the other one, which carries on; it is confirmed first,
 * because it cannot be undone.
 */
export function NearbyReports({
  tenant,
  base,
  token,
  locale,
  report,
}: {
  tenant: string;
  base: string;
  token: string;
  locale: string;
  report: ComplaintReportDetail;
}) {
  const t = useTranslations('complaints.report.nearby');
  const toast = useToast();
  const apply = useApplyReport(tenant);
  const nearby = useNearbyComplaints(tenant, base, token, report.id, {
    locale,
    errorMessage: t('loadError'),
    enabled: true,
  });
  const [merging, setMerging] = useState<ComplaintNearbyReport | null>(null);

  const merge = async (): Promise<void> => {
    if (!merging) return;
    try {
      await apply(await mergeComplaint(tenant, token, locale, report.id, { intoId: merging.id }));
    } catch (caught) {
      logApiError(caught);
      // Shown in the dialog, which stays open: the refusal names what to do (TXT-6).
      throw new Error(caught instanceof Error ? caught.message : t('mergeFailed'));
    }
    toast.success(t('merged', { reference: merging.reference }));
  };

  if (nearby.loading) return <Skeleton className="h-16 w-full" />;
  if (!nearby.data) {
    return (
      <Alert variant="warning" live="status">
        {nearby.refusal ?? nearby.error}{' '}
        <Button variant="link" size="sm" className="!h-auto p-0" onClick={nearby.refetch}>
          {t('retry')}
        </Button>
      </Alert>
    );
  }
  if (nearby.data.length === 0) return <p className="text-sm text-muted-foreground">{t('none')}</p>;

  return (
    <>
      <ul className="divide-y">
        {nearby.data.map((other) => (
          <li key={other.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0 space-y-1">
              <Link
                href={`${base}/complaints/${other.id}`}
                className="break-words text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                <bdi dir="ltr" className="font-mono">
                  {other.reference}
                </bdi>{' '}
                {other.title}
              </Link>
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <ComplaintStatusBadge status={other.status} locale={locale} />
                <span>{t('distance', { meters: Math.round(other.distanceMeters) })}</span>
                <span>{formatRelative(other.submittedAt, locale)}</span>
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setMerging(other)}>
              <GitMerge className="size-4" aria-hidden />
              {t('merge', { reference: other.reference })}
            </Button>
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={merging !== null}
        onOpenChange={(open) => (open ? undefined : setMerging(null))}
        title={t('confirmTitle', { from: report.reference, into: merging?.reference ?? '' })}
        description={t('confirmDescription', { from: report.reference, into: merging?.reference ?? '' })}
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        busyLabel={t('merging')}
        onConfirm={merge}
      />
    </>
  );
}
