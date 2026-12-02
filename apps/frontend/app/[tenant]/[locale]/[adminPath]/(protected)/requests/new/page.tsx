'use client';

import { use } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { FilePlus2 } from 'lucide-react';
import { getCounterForms } from '@/lib/request-forms-api';
import { hasRole, REQUEST_HANDLE_ROLES, REQUEST_SETTINGS_ROLES } from '@/lib/staff-roles';
import { useStaffQuery } from '@/lib/use-staff-query';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { useStaffSession } from '@/lib/use-staff-session';
import { CounterRequestForm } from '@/components/admin/requests/counter-request-form';
import { Alert } from '@/components/ui/alert';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';

/**
 * «طلب جديد عند الشبّاك» — a municipal request filed by a clerk for a citizen
 * at the counter (docs/municipal-requests-plan.md, open decisions §20 D8).
 *
 * A page, not a dialog (BAN-10): finding the person, their property and the
 * papers they hand over is a sitting's work. Filing is `REQUEST_HANDLE_ROLES`;
 * anyone else who reaches the address is told so, and the server refuses them
 * regardless (CODE-4). The forms offered are the manager's, switched on and published.
 */
export default function NewCounterRequestPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('requests.form');
  const { token, user } = useStaffSession(tenant, base);
  const canHandle = user ? hasRole(REQUEST_HANDLE_ROLES, user.role) : false;
  const canSet = user ? hasRole(REQUEST_SETTINGS_ROLES, user.role) : false;

  const forms = useStaffQuery({
    queryKey: ['requests', tenant, 'counter-forms'],
    queryFn: (accessToken, signal) => getCounterForms(tenant, accessToken, signal),
    tenant,
    base,
    token: canHandle ? token : null,
    errorMessage: t('typesError'),
    fresh: true,
  });
  /*
    Read `fresh`, so every refocus reads the forms again. A failed first read is an error; a failed re-read keeps the
    counter form, and whatever the clerk has typed in it, and says so above it (STA-1) — it used to replace the form.
  */
  const view = readView(forms.data, forms.error);
  const offeredForms = forms.data ?? [];

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/requests`} label={t('back')} />
      <PageHeader icon={FilePlus2} title={t('title')} />

      {!user ? (
        <Skeleton className="h-64 w-full" />
      ) : !canHandle ? (
        <Alert variant="warning">{t('notAllowed')}</Alert>
      ) : forms.loading ? (
        <Skeleton className="h-64 w-full" />
      ) : view.state === 'failed' ? (
        <ErrorState
          title={view.error}
          offline={forms.offline}
          onRetry={() => {
            void forms.refetch();
          }}
          retryLabel={t('retry')}
        />
      ) : offeredForms.length === 0 ? (
        <EmptyState
          icon={FilePlus2}
          title={t('noTypes')}
          description={canSet ? t('noTypesManager') : t('noTypesAsk')}
          action={
            canSet ? (
              <Button asChild variant="outline">
                <Link href={`${base}/requests/forms`}>{t('openTypes')}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {view.state === 'ready' && view.refreshFailed ? (
            <RefreshFailedAlert message={view.refreshFailed} onRetry={forms.refetch} />
          ) : null}
          <CounterRequestForm
          tenant={tenant}
          base={base}
          locale={locale}
          token={token}
          role={user.role}
          forms={offeredForms}
          />
        </>
      )}
    </div>
  );
}
