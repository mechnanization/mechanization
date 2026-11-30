'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BadgeDollarSign,
  FileText,
  HandCoins,
  Layers,
  Receipt,
  RefreshCw,
} from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import type { InspectorProfileResponse } from '@mechanization/shared-schemas';
import { getInspectorProfile, getMyInspectorProfile } from '@/lib/api-client';
import { useStaffQuery } from '@/lib/use-staff-query';
import { param, useUrlState } from '@/lib/use-url-state';
import { formatDate, formatDateTime } from '@/lib/dates';
import { readView } from '@/lib/read-view';
import { InspectorPayoutDialog } from '@/components/admin/inspector-payout-dialog';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { MyQualityTasks } from '@/components/admin/quality/my-tasks';
import { OfficerQuality } from '@/components/admin/quality/officer-quality';
import { PayoutsTable, SurveyBreakdownTable, SurveyLogTable } from '@/components/admin/inspector/earnings-tables';
import { useGoBack } from '@/components/ui/back-link';
import { FactCell, FactRow } from '@/components/ui/facts';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { ErrorState } from '@/components/ui/states';
import { ActionTooltip } from '@/components/ui/tooltip';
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
  const goBack = useGoBack();
  const isAr = locale !== 'en';
  const tLog = useTranslations('staff.commission.log');
  const tEarnings = useTranslations('inspectorEarnings');
  const labels = getLabels(locale);
  const queryClient = useQueryClient();

  const [payoutOpen, setPayoutOpen] = useState(false);
  const [{ tab: activeTab }, setUrl] = useUrlState(URL_STATE);

  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  const targetId = staffId ?? currentUser?.id;

  const money = (value: number): string =>
    value.toLocaleString(locale === 'en' ? 'en-US' : 'en-GB', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const queryKey = ['staff', tenant, 'inspector-profile', targetId ?? 'me'] as const;

  const { data: read, loading, fetching, error, refetch } = useStaffQuery<InspectorProfileResponse>({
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
    errorMessage: isAr ? 'تعذّر تحميل بيانات المفتش الميداني' : 'Failed to load the inspector profile',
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
          title={navLabel('earnings', isAr ? 'ar' : 'en')}
        />
        <Card>
          <CardContent className="p-0">
            <ErrorState
              description={view.state === 'failed' ? view.error : isAr ? 'المفتش غير موجود' : 'Inspector not found'}
              onRetry={() => refetch()}
              retryLabel={isAr ? 'إعادة المحاولة' : 'Retry'}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const isViewingSelf = currentUser?.id === data.inspector.id;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={BadgeDollarSign}
        title={
          isViewingSelf
            ? isAr
              ? 'أرباحي والمسح الميداني'
              : 'My earnings & field work'
            : isAr
              ? `أرباح المفتش: ${data.inspector.name}`
              : `Inspector earnings: ${data.inspector.name}`
        }
        actions={
          <div className="flex items-center gap-2">
            {!isViewingSelf && isSuperAdmin ? (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => goBack(`${base}/inspector/profile`)}
              >
                {isAr ? <ArrowRight className="size-4" aria-hidden /> : <ArrowLeft className="size-4" aria-hidden />}
                {isAr ? 'العودة للأرباح' : 'Back to earnings'}
              </Button>
            ) : null}

            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link href={`${base}/inspector/profile/${data.inspector.id}/payouts`}>
                <Receipt className="size-4" aria-hidden />
                {isAr ? 'سجل الدفعات' : 'History'}
              </Link>
            </Button>

            {isSuperAdmin ? (
              <Button
                size="sm"
                className="gap-1.5 bg-success text-success-foreground hover:bg-success/90"
                onClick={() => setPayoutOpen(true)}
              >
                <HandCoins className="size-4" aria-hidden />
                {isAr ? 'تسجيل دفعة' : 'Pay'}
              </Button>
            ) : null}

            <ActionTooltip label={isAr ? 'تحديث البيانات' : 'Refresh'}>
              <Button variant="outline" size="icon-sm" disabled={fetching} onClick={() => refetch()}>
                <RefreshCw className={`size-4 ${fetching ? 'animate-spin' : ''}`} aria-hidden />
                <span className="sr-only">{isAr ? 'تحديث' : 'Refresh'}</span>
              </Button>
            </ActionTooltip>
          </div>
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
                    label={isAr ? 'الصفة' : 'Role'}
                    value={labels.staffRole?.[data.inspector.role as never] ?? data.inspector.role}
                  />
                  <FactCell
                    label={isAr ? 'الحساب' : 'Account'}
                    className={
                      data.inspector.isActive
                        ? 'text-success'
                        : 'text-destructive'
                    }
                    value={
                      data.inspector.isActive
                        ? isAr
                          ? 'فعّال'
                          : 'Active'
                        : isAr
                          ? 'معطّل'
                          : 'Disabled'
                    }
                  />
                  {data.inspector.email ? (
                    <FactCell
                      label={isAr ? 'البريد' : 'Email'}
                      className="max-w-[16rem]"
                      value={data.inspector.email}
                    />
                  ) : null}
                  <FactCell
                    label={isAr ? 'انضم في' : 'Joined'}
                    value={formatDate(data.inspector.createdAt)}
                  />
                  {data.inspector.lastLoginAt ? (
                    <FactCell
                      label={isAr ? 'آخر دخول' : 'Last login'}
                      value={formatDateTime(data.inspector.lastLoginAt)}
                    />
                  ) : null}
                  <FactCell
                    label={isAr ? 'معدل العمولة' : 'Rate'}
                    value={isAr ? '$1.00 لكل عقار أو وحدة' : '$1.00 per property or unit'}
                  />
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
        <StatItem
          label={isAr ? 'المواطنون المسجلون' : 'Citizens registered'}
          value={data.totalCitizens.toLocaleString(locale)}
        />
        <StatItem
          label={isAr ? 'الوحدات المحتسبة' : 'Billable units'}
          value={data.totalProperties.toLocaleString(locale)}
        />
        <StatItem
          label={isAr ? 'إجمالي الأرباح' : 'Total earned'}
          value={`$${money(data.totalEarnings)}`}
        />
        <StatItem
          label={isAr ? 'المدفوع' : 'Paid'}
          value={`$${money(data.paidBalance)}`}
          hint={`${data.payouts.length} ${isAr ? 'دفعة مسجلة' : 'payouts'}`}
        />
        {/*
          Two balances, never both: `pendingBalance` clamps at zero, so an
          inspector paid more than he earned read as settled here. That can
          happen without anyone erring — a record corrected away after its
          payout lowers the total underneath money already handed over — and it
          is the one figure on this row that asks for something back.
        */}
        {(data.overpaidBalance ?? 0) > 0 ? (
          <StatItem
            label={isAr ? 'مدفوع بالزيادة' : 'Overpaid'}
            value={`$${money(data.overpaidBalance ?? 0)}`}
            className="text-warning"
          />
        ) : (
          <StatItem
            label={isAr ? 'المتبقي المستحق' : 'Pending'}
            value={`$${money(data.pendingBalance)}`}
            className="text-warning"
          />
        )}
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

      {/* The log, and the money against it */}
      <div className="space-y-4">
        <div className="flex border-b">
          <TabButton
            active={activeTab === 'registrations'}
            onClick={() => setUrl({ tab: 'registrations' })}
            icon={FileText}
            label={tEarnings('tabs.registrations')}
            count={data.recentRegistrations.length}
          />
          <TabButton
            active={activeTab === 'payouts'}
            onClick={() => setUrl({ tab: 'payouts' })}
            icon={Receipt}
            label={tEarnings('tabs.payouts')}
            count={data.payouts.length}
          />
        </div>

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
      </div>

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
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon: Icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  count: number;
}): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors ${
        active
          ? 'border-primary text-primary'
          : 'border-transparent text-muted-foreground hover:text-foreground'
      }`}
    >
      <Icon className="size-4" aria-hidden />
      {label}
      {/* The count is a value, so it is a number — not a filled pill sitting
          inside a control that is already a shape of its own. */}
      <span className="ms-1 text-xs font-normal tabular-nums opacity-70">
        <bdi>({count})</bdi>
      </span>
    </button>
  );
}
