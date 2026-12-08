'use client';

import { Fragment } from 'react';
import { useTranslations } from 'next-intl';
import { CreditCard, Loader2 } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import type { CitizenPaymentItem } from '@/lib/api-client';
import { billFigure, isPartlyPaid, isSettled, partlyPaidFigures } from '@/lib/citizen-payments';
import { formatLbp } from '@/lib/currency';
import { formatDate } from '@/lib/dates';
import { describeAssessment } from '@/lib/fee-assessment';
import { arrearsGroupKey, groupArrearsByYear, isArrearsLumpBill, splitArrears } from '@/lib/arrears-bill';
import { ArrearsBillMark } from '@/components/arrears-bill-mark';
import { BillChargeLines } from '@/components/bill-charge-lines';
import { FineBillMark } from '@/components/fine-bill-mark';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * One list of bills.
 */
export function PaymentList({
  title,
  icon: Icon,
  items,
  empty,
  onPay,
  payingId,
  footer,
  locale = 'ar',
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  items: CitizenPaymentItem[];
  empty: string;
  onPay?: (paymentId: string) => void;
  payingId?: string | null;
  /** Under the list when it has bills: where to pay them while there is no button here. */
  footer?: React.ReactNode;
  locale?: string;
}) {
  const labels = getLabels(locale);
  const t = useTranslations('myFile.bills');
  const tCitizen = useTranslations('citizen');
  const tArrears = useTranslations('arrearsBill');
  // The current bills as the server listed them, then the old debts under their own heading, the oldest year first.
  const { current, arrears } = splitArrears(items);
  const ordered = [...current, ...groupArrearsByYear(arrears).flatMap((group) => group.bills)];

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Icon className="size-5" aria-hidden />
          {title} {items.length > 0 ? `(${items.length})` : ''}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {items.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="divide-y">
            {ordered.map((payment, index) => {
              const settled = isSettled(payment);
              const breakdown = describeAssessment(payment.assessment, locale);
              const before = ordered[index - 1];
              const startsArrears = Boolean(payment.arrears) && !before?.arrears;
              const startsYear =
                Boolean(payment.arrears) &&
                (!before?.arrears || arrearsGroupKey(before.arrears) !== arrearsGroupKey(payment.arrears!));
              return (
                <Fragment key={payment.id}>
                  {startsArrears ? (
                    <li className="space-y-0.5 bg-muted/40 px-4 py-3">
                      <p className="text-sm font-semibold">{tArrears('groupTitle')}</p>
                      <p className="text-xs text-muted-foreground">{tArrears('groupHint')}</p>
                    </li>
                  ) : null}
                  {startsYear && payment.arrears ? (
                    <li className="px-4 pt-3 text-xs font-medium text-muted-foreground">
                      {isArrearsLumpBill(payment.arrears)
                        ? tArrears('groupLump')
                        : tArrears('groupYear', { year: String(payment.arrears.year) })}
                    </li>
                  ) : null}
                <li
                  className="flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-medium">{payment.title}</p>
                    {/* The year, the fee and the «ARR-» number; the API keeps the old books' reference from the portal. */}
                    <ArrearsBillMark arrears={payment.arrears} invoiceNumber={payment.invoiceNumber} />
                    <FineBillMark fine={payment.fine} invoiceNumber={payment.invoiceNumber} />
                    {/*
                      «ليش عليّ هالمبلغ؟» — the only question anyone asks about a
                      bill, answered on the bill.

                      The server has sent this breakdown to this very route
                      since per-unit billing existed; the page showed the total
                      alone, so the person holding the bill was the one party
                      with no way to check it. «6 محل تجاري × 100,000 ل.ل» is
                      checkable against the properties listed further down this
                      same page — and a wrong count there is exactly what a
                      resident can come in and have corrected.
                    */}
                    {breakdown ? (
                      <p className="text-xs text-muted-foreground">
                        <bdi>{breakdown}</bdi>
                      </p>
                    ) : null}
                    {/* A bill of charges (0129, BF-14): each of its lines, with what is still owed on it. */}
                    <BillChargeLines charges={payment.charges} explainPenalty />
                    <p className="text-xs text-muted-foreground">
                      {settled && payment.paidAt ? (
                        <>{t('paidOn', { date: formatDate(payment.paidAt) })}</>
                      ) : (
                        <>
                          {t('due', { date: formatDate(payment.dueDate) })}
                          {isPartlyPaid(payment)
                            ? ` · ${tCitizen('partlyPaid', partlyPaidFigures(payment, locale))}`
                            : ''}
                        </>
                      )}
                      {settled && payment.paymentMethod
                        ? ` · ${labels.paymentMethod[payment.paymentMethod as never] ?? ''}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold tabular-nums">
                      {formatLbp(billFigure(payment), locale)}
                    </span>
                    <Badge
                      variant="outline"
                      className={
                        payment.paymentStatus === 'PAID'
                          ? 'border-success/40 bg-success/10 text-success'
                          : payment.paymentStatus === 'OVERDUE'
                            ? 'border-destructive/40 bg-destructive/10 text-destructive'
                            : payment.paymentStatus === 'PENDING_REVIEW'
                              ? 'border-warning/40 bg-warning/10 text-warning'
                              : 'text-muted-foreground'
                      }
                    >
                      {labels.paymentStatus[payment.paymentStatus as never] ??
                        payment.paymentStatus}
                    </Badge>

                    {onPay && payment.paymentStatus !== 'PENDING_REVIEW' ? (
                      <Button
                        size="sm"
                        className="w-full sm:w-auto"
                        disabled={payingId === payment.id}
                        onClick={() => onPay(payment.id)}
                      >
                        {payingId === payment.id ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden />
                        ) : (
                          <CreditCard className="size-4" aria-hidden />
                        )}
                        {t('payWithWhish')}
                      </Button>
                    ) : null}
                  </div>
                </li>
                </Fragment>
              );
            })}
          </ul>
        )}
        {items.length > 0 ? footer : null}
      </CardContent>
    </Card>
  );
}