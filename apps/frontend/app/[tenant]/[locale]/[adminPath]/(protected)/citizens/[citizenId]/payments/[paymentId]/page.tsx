'use client';

import { use, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Banknote,
  Eraser,
} from 'lucide-react';
import {
  canOverrideCashRules,
  cancelBillSchema,
  getLabels,
  municipalToday,
} from '@mechanization/shared-schemas';
import {
  cancelBill,
  type CancelBillResult,
  type CitizenProfile,
  type CitizenProfilePayment,
  getCitizenProfile,
  getMunicipalitySettings,
  getTenantConfig,
  logApiError,
  type PaymentLedgerEntry,
} from '@/lib/api-client';
import { receiptOfEntry } from '@/lib/bill-receipts';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { formatDate } from '@/lib/dates';
import { formatLbp } from '@/lib/currency';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { PaymentReceipt, type RecordedMovement } from '@/components/admin/payment-receipt';
import { BillReceipts } from '@/components/admin/finance/bill-receipts';
import { WriteOffBillDialog } from '@/components/admin/fees/write-off-bill-dialog';
import { ArrearsBillMark, useArrearsPropertyText } from '@/components/arrears-bill-mark';
import { BillChargeLines, ChargeUnitPlace } from '@/components/bill-charge-lines';
import { writableCharges } from '@/lib/charge-write-off';
import type { BillChargeLine } from '@mechanization/shared-schemas';
import { ApplyCreditOffer } from '@/components/admin/fees/credits/apply-credit-offer';
import { FineBillMark } from '@/components/fine-bill-mark';
import {
  BILL_CANCEL_ROLES,
  BILL_WRITE_OFF_ROLES,
  CASH_COUNTER_ROLES,
  PAYMENT_SETTLE_ROLES,
  REQUEST_READ_ROLES,
  hasRole,
} from '@/lib/staff-roles';
import { useSharedBillPayer } from '@/components/admin/cash-payment/use-shared-bill-payer';
import { useCashTender } from '@/components/admin/cash-payment/use-cash-tender';
import { useCashSubmit } from '@/components/admin/cash-payment/use-cash-submit';
import { CashFormCard } from '@/components/admin/cash-payment/cash-form-card';
import { CashSummaryCard } from '@/components/admin/cash-payment/cash-summary-card';
import { CancelBillDialog } from '@/components/admin/cash-payment/cancel-bill-dialog';
import { cashBillNotice } from '@/components/admin/cash-payment/bill-notice';

/**
 * «تسجيل دفعة نقدية» — cash taken at the counter against one ليرة bill.
 *
 * The clerk picks what the citizen is paying in — ليرة, the municipality's
 * second currency, or both at once — and types the amount. The rate is the
 * municipality's own from الإعدادات, shown with its date. Only a finance role
 * (SUPER_ADMIN, ACCOUNTANT) may take one payment at another rate, and then
 * with a reason; a payment dated before today also states why, and more than
 * `BACKDATE_WINDOW_DAYS` back is a finance correction. The server enforces all
 * of it (`cash-policy.ts`); the page explains it before the press.
 *
 * A note larger than the balance settles the bill and shows «الباقي» to hand
 * back. Everything here is a preview: the server works the credit and the
 * change out again, refuses what it must, and the receipt prints what the
 * server recorded — its receipt number and its date.
 */
