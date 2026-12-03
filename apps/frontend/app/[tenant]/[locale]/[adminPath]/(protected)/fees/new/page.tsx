'use client';

import { use } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Receipt } from 'lucide-react';
import { FEE_ISSUE_ROLES } from '@mechanization/shared-schemas';
import { getFeeFilterOptions } from '@/lib/api-client';
import { claimKindOf } from '@/lib/claim-draft';
import { hasRole } from '@/lib/staff-roles';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useStaffSession } from '@/lib/use-staff-session';
import { ClaimFormSkeleton } from '@/components/admin/claim-form';
import { ClaimFlow } from '@/components/admin/fees/claim-flow';
import { Alert } from '@/components/ui/alert';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState } from '@/components/ui/states';

/**
 * «إصدار مطالبة» — one flow at its own address, `fees/new?kind=fee|charge`.
 *
 * It was a dialog over the fees register. A fee notice decides what every
 * household in the town owes, is built over several steps and is read back before
 * the last button, which is exactly the task BAN-10 says does not belong in a
 * modal. A route also means the browser's back button works and a half-filled
 * wizard survives a stray click. «تكليف مباشر» was a second dialog with a second
 * draft and a second money box; it is now `?kind=charge` of the same flow, and
 * an address with no kind, or one the flow does not offer yet, is the fee.
 *
 * The write and everything that follows it live in `ClaimFlow` (`useClaimSubmit`);
 * this page owns the session, the role check and the titles in use.
 *
 * It sits under `/fees`, so `canAccessPath` matches that nav row by prefix.
 * Issuing is narrower than reading, so the page checks `FEE_ISSUE_ROLES` and
 * says who may do it; the API is what enforces it (CODE-4).
 */
export default function IssueClaimPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const feesHref = `${base}/fees`;
  const t = useTranslations('fees.issuePage');
  const kind = claimKindOf(useSearchParams().get('kind'));
  const { token, user } = useStaffSession(tenant, base);

  const canIssue = user ? hasRole(FEE_ISSUE_ROLES, user.role) : false;

  /**
   * Titles already in use, so the flow can warn before a second notice repeats one.
   *
   * The key the fees register and the payments ledger read and invalidate: under
   * `reference` it is fetched once a session, and a key of its own here was
   * never refreshed, so the notice just issued was missing from the next one's
   * warning (M3).
   */
  const titlesQuery = useStaffQuery({
    queryKey: ['fee-filter-options', tenant],
    queryFn: (accessToken, signal) => getFeeFilterOptions(tenant, accessToken, signal),
    tenant,
    base,
    token,
    reference: true,
    errorMessage: t('loadError'),
  });

  // The citizen picker searches the register as the clerk types (`useCitizenSearch`), so it waits on nothing here.
  const ready = Boolean(token) && Boolean(titlesQuery.data);

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={feesHref} label={t('back')} />

      <PageHeader icon={Receipt} title={t('title')} />

      {titlesQuery.error && !titlesQuery.data ? (
        <Card>
          <CardContent className="p-0">
            <ErrorState title={titlesQuery.error} onRetry={titlesQuery.refetch} />
          </CardContent>
        </Card>
      ) : !user || !ready ? (
        <ClaimFormSkeleton label={t('loading')} />
      ) : !canIssue ? (
        <Alert variant="warning" title={t('notAllowedTitle')}>
          {t('notAllowedBody')}
        </Alert>
      ) : (
        <ClaimFlow
          // A new kind in the address is a new flow, not the last one's draft under another name.
          key={kind}
          kind={kind}
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          existingTitles={titlesQuery.data?.titles ?? []}
          feesHref={feesHref}
        />
      )}
    </div>
  );
}
