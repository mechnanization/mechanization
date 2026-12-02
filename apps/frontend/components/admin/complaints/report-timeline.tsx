'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight, Eye, Lock, Send } from 'lucide-react';
import {
  COMPLAINT_REPLY_MAX,
  getLabels,
  type ComplaintReportDetail,
  type ComplaintTimelineEntry,
} from '@mechanization/shared-schemas';
import { replyToComplaint } from '@/lib/api-client';
import { useApplyReport, useComplaintWrite } from '@/lib/complaints';
import { formatDateTime } from '@/lib/dates';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { ComplaintStatusBadge } from './report-badges';

/**
 * Everything that happened to a report, oldest first. What the resident reads and
 * what only staff read are drawn apart and said in words (D3-433): a public reply
 * is tinted and marked «يقرأها المواطن», an internal note framed and marked with
 * a lock.
 */
export function ReportTimeline({ report, locale }: { report: ComplaintReportDetail; locale: string }) {
  const t = useTranslations('complaints.report.timeline');
  const entries = [...report.timeline].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (entries.length === 0) return <p className="text-sm text-muted-foreground">{t('empty')}</p>;
  return (
    <ol className="space-y-3">
      {entries.map((entry) => (
        <li key={entry.id}>
          <Entry entry={entry} locale={locale} reporterId={report.reporter.id} />
        </li>
      ))}
    </ol>
  );
}

function Entry({ entry, locale, reporterId }: { entry: ComplaintTimelineEntry; locale: string; reporterId: string }) {
  const t = useTranslations('complaints.report.timeline');
  const labels = getLabels(locale);
  const Arrow = locale === 'en' ? ArrowRight : ArrowLeft;
  const note = entry.type === 'internalNote';
  const publicText = !note && entry.isPublic && Boolean(entry.body);
  const actor = entry.actor
    ? entry.actor.id === reporterId
      ? t('resident')
      : (entry.actor.name ?? t('unnamed'))
    : null;

  return (
    <div
      className={cn(
        'rounded-lg border p-3',
        note && 'border-warning/40 bg-warning/5',
        publicText && 'border-info/40 bg-info/5',
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold">{labels.complaintEvent[entry.type]}</p>
        <p className="text-xs text-muted-foreground">
          {actor ? <span>{actor} · </span> : null}
          <time dateTime={entry.createdAt} className="tabular-nums">
            {formatDateTime(entry.createdAt)}
          </time>
        </p>
      </div>
      {entry.fromStatus || entry.toStatus ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {entry.fromStatus ? <ComplaintStatusBadge status={entry.fromStatus} locale={locale} /> : null}
          {entry.fromStatus && entry.toStatus ? (
            <>
              <Arrow className="size-3.5 text-muted-foreground" aria-hidden />
              <span className="sr-only">{t('to')}</span>
            </>
          ) : null}
          {entry.toStatus ? <ComplaintStatusBadge status={entry.toStatus} locale={locale} /> : null}
        </div>
      ) : null}
      {entry.body ? <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{entry.body}</p> : null}
      {note ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-warning">
          <Lock className="size-3.5" aria-hidden />
          {t('internalMark')}
        </p>
      ) : publicText ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-info">
          <Eye className="size-3.5" aria-hidden />
          {t('publicMark')}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Writes to a report: an internal note, which is what it starts on, or a reply the
 * resident reads (Day3ati notifies them). The two are chosen apart and the button
 * names who will read it.
 */
export function ReplyComposer({
  tenant,
  token,
  locale,
  reportId,
}: {
  tenant: string;
  token: string;
  locale: string;
  reportId: string;
}) {
  const t = useTranslations('complaints.report.composer');
  const toast = useToast();
  const apply = useApplyReport(tenant);
  const write = useComplaintWrite(t('failed'));
  const [audience, setAudience] = useState<'internal' | 'public'>('internal');
  const [body, setBody] = useState('');
  const isPublic = audience === 'public';
  const fieldId = `complaint-reply-${reportId}`;

  const send = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const text = body.trim();
    if (!text) return;
    await write.run(async () => {
      const next = await replyToComplaint(tenant, token, locale, reportId, { body: text, isPublic });
      await apply(next);
      setBody('');
      toast.success(isPublic ? t('sent') : t('saved'));
    });
  };

  return (
    <form className="space-y-3" onSubmit={send}>
      <SegmentedControl
        aria-label={t('audience')}
        value={audience}
        onChange={(value) => setAudience(value as 'internal' | 'public')}
        options={[
          { value: 'internal', label: t('internal'), icon: Lock },
          { value: 'public', label: t('public'), icon: Eye },
        ]}
        fullWidth={false}
        disabled={write.busy}
      />
      <Field htmlFor={fieldId} label={isPublic ? t('publicLabel') : t('internalLabel')} required>
        <Textarea
          id={fieldId}
          value={body}
          maxLength={COMPLAINT_REPLY_MAX}
          disabled={write.busy}
          placeholder={isPublic ? t('publicPlaceholder') : t('internalPlaceholder')}
          onChange={(event) => setBody(event.target.value)}
          className="min-h-24"
        />
      </Field>
      <p className="text-end text-xs tabular-nums text-muted-foreground" dir="ltr">
        {body.length} / {COMPLAINT_REPLY_MAX}
      </p>
      {write.failure ? (
        <Alert variant="destructive" live="alert">
          {write.failure}
        </Alert>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" disabled={write.busy || body.trim() === ''}>
          <Send className="size-4 rtl:-scale-x-100" aria-hidden />
          {write.busy ? t('sending') : isPublic ? t('sendPublic') : t('saveInternal')}
        </Button>
      </div>
    </form>
  );
}
