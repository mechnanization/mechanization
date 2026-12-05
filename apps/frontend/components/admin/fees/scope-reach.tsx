'use client';

import { useEffect, useState } from 'react';
import { Loader2, Users } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { feeNoticePreviewSchema, type FeeNoticePreviewInput } from '@mechanization/shared-schemas';
import { previewFeeNotice } from '@/lib/api-client';
import { chargedUnitsOf } from '@/lib/fee-review';
import { noticePayload, type NoticeDraft } from '@/lib/fee-notice-draft';
import { useStaffQuery } from '@/lib/use-staff-query';

const n = (value: number) => value.toLocaleString('en-US');

/** How long the scope sits still before the count is asked for: a tick is not a question. */
const REACH_DEBOUNCE_MS = 800;

/** A value as it was `ms` ago, so a read waits for the clerk to stop ticking. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/**
 * The live line of the step «على من» (BF-32): «يطال حتى الآن N شخصاً و M وحدة», read from the preview, the same path the
 * issue takes, so it is the figure the review will show.
 *
 * It never blocks: the clerk goes on while it is read, it keeps the last figure and says so while it is stale (a filter was
 * ticked a moment ago), says so when it cannot be counted, and asks nothing while the notice is not yet one the server
 * would take (the fee's own step is still unfilled). A preview of a whole town is a second or two; the debounce keeps one
 * tick from being a request.
 */
export function ScopeReach({
  values,
  tenant,
  base,
  token,
}: {
  values: NoticeDraft;
  tenant: string;
  base: string;
  token: string | null;
}) {
  const t = useTranslations('fees.scope.reach');
  const payload = noticePayload(values);
  const key = JSON.stringify(payload);
  const settledKey = useSettled(key, REACH_DEBOUNCE_MS);
  const askable = feeNoticePreviewSchema.safeParse(JSON.parse(settledKey)).success;
  const query = useStaffQuery({
    queryKey: ['fee-reach', tenant, settledKey],
    queryFn: (accessToken, signal) => previewFeeNotice(tenant, accessToken, JSON.parse(settledKey) as FeeNoticePreviewInput, signal),
    tenant,
    base,
    token: askable ? token : null,
    errorMessage: t('failed'),
    keepPrevious: true,
  });
  const result = query.data;
  const stale = key !== settledKey || query.fetching;
  const units = result ? chargedUnitsOf(result) : null;

  return (
    <div
      className="flex min-h-10 items-center gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm"
      role="status"
      aria-live="polite"
      data-reach={stale ? 'stale' : result ? 'ready' : 'idle'}
    >
      {stale ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden /> : <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
      {!askable ? (
        <span className="text-muted-foreground">{t('waiting')}</span>
      ) : query.error && !result ? (
        <span className="text-muted-foreground">{t('failed')}</span>
      ) : !result ? (
        <span className="text-muted-foreground">{t('reading')}</span>
      ) : (
        <>
          <span>
            {units === null
              ? t('people', { people: n(result.people.reached) })
              : t('line', { people: n(result.people.reached), units: n(units) })}
          </span>
          {stale ? <span className="text-xs text-muted-foreground">{t('stale')}</span> : null}
        </>
      )}
    </div>
  );
}
