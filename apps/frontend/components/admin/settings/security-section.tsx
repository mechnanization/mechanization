'use client';

import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { getStaffSelf } from '@/lib/api-client';
import { readView } from '@/lib/read-view';
import { useStaffQuery } from '@/lib/use-staff-query';
import { ErrorState } from '@/components/ui/states';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { EmailCard } from './security/email-card';
import { PasswordCard } from './security/password-card';
import { TwoFactorCard } from './security/two-factor-card';

/** What `getStaffSelf` answers. */
type StaffSelf = Awaited<ReturnType<typeof getStaffSelf>>;

/**
 * «أمان الحساب»: the signed-in staff member's own email, password and second factor.
 *
 * PAGE-15 (cleanup sprint, 2026-12-01): the own-account read is `useStaffQuery` (it was an effect), under
 * `['staff', tenant, 'self']` so the roster's invalidation reaches it too; the three cards are
 * `security/email-card.tsx`, `password-card.tsx` and `two-factor-card.tsx`, their words in `accountSecurity`.
 * A failed first read is said with a retry, and the 2FA card offers nothing until the account is read; a failed
 * re-read keeps what was read, with a notice.
 */
export function SecuritySection({
  tenant,
  token,
  base,
}: {
  tenant: string;
  token: string;
  /** `/{tenant}/{locale}/{adminPath}` — where the reset-password link lands. */
  base: string;
}) {
  const tAccount = useTranslations('settings.ownAccount');
  const queryClient = useQueryClient();
  const selfKey = ['staff', tenant, 'self'] as const;

  // The caller's own account, which every staff role may read — not the roster (`getStaff`), which only the
  // administrator may.
  const query = useStaffQuery({
    queryKey: selfKey,
    queryFn: (accessToken, signal) => getStaffSelf(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: tAccount('loadFailed'),
  });
  const view = readView(query.data, query.error);
  const self = view.state === 'ready' ? view.data : null;
  const email = self?.email ?? '';

  /** A changed address is the server's answer: written into the read rather than read again. */
  const emailChanged = useCallback(
    (next: string) =>
      queryClient.setQueryData<StaffSelf>(['staff', tenant, 'self'], (was) => (was ? { ...was, email: next } : was)),
    [queryClient, tenant],
  );

  return (
    <div className="space-y-6">
      {view.state === 'failed' ? (
        <ErrorState
          compact
          offline={query.offline}
          title={tAccount('loadFailedTitle')}
          description={query.refusal ?? view.error}
          onRetry={query.refetch}
          retryLabel={tAccount('retry')}
        />
      ) : null}
      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}

      <EmailCard
        tenant={tenant}
        token={token}
        email={email}
        loading={view.state === 'loading'}
        onChanged={emailChanged}
      />
      <PasswordCard tenant={tenant} token={token} base={base} email={email} loading={view.state === 'loading'} />
      <TwoFactorCard tenant={tenant} token={token} base={base} email={email} enabled={self ? self.hasConfirmedTotp : null} />
    </div>
  );
}
