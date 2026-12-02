'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { ImageIcon, MapPin } from 'lucide-react';
import { type ComplaintReportListItem } from '@mechanization/shared-schemas';
import { complaintText } from '@/lib/complaints';
import { formatDateTime, formatRelative } from '@/lib/dates';
import { ComplaintOverdueBadge, ComplaintPriorityBadge, ComplaintStatusBadge } from './report-badges';
import { PrivateImage } from './private-image';

/** The queue's rows (D3-425): the photo, the reference and title, the category, status, priority, owner and age. */
export function useQueueColumns({
  base,
  locale,
  onPhotoExpired,
}: {
  base: string;
  locale: string;
  /** A thumbnail's newest link failed: the queue is read again for a fresh one. */
  onPhotoExpired: () => void;
}): ColumnDef<ComplaintReportListItem>[] {
  const t = useTranslations('complaints.queue');

  return useMemo<ColumnDef<ComplaintReportListItem>[]>(
    () => [
      {
        id: 'report',
        header: t('columns.report'),
        meta: { mobile: 'primary', cellClassName: 'whitespace-normal' },
        cell: ({ row }) => {
          const report = row.original;
          return (
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted">
                <PrivateImage
                  src={report.thumbnailUrl}
                  alt=""
                  className="size-full"
                  onExpired={onPhotoExpired}
                  fallback={<ImageIcon className="size-5 text-muted-foreground" aria-hidden />}
                />
              </span>
              <div className="min-w-0 space-y-0.5">
                <Link
                  href={`${base}/complaints/${report.id}`}
                  className="line-clamp-2 break-words font-medium text-primary underline-offset-4 hover:underline"
                >
                  {report.title}
                </Link>
                <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <bdi dir="ltr" className="font-mono tabular-nums">
                    {report.reference}
                  </bdi>
                  {report.locationLabel ? (
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <MapPin className="size-3 shrink-0" aria-hidden />
                      <span className="truncate">{report.locationLabel}</span>
                    </span>
                  ) : null}
                </p>
              </div>
            </div>
          );
        },
      },
      {
        id: 'category',
        header: t('columns.category'),
        cell: ({ row }) => complaintText(row.original.category.name, locale),
      },
      {
        id: 'status',
        header: t('columns.status'),
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            <ComplaintStatusBadge status={row.original.status} locale={locale} />
            {row.original.isOverdue ? <ComplaintOverdueBadge /> : null}
          </div>
        ),
      },
      {
        id: 'priority',
        header: t('columns.priority'),
        cell: ({ row }) => <ComplaintPriorityBadge priority={row.original.priority} locale={locale} />,
      },
      {
        id: 'team',
        header: t('columns.team'),
        meta: { cellClassName: 'whitespace-normal' },
        cell: ({ row }) => {
          const { team, assignee } = row.original;
          if (!team && !assignee) return <span className="text-muted-foreground">{t('unassigned')}</span>;
          return (
            <div className="min-w-0">
              {team ? <p className="break-words">{complaintText(team.name, locale)}</p> : null}
              {assignee ? (
                <p className="break-words text-xs text-muted-foreground">{assignee.name ?? t('unnamed')}</p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'age',
        header: t('columns.age'),
        cell: ({ row }) => (
          <time dateTime={row.original.submittedAt} title={formatDateTime(row.original.submittedAt)}>
            {formatRelative(row.original.submittedAt, locale)}
          </time>
        ),
      },
    ],
    [t, base, locale, onPhotoExpired],
  );
}
