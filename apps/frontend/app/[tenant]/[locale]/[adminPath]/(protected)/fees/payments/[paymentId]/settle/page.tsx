'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Ban, Banknote, Loader2, RotateCcw } from 'lucide-react';
import {
  ApiRequestError,
  getCitizenProfile,
  logApiError,
  settlePayment,
} from '@/lib/api-client';
import type { CitizenProfile } from '@/lib/api-client';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { thirdPartyPayerId } from '@/lib/third-party-payer';
import { PAYMENT_SETTLE_ROLES, hasRole } from '@/lib/staff-roles';
import { formatLbp, formatTypedAmount } from '@/lib/currency';
import { PaymentReceipt, type RecordedMovement } from '@/components/admin/payment-receipt';
import { heldKey, keyIsSpent, spendKey } from '@/lib/request-id';
import { defaultPayer } from '@/lib/shared-bill-payer';
import { Alert } from '@/components/ui/alert';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { useToast } from '@/components/ui/toast';
import { receiptPayment, type Method, type SettleResult } from '@/components/admin/fees/settle/settle-model';
import { SettleFields } from '@/components/admin/fees/settle/settle-fields';
import { SettleSummary } from '@/components/admin/fees/settle/settle-summary';
import { useSettleReads } from '@/components/admin/fees/settle/use-settle-reads';
import { ApplyCreditOffer } from '@/components/admin/fees/credits/apply-credit-offer';

/**
 * «تسجيل دفعة» — one bill settled at the counter, in cash, by Whish, or as a
 * collector's round.
 *
 * ## Once the server has answered, the page is done
 *
 * Settling and printing are two reads, and only the first moves money. When
 * `settlePayment` resolves the page enters its success state and stays there:
 * the form is locked, the in-flight guard is never released and the retry key
 * is never renewed, so nothing on the page can take the money a second time.
 * The receipt is built from what the server returned (`recorded`: its RCP
 * number, its moment, its amounts) and the citizen's file, which is read after.
 * If that read fails, the page says the payment is recorded under its RCP
 * number and that the full receipt could not be loaded, and offers to read the
 * file again — never to pay again. Folding the two into one `try` is what made
 * a throttled profile read re-enable a payment that had already been taken.
 *
 * ## The retry key
 *
 * One per bill (STA-4, `keyIsSpent`), held in `lib/request-id.ts` as
 * `settle:<paymentId>` — the citizen cash page settles the same bill and holds
 * the same key — so it outlives this page: a reload of the page's own reads, a
 * trip away and back. Kept across every failure and every edit, because a
 * refusal proves only that *this* attempt took nothing. The server binds the key
 * to its act (finance audit B6): this bill, the method, the collector, the
 * reference and the amount. A retry after a lost answer that sends all of them
 * again is answered with the first receipt, and the page says so (`replayed`);
 * one that changed any of them is refused (`PAYMENT_IDEMPOTENCY_KEY_REUSED`)
 * rather than answered as if the form's figure had been taken. It is spent on a
 * 2xx, so the next payment on the bill is a new act, and on a refusal
 * `keyIsSpent` names — that one, and `TRANSACTION_ALREADY_REVERSED`, an earlier
 * receipt that has been reversed since. Either says the bill moved after it
 * was loaded, so it is read again before the button is released (`rereadBill`).
 *
 * ## PAGE-11 (cleanup sprint, 2026-12-01)
 *
 * The reads are `useSettleReads` (`useStaffQuery`; they were one `load()` in an effect) and the form is seeded from
 * the bill once, so a re-read never rewrites what the clerk typed; the form and the summary are
 * `components/admin/fees/settle/`. Money moved under the key marks the register, its figures and «سجل العمليات»
 * stale, so they are read again when next opened instead of showing the bill as it was. Under a net written first
 * (`lib/page-11-settle.test.ts`) that drives the key and the success state.
 */
