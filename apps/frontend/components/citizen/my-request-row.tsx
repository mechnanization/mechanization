'use client';

import { useId, useRef } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';
import { canCancelRequest, getLabels } from '@mechanization/shared-schemas';
import { CancelRequestDialog } from '@/components/citizen/cancel-request-dialog';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/dates';
import { onlineCopy } from '@/lib/online-payment';
import { requestStatusBadge } from '@/lib/request-status';
import { requestTitle } from '@/lib/request-title';
import type { MyCitizenRequestView } from '@/lib/requests-api';

export function MyRequestRow({
  request,
  tenant,
  locale,
  token,
  base,
  onCancelled,
  onSignedOut,
}: {
  request: MyCitizenRequestView;
  tenant: string;
  locale: string;
  token: string;
  base: string;
  onCancelled: (request: MyCitizenRequestView) => void;
  onSignedOut: (caught: unknown) => boolean;
}): React.JSX.Element {
  const t = useTranslations('citizenRequests.list');
  const labels = getLabels(locale);
  const link = useRef<HTMLAnchorElement>(null);
  const descriptionId = useId();
  const canCancel = canCancelRequest(request.status, Boolean(request.bill));

  let step: string | null = null;
  if (request.status === 'AWAITING_PAYMENT') {
    if (request.needsIdentityCopy) step = t('needsIdentity', onlineCopy());
    else if (request.bill?.paymentStatus === 'PENDING_REVIEW') step = t('paymentPending');
    else step = t('needsPayment', onlineCopy());
  } else if (request.status === 'READY_FOR_PICKUP') {
    step = t('ready');
  }

  return (
    <li className="flex flex-col sm:flex-row sm:items-center">
      <Link
        ref={link}
        href={`${base}/my-file/requests/${request.id}`}
        className="flex min-h-touch min-w-0 flex-1 items-center gap-3 p-4 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 break-words font-medium">{requestTitle(request, locale, labels.requestType)}</span>
            <Badge role="status" variant={requestStatusBadge(request.status)}>{labels.requestStatus[request.status]}</Badge>
          </span>
          {request.status === 'REJECTED' && request.rejectionReason ? (
            <span dir="auto" className="line-clamp-2 break-words text-sm text-muted-foreground">{request.rejectionReason}</span>
          ) : null}
          <span id={descriptionId} className="block text-xs text-muted-foreground">
            <bdi dir="ltr" className="font-mono">{request.requestNumber}</bdi>
            {' · '}
            {t('filedOn', { date: formatDate(request.createdAt) })}
          </span>
          {step ? <span className="block text-sm text-foreground">{step}</span> : null}
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
      </Link>
      {canCancel ? (
        <div className="px-4 pb-4 sm:pb-0 sm:ps-0">
          <CancelRequestDialog
            request={request}
            tenant={tenant}
            token={token}
            onCancelled={onCancelled}
            onSignedOut={onSignedOut}
            returnFocus={link}
            descriptionId={descriptionId}
          />
        </div>
      ) : null}
    </li>
  );
}
