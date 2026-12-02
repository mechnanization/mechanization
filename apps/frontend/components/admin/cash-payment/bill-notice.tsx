'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Ban,
  Banknote,
  Eraser,
  ReceiptText,
} from 'lucide-react';
import {
  type CitizenProfilePayment,
} from '@/lib/api-client';
import { formatDate } from '@/lib/dates';
import { formatLbp } from '@/lib/currency';
import { EmptyState } from '@/components/ui/states';
import { type RecordedMovement } from '@/components/admin/payment-receipt';
import { requestCode } from '@/components/admin/cash-payment/cash-summary-card';

/**
 * What the cash page says in place of its form: a bill that is not on the file, written off, cancelled, paid in full,
 * or in a currency the counter does not take. Null for a bill the form can take cash on.
 */
export function cashBillNotice({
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
}: {
  t: ReturnType<typeof useTranslations<'counterPayment'>>;
  payment: CitizenProfilePayment | null;
  receipt: RecordedMovement | null;
  locale: string;
  citizenHref: string;
  settleHref: string;
  linkedRequest: CitizenProfilePayment['request'] | null;
  requestHref: string | null;
  tWriteOff: ReturnType<typeof useTranslations<'counterPayment.writeOff'>>;
  tCancel: ReturnType<typeof useTranslations<'counterPayment.cancelBill'>>;
}): React.ReactNode {
  return (
  !payment ? (
      <EmptyState
        icon={ReceiptText}
        title={t('cash.notOnFile')}
        description={t('cash.notOnFileHint')}
        action={
          <Link href={citizenHref} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
            {t('cash.openCitizenFile')}
          </Link>
        }
      />
    ) : payment.paymentStatus === 'WRITTEN_OFF' ? (
      <EmptyState
        icon={Eraser}
        title={tWriteOff('writtenOffTitle')}
        description={
          payment.writeOff
            ? tWriteOff('writtenOffDetail', {
                amount: formatLbp(payment.writeOff.amount, locale),
                decisionRef: payment.writeOff.decisionRef,
                decisionDate: formatDate(payment.writeOff.decisionDate),
                reason: payment.writeOff.reason,
              })
            : tWriteOff('writtenOffBody')
        }
      />
    ) : payment.paymentStatus === 'CANCELLED' ? (
      <EmptyState
        icon={Ban}
        title={tCancel('cancelledTitle')}
        description={payment.cancellationReason ?? tCancel('cancelledBody')}
        action={
          linkedRequest && requestHref ? (
            <Link href={requestHref} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
              {tCancel('openRequest')} {requestCode(linkedRequest.requestNumber)}
            </Link>
          ) : undefined
        }
      />
    ) : payment.paymentStatus === 'PAID' && !receipt ? (
      <EmptyState
        icon={Banknote}
        title={t('cash.alreadyPaid')}
        description={t('cash.alreadyPaidHint')}
      />
    ) : payment.currency !== 'LBP' && !receipt ? (
      /*
        This page takes ليرة and the municipality's second currency against a
        ليرة bill. A bill raised in another currency is settled in that
        currency, from the fees page's own settle screen.
      */
      <EmptyState
        icon={ReceiptText}
        title={t('cash.billInCurrency', { currency: payment.currency })}
        description={t('cash.otherCurrencyHint')}
        action={
          <Link
            href={settleHref}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {t('cash.openFees')}
          </Link>
        }
      />
    ) : null
  );
}
