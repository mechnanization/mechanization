'use client';

import { useTranslations } from 'next-intl';
import { CheckCircle2, Loader2 } from 'lucide-react';
import type { AdminPaymentItem } from '@/lib/api-client';
import { formatLbp } from '@/lib/currency';
import { formatDate } from '@/lib/dates';
import { Button } from '@/components/ui/button';
import { ArrearsBillMark } from '@/components/arrears-bill-mark';
import { BillChargeLines } from '@/components/bill-charge-lines';
import type { BillChargeLine } from '@mechanization/shared-schemas';
import { FineBillMark } from '@/components/fine-bill-mark';
import type { Method, SettleResult } from './settle-model';

/**
 * «تسجيل دفعة»'s summary: the bill as it stands, what the press would record — or, once the server has answered,
 * what it recorded — and the button (PAGE-11: moved out of the settle page unchanged). The page decides when the
 * button may be pressed; this only draws it.
 */
export function SettleSummary({
  payment,
  locale,
  settled,
  locked,
  paidSoFar,
  stillDue,
  valid,
  received,
  method,
  submitting,
  billStale,
  onSubmit,
}: {
  /** The bill as `getPaymentById` reads it, with its lines (BF-14). */
  payment: AdminPaymentItem & { charges?: BillChargeLine[] };
  locale: string;
  /** What the server recorded, once it has. */
  settled: SettleResult | null;
  locked: boolean;
  paidSoFar: number;
  stillDue: number;
  valid: boolean;
  received: number;
  method: Method;
  submitting: boolean;
  billStale: boolean;
  onSubmit: () => void;
}): React.JSX.Element {
  const t = useTranslations('counterPayment');
  const tCommon = useTranslations('common');

  return (
    <div className="flex h-full flex-col justify-between rounded-xl border bg-card p-4 shadow-sm">
      {/* Top: Details List */}
      <div className="space-y-4">
        <h3 className="border-b pb-3 text-sm font-bold text-foreground">{t('details')}</h3>

        <div className="space-y-3 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t('citizen')}</span>
            <span className="font-semibold text-foreground">
              {/* A shared unit bill has no one citizen: the unit, and how many may pay it. */}
              {payment.citizenName ??
                (payment.sharedUnit
                  ? tCommon('sharedUnitBill', {
                      building: payment.sharedUnit.buildingCode,
                      unit: payment.sharedUnit.unitCode,
                      count: payment.sharedUnit.debtorCount,
                    })
                  : '—')}
            </span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t('charge')}</span>
            <span className="font-semibold text-foreground">{payment.title}</span>
          </div>
          {payment.fine ? (
            <div className="flex justify-end">
              <FineBillMark fine={payment.fine} invoiceNumber={payment.invoiceNumber} />
            </div>
          ) : null}
          {payment.arrears ? (
            <div className="flex justify-end">
              <ArrearsBillMark arrears={payment.arrears} invoiceNumber={payment.invoiceNumber} showOldReference />
            </div>
          ) : null}
          {/* What the payment settles, line by line (BF-13 spreads it over these charges: the fees before the penalties, the oldest period first, S3). */}
          <BillChargeLines charges={payment.charges} className="rounded-lg bg-muted/40 p-2.5" />
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t('dueDate')}</span>
            <span className="text-foreground">{formatDate(payment.dueDate)}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted-foreground">{t('total')}</span>
            <span className="tabular-nums text-foreground">{formatLbp(payment.amount, locale)}</span>
          </div>
          {/* After the payment, the server's figures: the bill as it now stands, not as it was loaded. */}
          {paidSoFar > 0 ? (
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">{locked ? t('paidSoFar') : t('previouslyPaid')}</span>
              <span className="font-semibold tabular-nums text-success">{formatLbp(paidSoFar, locale)}</span>
            </div>
          ) : null}
          <div className="flex justify-between gap-3 border-t pt-2 font-bold">
            <span className="text-foreground">{t('remainingDue')}</span>
            <span className="tabular-nums text-foreground">{formatLbp(stillDue, locale)}</span>
          </div>
        </div>
      </div>

      {/* Bottom: Recording summary + Submit Button */}
      <div className="mt-6 space-y-3 border-t pt-4">
        {/* Before the press, what it would record; after it, what the server recorded. */}
        <div className="space-y-1 rounded-xl border border-primary/20 bg-primary/5 p-3.5">
          <span className="text-xs text-muted-foreground">{settled ? t('recorded') : t('toRecord')}</span>
          <p className="text-xl font-bold tabular-nums text-primary">
            {formatLbp(settled ? settled.received : valid ? received : 0, locale)}
          </p>
          <p className="text-xs text-muted-foreground">
            {settled ? t('receiptLine', { number: settled.receiptNumber }) : t(`via.${method}`)}
          </p>
        </div>

        <Button
          size="lg"
          className="h-12 w-full text-base font-bold shadow-sm"
          disabled={!valid || submitting || locked || billStale}
          onClick={onSubmit}
        >
          {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
          {t('submit')}
        </Button>
      </div>
    </div>
  );
}
