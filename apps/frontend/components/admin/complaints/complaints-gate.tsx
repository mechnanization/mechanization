'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Hourglass, MessageSquareOff, RefreshCw, UserX } from 'lucide-react';
import { complaintsGate, useComplaintsAvailability } from '@/lib/complaints';
import { COMPLAINTS_OFFICER_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffSession } from '@/lib/use-staff-session';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';

/**
 * A complaints page's body, drawn only for an account that can use it: Complaints
 * on for the municipality on Day3ati, the account switched on to handle
 * complaints, and accepted by Day3ati. Otherwise it says which of the three is
 * missing and who puts it right, rather than let the page ask for a refusal. The
 * server holds the same three; this only words them.
 */
export function ComplaintsGate({
  tenant,
  base,
  children,
}: {
  tenant: string;
  /** `/{tenant}/{locale}/{adminPath}`. */
  base: string;
  /** The screen, given the session's token and the signed-in staff member's id. */
  children: (session: { token: string; staffId: string }) => ReactNode;
}) {
  const t = useTranslations('complaints.gate');
  const { token, user } = useStaffSession(tenant, base);
  const availability = useComplaintsAvailability(tenant, base, token, user?.role, t('loadError'));

  if (!token || !user) return <LoadingState />;

  const checkAgain = (
    <Button variant="outline" size="sm" onClick={availability.refetch} disabled={availability.fetching}>
      <RefreshCw className="size-4" aria-hidden />
      {t('checkAgain')}
    </Button>
  );

  // A role that cannot be switched on is never asked about: the server would refuse it.
  if (!hasRole(COMPLAINTS_OFFICER_ROLES, user.role)) {
    return <EmptyState icon={UserX} title={t('notOfficerTitle')} description={t('notOfficerHint')} />;
  }
  if (!availability.data) {
    if (!availability.error) return <LoadingState />;
    return (
      <ErrorState
        title={t('loadErrorTitle')}
        description={availability.refusal ?? availability.error}
        offline={availability.offline}
        onRetry={availability.refetch}
      />
    );
  }

  const gate = complaintsGate(availability.data);
  if (gate === 'off') {
    return (
      <EmptyState
        icon={MessageSquareOff}
        title={t('offTitle')}
        description={t(`offReason.${availability.data.reason ?? 'MODULE_OFF'}`)}
        action={checkAgain}
      />
    );
  }
  if (gate === 'notOfficer') {
    return <EmptyState icon={UserX} title={t('notOfficerTitle')} description={t('notOfficerHint')} action={checkAgain} />;
  }
  if (gate === 'notReady') {
    return <EmptyState icon={Hourglass} title={t('notReadyTitle')} description={t('notReadyHint')} action={checkAgain} />;
  }
  return <>{children({ token, staffId: user.id })}</>;
}
