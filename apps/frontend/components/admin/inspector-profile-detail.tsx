'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { BadgeDollarSign, FileText, HandCoins, Layers, Receipt } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import type { InspectorProfileResponse } from '@mechanization/shared-schemas';
import { getInspectorProfile, getMyInspectorProfile } from '@/lib/api-client';
import { FORMAT_LOCALE } from '@/lib/api-errors';
import { useStaffQuery } from '@/lib/use-staff-query';
import { param, useUrlState } from '@/lib/use-url-state';
import { formatDate, formatDateTime } from '@/lib/dates';
import { readView } from '@/lib/read-view';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { InspectorPayoutDialog } from '@/components/admin/inspector-payout-dialog';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { MyQualityTasks } from '@/components/admin/quality/my-tasks';
import { OfficerQuality } from '@/components/admin/quality/officer-quality';
import { PayoutsTable, SurveyBreakdownTable, SurveyLogTable } from '@/components/admin/inspector/earnings-tables';
import { FactCell, FactRow } from '@/components/ui/facts';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { ErrorState } from '@/components/ui/states';
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useFeatureShown } from '@/lib/tenant-features';
import { navLabel } from '@/components/admin/nav';

const TABS = ['registrations', 'payouts'] as const;

/**
 * The open tab, as `?tab=` — read-only view state, so a reload keeps it. The
 * payout dialog, which writes, is deliberately not in the URL.
 */
const URL_STATE = { tab: param.oneOf(TABS, 'registrations') };

/**
 * One inspector's field work and the commission it earned.
 *
 * Reached three ways — an inspector opening «أرباحي», an administrator
 * clicking a name on the roster, and the staff directory's per-row shortcut —
 * which is why it is a component rather than a page. The roster answers «who
 * is owed what»; this answers «what did they do to earn it».
 */
