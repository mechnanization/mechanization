'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Banknote,
  CalendarDays,
  Loader2,
} from 'lucide-react';
import {
  getLabels,
} from '@mechanization/shared-schemas';
import {
  type CitizenProfilePayment,
} from '@/lib/api-client';
import { formatDate, formatDay } from '@/lib/dates';
import { formatForeign, formatLbp } from '@/lib/currency';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { type RecordedMovement } from '@/components/admin/payment-receipt';
import { cn } from '@/lib/utils';
import type { CashTender } from '@/components/admin/cash-payment/use-cash-tender';

/** A request's number as it is written: left to right, in the code font. */
export function requestCode(number: string): React.JSX.Element {
  return (
    <bdi dir="ltr" className="font-mono">
      {number}
    </bdi>
  );
}

/** The cash page's summary: the bill, what is handed over and what it leaves, the problem, and the button at its foot. */
export function CashSummaryCard({
  tender,
  payment,
  statusLabel,
  linkedRequest,
  requestHref,
  labels,
  locale,
  settingsQuery,
  error,
  busy,
  receipt,
  billStale,
  payerBlocked,
  submit,
  citizenHref,
}: {
  tender: CashTender;
  payment: CitizenProfilePayment;
  statusLabel: string | null;
  linkedRequest: CitizenProfilePayment['request'] | null;
  requestHref: string | null;
  labels: ReturnType<typeof getLabels>;
  locale: string;
  settingsQuery: { loading: boolean };
  error: string | null;
  busy: boolean;
  receipt: RecordedMovement | null;
  billStale: boolean;
  payerBlocked: boolean;
  submit: () => Promise<void>;
  citizenHref: string;
}): React.JSX.Element {
  const router = useRouter();
  const t = useTranslations('counterPayment');
  const tCancel = useTranslations('counterPayment.cancelBill');
  const { remaining, foreign, local, foreignCurrency, worth, change, settlesIt, after, paidOn, problem, usesForeign, exchangeRate } =
    tender;
  /** This payment, in the currency it is being made in. */
  const paidAs =
    [foreign > 0 ? formatForeign(foreign, foreignCurrency) : null, local > 0 ? formatLbp(local, locale) : null]
      .filter(Boolean)
      .join(' + ') || formatLbp(0, locale);
  return (
    <Card>
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div>
          <h2 className="mb-1 font-semibold">{t('cash.theBill')}</h2>
          <SummaryList>
            <SummaryRow label={t('cash.dueLabel')}>{formatDate(payment.dueDate)}</SummaryRow>
            <SummaryRow label={t('cash.status')}>{statusLabel}</SummaryRow>
            {linkedRequest ? (
              <SummaryRow label={tCancel('request')}>
                {labels.requestType[linkedRequest.requestType]} ·{' '}
                {requestHref ? (
                  <Link href={requestHref} className="text-primary underline-offset-4 hover:underline">
                    {requestCode(linkedRequest.requestNumber)}
                  </Link>
                ) : (
                  requestCode(linkedRequest.requestNumber)
                )}{' '}
                · {labels.requestStatus[linkedRequest.status]}
              </SummaryRow>
            ) : null}
            <SummaryRow label={t('cash.billed')} className="tabular-nums">
              {formatLbp(payment.amount, locale)}
            </SummaryRow>
            {payment.paidAmount > 0 ? (
              <SummaryRow label={t('cash.paidSoFar')} className="tabular-nums">
                {formatLbp(payment.paidAmount, locale)}
              </SummaryRow>
            ) : null}
            <SummaryRow label={t('cash.outstanding')} className="tabular-nums">
              {formatLbp(remaining, locale)}
            </SummaryRow>
          </SummaryList>
        </div>

        <div className="rounded-lg bg-muted/50 px-3">
          <SummaryList>
            <SummaryRow label={t('cash.handedOver')} className="tabular-nums">
              <span className="flex flex-col items-end">
                <span>{paidAs}</span>
                {foreign > 0 && worth > 0 ? (
                  <span className="text-xs font-normal text-muted-foreground">= {formatLbp(worth, locale)}</span>
                ) : null}
              </span>
            </SummaryRow>
            {change > 0 ? (
              <SummaryRow label={t('cash.change')} className="tabular-nums text-info">
                {formatLbp(change, locale)}
              </SummaryRow>
            ) : null}
            <SummaryRow
              label={t('cash.leftAfter')}
              className={cn('tabular-nums', settlesIt && 'text-success')}
            >
              {settlesIt ? (t('cash.paidFull')) : formatLbp(Math.max(after, 0), locale)}
            </SummaryRow>
            <SummaryRow label={t('cash.paidOn')}>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="size-3.5 text-muted-foreground" aria-hidden />
                {paidOn ? formatDay(paidOn) : '—'}
              </span>
            </SummaryRow>
          </SummaryList>
        </div>

        {problem && (worth > 0 || (usesForeign && exchangeRate <= 0 && !settingsQuery.loading)) ? (
          <p role="alert" className="text-sm text-destructive">
            {problem}
          </p>
        ) : null}
        {error ? (
          <Alert variant="destructive" live="alert">
            {error}
          </Alert>
        ) : null}

        <div className="mt-auto space-y-2">
          <Button
            type="button"
            className="w-full"
            onClick={() => void submit()}
            disabled={busy || Boolean(problem) || payerBlocked || receipt !== null || billStale}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Banknote className="size-4" aria-hidden />}
            {t('cash.recordPayment')}
          </Button>
          <Button type="button" variant="ghost" className="w-full" onClick={() => router.push(citizenHref)} disabled={busy}>
            {t('cash.cancel')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
