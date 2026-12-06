'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { CircleCheck, Loader2 } from 'lucide-react';
import type { PlatformTenantView } from '@mechanization/shared-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { getPlatformTenant, retryPlatformProvisioning } from '@/lib/platform-api';
import { consoleHref } from '@/lib/platform-paths';
import { CHANGED_SINCE_LOADED, PROVISIONING_POLL_MS, provisioningSettled } from '@/lib/platform-tenants';
import { usePlatformQuery } from '@/lib/use-platform-query';
import type { Locale } from '@/i18n/routing';

/**
 * Where a municipality is in being set up, read again every two seconds until it is READY or FAILED.
 *
 * Creating answers at once with a municipality that is only recorded (`PENDING`); the schema is built by the
 * provisioning job a moment later, so the operator watches it here instead of being told «done» too early.
 * READY says so and links to the municipality; FAILED says why (a code and a short message from the server,
 * never a database error) and offers «إعادة المحاولة», which the server answers 202 and the screen goes back
 * to waiting. A reader who closes the dialog loses nothing: the job runs on and the list shows the state.
 *
 * A retry carries `expectedUpdatedAt` of the copy on screen. If the municipality moved since (another
 * operator retried first), the server refuses with `PLATFORM_TENANT_CHANGED_SINCE_LOADED`: the screen reads
 * it again and says so, rather than retrying blind.
 */
export function ProvisioningProgress({
  tenant,
  locale,
  onDone,
}: {
  /** The municipality as creating it (or opening it) answered. */
  tenant: PlatformTenantView;
  locale: Locale;
  /** Closes what holds this view. Absent on the municipality's own page, which has nothing to close. */
  onDone?: () => void;
}) {
  const t = useTranslations('platform.tenants.progress');
  const language = useLocale();
  const queryClient = useQueryClient();
  const [retrying, setRetrying] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const inFlight = useRef(false);

  const read = usePlatformQuery({
    queryKey: ['tenants', 'detail', tenant.id],
    queryFn: (signal) => getPlatformTenant(tenant.id, signal),
    errorMessage: t('readFailed'),
    refreshMs: (data) => (data && provisioningSettled(data.provisioning.status) ? false : PROVISIONING_POLL_MS),
  });

  const current = read.data ?? tenant;
  const status = current.provisioning.status;
  const name = language === 'en' ? current.name : current.nameAr;

  async function retry() {
    if (inFlight.current) return;
    inFlight.current = true;
    setRetrying(true);
    setRefusal(null);
    try {
      await retryPlatformProvisioning(current.id, { expectedUpdatedAt: current.updatedAt });
    } catch (caught) {
      logApiError(caught);
      setRefusal(caught instanceof ApiRequestError ? caught.message : t('retryFailed'));
      if (caught instanceof ApiRequestError && caught.code === CHANGED_SINCE_LOADED) read.refetch();
    } finally {
      inFlight.current = false;
      setRetrying(false);
    }
    read.refetch();
    void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
  }

  if (status === 'READY') {
    return (
      <div className="space-y-4">
        <Alert variant="success" live="status" title={t('readyTitle', { name })}>
          {t('readyBody')}
        </Alert>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {onDone ? (
            <Button variant="outline" onClick={onDone} className="w-full sm:w-auto">
              {t('close')}
            </Button>
          ) : null}
          <Button asChild className="w-full sm:w-auto">
            <Link href={consoleHref(locale, `/tenants/${current.id}`)}>{t('open')}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (status === 'FAILED') {
    return (
      <div className="space-y-4">
        <Alert variant="destructive" live="alert" title={t('failedTitle', { name })}>
          <p>{t('failedBody')}</p>
          {current.provisioning.error ? (
            <p dir="ltr" className="mt-1 break-words font-mono text-xs">
              {current.provisioning.error}
            </p>
          ) : null}
        </Alert>
        {refusal ? (
          <Alert variant="warning" live="alert">
            {refusal}
          </Alert>
        ) : null}
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {onDone ? (
            <Button variant="outline" onClick={onDone} className="w-full sm:w-auto">
              {t('close')}
            </Button>
          ) : null}
          <Button onClick={() => void retry()} disabled={retrying} className="w-full sm:w-auto">
            {retrying ? t('retrying') : t('retry')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div role="status" className="flex items-start gap-3 rounded-lg border bg-muted/40 p-4">
        <Loader2 className="mt-0.5 size-5 shrink-0 text-primary motion-safe:animate-spin" aria-hidden />
        <div className="min-w-0 space-y-1">
          <p className="font-medium">{t('workingTitle', { name })}</p>
          <p className="text-sm text-muted-foreground">{status === 'PENDING' ? t('pending') : t('building')}</p>
        </div>
      </div>
      {read.error ? (
        <Alert variant="warning" live="status">
          {read.error}
        </Alert>
      ) : null}
      {onDone ? (
        <div className="flex justify-end">
          <Button variant="outline" onClick={onDone} className="w-full sm:w-auto">
            <CircleCheck className="size-4" aria-hidden />
            {t('closeAndWait')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
