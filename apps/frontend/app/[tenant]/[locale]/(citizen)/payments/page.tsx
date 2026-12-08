'use client';

import { billOwesNothing } from '@mechanization/shared-schemas';
import { Fragment, use, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Loader2,
  Receipt,
  Wallet,
  XCircle,
} from 'lucide-react';
import { getLabels, type DeclarePayment } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  declarePayment,
  getCitizenPortalSettings,
  getMyPayments,
  logApiError,
  startWhishCheckout,
} from '@/lib/api-client';
import { PortalFeatureGuard } from '@/lib/portal-features';
import type { CitizenPaymentItem, CitizenPortalSettings } from '@/lib/api-client';
import { useCitizenSession } from '@/lib/use-citizen-session';
import { readView } from '@/lib/read-view';
import { formatLbp } from '@/lib/currency';
import { Alert } from '@/components/ui/alert';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { billFigure, citizenPaymentTotals, isPartlyPaid, isPayable, partlyPaidFigures } from '@/lib/citizen-payments';
import { ONLINE_PAYMENT_OPEN } from '@/lib/online-payment';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PayDialog } from '@/components/citizen/pay-dialog';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/dates';
import { signOutCitizen } from '@/lib/citizen-sign-out';
import { arrearsGroupKey, groupArrearsByYear, isArrearsLumpBill, splitArrears } from '@/lib/arrears-bill';
import { ArrearsBillMark } from '@/components/arrears-bill-mark';
import { BillChargeLines } from '@/components/bill-charge-lines';
import { FineBillMark } from '@/components/fine-bill-mark';

/*
  A bill the municipality cancelled (CANCELLED) is muted: it stays on the list,
  with its status, and is not owed — never counted in the dues, never offered a
  payment, its amount struck through.
*/
const STATUS_TONE: Record<string, string> = {
  UNPAID: 'border-warning/30 bg-warning/10 text-warning',
  OVERDUE: 'border-destructive/30 bg-destructive/10 text-destructive',
  PENDING_REVIEW: 'border-warning/30 bg-warning/10 text-warning',
  PAID: 'border-success/30 bg-success/10 text-success',
  CANCELLED: 'border-border bg-muted text-muted-foreground',
  WRITTEN_OFF: 'border-border bg-muted text-muted-foreground',
};

const STATUS_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  UNPAID: Clock,
  OVERDUE: AlertTriangle,
  PENDING_REVIEW: Clock,
  PAID: CheckCircle2,
  CANCELLED: Ban,
  WRITTEN_OFF: Ban,
};

