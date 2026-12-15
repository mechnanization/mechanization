'use client';

import { useRef, useState, type RefObject } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { unbrokenNumber } from '@/lib/request-title';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ApiRequestError, logApiError } from '@/lib/api-client';
import { cancelMyRequest, type MyCitizenRequestView } from '@/lib/requests-api';

export function CancelRequestDialog({
  request,
  tenant,
  token,
  onCancelled,
  onSignedOut,
  returnFocus,
  descriptionId,
  disabled,
}: {
  request: MyCitizenRequestView;
  tenant: string;
  token: string;
  onCancelled: (request: MyCitizenRequestView) => void;
  onSignedOut: (caught: unknown) => boolean;
  returnFocus: RefObject<HTMLElement>;
  descriptionId?: string;
  disabled?: boolean;
}): React.JSX.Element {
  const t = useTranslations('citizenRequests.detail');
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-describedby={descriptionId}
        onClick={() => setOpen(true)}
      >
        {t('cancel')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          (trigger.current ?? returnFocus.current)?.focus();
        }}
        title={t('cancelTitle', { number: unbrokenNumber(request.requestNumber) })}
        description={t('cancelBody')}
        confirmLabel={t('cancelConfirm')}
        cancelLabel={t('keep')}
        busyLabel={t('cancelling')}
        onConfirm={async () => {
          try {
            onCancelled(await cancelMyRequest(tenant, token, { id: request.id }));
          } catch (caught) {
            logApiError(caught);
            if (onSignedOut(caught)) return;
            if (caught instanceof ApiRequestError && caught.code === 'REQUEST_BILL_OPEN') {
              throw new Error(t('cancelUnavailable'));
            }
            throw caught instanceof ApiRequestError && caught.message ? caught : new Error(t('cancelFailed'));
          }
        }}
      />
    </>
  );
}
