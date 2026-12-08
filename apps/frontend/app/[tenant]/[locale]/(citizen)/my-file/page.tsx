'use client';

import { billOwesNothing } from '@mechanization/shared-schemas';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BadgeCheck, Building2, FileQuestion, History, LogOut, MessageSquareWarning, Wallet } from 'lucide-react';
import { usePortalFeatureShown } from '@/lib/portal-features';
import { ApiRequestError, getMyPayments, getMySummary, logApiError, startWhishCheckout } from '@/lib/api-client';
import type { CitizenPaymentItem, MyCitizenSummary } from '@/lib/api-client';
import { useCitizenSession } from '@/lib/use-citizen-session';
import { readView } from '@/lib/read-view';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { citizenPaymentTotals, isSettled } from '@/lib/citizen-payments';
import { formatLbp } from '@/lib/currency';
import { ONLINE_PAYMENT_OPEN } from '@/lib/online-payment';
import { flagFieldLabel } from '@/lib/field-flags';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StatItem, StatStrip } from '@/components/ui/stat-strip';
import { MyRequests } from '@/components/citizen/my-requests';
import { PaymentList } from '@/components/citizen/my-file/payment-list';
import { ProfileCard } from '@/components/citizen/my-file/profile-card';
import { PropertyRow } from '@/components/citizen/my-file/property-row';
import { MyCredits } from '@/components/citizen/my-file/my-credits';
import { PriorHolderDebtList } from '@/components/prior-holder-debts';
import { signOutCitizen } from '@/lib/citizen-sign-out';

/**
 * ملفّي — a citizen's whole record on one page.
 *
 * Everything a citizen needs from the municipality, in the order they ask for
 * it: who they are, what they owe, anything the office wrote back to them, the
 * bills still open, the ones settled, and the properties in their name.
 *
 * Purely a *view*. It carries no way in — the landing page owns that, and a
 * visitor arriving here without a session is sent back to it. Holding a second
 * sign-in form here would mean two sets of rules for one act, and the citizen
 * who typed the URL directly would meet the stricter one, which is backwards.
 *
 * Declaring a payment stays on `/payments`, next to the Whish instructions it
 * needs. This page reports; that one acts. While online payment is paused
 * (`lib/online-payment.ts`, open-decisions §21) the open bills carry no
 * «ادفع عبر Whish»: they say so, and link to `/payments` for where and how to pay.
 */