function CitizenPayments({
  params,
}: {
  params: Promise<{ tenant: string; locale: string }>;
}) {
  const { tenant, locale } = use(params);
  const router = useRouter();
  const labels = getLabels(locale);
  const t = useTranslations('citizenPayments.page');
  const tCitizen = useTranslations('citizen');
  const tPay = useTranslations('onlinePayment');
  const tArrears = useTranslations('arrearsBill');

  const base = `/${tenant}/${locale}`;
  // The pay-only door (decision U-23): a visitor with no citizen session goes to its own sign-in, not the front door.
  const { token, name, endIfSignedOut } = useCitizenSession(tenant, `${base}/payments/login`);
  /** The bills and the portal's three settings, once read; undefined until the first answer (PAGE-16). */
  const [data, setData] = useState<{ items: CitizenPaymentItem[]; settings: CitizenPortalSettings } | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  /** The read never reached the server: its remedy is the connection, not the bills. */
  const [offline, setOffline] = useState(false);
  /** A Whish checkout that could not start: that press's failure, not the page's read. */
  const [actionError, setActionError] = useState<string | null>(null);
  /** The words of a failed read, outside the read's callback so it depends on them and not on the translator. */
  const loadFailed = t('loadFailed');

  const [paying, setPaying] = useState<CitizenPaymentItem | null>(null);
  const [payingOnlineId, setPayingOnlineId] = useState<string | null>(null);
  const [declaring, setDeclaring] = useState(false);
  const [declareError, setDeclareError] = useState<string | null>(null);
  // React state is set asynchronously; a double-click or a stuck re-render
  // could pass `payingOnlineId`/`declaring`'s stale read before either
  // commits. These refs are checked and set synchronously (SUBMIT-05).
  const payingOnlineRef = useRef<string | null>(null);
  const decliningRef = useRef(false);
  /** «خروج» ends the session on the server: one press, and the page leaves (it never fails, `signOutCitizen`). */
  const signingOutRef = useRef(false);

  /*
    A failed read with nothing on screen is the page's answer (an error and a retry, never «no fees» and «0 owed»);
    with the bills already shown, they stay and the failure is said above them (STA-1, PAGE-16).
  */
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [paymentsResult, settingsResult] = await Promise.all([
        getMyPayments(tenant, token),
        getCitizenPortalSettings(tenant, token),
      ]);
      setData({ items: paymentsResult.items, settings: settingsResult });
      setError(null);
    } catch (caught) {
      logApiError(caught);
      if (endIfSignedOut(caught)) return;
      setOffline(caught instanceof ApiRequestError && caught.status === 0);
      setError(loadFailed);
    }
  }, [tenant, token, endIfSignedOut, loadFailed]);

  useEffect(() => {
    void load();
  }, [load]);

  /** The first read again, from its own wait: the error is cleared first, so the page shows it is reading. */
  const retryFirstRead = useCallback(() => {
    setError(null);
    void load();
  }, [load]);

  const submitDeclaration = useCallback(
    async (input: DeclarePayment) => {
      if (!token || !paying || decliningRef.current) return;
      decliningRef.current = true;
      setDeclaring(true);
      setDeclareError(null);
      try {
        await declarePayment(tenant, token, paying.id, input);
        setPaying(null);
        await load();
      } catch (caught) {
        logApiError(caught);
        if (endIfSignedOut(caught)) return;
        setDeclareError(caught instanceof ApiRequestError ? caught.message : t('declareFailed'));
      } finally {
        setDeclaring(false);
        decliningRef.current = false;
      }
    },
    [tenant, token, paying, load, endIfSignedOut, t],
  );

  const payWithWhish = useCallback(
    async (paymentId: string) => {
      if (!token || payingOnlineRef.current) return;
      payingOnlineRef.current = paymentId;
      setPayingOnlineId(paymentId);
      setActionError(null);
      try {
        const { redirectUrl } = await startWhishCheckout(tenant, token, paymentId);
        // Navigating away: the ref is left set so the button cannot be
        // pressed again while the browser is still on this page.
        window.location.href = redirectUrl;
      } catch (caught) {
        logApiError(caught);
        if (endIfSignedOut(caught)) return;
        setActionError(caught instanceof ApiRequestError ? caught.message : t('whishFailed'));
        setPayingOnlineId(null);
        payingOnlineRef.current = null;
      }
    },
    [tenant, token, endIfSignedOut, t],
  );

  if (!token) return null;

  const view = readView(data, error);
  const loading = view.state === 'loading';
  const items = view.state === 'ready' ? view.data.items : [];
  const outstanding = items.filter(isPayable);
  // What is left on each bill and everything paid, part-payments included — not the face values.
  const { outstanding: unpaidTotal, paid: paidTotal } = citizenPaymentTotals(items);
  const nextDue = outstanding
    .map((item) => item.dueDate)
    .sort()
    .at(0);
  // This year's bills as the server listed them, then the old debts under their own heading, the oldest year first.
  const { current, arrears } = splitArrears(items);
  const ordered = [...current, ...groupArrearsByYear(arrears).flatMap((group) => group.bills)];

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-3xl font-bold tracking-tight">
            <Receipt className="size-7 text-primary" aria-hidden />
            {t('title')}
          </h1>
          {name ? (
            <p className="text-muted-foreground">
              {t('welcome', { name })}
            </p>
          ) : null}
        </div>
        <Button
          variant="ghost"
          onClick={async () => {
            if (signingOutRef.current) return;
            signingOutRef.current = true;
            // Ended on the server too, not only forgotten here (S14).
            await signOutCitizen(tenant);
            router.push(base);
          }}
        >
          {t('signOut')}
        </Button>
      </header>

      {actionError ? (
        <Alert variant="destructive" live="alert">
          {actionError}
        </Alert>
      ) : null}

      {view.state === 'failed' ? (
        <ErrorState description={view.error} offline={offline} onRetry={retryFirstRead} />
      ) : (
        <>
      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={() => void load()} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard
          label={t('totalDues')}
          value={formatLbp(unpaidTotal, locale)}
          icon={<Wallet className="size-6" aria-hidden />}
          tone={unpaidTotal > 0 ? 'text-destructive' : 'text-muted-foreground'}
          loading={loading}
        />
        <SummaryCard
          label={t('earliestDueDate')}
          value={nextDue ? formatDate(nextDue) : '—'}
          icon={<CalendarClock className="size-6" aria-hidden />}
          loading={loading}
        />
        <SummaryCard
          label={t('totalPaid')}
          value={formatLbp(paidTotal, locale)}
          icon={<BadgeCheck className="size-6" aria-hidden />}
          tone="text-success"
          loading={loading}
        />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          {t('invoices')}
        </h2>

        {loading ? <LoadingState compact label={t('loading')} /> : null}

        {view.state === 'ready' && items.length === 0 ? (
          <Card>
            <CardContent className="p-0">
              {/* Good news, so the tick keeps its colour. */}
              <EmptyState
                iconNode={<CheckCircle2 className="text-success" />}
                title={t('emptyTitle')}
                description={t('emptyHint')}
              />
            </CardContent>
          </Card>
        ) : null}

        <div className="space-y-3">
          {ordered.map((item, index) => {
            const Icon = STATUS_ICON[item.paymentStatus] ?? Clock;
            const payable = isPayable(item);
            // Cancelled, or written off («شطب»): it owes nothing; shown as it was, struck through.
            const cancelled = billOwesNothing(item.paymentStatus);
            const writtenOff = item.paymentStatus === 'WRITTEN_OFF';
            // The old debts follow the current bills under one heading, each year under its own,
            // and the «رصيد إجمالي» bills last under theirs.
            const before = ordered[index - 1];
            const startsArrears = Boolean(item.arrears) && !before?.arrears;
            const startsYear =
              Boolean(item.arrears) && (!before?.arrears || arrearsGroupKey(before.arrears) !== arrearsGroupKey(item.arrears!));

            return (
              <Fragment key={item.id}>
                {startsArrears ? (
                  <div className="space-y-1 pt-4">
                    <h3 className="text-base font-semibold">{tArrears('groupTitle')}</h3>
                    <p className="text-sm text-muted-foreground">{tArrears('groupHint')}</p>
                  </div>
                ) : null}
                {startsYear && item.arrears ? (
                  <h4 className="pt-1 text-sm font-medium text-muted-foreground">
                    {isArrearsLumpBill(item.arrears)
                      ? tArrears('groupLump')
                      : tArrears('groupYear', { year: String(item.arrears.year) })}
                  </h4>
                ) : null}
              <Card>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="font-semibold">{item.title}</p>
                      {/* The year, the fee and the «ARR-» number; never the old books' reference, which the API keeps from the portal. */}
                      <ArrearsBillMark arrears={item.arrears} invoiceNumber={item.invoiceNumber} />
                      <FineBillMark fine={item.fine} invoiceNumber={item.invoiceNumber} />
                      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5" aria-hidden />
                          {t('due', { date: formatDate(item.dueDate) })}
                        </span>
                        {item.frequency ? (
                          <Badge variant="outline">
                            {labels.feeFrequency[item.frequency as never] ?? item.frequency}
                          </Badge>
                        ) : null}
                      </div>
                      {isPartlyPaid(item) ? (
                        <p className="text-sm text-muted-foreground">
                          {tCitizen('partlyPaid', partlyPaidFigures(item, locale))}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <p className={cn('text-xl font-bold', cancelled && 'text-muted-foreground line-through')}>
                        {/* A cancelled bill shows what it was, struck through; it owes nothing. */}
                        {formatLbp(cancelled ? item.amount : billFigure(item), locale)}
                      </p>
                      <Badge
                        variant="outline"
                        className={cn('gap-1.5 py-1', STATUS_TONE[item.paymentStatus])}
                      >
                        <Icon className="size-3.5" aria-hidden />
                        {labels.paymentStatus[item.paymentStatus as never] ?? item.paymentStatus}
                      </Badge>
                    </div>
                  </div>

                  {/* A bill of charges (0129, BF-14): its lines, full width under the title and the figure. */}
                  <BillChargeLines charges={item.charges} className="border-t pt-3" explainPenalty />

                  {/* A note on a refused claim is about paying; a cancelled bill takes no payment. */}
                  {item.reviewNote && item.paymentStatus !== 'PAID' && !cancelled ? (
                    <Alert variant="destructive" icon={XCircle}>
                      {item.reviewNote}
                    </Alert>
                  ) : null}

                  {item.paymentStatus === 'PENDING_REVIEW' ? (
                    <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                      {t('underReview')}
                    </p>
                  ) : null}

                  {cancelled ? (
                    <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                      {writtenOff
                        ? tCitizen('writtenOff')
                        : t('cancelled')}
                    </p>
                  ) : null}

                  {/*
                    A shared unit bill (0099): owed with others, paid at the office by any of
                    them — neither Whish nor a declaration (`SHARED_BILL_PAY_AT_OFFICE`). The
                    others are counted, never named.
                  */}
                  {item.sharedUnit && !cancelled ? (
                    <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                      {tCitizen('sharedBill', {
                        unit: item.sharedUnit.unitCode,
                        building: item.sharedUnit.buildingCode,
                        others: Math.max(item.sharedUnit.debtorCount - 1, 1),
                      })}
                    </p>
                  ) : null}

                  {payable && !item.sharedUnit ? (
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {ONLINE_PAYMENT_OPEN ? (
                        <>
                          <Button
                            size="sm"
                            disabled={payingOnlineId === item.id}
                            onClick={() => void payWithWhish(item.id)}
                          >
                            {payingOnlineId === item.id ? (
                              <Loader2 className="size-4 animate-spin" aria-hidden />
                            ) : (
                              <CreditCard className="size-4" aria-hidden />
                            )}
                            {t('payWithWhish')}
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => setPaying(item)}>
                            <Wallet className="size-4" aria-hidden />
                            {t('otherMethods')}
                          </Button>
                        </>
                      ) : (
                        <>
                          {/* Paused with online payment (lib/online-payment.ts): the dialog says where and how to pay. */}
                          <span className="me-auto text-xs text-muted-foreground">{tPay('paused')}</span>
                          <Button size="sm" onClick={() => setPaying(item)}>
                            <Wallet className="size-4" aria-hidden />
                            {tPay('howToPay')}
                          </Button>
                        </>
                      )}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
              </Fragment>
            );
          })}
        </div>
      </section>
        </>
      )}

      <PayDialog
        payment={paying}
        settings={view.state === 'ready' ? view.data.settings : null}
        submitting={declaring}
        error={declareError}
        locale={locale}
        onOpenChange={(open) => {
          if (!open) {
            setPaying(null);
            setDeclareError(null);
          }
        }}
        onDeclare={(input) => void submitDeclaration(input)}
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
  icon,
  tone = 'text-foreground',
  loading,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: string;
  loading: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-3 p-5">
        <div className="min-w-0 space-y-1">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className={cn('truncate text-xl font-bold', tone)}>{loading ? '—' : value}</p>
        </div>
        <span className="rounded-lg bg-accent p-3 text-muted-foreground">{icon}</span>
      </CardContent>
    </Card>
  );
}

/**
 * The page of a feature the platform may have switched off (D3-201): the app's own not-found when it is, drawn
 * and read before nothing.
 */
export default function CitizenPaymentsPage(props: ComponentProps<typeof CitizenPayments>) {
  return (
    <PortalFeatureGuard feature="fees">
      <CitizenPayments {...props} />
    </PortalFeatureGuard>
  );
}
