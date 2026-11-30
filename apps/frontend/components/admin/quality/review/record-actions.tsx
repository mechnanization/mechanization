'use client';

import { useTranslations } from 'next-intl';
import { Check, ChevronDown, FileQuestion, Loader2, Undo2 } from 'lucide-react';
import type { ReviewQueueItem } from '@/lib/quality-api';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

/**
 * A record's row of answers: its details, «استكمال», «إعادة إلى الموظف» and
 * «اعتماد». The return's reason is written in the row's details, under the
 * record it is about (`ReturnForm`, opened by «إعادة»), never in a dialog over it.
 */
export function RecordActions({
  item,
  busy,
  open,
  onToggleDetails,
  onReturn,
  onFill,
  onApprove,
}: {
  item: ReviewQueueItem;
  /** A decision on this record is being saved. */
  busy: boolean;
  /** Its details are showing under the row. */
  open: boolean;
  onToggleDetails: () => void;
  onReturn: () => void;
  onFill: () => void;
  onApprove: () => void;
}): React.JSX.Element {
  const t = useTranslations('recordReview');

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button variant="ghost" size="sm" className="gap-1" aria-expanded={open} onClick={onToggleDetails}>
        <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} aria-hidden />
        {open ? t('table.hideDetails') : t('table.details')}
      </Button>
      {/*
        «استكمال» sits with the two decisions, because it is the third answer a
        reviewer has: approve the gap as it is, send the officer back out, or fill
        it in from the deed on the desk without leaving the queue. Shown with
        flags only — a dialog that opens to say «لا توجد معلومات ناقصة» is a
        button that wasted the click. Safe on every row: the queue's row *is*
        the citizen's latest registration (`DISTINCT ON (citizenId)`), the one
        the dialog writes.
      */}
      {item.flags.length > 0 ? (
        <Button variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={onFill}>
          <FileQuestion className="size-4" aria-hidden />
          {t('actions.fill')}
        </Button>
      ) : null}
      {item.state !== 'RETURNED' ? (
        <Button variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={onReturn}>
          <Undo2 className="size-4" aria-hidden />
          {t('actions.return')}
        </Button>
      ) : null}
      <Button size="sm" className="gap-1.5" disabled={busy} onClick={onApprove}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
        {item.state === 'APPROVED' ? t('actions.approveAgain') : t('actions.approve')}
      </Button>
    </div>
  );
}