export default function MyFilePage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string }>;
}) {
  const { tenant, locale } = use(params);
  const router = useRouter();
  const base = `/${tenant}/${locale}`;
  const t = useTranslations('myFile.page');
  // What the platform has switched off is not drawn (D3-201): bills and what is owed follow Fees, «طلباتي» Requests.
  const feesShown = usePortalFeatureShown('fees');
  const requestsShown = usePortalFeatureShown('requests');
  const tPay = useTranslations('onlinePayment');

  const tProfile = useTranslations('myFile.profile');
  const tPrior = useTranslations('priorHolderDebts');

  /**
   * The way in is the landing page, not this one.
   *
   * This page used to carry its own رقم مرجعي + phone form. Now that the front
   * door asks for the reference and nothing else, a second form here would be a
   * second set of rules for the same act — and the one a citizen reached by
   * typing the URL directly would be the stricter of the two, which is exactly
   * backwards. A visitor with no citizen session, or one whose session ended
   * (a 401 here or in «طلباتي»), goes back to it (`useCitizenSession`).
   */
  const { token, endIfSignedOut } = useCitizenSession(tenant, base);
  /** The file and its bills, once read; undefined until the first answer (PAGE-16). */
  const [data, setData] = useState<{ summary: MyCitizenSummary; payments: CitizenPaymentItem[] } | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  /** The read never reached the server: its remedy is the connection, not the file. */
  const [offline, setOffline] = useState(false);
  /** A Whish checkout that could not start: that press's failure, not the page's read. */
  const [actionError, setActionError] = useState<string | null>(null);
  /** The words of a failed read, outside the read's callback so it depends on them and not on the translator. */
  const loadFailed = t('loadFailed');
  const [payingId, setPayingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Checked and set synchronously, so a double-click cannot both pass
  // `payingId`'s stale read before React re-renders (SUBMIT-05).
  const payingRef = useRef<string | null>(null);
  /** «خروج» ends the session on the server: one press, and the page leaves (it never fails, `signOutCitizen`). */
  const signingOutRef = useRef(false);

  /** Copies the رقم مرجعي — the one thing a citizen is asked to quote. */
  const copyReference = useCallback((value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }, []);

  /*
    A failed read is the page's answer — an error and a retry, never a file with «0 owed» and «ملفّك مسدَّد بالكامل»
    drawn from nothing (STA-1, PAGE-16).
  */
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [summaryResult, paymentsResult] = await Promise.all([
        getMySummary(tenant, token),
        getMyPayments(tenant, token),
      ]);
      setData({ summary: summaryResult, payments: paymentsResult.items });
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

  /** The read again, from its own wait: the error is cleared first, so the page shows it is reading. */
  const retry = useCallback(() => {
    setError(null);
    void load();
  }, [load]);

  // Ended on the server too, not only forgotten here (S14).
  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    await signOutCitizen(tenant);
    router.replace(base);
  }, [tenant, base, router]);

  const payWithWhish = useCallback(
    async (paymentId: string) => {
      if (!token || payingRef.current) return;
      payingRef.current = paymentId;
      setPayingId(paymentId);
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
        setPayingId(null);
        payingRef.current = null;
      }
    },
    [tenant, token, endIfSignedOut, t],
  );

  if (!token) return null;

  const view = readView(data, error);
  if (view.state === 'loading') return <LoadingState fullHeight label={t('loading')} />;
  if (view.state === 'failed') {
    return (
      <div className="space-y-2">
        <ErrorState description={view.error} offline={offline} onRetry={retry} />
        <div className="flex justify-center">
          <Button variant="outline" onClick={signOut}>
            <LogOut className="size-4" aria-hidden />
            {tProfile('signOut')}
          </Button>
        </div>
      </div>
    );
  }
  const { summary, payments } = view.data;

  // A bill the municipality cancelled or wrote off is not owed, and takes no payment.
  const outstanding = payments.filter((payment) => !isSettled(payment) && !billOwesNothing(payment.paymentStatus));
  const settled = payments.filter(isSettled);
  const notes = payments.filter((payment) => payment.reviewNote);
  /*
    What is owed and what was paid, by the portal's one rule — the payments
    page sums the same bills the same way. A bill whose reported transfer
    waits for a clerk is listed below with its status and is not counted as
    owed. The summary's `outstandingTotal` counts it, so the two pages told
    one citizen two totals (review of PR #113).
  */
  const totals = citizenPaymentTotals(payments);

  return (
    <div className="space-y-6">
      {actionError ? (
        <Alert variant="destructive" live="alert">
          {actionError}
        </Alert>
      ) : null}

      <ProfileCard summary={summary} locale={locale} copied={copied} copyReference={copyReference} signOut={signOut} />

      {/* ── What is owed, at a glance ── */}
      {feesShown ? (
        <StatStrip>
          <StatItem
            label={t('amountDue')}
            value={formatLbp(totals.outstanding, locale)}
            className={totals.outstanding > 0 ? 'text-destructive' : 'text-success'}
          />
          <StatItem
            label={t('settled')}
            value={formatLbp(totals.paid, locale)}
            className="text-success"
          />
          <StatItem
            label={t('overdue')}
            value={formatLbp(summary?.fees.overdueTotal ?? 0, locale)}
            hint={
              (summary?.fees.overdueCount ?? 0) > 0
                ? t('overdueCount', { count: summary?.fees.overdueCount ?? 0 })
                : t('noOverdueClaims')
            }
            className={(summary?.fees.overdueTotal ?? 0) > 0 ? 'text-destructive' : undefined}
          />
        </StatStrip>
      ) : null}

      {/*
        ── What the municipality could not establish ──

        Above the bills, because it is the only block on this page the reader
        can actually resolve, and resolving it is usually free. An officer marks
        a field «غير مؤكَّد» when they could not establish it at the door — a
        phone nobody answered with, a رقم عقار nobody at home knew — and it then
        sits in «يتطلب مراجعة» until somebody supplies it. The person who can
        supply it is reading this page.

        Field names only. The reason each was flagged is a note one officer left
        the next about a household, and it is neither addressed to them nor
        always a thing to read back to them.
      */}
      {summary?.unestablishedFields?.length ? (
        <Card className="border-warning/50 ring-1 ring-warning/20">
          <CardHeader className="border-b">
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileQuestion className="size-5 text-warning" aria-hidden />
              {t('incompleteTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 p-4 sm:p-5">
            <p className="text-sm text-muted-foreground">
              {t('incompleteHint')}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {summary.unestablishedFields.map((path) => (
                <li
                  key={path}
                  className="rounded-md border border-warning/30 bg-warning/5 px-2 py-1 text-xs font-medium"
                >
                  {flagFieldLabel(path, locale)}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* ── Notes from the municipality ── */}
      {feesShown && notes.length > 0 ? (
        <Card className="border-warning/50 ring-1 ring-warning/20">
          <CardHeader className="border-b">
            <CardTitle className="flex items-center gap-2 text-lg">
              <MessageSquareWarning className="size-5 text-warning" aria-hidden />
              {t('notesTitle')}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul className="divide-y">
              {notes.map((payment) => (
                <li key={payment.id} className="space-y-1 p-4">
                  <p className="text-sm font-medium">{payment.title}</p>
                  <p className="text-sm text-muted-foreground">{payment.reviewNote}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* ── Requests and certificates: what they asked the municipality for ── */}
      {requestsShown ? <MyRequests tenant={tenant} locale={locale} token={token} base={base} onSignedOut={endIfSignedOut} /> : null}

      {feesShown ? (
        <>
          {/* ── Bills still open ── */}
          <PaymentList
            title={t('outstandingTitle')}
            icon={Wallet}
            items={outstanding}
            empty={t('outstandingEmpty')}
            onPay={ONLINE_PAYMENT_OPEN ? payWithWhish : undefined}
            payingId={payingId}
            locale={locale}
            footer={
              ONLINE_PAYMENT_OPEN ? undefined : (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
                  <p className="text-sm text-muted-foreground">{tPay('paused')}</p>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`${base}/payments`}>
                      <Wallet className="size-4" aria-hidden />
                      {tPay('howToPay')}
                    </Link>
                  </Button>
                </div>
              )
            }
          />

          {/*
            ── «ديون على الوحدة من مالك سابق» (D15, BF-14): owed on their flats by whoever held
            them before. Not theirs and not in the totals above; the API names nobody here (O2). ──
          */}
          {summary?.priorHolderDebts && summary.priorHolderDebts.length > 0 ? (
            <Card>
              <CardHeader className="border-b">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <History className="size-5" aria-hidden />
                  {tPrior('title')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1 p-4">
                <p className="text-sm text-muted-foreground">{tPrior('portalHint')}</p>
                <PriorHolderDebtList debts={summary.priorHolderDebts} />
              </CardContent>
            </Card>
          ) : null}

          {/* ── «رصيدك الدائن» (0131, BF-74): what the municipality holds for them after a paid charge was lowered. ── */}
          <MyCredits tenant={tenant} token={token} onSignedOut={endIfSignedOut} />

          {/* ── Bills settled ── */}
          <PaymentList
            title={t('settledTitle')}
            icon={BadgeCheck}
            items={settled}
            empty={t('settledEmpty')}
            locale={locale}
          />
        </>
      ) : null}

      {/* ── What is registered in their name ── */}
      <Card>
        <CardHeader className="border-b">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Building2 className="size-5" aria-hidden />
            {t('propertiesTitle')}{' '}
            {summary ? `(${summary.properties.length})` : ''}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {!summary || summary.properties.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              {t('propertiesEmpty')}
            </p>
          ) : (
            <ul className="divide-y">
              {summary.properties.map((property) => (
                <PropertyRow key={property.id} property={property} locale={locale} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="pb-4 text-center text-sm text-muted-foreground">
        {t('inquiries')}
      </p>
    </div>
  );
}
