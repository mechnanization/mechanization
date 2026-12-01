'use client';

import { useTranslations } from 'next-intl';
import { Clock } from 'lucide-react';
import {
  getLabels,
  type ComplaintPriority,
  type ComplaintStatusSummary,
} from '@mechanization/shared-schemas';
import { complaintPriorityVariant, complaintText, complaintToneVariant } from '@/lib/complaints';
import { Badge } from '@/components/ui/badge';

/** A report's status, in its name and Day3ati's colour family for it. */
export function ComplaintStatusBadge({ status, locale }: { status: ComplaintStatusSummary; locale: string }) {
  return <Badge variant={complaintToneVariant(status.tone)}>{complaintText(status.name, locale)}</Badge>;
}

export function ComplaintPriorityBadge({ priority, locale }: { priority: ComplaintPriority; locale: string }) {
  return (
    <Badge variant={complaintPriorityVariant(priority)}>{getLabels(locale).complaintPriority[priority]}</Badge>
  );
}

/** «متأخرة»: open and past its due date. Said in words, with a clock beside them (COL-3). */
export function ComplaintOverdueBadge() {
  const t = useTranslations('complaints');
  return (
    <Badge variant="soft-destructive" className="gap-1">
      <Clock className="size-3" aria-hidden />
      {t('overdue')}
    </Badge>
  );
}
