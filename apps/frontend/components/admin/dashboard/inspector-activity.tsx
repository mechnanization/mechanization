'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { BadgeDollarSign } from 'lucide-react';
import type { InspectorProfileResponse } from '@mechanization/shared-schemas';
import { getMyInspectorProfile } from '@/lib/api-client';
import { count } from '@/lib/dashboard-figures';
import { readView } from '@/lib/read-view';
import { useStaffQuery } from '@/lib/use-staff-query';
import { cn } from '@/lib/utils';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { buttonVariants } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';

/** Commission figures are dollars with two decimals, as on the inspector's own profile. */
function dollars(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * A field inspector's own figures at the top of «لوحة التحكم»: what they registered and what it earned them.
 *
 * Read under the key the inspector's profile reads their own figures with (`['staff', tenant, 'inspector-profile',
 * <their id>]`), so the two screens share one answer and a payout's invalidation of `['staff', tenant]` reaches both.
 * It used to be an effect that logged a failure and showed zeros, which read as «you have earned nothing».
 */
export function InspectorActivity({
  tenant,
  base,
  token,
  inspectorId,
}: {
  tenant: string;
  /** `/{tenant}/{locale}/{adminPath}` — what the profile link hangs off. */
  base: string;
  token: string | null;
  inspectorId: string;
}): React.JSX.Element {
  const t = useTranslations('dashboard.inspector');
  const query = useStaffQuery<InspectorProfileResponse>({
    queryKey: ['staff', tenant, 'inspector-profile', inspectorId],
    queryFn: (tok, signal) => getMyInspectorProfile(tenant, tok, signal),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });
  const view = readView(query.data, query.error);
  const data = view.state === 'ready' ? view.data : undefined;
  const figure = (value: string) => (view.state === 'loading' ? <Skeleton className="h-[1em] w-12" /> : value);

  return (
    <section
      aria-label={t('label')}
      className="rounded-xl border border-primary/25 bg-gradient-to-br from-primary/5 via-card to-card p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3.5">
          <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <BadgeDollarSign className="size-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-foreground">{t('title')}</h2>
            <p className="text-sm text-muted-foreground">{t('description')}</p>
          </div>
        </div>
        <Link href={`${base}/inspector/profile`} className={cn(buttonVariants({ variant: 'default' }), 'gap-2 shrink-0 font-medium')}>
          <BadgeDollarSign className="size-4" />
          <span>{t('open')}</span>
        </Link>
      </div>

      {view.state === 'ready' && view.refreshFailed ? (
        <div className="mt-4">
          <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
        </div>
      ) : null}

      {view.state === 'failed' ? (
        <div className="mt-5">
          <ErrorState compact description={view.error} offline={query.offline} onRetry={query.refetch} />
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Figure label={t('citizens')} hint={t('citizensHint')}>
            {figure(count(data?.totalCitizens ?? 0))}
          </Figure>
          <Figure label={t('units')} hint={t('unitsHint')}>
            {figure(count(data?.totalProperties ?? 0))}
          </Figure>
          <Figure label={t('earned')} hint={t('earnedHint')} className="text-success">
            {figure(dollars(data?.totalEarnings ?? 0))}
          </Figure>
          <Figure label={t('pending')} hint={t('paidHint', { amount: dollars(data?.paidBalance ?? 0) })} className="text-warning">
            {figure(dollars(data?.pendingBalance ?? 0))}
          </Figure>
        </div>
      )}
    </section>
  );
}

function Figure({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint: string;
  className?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <div className="rounded-lg border bg-card/80 p-3.5 shadow-sm sm:p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1.5 text-2xl font-bold tracking-tight text-foreground', className)}>{children}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