export default function SettleCashPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string; citizenId: string; paymentId: string }>;
}) {
  const { tenant, locale, adminPath, citizenId, paymentId } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  // The counter's shared copy (`counterPayment`); this page's older copy is still inline (TXT-1).
  const t = useTranslations('counterPayment');
  const labels = getLabels(locale);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const citizenHref = `${base}/citizens/${encodeURIComponent(citizenId)}`;
  /** The counter settle page for this bill: any method, and the collector's own collection. */
  const settleHref = `${base}/fees/payments/${encodeURIComponent(paymentId)}/settle`;
  const today = useMemo(() => municipalToday(), []);

  const { token, user } = useStaffSession(tenant, base);
  const finance = canOverrideCashRules(user?.role);

  // A role that cannot settle has nothing to do here; the file is where it came from.
  useEffect(() => {
    if (!user) return;
    // `PAYMENT_SETTLE_ROLES` mirrors the route's `@Roles`; the server is the enforcement.
    if (!hasRole(PAYMENT_SETTLE_ROLES, user.role)) router.replace(citizenHref);
    /*
      A collector settles, but never cash into the safe, which is all this page
      records (D13, `COLLECTOR_CANNOT_SELECT_METHOD`): the counter settle page
      records his own collection, or a Whish transfer.
    */
    else if (!hasRole(CASH_COUNTER_ROLES, user.role)) router.replace(settleHref);
  }, [user, router, citizenHref, settleHref]);

  const profile = useStaffQuery({
    queryKey: ['citizen-profile', tenant, citizenId],
    queryFn: (tok) => getCitizenProfile(tenant, tok, citizenId),
    tenant,
    base,
    token,
    errorMessage: t('cash.loadFailed'),
  });
  const settingsQuery = useStaffQuery({
    queryKey: ['municipality-settings', tenant],
    queryFn: (tok) => getMunicipalitySettings(tenant, tok),
    tenant,
    base,
    token,
    errorMessage: t('cash.rateFailed'),
  });
  const settings = settingsQuery.data ?? null;
  /*
    The name printed on the receipt, under the key the register and the citizen file read it by (PAGE-08; it was an
    effect, read again on every visit). Public and non-blocking: until it answers, or if it fails, the slug.
  */
  const config = useStaffQuery({
    queryKey: ['tenant-config', tenant],
    queryFn: () => getTenantConfig(tenant),
    tenant,
    base,
    token,
    errorMessage: t('cash.loadFailed'),
    reference: true,
  });
  const municipalityName = config.data ? config.data.nameAr || config.data.name : tenant;

  const citizen = profile.data ?? null;
  const payment = useMemo(
    () => citizen?.payments.find((candidate) => candidate.id === paymentId) ?? null,
    [citizen, paymentId],
  );

  // `?payer=`: opened from the owner's file on a previous holder's debt (D15), who pays it and is named on the receipt.
  const payerParam = useSearchParams().get('payer');
  const payer = useSharedBillPayer({ payment, tenant, paymentId, base, token, citizenId, citizen, payerParam });
  const { receiptCitizen, payerBlocked } = payer;

  const tender = useCashTender({ settings, payment, today, finance, locale });
  const { remaining } = tender;
  const { busy, error, receipt, billStale, submit } = useCashSubmit({
    tenant,
    token,
    payment,
    paymentId,
    citizenId,
    today,
    locale,
    tender,
    payer,
    profile,
  });
  /**
   * One payment's receipt on a shared unit bill, reprinted from the receipts
   * below (decision D9): the payer's file and that payment alone — never the
   * bill's total under the file that happens to be open.
   */
  const [reprint, setReprint] = useState<{
    citizen: CitizenProfile;
    payment: CitizenProfilePayment;
    recorded: RecordedMovement;
  } | null>(null);
  const [reprintError, setReprintError] = useState<string | null>(null);
  /** «إلغاء الفاتورة» (finance audit B3): the manager's, on a bill nothing was paid on. */
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  /** «شطب» (0107): the manager's, on a bill with something left on it. */
  const [writeOffOpen, setWriteOffOpen] = useState(false);
  /** «شطب» of one line (BF-79): the charge chosen from the bill's lines, or null while none is. */
  const [chargeToWriteOff, setChargeToWriteOff] = useState<BillChargeLine | null>(null);
  const tWriteOff = useTranslations('counterPayment.writeOff');
  const tCancel = useTranslations('counterPayment.cancelBill');
  const tCredit = useTranslations('credits.apply');
  const arrearsPropertyText = useArrearsPropertyText();
  /*
    The shared contract decides the reason (`cancelBillSchema`, as the route
    validates it); its message is Arabic by design, so the words under the field
    are this page's, and they state the minimum.
  */
  const cancelInput = cancelBillSchema.safeParse({ reason: cancelReason });

  /**
   * «طباعة الوصل» on one payment of a shared unit bill (D9): the payer's own
   * file — read when it is not this one — and the receipt that payment wrote,
   * with what the bill still owed right after it (`receiptOfEntry`).
   */
  const printSharedReceipt = async (entry: PaymentLedgerEntry, entries: readonly PaymentLedgerEntry[]) => {
    if (!token || !payment || !entry.paidByCitizenId) return;
    setReprintError(null);
    try {
      const payer =
        entry.paidByCitizenId === citizenId && citizen
          ? citizen
          : await getCitizenProfile(tenant, token, entry.paidByCitizenId);
      const row = payer.payments.find((candidate) => candidate.id === payment.id);
      const recorded = receiptOfEntry(entries, entry.id, payment.amount);
      if (!row || !recorded) {
        setReprintError(t('reprintMissing'));
        return;
      }
      setReprint({ citizen: payer, payment: { ...row, remaining: recorded.remaining }, recorded });
    } catch (caught) {
      logApiError(caught);
      setReprintError(t('reprintFailed'));
    }
  };

  // Only a read that never answered replaces the page; a failed re-read leaves the form, and what was typed, in place.
  if (profile.error && !citizen) {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <HeaderBackLink fallbackHref={citizenHref} label={t('cash.back')} />
        <ErrorState
          description={profile.error} offline={profile.offline}
          onRetry={() => void profile.refetch()}
          retryLabel={t('cash.tryAgain')}
        />
      </div>
    );
  }
  if (!citizen) return <LoadingState fullHeight label={t('cash.loading')} />;

  const statusLabel = payment
    ? (labels.paymentStatus?.[payment.paymentStatus as never] ?? payment.paymentStatus)
    : null;
  /** Shown to the manager on an open bill with nothing paid on it; the server re-checks both. */
  const canCancel =
    Boolean(payment) &&
    !receipt &&
    hasRole(BILL_CANCEL_ROLES, user?.role) &&
    (payment?.paymentStatus === 'UNPAID' || payment?.paymentStatus === 'OVERDUE') &&
    (payment?.paidAmount ?? 0) === 0;

  /** The municipal request this bill is the fee of (0092); null for any other bill. */
  const linkedRequest = payment?.request ?? null;
  /*
    «شطب» on a bill with something left on it, part-paid included, for the manager.
    A request's fee may be written off too: the request goes on to review, and the
    dialog says so. The server asks all of it again.
  */
  const canWriteOff =
    Boolean(payment) &&
    !receipt &&
    hasRole(BILL_WRITE_OFF_ROLES, user?.role) &&
    (payment?.paymentStatus === 'UNPAID' || payment?.paymentStatus === 'OVERDUE') &&
    (payment?.remaining ?? 0) > 0;
  /** The lines a «شطب» of one charge is offered on (BF-79). */
  const writable = writableCharges(payment?.charges);
  /** Cancelling the bill cancels the request while it is open (`cancelRequestOfCancelledBill`), so the dialog says so. */
  const requestOpen = linkedRequest?.status === 'AWAITING_PAYMENT' || linkedRequest?.status === 'IN_REVIEW';
  /** The request's panel in the queue, for a role that may read it. */
  const requestHref =
    linkedRequest && hasRole(REQUEST_READ_ROLES, user?.role)
      ? `${base}/requests?request=${encodeURIComponent(linkedRequest.id)}`
      : null;
  /** What the page says in place of its form, or null for a bill it can take cash on. */
  const notice = cashBillNotice({
    t,
    payment,
    receipt,
    locale,
    citizenHref,
    settleHref,
    linkedRequest,
    requestHref,
    tWriteOff,
    tCancel,
  });

  /** A refusal is thrown on: the dialog shows the server's coded words beside the action, and stays open. */
  const confirmCancel = async (): Promise<void> => {
    if (!token || !payment || !cancelInput.success) return;
    let result: CancelBillResult;
    try {
      result = await cancelBill(tenant, token, payment.id, cancelInput.data);
    } catch (caught) {
      logApiError(caught);
      throw caught;
    }
    // The server's answer names the request it cancelled, whatever this page read before the press.
    toast.success(
      result.cancelledRequest
        ? tCancel('doneWithRequest', { number: result.cancelledRequest.requestNumber })
        : tCancel('done'),
    );
    setCancelReason('');
    // The queue and its panel drop the request now, not when their cache next goes stale.
    void queryClient.invalidateQueries({ queryKey: ['requests', tenant] });
    await queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink fallbackHref={citizenHref} label={t('cash.back')} />

      {profile.error ? (
        <RefreshFailedAlert
          // After a refusal that said the bill moved, the button stays off until it is read (`billStale`).
          title={billStale ? t('billStale') : undefined}
          message={profile.error}
          onRetry={() => void profile.refetch()}
        />
      ) : null}

      {/*
        Who is paying, for what, and how much is left — the three things the
        clerk checks against the person at the counter before taking a note.
        Headers carry a title and nothing under it, so the bill and the payer
        are the title itself: this screen's only other place for them was the
        line that was removed, and a cash screen that does not say whose cash
        it is takes money from the wrong person. «رجوع» above still leads back
        to the citizen's file.
      */}
      <PageHeader
        icon={Banknote}
        title={
          payment
            ? `${payment.title} — ${citizen.fullName}`
            : t('cash.title')
        }
        actions={
          payment ? (
            <div className="text-end">
              <p className="text-xs font-medium text-muted-foreground">{t('cash.outstanding')}</p>
              <p className="text-2xl font-bold leading-tight tabular-nums">{formatLbp(remaining, locale)}</p>
              <p className="text-xs text-muted-foreground">
                {statusLabel} · {t('cash.dueOn', { date: formatDate(payment.dueDate) })}
              </p>
            </div>
          ) : null
        }
      />

      {payment?.fine ? (
        // A violation fine (0130, BF-41): what it is for, the report it rests on and its «FIN-» number.
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <FineBillMark fine={payment.fine} invoiceNumber={payment.invoiceNumber} />
        </div>
      ) : null}

      {payment?.arrears ? (
        // An old debt (task 10): what it is for and where it is held, and the old books' reference the clerk may need to quote.
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <ArrearsBillMark arrears={payment.arrears} invoiceNumber={payment.invoiceNumber} showOldReference />
          <span className="text-xs text-muted-foreground">{arrearsPropertyText(payment.arrears)}</span>
        </div>
      ) : null}

      {/*
        What the cash settles, line by line (0129, BF-14): the fees before the penalties, the oldest period first.
        The manager may write off one line on a council decision (BF-79), a late penalty's among them (BF-44), while
        two or more still owe; the last one is the bill's own «شطب» below.
      */}
      <BillChargeLines
        charges={payment?.charges}
        className="rounded-lg border bg-card p-3"
        action={
          canWriteOff
            ? (charge) =>
                writable.has(charge.chargeId) ? (
                  <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={() => setChargeToWriteOff(charge)}>
                    <Eraser className="size-3.5" aria-hidden />
                    {tWriteOff('chargeAction')}
                  </Button>
                ) : null
            : undefined
        }
      />

      {/* «استعمال الرصيد الدائن» (0131, BF-74): the citizen's credit offered before any cash is counted. */}
      {payment && !notice ? (
        <ApplyCreditOffer
          tenant={tenant}
          base={base}
          token={token}
          locale={locale}
          citizenId={citizenId}
          bill={{ ...payment, shared: Boolean(payment.sharedUnit) }}
          disabled={busy || Boolean(receipt)}
          onApplied={async (result) => {
            toast.success(tCredit('done', { amount: formatLbp(result.applied, locale) }));
            void queryClient.invalidateQueries({ queryKey: ['fees', tenant] });
            await queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
          }}
        />
      ) : null}

      {canCancel || canWriteOff ? (
        <div className="flex flex-wrap justify-end gap-2">
          {canWriteOff ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setWriteOffOpen(true)}>
              <Eraser className="size-4" aria-hidden />
              {tWriteOff('action')}
            </Button>
          ) : null}
          {canCancel ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setCancelOpen(true)}>
              <Ban className="size-4" aria-hidden />
              {tCancel('action')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {payment && canWriteOff ? (
        <WriteOffBillDialog
          open={writeOffOpen}
          onOpenChange={setWriteOffOpen}
          tenant={tenant}
          token={token}
          locale={locale}
          bill={payment}
          requestNumber={linkedRequest?.requestNumber ?? null}
          onWrittenOff={async (settledRequest) => {
            toast.success(
              settledRequest ? tWriteOff('doneWithRequest', { number: settledRequest.requestNumber }) : tWriteOff('done'),
            );
            // The queue and its panel move the request on now, not when their cache next goes stale.
            void queryClient.invalidateQueries({ queryKey: ['requests', tenant] });
            void queryClient.invalidateQueries({ queryKey: ['fees', tenant] });
            await queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
          }}
        />
      ) : null}
      {payment && canWriteOff && chargeToWriteOff ? (
        <WriteOffBillDialog
          open
          onOpenChange={(next) => {
            if (!next) setChargeToWriteOff(null);
          }}
          tenant={tenant}
          token={token}
          locale={locale}
          bill={payment}
          charge={{
            chargeId: chargeToWriteOff.chargeId,
            owed: chargeToWriteOff.owed,
            place: <ChargeUnitPlace unitCode={chargeToWriteOff.unitCode} propertyNumber={chargeToWriteOff.propertyNumber} />,
            penalty: chargeToWriteOff.kind === 'LATE_PENALTY',
          }}
          requestNumber={linkedRequest?.requestNumber ?? null}
          onWrittenOff={async (settledRequest, result) => {
            // A line that turned out to be the last still owing wrote the bill's rest off with it.
            toast.success(
              result.paymentStatus === 'WRITTEN_OFF'
                ? settledRequest
                  ? tWriteOff('doneWithRequest', { number: settledRequest.requestNumber })
                  : tWriteOff('done')
                : chargeToWriteOff.kind === 'LATE_PENALTY'
                  ? tWriteOff('penaltyDone')
                  : tWriteOff('chargeDone'),
            );
            void queryClient.invalidateQueries({ queryKey: ['requests', tenant] });
            void queryClient.invalidateQueries({ queryKey: ['fees', tenant] });
            await queryClient.invalidateQueries({ queryKey: ['citizen-profile', tenant, citizenId] });
          }}
        />
      ) : null}
      <CancelBillDialog
        cancelOpen={cancelOpen}
        setCancelOpen={setCancelOpen}
        cancelInput={cancelInput}
        confirmCancel={confirmCancel}
        requestOpen={requestOpen}
        linkedRequest={linkedRequest}
        labels={labels}
        payment={payment}
        cancelReason={cancelReason}
        setCancelReason={setCancelReason}
      />

      {notice ?? (payment ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {/* ── The form ──────────────────────────────────────────────── */}
          <CashFormCard
            tender={tender}
            payer={payer}
            settings={settings}
            settingsQuery={settingsQuery}
            finance={finance}
            busy={busy}
            receipt={receipt}
            today={today}
            locale={locale}
          />

          {/* ── The summary, the button at its foot ── */}
          <CashSummaryCard
            tender={tender}
            payment={payment}
            statusLabel={statusLabel}
            linkedRequest={linkedRequest}
            requestHref={requestHref}
            labels={labels}
            locale={locale}
            settingsQuery={settingsQuery}
            error={error}
            busy={busy}
            receipt={receipt}
            billStale={billStale}
            payerBlocked={payerBlocked}
            submit={submit}
            citizenHref={citizenHref}
          />

          {/* The receipt, straight after; closing it goes back to the citizen's file. */}
          <PaymentReceipt
            open={receipt !== null}
            onOpenChange={(open) => {
              if (!open) router.push(citizenHref);
            }}
            tenant={tenant}
            // Only the money roles reach this page, and each of them may send a citizen their reference.
            canSend
            locale={locale}
            // The payer's file on a shared unit bill (`receiptCitizen`), loaded before the press could be made.
            citizen={receiptCitizen ?? citizen}
            // A previous holder's debt paid by the owner: the money is received from him, on the debtor's account (D15).
            paidBy={payer.thirdParty?.file.data ? { name: payer.thirdParty.file.data.fullName, phone: payer.thirdParty.file.data.phone } : null}
            payment={receipt ? { ...payment, remaining: receipt.remaining } : null}
            recorded={receipt}
            municipalityName={municipalityName}
            governorate={settings?.governorate}
            councilDecisionRef={settings?.councilDecisionRef}
            district={settings?.district}
            contactPhone={settings?.contactPhone}
            officeWhatsapp={settings?.whatsappNumber}
          />
        </div>
      ) : null)}

      {/*
        Every receipt on the bill, paid or not; «عكس الوصل» for the manager,
        unless a transfer the citizen reported waits for a clerk (the status
        decides). A paid bill's row on the citizen file links here for these.
      */}
      {payment ? (
        <BillReceipts
          tenant={tenant}
          base={base}
          token={token}
          role={user?.role}
          locale={locale}
          citizenId={citizenId}
          paymentId={payment.id}
          paymentStatus={payment.paymentStatus}
          // A shared unit bill's receipts are printed one payment at a time, each naming its payer (D9).
          onPrint={payment.sharedUnit ? (entry, entries) => void printSharedReceipt(entry, entries) : undefined}
        />
      ) : null}

      {reprintError ? (
        <Alert variant="destructive" live="alert">
          {reprintError}
        </Alert>
      ) : null}

      {reprint ? (
        <PaymentReceipt
          open
          onOpenChange={(open) => {
            if (!open) setReprint(null);
          }}
          tenant={tenant}
          // Only the money roles reach this page, and each of them may send a citizen their reference.
          canSend
          locale={locale}
          citizen={reprint.citizen}
          payment={reprint.payment}
          recorded={reprint.recorded}
          municipalityName={municipalityName}
          governorate={settings?.governorate}
          councilDecisionRef={settings?.councilDecisionRef}
          district={settings?.district}
          contactPhone={settings?.contactPhone}
          officeWhatsapp={settings?.whatsappNumber}
        />
      ) : null}
    </div>
  );
}