export default function SettlePaymentPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string; paymentId: string }>;
}) {
  const { tenant, locale, adminPath, paymentId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const t = useTranslations('counterPayment');
  const base = `/${tenant}/${locale}/${adminPath}`;

  const staff = useStaffSession(tenant, base);
  // Settling is the money roles' (`PAYMENT_SETTLE_ROLES`, as the route): anyone else reaching this
  // address — «مشاهد فقط» typing it in — is sent back to the fees screen rather than shown a form the
  // server refuses, and given no token meanwhile.
  const staffUser = staff.user;
  const maySettle = staffUser === null ? null : hasRole(PAYMENT_SETTLE_ROLES, staffUser.role);
  const token = maySettle ? staff.token : null;
  /**
   * A collector (finance audit B1; the owner's decision of 2026-10-12) records
   * cash as his own collection or a Whish transfer — never cash into the safe,
   * never another collector (the server refuses both with
   * `COLLECTOR_CANNOT_SELECT_METHOD`). So he is offered those two methods, and
   * «عبر المحصّل» is himself, shown rather than chosen: no staff list is read,
   * which his role may not read anyway.
   */
  const selfCollector = staffUser?.role === 'COLLECTOR';

  const reads = useSettleReads({ tenant, base, token, paymentId, locale, selfCollector });
  const { rereadBill, billStale, collectors, collectorsFailed, municipalityName, settings } = reads;
  const payment = reads.view.state === 'ready' ? reads.view.data : null;

  /*
    A previous holder's debt paid by the owner who holds the unit today (D15), opened from the owner's file with `?payer=`: the
    debt stays the bill's citizen's, the payment is recorded as paid by this file's person, and the receipt names both. His file is
    read so the screen and the receipt can say who he is, and the press waits for it. A shared unit bill chooses its payer apart.
  */
  const tThird = useTranslations('counterPayment.thirdParty');
  const tCredit = useTranslations('credits.apply');
  const payerParam = useSearchParams().get('payer');
  const thirdPartyId = payment && !payment.sharedUnit ? thirdPartyPayerId(payerParam, payment.citizenId) : null;
  const thirdPartyFile = useStaffQuery({
    queryKey: ['citizen-profile', tenant, thirdPartyId],
    queryFn: (tok) => getCitizenProfile(tenant, tok, thirdPartyId!),
    tenant,
    base,
    token: thirdPartyId ? token : null,
    errorMessage: t('payerFileFailed'),
  });

  // Form State
  const [method, setMethod] = useState<Method>('CASH');
  const [reference, setReference] = useState('');
  const [collectedById, setCollectedById] = useState('');
  /** On a shared unit bill (0099): which of its debtors is paying — required, and named on the receipt. */
  const [paidBy, setPaidBy] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  /** What the server recorded. Once set, the page is in its success state for good. */
  const [settled, setSettled] = useState<SettleResult | null>(null);
  /** The citizen's file for the receipt, read after the money moved; its own failure is its own. */
  const [citizen, setCitizen] = useState<CitizenProfile | null>(null);
  const [receiptState, setReceiptState] = useState<'idle' | 'loading' | 'failed'>('idle');
  const [receiptOpen, setReceiptOpen] = useState(false);

  /*
    Double submission (STA-4): `submitting` disables the button a render too
    late for a fast second press, so a ref stops it synchronously. See the
    component's doc comment for the retry key.
  */
  const inFlight = useRef(false);
  const keyScope = `settle:${paymentId}` as const;

  useEffect(() => {
    if (maySettle === false) router.replace(`${base}/fees`);
  }, [maySettle, base, router]);

  // A collector is himself, from the start: the method and the collector are his.
  useEffect(() => {
    if (!selfCollector || !staffUser) return;
    setMethod('COLLECTOR');
    setCollectedById(staffUser.id);
  }, [selfCollector, staffUser]);

  /*
    Seeded from the bill's first answer only. A re-read — after a refusal, or a
    refocus — must not refill the amount with the new balance: that would offer
    the clerk a second payment the citizen never made. What was typed is judged
    against the bill as it now stands.
  */
  const seeded = useRef(false);
  useEffect(() => {
    if (!payment || seeded.current) return;
    seeded.current = true;
    setAmount(formatTypedAmount(String(Math.round(payment.remaining)), 0));
    // No file opened this bill: a shared one starts on the unit's «مالك مسؤول», if it names one.
    setPaidBy((chosen) => chosen || defaultPayer(payment.sharedDebtors ?? []));
  }, [payment]);

  /**
   * Reads the citizen's file for the receipt. Called once the money has moved,
   * and again from «أعد تحميل الوصل» if it failed; it never touches the payment.
   */
  const loadReceipt = useCallback(
    async (citizenId: string) => {
      if (!token) return;
      setReceiptState('loading');
      try {
        const profile = await getCitizenProfile(tenant, token, citizenId);
        setCitizen(profile);
        setReceiptState('idle');
        setReceiptOpen(true);
      } catch (caught) {
        logApiError(caught);
        setReceiptState('failed');
      }
    },
    [tenant, token],
  );

  /** Money moved: the register, its figures and «سجل العمليات» are read again when next opened. */
  const markLedgersStale = useCallback(() => {
    for (const key of ['fees-payments', 'fees-context', 'transactions']) {
      void queryClient.invalidateQueries({ queryKey: [key, tenant], refetchType: 'inactive' });
    }
  }, [queryClient, tenant]);

  if (reads.view.state === 'loading') {
    return (
      <div className="w-full px-4 sm:px-6 lg:px-8">
        <LoadingState fullHeight />
      </div>
    );
  }

  if (!payment) {
    // Not read (with the reason and a retry), or read and not there: a 404 is an answer.
    return (
      <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-12 sm:px-6">
        <ErrorState
          offline={reads.offline}
          description={reads.view.state === 'failed' ? reads.view.error : t('notFound')}
          onRetry={reads.refetchBill}
        />
        <div className="flex justify-center">
          <Link
            href={`${base}/fees`}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
            {t('backToFees')}
          </Link>
        </div>
      </div>
    );
  }

  const received = Number(amount.replace(/\D/g, '')) || 0;
  const isWhish = method === 'WHISH_MONEY';
  const isCollector = method === 'COLLECTOR';
  const missingReference = isWhish && reference.trim() === '';
  const missingCollector = isCollector && collectedById === '';
  // A shared unit bill is paid by one of its debtors, named (the server refuses it otherwise).
  const shared = Boolean(payment.sharedUnit);
  const missingPayer = shared && paidBy === '';
  const tooMuch = received > payment.remaining;
  const payerPending = thirdPartyId !== null && !thirdPartyFile.data;
  const valid = received > 0 && !tooMuch && !missingReference && !missingCollector && !missingPayer && !payerPending;
  /** Whose file the receipt is rebuilt from: the bill's citizen, or the debtor who paid a shared bill. */
  const receiptFile = payment.citizenId ?? (shared && paidBy !== '' ? paidBy : null);
  const isPartial = received > 0 && received < payment.remaining;
  /** The money has moved: nothing on the page may move it again. */
  const locked = settled !== null;
  /** What the bill stands at: the server's figures once it has answered, the loaded bill before. */
  const paidSoFar = settled ? settled.paidAmount : payment.paidAmount;
  const stillDue = settled ? settled.remaining : payment.remaining;
  /**
   * Who may be named as the collector: active staff who can hold cash. «مشاهد
   * فقط» cannot (the server refuses a VIEWER with `COLLECTOR_NOT_FOUND`), so the
   * picker does not offer one.
   */
  const pickable = collectors.filter((candidate) => candidate.isActive && candidate.role !== 'VIEWER');

  const submit = async () => {
    if (!token || !valid || locked || billStale || inFlight.current) return;
    inFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);

    let result: SettleResult;
    try {
      result = await settlePayment(tenant, token, payment.id, {
        method,
        amount: received,
        whishTransactionRef: isWhish ? reference.trim() : undefined,
        collectedById: isCollector ? collectedById : undefined,
        paidByCitizenId: shared ? paidBy : (thirdPartyId ?? undefined),
        note: note.trim() || undefined,
        clientRequestId: heldKey(tenant, keyScope),
        /*
          What this page shows: the sum as typed, which is all it credits, and no
          change — a sum in one currency hands nothing back. The server refuses
          the press when its lock reads another balance (finding F18).
        */
        expected: { credit: received, change: 0 },
      });
    } catch (caught) {
      logApiError(caught);
      setSubmitError(failureText(caught));
      // A key whose act exists is spent; every other failure keeps it, so a retry is answered from the first.
      if (keyIsSpent(caught)) {
        spendKey(tenant, keyScope);
        // Money moved under the key: the treasury's figures are behind it, and the bill on screen too.
        void queryClient.invalidateQueries({ queryKey: ['treasury', tenant] });
        markLedgersStale();
        // Held (`inFlight`, `submitting`) until the bill is read again, so the next press meets its balance.
        await rereadBill(token);
      } else if (caught instanceof ApiRequestError && caught.code === 'PAYMENT_FIGURES_CHANGED') {
        // Nothing was written and the key is kept: the bill moved since it was read, so read it again first.
        await rereadBill(token);
      }
      inFlight.current = false;
      setSubmitting(false);
      return;
    }

    // Recorded. `inFlight` stays held and the page is done; the next payment on this bill is a new act.
    spendKey(tenant, keyScope);
    setSettled(result);
    setSubmitting(false);
    // Cash, a Whish transfer or a collector's custody just moved: every treasury balance read before it is stale.
    void queryClient.invalidateQueries({ queryKey: ['treasury', tenant] });
    // A municipal request's fee may be this bill: its queue and panel, reached back from here, read it again.
    void queryClient.invalidateQueries({ queryKey: ['requests', tenant] });
    markLedgersStale();
    if (result.replayed) {
      // Over the receipt, which opens next: the first receipt stands, as first recorded.
      toast.warning(t('replayedTitle', { number: result.receiptNumber }), {
        description: t('replayedBody', { amount: formatLbp(result.received, locale) }),
      });
    }
    // Rebuilt from a file: the citizen's, or on a shared unit bill (0099) the debtor who paid.
    if (receiptFile) await loadReceipt(receiptFile);
  };

  /** The words for a failed press: the localised text for the code (TXT-6), or this page's own for an earlier receipt. */
  const failureText = (caught: unknown): string => {
    if (caught instanceof ApiRequestError) {
      const number = caught.payload.params?.receiptNumber;
      if (number && caught.code === 'TRANSACTION_ALREADY_REVERSED') return t('earlierReversed', { number: String(number) });
      if (number && caught.code === 'PAYMENT_IDEMPOTENCY_KEY_REUSED') return t('earlierRecorded', { number: String(number) });
      return caught.message;
    }
    return t('failed');
  };

  /*
    The receipt the server just wrote — its RCP number and its moment — never
    the bill's reference and today's date (decree 5595/1982 art. 16: the
    receipt handed over is the numbered one).
  */
  const recorded: RecordedMovement | null = settled
    ? {
        receiptNumber: settled.receiptNumber,
        occurredAt: settled.occurredAt,
        received: settled.received,
        remaining: settled.remaining,
        changeGiven: settled.changeGiven,
        tender: null,
        method,
      }
    : null;
  const printable =
    settled && citizen
      ? receiptPayment(
          payment,
          citizen.payments.find((row) => row.id === payment.id),
          settled,
          method,
        )
      : null;

  /*
    A bill the manager cancelled takes no payment (`PAYMENT_BILL_CANCELLED`). It
    is said so, with his reason, as the citizen cash page says it — not shown as
    a form with nothing due and a button that stays off without a word.
  */
  if (payment.paymentStatus === 'WRITTEN_OFF' && !settled) {
    // Written off on a council decision («شطب», 0107): it takes no payment (`PAYMENT_BILL_WRITTEN_OFF`).
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <HeaderBackLink fallbackHref={`${base}/fees`} label={t('back')} />
        <PageHeader icon={Banknote} title={t('title')} />
        <EmptyState
          icon={Ban}
          title={t('writeOff.writtenOffTitle')}
          description={payment.writeOff?.reason ?? t('writeOff.writtenOffBody')}
        />
      </div>
    );
  }

  if (payment.paymentStatus === 'CANCELLED' && !settled) {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <HeaderBackLink fallbackHref={`${base}/fees`} label={t('back')} />
        <PageHeader icon={Banknote} title={t('title')} />
        <EmptyState
          icon={Ban}
          title={t('cancelBill.cancelledTitle')}
          description={payment.cancellationReason ?? t('cancelBill.cancelledBody')}
        />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={`${base}/fees`} label={t('back')} />

      <PageHeader
        icon={Banknote}
        title={t('title')}
        actions={
          <Badge variant="outline" className="px-3 py-1 text-sm font-semibold">
            {t('remainingBadge', { amount: formatLbp(settled ? settled.remaining : payment.remaining, locale) })}
          </Badge>
        }
      />

      {/* The success state: what was recorded, and the receipt — reopened, or read again if it failed. */}
      {settled ? (
        <Alert
          variant={settled.replayed || receiptState === 'failed' ? 'warning' : 'success'}
          live="status"
          title={
            receiptState === 'failed'
              ? t('receiptFailedTitle', { number: settled.receiptNumber })
              : settled.replayed
                ? t('replayedTitle', { number: settled.receiptNumber })
                : t('recordedTitle', { number: settled.receiptNumber })
          }
        >
          <div className="space-y-2">
            {settled.replayed ? (
              <p>{t('replayedBody', { amount: formatLbp(settled.received, locale) })}</p>
            ) : null}
            {receiptState === 'failed' ? <p>{t('receiptFailedBody')}</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              {/* Reads the citizen's file again, for the receipt only: the payment is not touched. */}
              {receiptState !== 'idle' && receiptFile ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={receiptState === 'loading'}
                  onClick={() => void loadReceipt(receiptFile)}
                >
                  {receiptState === 'loading' ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <RotateCcw className="size-4" aria-hidden />
                  )}
                  {receiptState === 'loading' ? t('loadingReceipt') : t('retryReceipt')}
                </Button>
              ) : null}
              <Button asChild size="sm" variant="ghost">
                <Link href={`${base}/fees`}>{t('backToFees')}</Link>
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      {/* «استعمال الرصيد الدائن» (0131, BF-74): the citizen's credit offered before anything is collected. */}
      {payment.citizenId && !settled ? (
        <ApplyCreditOffer
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          citizenId={payment.citizenId}
          bill={{ ...payment, shared: Boolean(payment.sharedUnit) }}
          disabled={submitting}
          onApplied={async (result) => {
            toast.success(tCredit('done', { amount: formatLbp(result.applied, locale) }));
            // What is left is what the clerk now collects: the amount starts from it again.
            setAmount(formatTypedAmount(String(Math.round(result.remaining)), 0));
            void queryClient.invalidateQueries({ queryKey: ['fees', tenant] });
            if (token) await rereadBill(token);
          }}
        />
      ) : null}

      {submitError ? (
        <Alert variant="destructive" live="alert">
          {submitError}
        </Alert>
      ) : null}

      {/* The bill moved and could not be read again: the button stays off until it is. */}
      {billStale && token ? (
        <RefreshFailedAlert title={t('billStale')} message={t('loadError')} onRetry={() => void rereadBill(token)} />
      ) : null}

      {/* A background re-read (a refocus) that failed: the bill as last read stays, and the press is judged by it. */}
      {!billStale && reads.view.state === 'ready' && reads.view.refreshFailed ? (
        <RefreshFailedAlert message={reads.view.refreshFailed} onRetry={reads.refetchBill} />
      ) : null}

      {thirdPartyId ? (
        thirdPartyFile.error && !thirdPartyFile.data ? (
          <Alert variant="destructive" live="alert">
            {thirdPartyFile.error}
          </Alert>
        ) : (
          <Alert variant="info" title={tThird('title')}>
            <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-3">
              <dt className="text-muted-foreground">{tThird('debtor')}</dt>
              <dd className="font-medium">{payment?.citizenName ?? '—'}</dd>
              <dt className="text-muted-foreground">{tThird('payer')}</dt>
              <dd className="font-medium">{thirdPartyFile.data ? thirdPartyFile.data.fullName : tThird('reading')}</dd>
            </dl>
            <p className="mt-2 text-xs">{tThird('note')}</p>
          </Alert>
        )
      ) : null}

      {/*
        One fieldset around the form, so the success state locks every control
        at once — the method, the amount, the note and the button.
      */}
      <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
        {/* Full Page Width 2-Column Equal-Height Grid */}
        <div className="grid gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* The form controls (8 of 12 columns). */}
          <div className="h-full lg:col-span-8">
            <SettleFields
              locale={locale}
              method={method}
              setMethod={setMethod}
              selfCollector={selfCollector}
              reference={reference}
              setReference={setReference}
              missingReference={missingReference}
              collectedById={collectedById}
              setCollectedById={setCollectedById}
              collectorsFailed={collectorsFailed}
              pickable={pickable}
              shared={shared}
              sharedDebtors={payment.sharedDebtors ?? []}
              paidBy={paidBy}
              setPaidBy={setPaidBy}
              locked={locked}
              amount={amount}
              setAmount={setAmount}
              received={received}
              remaining={payment.remaining}
              tooMuch={tooMuch}
              isPartial={isPartial}
              note={note}
              setNote={setNote}
            />
          </div>

          {/* The summary and the button (4 of 12 columns). */}
          <div className="h-full lg:col-span-4">
            <SettleSummary
              payment={payment}
              locale={locale}
              settled={settled}
              locked={locked}
              paidSoFar={paidSoFar}
              stillDue={stillDue}
              valid={valid}
              received={received}
              method={method}
              submitting={submitting}
              billStale={billStale}
              onSubmit={() => void submit()}
            />
          </div>
        </div>
      </fieldset>

      {/* The receipt; closing it goes back to the fees screen. */}
      <PaymentReceipt
        open={receiptOpen && printable !== null}
        onOpenChange={(next) => {
          if (!next) {
            setReceiptOpen(false);
            router.push(`${base}/fees`);
          }
        }}
        tenant={tenant}
        // Only the money roles reach this page (`PAYMENT_SETTLE_ROLES`), each of them a working role.
        canSend
        citizen={citizen ?? ({} as CitizenProfile)}
        payment={printable}
        paidBy={thirdPartyFile.data ? { name: thirdPartyFile.data.fullName, phone: thirdPartyFile.data.phone } : null}
        municipalityName={municipalityName}
        governorate={settings?.governorate}
        councilDecisionRef={settings?.councilDecisionRef}
        district={settings?.district}
        contactPhone={settings?.contactPhone}
        officeWhatsapp={settings?.whatsappNumber}
        recorded={recorded}
        locale={locale}
      />
    </div>
  );
}
