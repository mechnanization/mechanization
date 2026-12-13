'use client';

import { use, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, CreditCard, Loader2 } from 'lucide-react';
import { canCancelRequest, getLabels } from '@mechanization/shared-schemas';
import { PortalFeatureGuard } from '@/lib/portal-features';
import { ApiRequestError, logApiError, startWhishCheckout } from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { ONLINE_PAYMENT_OPEN } from '@/lib/online-payment';
import { readView } from '@/lib/read-view';
import { requestTitle } from '@/lib/request-title';
import { requestStatusBadge } from '@/lib/request-status';
import {
  getMyRequest,
  raiseMyRequestBill,
  type MyCitizenRequestView,
} from '@/lib/requests-api';
import { useCitizenSession } from '@/lib/use-citizen-session';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { CancelRequestDialog } from '@/components/citizen/cancel-request-dialog';
import { MyRequestPapers } from '@/components/citizen/my-request-papers';
import { MyRequestStatusNote } from '@/components/citizen/my-request-status-note';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Money } from '@/components/ui/money';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/states';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formName } from '@/components/request-forms/form-renderer';
import { answerText } from '@/lib/request-form-display';

/**
 * One of the citizen's requests, on its own page: where it stands and what is
 * theirs to do next — attach their identity copy (D2), pay the fee (at the
 * municipality's cash office while online payment is paused,
 * `lib/online-payment.ts`; «ادفع الآن» online once it reopens), cancel it while
 * nothing is billed (D10), or come in for a paper that is ready with their
 * original identity card.
 *
 * The papers are listed by type and date, never served back (D6): the portal
 * holds no link to an identity copy, so a borrowed session cannot read one. A
 * rejected request says why, in the clerk's words, and that a paid fee is not
 * returned on its own (D5). The statement a paper certifies is the clerk's and
 * appears on the paper, not here.
 */
function MyRequestPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; requestId: string }>;
}) {
  const { tenant, locale, requestId } = use(params);
  const base = `/${tenant}/${locale}`;
  const t = useTranslations('citizenRequests.detail');
  const labels = getLabels(locale);
  const searchParams = useSearchParams();
  const justFiled = searchParams.get('filed') === '1';
  const failedPapers = Number(searchParams.get('failed') ?? '0') || 0;
  const { token, endIfSignedOut } = useCitizenSession(tenant, base);

  /** Undefined until the first answer; kept across a failed re-read (PAGE-16). */
  const [data, setData] = useState<MyCitizenRequestView | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** The read never reached the server: its remedy is the connection, not the request. */
  const [offline, setOffline] = useState(false);
  const [paying, setPaying] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const payInFlight = useRef(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      try {
        setData(await getMyRequest(tenant, token, { id: requestId }, signal));
        setLoadError(null);
      } catch (caught) {
        if (signal?.aborted) return;
        logApiError(caught);
        if (endIfSignedOut(caught)) return;
        setOffline(caught instanceof ApiRequestError && caught.status === 0);
        setLoadError(
          caught instanceof ApiRequestError && caught.code === 'REQUEST_NOT_FOUND' ? t('notFound') : t('loadError'),
        );
      }
    },
    [tenant, token, requestId, endIfSignedOut, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const view = readView(data, loadError);
  const request = view.state === 'ready' ? view.data : undefined;
  const refreshFailed = view.state === 'ready' ? view.refreshFailed : null;

  /**
   * «ادفع الآن»: the fee's bill, raised or answered, then Whish's checkout. Not
   * offered while online payment is paused (`ONLINE_PAYMENT_OPEN`), and the
   * server refuses both steps for a citizen until the gateway is live.
   */
  const pay = async () => {
    if (!token || !request || payInFlight.current) return;
    payInFlight.current = true;
    setPaying(true);
    setActionError(null);
    try {
      const bill = await raiseMyRequestBill(tenant, token, { id: request.id });
      const { redirectUrl } = await startWhishCheckout(tenant, token, bill.citizenPaymentId);
      window.location.href = redirectUrl;
    } catch (caught) {
      logApiError(caught);
      if (endIfSignedOut(caught)) return;
      setActionError(caught instanceof Error && caught.message ? caught.message : t('payFailed'));
      payInFlight.current = false;
      setPaying(false);
      // The bill may have been raised before the checkout failed: the page reads it again.
      void load();
    }
  };

  /**
   * «ادفع الآن»: not while online payment is paused (lib/online-payment.ts) — the fee is paid at
   * the municipality — nor while an identity copy is missing or a payment is being checked.
   */
  const canPay =
    ONLINE_PAYMENT_OPEN &&
    request?.status === 'AWAITING_PAYMENT' &&
    (request.fee ?? 0) > 0 &&
    !request.needsIdentityCopy &&
    request.missingPapers.length === 0 &&
    request.bill?.paymentStatus !== 'PENDING_REVIEW';
  /** «إلغاء الطلب», while no bill has been raised (D10). */
  const canCancel = request && canCancelRequest(request.status, Boolean(request.bill));

  if (!token) return null;

  return (
    <div className="space-y-6">
      <Link
        href={`${base}/my-file`}
        className="inline-flex min-h-touch items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
        {t('back')}
      </Link>

      {view.state === 'failed' ? (
        <ErrorState description={view.error} offline={offline} onRetry={() => void load()} retryLabel={t('retry')} />
      ) : !request ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : (
        <>
          {refreshFailed ? <RefreshFailedAlert message={refreshFailed} onRetry={() => void load()} /> : null}
          <div className="space-y-2">
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold">{requestTitle(request, locale, labels.requestType)}</h1>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <bdi dir="ltr" className="font-mono font-semibold">
                {request.requestNumber}
              </bdi>
              <Badge role="status" variant={requestStatusBadge(request.status)}>{labels.requestStatus[request.status]}</Badge>
            </p>
          </div>

          {justFiled ? (
            <Alert variant="success" live="status" title={t('filedTitle')}>
              {failedPapers > 0 ? t('filedPapersFailed', { count: failedPapers }) : t('filedBody')}
            </Alert>
          ) : null}

          <MyRequestStatusNote request={request} locale={locale} />

          {actionError ? (
            <Alert variant="destructive" live="alert">
              {actionError}
            </Alert>
          ) : null}

          {canPay || canCancel ? (
            <div className="flex flex-wrap gap-2">
              {canPay ? (
                <Button type="button" onClick={() => void pay()} disabled={paying}>
                  {paying ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CreditCard className="size-4" aria-hidden />}
                  {paying ? t('paying') : t('pay')}
                </Button>
              ) : null}
              {canCancel ? (
                <CancelRequestDialog
                  request={request}
                  tenant={tenant}
                  token={token}
                  onCancelled={setData}
                  onSignedOut={endIfSignedOut}
                  returnFocus={heading}
                  disabled={paying}
                />
              ) : null}
            </div>
          ) : null}

          {request.answers.length > 0 ? (
            <Card>
              <CardContent className="space-y-3 p-4 sm:p-6">
                <h2 className="text-lg font-semibold">{t('answers')}</h2>
                <SummaryList>
                  {request.answers.map((answer) => (
                    <SummaryRow key={answer.fieldKey} label={locale === 'en' && answer.labelEn ? answer.labelEn : answer.labelAr}>
                      <span className="whitespace-pre-line">{answerText(answer, locale, t('yes'), t('no'))}</span>
                    </SummaryRow>
                  ))}
                </SummaryList>
                <p className="text-xs text-muted-foreground">{t('answersNote')}</p>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardContent className="p-4 sm:p-6">
              <SummaryList>
                {request.form ? <SummaryRow label={t('form')}>{formName(request.form, locale)}</SummaryRow> : null}
                {request.applicantCapacity ? (
                  <SummaryRow label={t('capacity')}>{labels.applicantCapacity[request.applicantCapacity]}</SummaryRow>
                ) : null}
                <SummaryRow label={t('property')}>
                  {request.property ? (
                    <>
                      {labels.propertyType[request.property.propertyType]}
                      {request.property.propertyNumber ? (
                        <>
                          {' '}
                          <bdi dir="ltr" className="font-mono">
                            {request.property.propertyNumber}
                          </bdi>
                        </>
                      ) : null}
                      {request.property.unit?.unitCode ? (
                        <>
                          {' · '}
                          <bdi dir="ltr" className="font-mono">
                            {request.property.unit.unitCode}
                          </bdi>
                        </>
                      ) : null}
                    </>
                  ) : (
                    t('noProperty')
                  )}
                </SummaryRow>
                {request.purpose ? <SummaryRow label={t('purpose')}>{request.purpose}</SummaryRow> : null}
                <SummaryRow label={t('channel')}>{labels.requestChannel[request.channel]}</SummaryRow>
                <SummaryRow label={t('filed')}>{formatDate(request.createdAt)}</SummaryRow>
                <SummaryRow label={t('fee')}>
                  {request.fee === null ? (
                    '—'
                  ) : request.fee > 0 ? (
                    <Money amount={request.fee} locale={locale} exact />
                  ) : (
                    t('free')
                  )}
                </SummaryRow>
                {request.bill ? (
                  <SummaryRow label={t('billStatus')}>
                    {labels.paymentStatus[request.bill.paymentStatus]}
                    {request.bill.invoiceNumber ? (
                      <>
                        {' · '}
                        <bdi dir="ltr" className="font-mono">
                          {request.bill.invoiceNumber}
                        </bdi>
                      </>
                    ) : null}
                  </SummaryRow>
                ) : null}
              </SummaryList>
            </CardContent>
          </Card>

          <MyRequestPapers
            request={request}
            tenant={tenant}
            token={token}
            locale={locale}
            onAdded={() => void load()}
            onSignedOut={endIfSignedOut}
          />
        </>
      )}
    </div>
  );
}

/**
 * The page of a feature the platform may have switched off (D3-201): the app's own not-found when it is, drawn
 * and read before nothing.
 */
export default function MyRequestPagePage(props: ComponentProps<typeof MyRequestPage>) {
  return (
    <PortalFeatureGuard feature="requests">
      <MyRequestPage {...props} />
    </PortalFeatureGuard>
  );
}
