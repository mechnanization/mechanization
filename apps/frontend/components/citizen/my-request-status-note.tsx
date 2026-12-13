'use client';

import { useTranslations } from 'next-intl';
import { Alert } from '@/components/ui/alert';
import { formatDate } from '@/lib/dates';
import { onlineCopy } from '@/lib/online-payment';
import { questionName } from '@/lib/request-form-display';
import type { MyCitizenRequestView } from '@/lib/requests-api';

/** Where the request stands, in a sentence, and what is the citizen's to do. */
export function MyRequestStatusNote({ request, locale }: { request: MyCitizenRequestView; locale: string }): React.JSX.Element | null {
  const t = useTranslations('citizenRequests.detail.status');
  switch (request.status) {
    case 'AWAITING_PAYMENT':
      if (request.needsIdentityCopy) return <Alert variant="warning">{t('needsIdentity', onlineCopy())}</Alert>;
      if (request.missingPapers.length > 0) {
        return (
          <Alert variant="warning">
            {t('needsPapers', { list: request.missingPapers.map((paper) => questionName(paper, locale)).join('، ') })}
          </Alert>
        );
      }
      if (request.bill?.paymentStatus === 'PENDING_REVIEW') return <Alert variant="info">{t('paymentPending')}</Alert>;
      return <Alert variant="info">{t('awaitingPayment', onlineCopy())}</Alert>;
    case 'IN_REVIEW':
      return <Alert variant="info">{t('inReview')}</Alert>;
    case 'READY_FOR_PICKUP':
      return (
        <Alert variant="success" title={t('readyTitle')}>
          {t('ready')}
        </Alert>
      );
    case 'COMPLETED':
      return <Alert variant="success">{t('completed', { date: request.completedAt ? formatDate(request.completedAt) : '—' })}</Alert>;
    case 'REJECTED':
      return (
        <Alert variant="destructive" title={t('rejectedTitle')}>
          <p dir="auto" className="whitespace-pre-line break-words">{request.rejectionReason ?? '—'}</p>
          {request.bill?.paymentStatus === 'PAID' ? <p className="mt-1">{t('rejectedPaid')}</p> : null}
        </Alert>
      );
    case 'CANCELLED':
      return <Alert variant="info">{t('cancelled')}</Alert>;
    default:
      return null;
  }
}
