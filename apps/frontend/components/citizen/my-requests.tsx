'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FileCheck, Plus } from 'lucide-react';
import { logApiError } from '@/lib/api-client';
import { getMyRequests, type MyCitizenRequestView } from '@/lib/requests-api';
import { MyRequestRow } from '@/components/citizen/my-request-row';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * «طلباتي» on the citizen's file: the requests they filed, online or at the
 * counter, newest first, each a link to its own page — and «طلب جديد», which
 * opens the wizard (docs/municipal-requests-plan.md).
 *
 * Each row shows the status and any next step, a short rejection reason, or
 * the option to cancel while the request is eligible.
 */
export function MyRequests({
  tenant,
  locale,
  token,
  base,
  onSignedOut,
}: {
  tenant: string;
  locale: string;
  token: string;
  /** `/{tenant}/{locale}` — the portal's root. */
  base: string;
  /** A 401: the page's own handling of an ended session. True when it took over. */
  onSignedOut: (caught: unknown) => boolean;
}): React.JSX.Element {
  const t = useTranslations('citizenRequests.list');
  const [requests, setRequests] = useState<MyCitizenRequestView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const mine = await getMyRequests(tenant, token, signal);
        setRequests(mine);
        setError(null);
      } catch (caught) {
        if (signal?.aborted) return;
        logApiError(caught);
        if (onSignedOut(caught)) return;
        setError(t('loadError'));
      }
    },
    [tenant, token, onSignedOut, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const replaceRequest = (updated: MyCitizenRequestView) => {
    setRequests((current) => current?.map((request) => (request.id === updated.id ? updated : request)) ?? null);
  };

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 border-b">
        <CardTitle className="flex items-center gap-2 text-lg">
          <FileCheck className="size-5" aria-hidden />
          <h2>{t('title')}</h2>
        </CardTitle>
        <Button asChild size="sm">
          <Link href={`${base}/my-file/requests/new`}>
            <Plus className="size-4" aria-hidden />
            {t('new')}
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
              {t('retry')}
            </Button>
          </div>
        ) : requests === null ? (
          <div className="space-y-2 p-4" aria-busy="true">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : requests.length === 0 ? (
          <div className="space-y-1 p-4">
            <p className="text-sm font-medium">{t('empty')}</p>
            <p className="text-sm text-muted-foreground">{t('emptyHint')}</p>
          </div>
        ) : (
          <ul className="divide-y">
            {requests.map((request) => (
              <MyRequestRow
                key={request.id}
                request={request}
                tenant={tenant}
                locale={locale}
                token={token}
                base={base}
                onCancelled={replaceRequest}
                onSignedOut={onSignedOut}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
