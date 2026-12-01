'use client';

import { useTranslations } from 'next-intl';
import { Star } from 'lucide-react';
import { getLabels, type ComplaintReportDetail } from '@mechanization/shared-schemas';
import { complaintText } from '@/lib/complaints';
import { formatDateTime } from '@/lib/dates';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { cn } from '@/lib/utils';
import { ComplaintOverdueBadge } from './report-badges';

/** A report read back: what it is, who sent it and when, and the moments that matter. */
export function ReportFacts({ report, locale }: { report: ComplaintReportDetail; locale: string }) {
  const t = useTranslations('complaints.report.facts');
  const labels = getLabels(locale);
  const when = (value: string | null) => (value ? formatDateTime(value) : null);
  const rows: Array<[string, string | null]> = [
    [t('submitted'), when(report.submittedAt)],
    [t('firstResponse'), when(report.firstResponseAt)],
    [t('due'), when(report.dueAt)],
    [t('resolved'), when(report.resolvedAt)],
    [t('closed'), when(report.closedAt)],
  ];
  return (
    <SummaryList>
      <SummaryRow label={t('reference')} className="font-mono">
        <bdi dir="ltr">{report.reference}</bdi>
      </SummaryRow>
      <SummaryRow label={t('category')}>{complaintText(report.category.name, locale)}</SummaryRow>
      <SummaryRow label={t('priority')}>{labels.complaintPriority[report.priority]}</SummaryRow>
      <SummaryRow label={t('source')}>{labels.complaintSource[report.source]}</SummaryRow>
      <SummaryRow label={t('reporter')}>{report.reporter.name ?? t('unnamed')}</SummaryRow>
      {rows.map(([label, value]) =>
        value ? (
          <SummaryRow key={label} label={label} className="tabular-nums">
            {value}
          </SummaryRow>
        ) : null,
      )}
      {report.isOverdue ? (
        <SummaryRow label={t('state')}>
          <ComplaintOverdueBadge />
        </SummaryRow>
      ) : null}
    </SummaryList>
  );
}

/** The resident's 1 to 5 once the report was resolved, and what they wrote (D3-429). */
export function ReportRating({ rating, comment }: { rating: number; comment: string | null }) {
  const t = useTranslations('complaints.report.rating');
  return (
    <div className="space-y-2">
      <p className="flex items-center gap-1" aria-label={t('value', { rating })} role="img">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={cn('size-5', star <= rating ? 'fill-current text-warning' : 'text-muted-foreground/40')}
            aria-hidden
          />
        ))}
        <span className="ms-1 text-sm font-semibold tabular-nums" aria-hidden>
          {rating} / 5
        </span>
      </p>
      {comment ? <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{comment}</p> : null}
    </div>
  );
}