export function InspectorProfileDetail({
  tenant,
  locale,
  base,
  token,
  currentUser,
  staffId,
}: {
  tenant: string;
  locale: string;
  /** `/{tenant}/{locale}/{adminPath}` — what every admin link hangs off. */
  base: string;
  token: string | null;
  currentUser: { id: string; role: string; name: string } | null;
  /** Whose dashboard. Undefined means the signed-in reader's own. */
  staffId?: string;
}): React.JSX.Element {
  const en = locale === 'en';
  const tLog = useTranslations('staff.commission.log');
  const tEarnings = useTranslations('inspectorEarnings');
  const t = useTranslations('inspectorEarnings.profile');
  const tCommon = useTranslations('common');
  const labels = getLabels(locale);
  /** A count in the page's language with Latin digits: plain `ar` prints Arabic-Indic ones (TYP-4). */
  const count = (value: number): string => value.toLocaleString(en ? FORMAT_LOCALE.en : FORMAT_LOCALE.ar);
  const queryClient = useQueryClient();

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [{ tab: requestedTab }, setUrl] = useUrlState(URL_STATE);
  // D3-201: what was paid is the treasury's: with it off, no payment, no history, no payouts tab and no paid or owed figure, only the work and what it earned.
  const treasuryShown = useFeatureShown('treasury');
  const activeTab = treasuryShown || requestedTab !== 'payouts' ? requestedTab : 'registrations';

  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const targetId = staffId ?? currentUser?.id;

  const money = (value: number): string =>
    value.toLocaleString(locale === 'en' ? 'en-US' : 'en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const queryKey = ['staff', tenant, 'inspector-profile', targetId ?? 'me'] as const;

  const { data: read, loading, error, offline, refetch } = useStaffQuery<InspectorProfileResponse>({
    queryKey,
    queryFn: (tok, signal) => {
      /*
        `inspectors/:id/profile` is open to SUPER_ADMIN and to an inspector
        asking about themselves — no one else. Every other role (collector,
        accountant, auditor) reaches their own figures through `me/profile`,
        so asking by id for the reader's own row would 403 them off their own
        landing page.
      */
      if (targetId && targetId !== currentUser?.id) {
        return getInspectorProfile(tenant, tok, targetId, signal);
      }
      return getMyInspectorProfile(tenant, tok, signal);
    },
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
  });
  /*
    A failed re-read keeps the dashboard, and the payout dialog mounted on it
    (STA-1). After a payout with no answer the dialog re-reads this very key;
    when that read failed too, the dashboard swapped itself for ErrorState and
    unmounted the dialog with what was typed in it (review of 2026-10-11).
  */
  const view = readView(read, error);
  const data = view.state === 'ready' ? view.data : undefined;

  if (loading || !token) {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Skeleton className="size-11 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-7 w-64" />
            <Skeleton className="h-4 w-96" />
          </div>
        </div>
        <Skeleton className="h-52 rounded-lg sm:h-20" />
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  }

  if (view.state !== 'ready' || !data) {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          icon={BadgeDollarSign}
          title={navLabel('earnings', locale)}
        />
        <Card>
          <CardContent className="p-0">
            <ErrorState
              description={view.state === 'failed' ? view.error : t('notFound')}
              offline={offline}
              onRetry={() => refetch()}
              retryLabel={tCommon('retry')}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const isViewingSelf = currentUser?.id === data.inspector.id;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* The manager reached this from the roster, and the header draws the way back to it (PRIM-2). */}
      {!isViewingSelf && isSuperAdmin ? <HeaderBackLink fallbackHref={`${base}/inspector/profile`} label={t('back')} /> : null}
      <PageHeader
        icon={BadgeDollarSign}
        // One's own page is the row's page, and says the row's name (NAV-10).
        title={isViewingSelf ? navLabel('earnings', locale) : t('titleOther', { name: data.inspector.name })}
        actions={
          /*
            The one primary action first in reading order, then the way to the history (contract item 2).
            No «تحديث»: the read is TanStack's, which re-reads on its own and after a payout.
          */
          treasuryShown ? (
            <div className="flex items-center gap-2">
              {isSuperAdmin ? (
                <Button
                  size="sm"
                  className="gap-1.5 bg-success text-success-foreground hover:bg-success/90"
                  onClick={() => setPayoutOpen(true)}
                >
                  <HandCoins className="size-4" aria-hidden />
                  {t('pay')}
                </Button>
              ) : null}

              <Button asChild variant="outline" size="sm" className="gap-1.5">
                <Link href={`${base}/inspector/profile/${data.inspector.id}/payouts`}>
                  <Receipt className="size-4" aria-hidden />
                  {t('history')}
                </Link>
              </Button>
            </div>
          ) : null
        }
      />

      {view.refreshFailed ? <RefreshFailedAlert message={view.refreshFailed} onRetry={() => refetch()} /> : null}

      {/*
        What is waiting on the person looking at their own screen — records a
        reviewer sent back, and re-checks they may do. Renders nothing when
        there is neither, and never appears while looking at somebody else's
        profile: those are their tasks, not this reader's.
      */}
      {isViewingSelf ? (
        <MyQualityTasks tenant={tenant} base={base} locale={locale} token={token} />
      ) : null}

      {/* Who this is */}
      <Card>
        <CardContent className="p-4 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <span
                aria-hidden
                className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-lg font-bold text-primary"
              >
                {data.inspector.name.charAt(0)}
              </span>
              {/*
                The same aligned block the roster card carries, so an inspector
                reads identically whichever screen you reached them from. The
                role and the account state were filled pills on the name's line;
                they are values, and a value belongs under its label.
              */}
              <div className="min-w-0 space-y-2">
                <h2 className="text-lg font-bold">{data.inspector.name}</h2>
                <FactRow>
                  <FactCell
                    label={t('role')}
                    value={labels.staffRole?.[data.inspector.role as never] ?? data.inspector.role}
                  />
                  <FactCell
                    label={t('account')}
                    className={data.inspector.isActive ? 'text-success' : 'text-destructive'}
                    value={data.inspector.isActive ? t('active') : t('disabled')}
                  />
                  {data.inspector.email ? (
                    <FactCell label={t('email')} className="max-w-[16rem]" value={data.inspector.email} />
                  ) : null}
                  <FactCell label={t('joined')} value={formatDate(data.inspector.createdAt)} />
                  {data.inspector.lastLoginAt ? (
                    <FactCell label={t('lastLogin')} value={formatDateTime(data.inspector.lastLoginAt)} />
                  ) : null}
                  <FactCell label={t('rate')} value={t('rateValue')} />
                </FactRow>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/*
        Five figures, one strip. One accent, on the balance still owed, which
        is the only figure here that asks somebody to do something.
      */}
      <StatStrip>
        <StatItem label={t('citizens')} value={count(data.totalCitizens)} />
        <StatItem label={t('units')} value={count(data.totalProperties)} />
        <StatItem label={t('earned')} value={`$${money(data.totalEarnings)}`} />
        {treasuryShown ? (
          <StatItem
            label={t('paid')}
            value={`$${money(data.paidBalance)}`}
            hint={t('payoutCount', { count: data.payouts.length })}
          />
        ) : null}
        {/*
          Two balances, never both: `pendingBalance` clamps at zero, so an
          inspector paid more than he earned read as settled here. That can
          happen without anyone erring — a record corrected away after its
          payout lowers the total underneath money already handed over — and it
          is the one figure on this row that asks for something back.
        */}
        {treasuryShown && (data.overpaidBalance ?? 0) > 0 ? (
          <StatItem label={t('overpaid')} value={`$${money(data.overpaidBalance ?? 0)}`} className="text-warning" />
        ) : treasuryShown ? (
          <StatItem label={t('pending')} value={`$${money(data.pendingBalance)}`} className="text-warning" />
        ) : null}
      </StatStrip>

      {/*
        The work beside its quality — the same figures «حسب الموظف» shows, as the
        same table, for this one person. Read-only and never about pay: the
        earnings above count every property this officer filed, whatever a review
        said about it.
      */}
      <section className="space-y-2" aria-labelledby="officer-quality">
        <h2 id="officer-quality" className="text-base font-bold">
          {tEarnings('quality')}
        </h2>
        <OfficerQuality
          tenant={tenant}
          base={base}
          locale={locale}
          token={token}
          officerId={data.inspector.id}
        />
      </section>

      {/* What was surveyed, by kind */}
      <section className="space-y-2" aria-labelledby="survey-breakdown">
        <div className="space-y-0.5">
          <h2 id="survey-breakdown" className="flex items-center gap-2 text-base font-bold">
            <Layers className="size-5 text-primary" aria-hidden />
            {tEarnings('breakdown.title')}
          </h2>
          <p className="text-sm text-muted-foreground">{tEarnings('breakdown.description')}</p>
        </div>
        <SurveyBreakdownTable breakdown={data.breakdown} locale={locale} />
      </section>

      {/* The log, and the money against it: the kit's tabs, with their roles (UX-08), the open one in `?tab=`. */}
      <Tabs
        value={activeTab}
        onValueChange={(next) => setUrl({ tab: next as (typeof TABS)[number] })}
        dir={en ? 'ltr' : 'rtl'}
        className="space-y-4"
      >
        <TabsList variant="line" aria-label={t('tabsLabel')}>
          <TabsTrigger value="registrations">
            <FileText className="size-4" aria-hidden />
            {tEarnings('tabs.registrations')}
            <TabsCount>{data.recentRegistrations.length}</TabsCount>
          </TabsTrigger>
          {treasuryShown ? (
            <TabsTrigger value="payouts">
              <Receipt className="size-4" aria-hidden />
              {tEarnings('tabs.payouts')}
              <TabsCount>{data.payouts.length}</TabsCount>
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent value={activeTab}>
        {activeTab === 'registrations' ? (
          <section className="space-y-2" aria-labelledby="survey-log">
            <div className="space-y-0.5">
              <h2 id="survey-log" className="text-base font-bold">
                {tEarnings('log.title')}
              </h2>
              <p className="text-sm text-muted-foreground">{tLog('description')}</p>
            </div>
            <SurveyLogTable registrations={data.recentRegistrations} base={base} locale={locale} />
          </section>
        ) : (
          <section className="space-y-2" aria-labelledby="survey-payouts">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-0.5">
                <h2 id="survey-payouts" className="text-base font-bold">
                  {tEarnings('payouts.title')}
                </h2>
                <p className="text-sm text-muted-foreground">{tEarnings('payouts.description')}</p>
              </div>
              <Button asChild variant="outline" size="sm" className="shrink-0 gap-1.5">
                <Link href={`${base}/inspector/profile/${data.inspector.id}/payouts`}>
                  <Receipt className="size-4" aria-hidden />
                  {tEarnings('payouts.open')}
                </Link>
              </Button>
            </div>
            <PayoutsTable payouts={data.payouts} locale={locale} />
          </section>
        )}
        </TabsContent>
      </Tabs>

      {treasuryShown ? (
      <InspectorPayoutDialog
        open={payoutOpen}
        onOpenChange={setPayoutOpen}
        tenant={tenant}
        base={base}
        token={token}
        locale={locale}
        staff={{ id: data.inspector.id, name: data.inspector.name }}
        onRecorded={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey }),
            // The roster and the staff directory both show this balance.
            queryClient.invalidateQueries({ queryKey: ['staff', tenant] }),
          ]);
        }}
      />
      ) : null}
    </div>
  );
}

