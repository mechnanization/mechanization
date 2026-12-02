'use client';

import { useTranslations } from 'next-intl';
import {
  ADJUSTMENT_REASON_MIN,
  cancelBillSchema,
  getLabels,
} from '@mechanization/shared-schemas';
import {
  type CitizenProfilePayment,
} from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';

/** «إلغاء الفاتورة»: the manager's, on a bill nothing was paid on, with the request it cancels said first. */
export function CancelBillDialog({
  cancelOpen,
  setCancelOpen,
  cancelInput,
  confirmCancel,
  requestOpen,
  linkedRequest,
  labels,
  payment,
  cancelReason,
  setCancelReason,
}: {
  cancelOpen: boolean;
  setCancelOpen: (open: boolean) => void;
  cancelInput: ReturnType<typeof cancelBillSchema.safeParse>;
  confirmCancel: () => Promise<void>;
  requestOpen: boolean;
  linkedRequest: CitizenProfilePayment['request'] | null;
  labels: ReturnType<typeof getLabels>;
  payment: CitizenProfilePayment | null;
  cancelReason: string;
  setCancelReason: (reason: string) => void;
}): React.JSX.Element {
  const tCancel = useTranslations('counterPayment.cancelBill');
  const tArrears = useTranslations('arrearsBill');
  return (
  <ConfirmDialog
    open={cancelOpen}
    onOpenChange={setCancelOpen}
    title={tCancel('title')}
    description={tCancel('description')}
    confirmLabel={tCancel('confirm')}
    cancelLabel={tCancel('keep')}
    busyLabel={tCancel('busy')}
    confirmDisabled={!cancelInput.success}
    onConfirm={confirmCancel}
  >
    {requestOpen && linkedRequest ? (
      <Alert variant="warning">
        {tCancel.rich('requestWarning', {
          number: linkedRequest.requestNumber,
          type: labels.requestType[linkedRequest.requestType],
          code: (chunks) => (
            <bdi dir="ltr" className="font-mono">
              {chunks}
            </bdi>
          ),
        })}
      </Alert>
    ) : null}
    {payment?.arrears ? (
      // A citizen who proves they paid long ago: the reason cites the old receipt, as the books never held it.
      <Alert variant="info">{tArrears('cancelHint')}</Alert>
    ) : null}
    {/* The minimum in the caption from the start; a reason typed short of it says so under the field. */}
    <Field
      label={tCancel('reason', { min: ADJUSTMENT_REASON_MIN })}
      htmlFor="cancel-bill-reason"
      required
      error={cancelReason && !cancelInput.success ? tCancel('reasonTooShort', { min: ADJUSTMENT_REASON_MIN }) : undefined}
    >
      <Textarea
        id="cancel-bill-reason"
        value={cancelReason}
        maxLength={500}
        placeholder={payment?.arrears ? tArrears('cancelPlaceholder') : tCancel('reasonPlaceholder')}
        onChange={(event) => setCancelReason(event.target.value)}
      />
    </Field>
  </ConfirmDialog>
  );
}
