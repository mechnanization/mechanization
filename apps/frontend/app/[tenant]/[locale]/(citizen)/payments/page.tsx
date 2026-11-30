'use client';

import { billOwesNothing } from '@mechanization/shared-schemas';
import { Fragment, use, useCallback, useEffect, useRef, useState } from 'react';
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
import type { CitizenPaymentItem, CitizenPortalSettings } from '@/lib/api-client';
import { clearSession, loadSession } from '@/lib/session';
import { formatLbp } from '@/lib/currency';
import { Alert } from '@/components/ui/alert';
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

export default function CitizenPayments({
  params,
}: {
  params: Promise<{ tenant: string; locale: string }>;
}) {
  const { tenant, locale } = use(params);
  const router = useRouter();
  const labels = getLabels(locale);
  const tCitizen = useTranslations('citizen');
  const tPay = useTranslations('onlinePayment');
  const tArrears = useTranslations('arrearsBill');

  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [items, setItems] = useState<CitizenPaymentItem[]>([]);
  const [settings, setSettings] = useState<CitizenPortalSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [paying, setPaying] = useState<CitizenPaymentItem | null>(null);
  const [payingOnlineId, setPayingOnlineId] = useState<string | null>(null);
  const [declaring, setDeclaring] = useState(false);
  const [declareError, setDeclareError] = useState<string | null>(null);
  // React state is set asynchronously; a double-click or a stuck re-render
  // could pass `payingOnlineId`/`declaring`'s stale read before either
  // commits. These refs are checked and set synchronously (SUBMIT-05).
  const payingOnlineRef = useRef<string | null>(null);
  const decliningRef = useRef(false);

  useEffect(() => {
    const session = loadSession(tenant);
    if (!session || session.user.kind !== 'CITIZEN') {
      router.replace(`/${tenant}/${locale}/payments/login`);
      return;
    }
    setToken(session.accessToken);
    setName(session.user.name);
  }, [tenant, locale, router]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [paymentsResult, settingsResult] = await Promise.all([
        getMyPayments(tenant, token),
        getCitizenPortalSettings(tenant, token),
      ]);
      setItems(paymentsResult.items);
      setSettings(settingsResult);
      setError(null);
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError && caught.status === 401) {
        clearSession(tenant);
        router.replace(`/${tenant}/${locale}/payments/login`);
        return;
      }
      setError(locale === 'en' ? 'Failed to load your fees and dues.' : 'تعذّر تحميل مستحقاتك.');
    } finally {
      setLoading(false);
    }
  }, [tenant, token, locale, router]);

  useEffect(() => {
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
        setDeclareError(
          caught instanceof ApiRequestError
            ? caught.message
            : (locale === 'en' ? 'Failed to record payment declaration.' : 'تعذّر تسجيل الدفعة.'),
        );
      } finally {
        setDeclaring(false);
        decliningRef.current = false;
      }
    },
    [tenant, token, paying, load, locale],
  );

  const payWithWhish = useCallback(
    async (paymentId: string) => {
      if (!token || payingOnlineRef.current) return;
      payingOnlineRef.current = paymentId;
      setPayingOnlineId(paymentId);
      setError(null);
      try {
        const { redirectUrl } = await startWhishCheckout(tenant, token, paymentId);
        // Navigating away: the ref is left set so the button cannot be
        // pressed again while the browser is still on this page.
        window.location.href = redirectUrl;
      } catch (caught) {
        logApiError(caught);
        setError(
          caught instanceof ApiRequestError
            ? caught.message
            : (locale === 'en' ? 'Failed to start Whish checkout.' : 'تعذّر بدء الدفع عبر Whish.'),
        );
        setPayingOnlineId(null);
        payingOnlineRef.current = null;
      }
    },
    [tenant, token, locale],
  );

  if (!token) return null;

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
            {locale === 'en' ? 'Fees & Payments' : 'الرسوم والمدفوعات'}
          </h1>
          {name ? (
            <p className="text-muted-foreground">
              {locale === 'en' ? `Welcome, ${name}` : `أهلاً ${name}`}
            </p>
          ) : null}
        </div>
        <Button
          variant="ghost"
          onClick={async () => {
            // Ended on the server too, not only forgotten here (S14).
            await signOutCitizen(tenant);
            router.push(`/${tenant}/${locale}`);
          }}
        >
          {locale === 'en' ? 'Sign Out' : 'خروج'}
        </Button>
      </header>

      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard
          label={locale === 'en' ? 'Total Dues' : 'إجمالي المستحقات'}
          value={formatLbp(unpaidTotal, locale)}
          icon={<Wallet className="size-6" aria-hidden />}
          tone={unpaidTotal > 0 ? 'text-destructive' : 'text-muted-foreground'}
          loading={loading}
        />
        <SummaryCard
          label={locale === 'en' ? 'Earliest Due Date' : 'أقرب موعد استحقاق'}
          value={nextDue ? formatDate(nextDue) : '—'}
          icon={<CalendarClock className="size-6" aria-hidden />}
          loading={loading}
        />
        <SummaryCard
          label={locale === 'en' ? 'Total Paid' : 'إجمالي المسدّد'}
          value={formatLbp(paidTotal, locale)}
          icon={<BadgeCheck className="size-6" aria-hidden />}
          tone="text-success"
          loading={loading}
        />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          {locale === 'en' ? 'My Fee Invoices' : 'مطالباتي'}
        </h2>

        {loading ? (
          <p className="text-muted-foreground">
            {locale === 'en' ? 'Loading…' : 'جارٍ التحميل…'}
          </p>
        ) : null}

        {!loading && items.length === 0 ? (
          <Card>
            <CardContent className="space-y-2 p-8 text-center">
              <CheckCircle2 className="mx-auto size-8 text-success" aria-hidden />
              <p className="text-lg font-medium">
                {locale === 'en' ? 'No outstanding fees on file.' : 'لا توجد رسوم مستحقة عليك.'}
              </p>
              <p className="text-sm text-muted-foreground">
                {locale === 'en'
                  ? 'Any newly issued fees by the municipality will appear here.'
                  : 'ستظهر هنا أي رسوم تصدرها البلدية لاحقاً.'}
              </p>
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
                      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="size-3.5" aria-hidden />
                          {locale === 'en' ? 'Due ' : 'استحقاق '}
                          {formatDate(item.dueDate)}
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

                  {/* A note on a refused claim is about paying; a cancelled bill takes no payment. */}
                  {item.reviewNote && item.paymentStatus !== 'PAID' && !cancelled ? (
                    <Alert variant="destructive" icon={XCircle}>
                      {item.reviewNote}
                    </Alert>
                  ) : null}

                  {item.paymentStatus === 'PENDING_REVIEW' ? (
                    <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                      {locale === 'en'
                        ? 'Your payment declaration was received. A staff member will confirm it after verifying the transfer.'
                        : 'تم استلام إبلاغك بالدفع. سيؤكّده موظف البلدية بعد التحقق من وصول المبلغ.'}
                    </p>
                  ) : null}

                  {cancelled ? (
                    <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                      {writtenOff
                        ? tCitizen('writtenOff')
                        : locale === 'en'
                          ? 'The municipality cancelled this charge. Nothing is owed on it.'
                          : 'ألغت البلدية هذه المطالبة، ولا مبلغ مستحقاً عليها.'}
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
                            {locale === 'en' ? 'Pay with Whish' : 'ادفع عبر Whish'}
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => setPaying(item)}>
                            <Wallet className="size-4" aria-hidden />
                            {locale === 'en' ? 'Other Methods' : 'طرق أخرى'}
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

      <PayDialog
        payment={paying}
        settings={settings}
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
