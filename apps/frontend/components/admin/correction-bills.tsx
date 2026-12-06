'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ArrowDownToLine, ArrowLeftRight, CheckCircle2, ClipboardCheck, History, Info, Loader2 } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import type { FeeAssessmentLine } from '@mechanization/shared-schemas';
import type { BillFigure, CorrectionAffectedBill } from '@/lib/api-client';
import { describeAssessment } from '@/lib/fee-assessment';
import { formatDate } from '@/lib/dates';
import { formatLbp } from '@/lib/currency';
import { AuditEntryItem } from '@/components/admin/audit-entry';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

/** The card's words (`fees.corrections.card`), as the two label helpers below take them. */
type CardWords = (key: string, values?: Record<string, string | number>) => string;

/** «محل تجاري على العقار 45 (120 م²)» — one unit a bill charged for. */
function lineLabel(line: FeeAssessmentLine, locale: string, t: CardWords): string {
  const labels = getLabels(locale);
  const type =
    (line.unitType && (labels.unitType as Record<string, string>)[line.unitType]) ||
    (labels.propertyType as Record<string, string>)[line.propertyType] ||
    line.propertyType;
  const where = line.propertyNumber ? ` ${t('lineWhere', { number: line.propertyNumber })}` : '';
  const area = line.unitArea != null ? ` (${t('lineArea', { area: line.unitArea })})` : '';
  return `${type}${where}${area}`;
}

/** Today's figure, as one phrase. */
function figureLabel(figure: BillFigure, locale: string, t: CardWords): string {
  if (figure.kind === 'ASSESSED') return formatLbp(figure.amount, locale);
  if (figure.kind === 'NOT_TARGETED') return t('notTargeted');
  return t('unassessableFigure', { reason: figure.reason });
}

const CHANGE_TONE: Record<CorrectionAffectedBill['changes'][number]['kind'], 'warning' | 'primary' | 'muted'> = {
  CORRECTION: 'warning',
  DATED_CHANGE: 'primary',
  EDIT: 'muted',
};

const STATUS_TONE: Record<string, 'destructive' | 'warning' | 'muted'> = {
  OVERDUE: 'destructive',
  PENDING_REVIEW: 'warning',
  UNPAID: 'muted',
};

/**
 * One open bill a correction affected: what it charged, what it would charge
 * today, why the two differ, and what the accountant decided.
 *
 * PAGE-11 (cleanup sprint, 2026-12-01): its words are `fees.corrections.card`; they were inline pairs.
 */
export function CorrectionBillCard({
  bill,
  locale,
  base,
  canReview,
  onReview,
  onLower,
}: {
  bill: CorrectionAffectedBill;
  locale: string;
  base: string;
  canReview: boolean;
  onReview: (bill: CorrectionAffectedBill) => void;
  /**
   * «تخفيض البند» (0131, BF-74), the manager's: lower one of the bill's charges; what was paid above it becomes a
   * credit on the person's file. Absent for any other role. Not offered on a bill under a citizen's claim.
   */
  onLower?: (bill: CorrectionAffectedBill) => void;
}) {
  const tCredit = useTranslations('credits.lower');
  const t = useTranslations('fees.corrections.card');
  const words: CardWords = (key, values) => t(key as never, values as never);
  const labels = getLabels(locale);
  const [showChanges, setShowChanges] = useState(false);
  const changesId = useId();
  const billedHow = describeAssessment(bill.billed, locale);
  const nowHow = bill.now.kind === 'ASSESSED' ? describeAssessment(bill.now.assessment, locale) : null;
  const difference = bill.difference;

  return (
    <li className="space-y-3 rounded-xl border bg-card p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0 space-y-0.5">
          <Link
            href={`${base}/citizens/${bill.citizenId}`}
            className="text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {bill.citizenName || t('citizen')}
          </Link>
          <p className="text-sm text-foreground">
            {bill.title}
            <span className="text-muted-foreground">
              {' · '}
              {bill.periodKey === 'ONCE' ? t('oneOff') : <bdi dir="ltr">{bill.periodKey}</bdi>}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <CellTag tone={STATUS_TONE[bill.status] ?? 'muted'}>
            {(labels.paymentStatus as Record<string, string>)[bill.status] ?? bill.status}
          </CellTag>
          <span>{t('due', { date: formatDate(bill.dueDate) })}</span>
          <span>{t('raised', { date: formatDate(bill.raisedAt) })}</span>
        </div>
      </div>

      {/* ── The two figures ── */}
      <dl className="grid gap-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-3">
        <div className="space-y-0.5">
          <dt className="text-xs text-muted-foreground">{t('onBill')}</dt>
          <dd className="font-medium tabular-nums">{formatLbp(bill.amount, locale)}</dd>
          {billedHow ? <dd className="text-xs text-muted-foreground">{billedHow}</dd> : null}
          {bill.paidAmount > 0 ? (
            <dd className="text-xs text-muted-foreground">{t('paidSoFar', { amount: formatLbp(bill.paidAmount, locale) })}</dd>
          ) : null}
          {bill.status === 'PAID' ? <dd className="text-xs text-muted-foreground">{t('paidNote')}</dd> : null}
        </div>
        <div className="space-y-0.5">
          <dt className="text-xs text-muted-foreground">{t('ifToday')}</dt>
          <dd className="font-medium tabular-nums">{figureLabel(bill.now, locale, words)}</dd>
          {nowHow ? <dd className="text-xs text-muted-foreground">{nowHow}</dd> : null}
        </div>
        <div className="space-y-0.5">
          <dt className="text-xs text-muted-foreground">{t('difference')}</dt>
          <dd
            className={cn(
              'font-semibold tabular-nums',
              difference === null ? 'text-muted-foreground' : difference < 0 ? 'text-warning' : 'text-primary',
            )}
          >
            {difference === null
              ? '—'
              : `${difference > 0 ? '+' : '−'}${formatLbp(Math.abs(difference), locale)}`}
          </dd>
          {difference !== null ? (
            <dd className="text-xs text-muted-foreground">{difference < 0 ? t('asksMore') : t('asksLess')}</dd>
          ) : null}
        </div>
      </dl>

      {/* ── Which units ── */}
      {bill.lines && (bill.lines.removed.length > 0 || bill.lines.added.length > 0) ? (
        <ul className="space-y-1 text-sm">
          {bill.lines.removed.map((line, index) => (
            <li key={`r${index}`} className="flex items-baseline gap-2">
              <span className="shrink-0 text-xs text-warning">{t('chargedNoLonger')}</span>
              <span>{lineLabel(line, locale, words)}</span>
            </li>
          ))}
          {bill.lines.added.map((line, index) => (
            <li key={`a${index}`} className="flex items-baseline gap-2">
              <span className="shrink-0 text-xs text-primary">{t('heldNotCharged')}</span>
              <span>{lineLabel(line, locale, words)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {/* ── What was recorded ── */}
      <div>
        <button
          type="button"
          aria-expanded={showChanges}
          aria-controls={changesId}
          onClick={() => setShowChanges((open) => !open)}
          className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <History className="size-4" aria-hidden />
          {showChanges
            ? t('changesHide', { count: bill.changes.length })
            : t('changesShow', { count: bill.changes.length })}
        </button>
        {showChanges ? (
          <ol id={changesId} className="mt-2 divide-y rounded-lg border px-3">
            {bill.changes.map((change) => (
              <li key={change.entry.id} className="pt-2.5">
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <CellTag tone={CHANGE_TONE[change.kind]}>{t(`kind.${change.kind}`)}</CellTag>
                  {change.effectiveOn ? (
                    <span className="text-muted-foreground">{t('tookEffect', { date: formatDate(change.effectiveOn) })}</span>
                  ) : null}
                  <span className="text-muted-foreground">{t('recordedOn', { date: formatDate(change.entry.createdAt) })}</span>
                </p>
                <ul>
                  <AuditEntryItem entry={change.entry} locale={locale} base={base} />
                </ul>
              </li>
            ))}
          </ol>
        ) : null}
      </div>

      {/* ── What was decided ── */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
        {bill.review ? (
          <p className={cn('flex items-start gap-1.5 text-sm', bill.review.current ? 'text-foreground' : 'text-muted-foreground')}>
            <CheckCircle2 className={cn('mt-0.5 size-4 shrink-0', bill.review.current ? 'text-success' : 'text-muted-foreground')} aria-hidden />
            <span>
              {t('reviewedBy', {
                name: bill.review.by ?? t('someone'),
                date: formatDate(bill.review.at),
                note: bill.review.note,
              })}
              {bill.review.current ? '' : ` ${t('reviewStale')}`}
            </span>
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t('notReviewed')}</p>
        )}
        <div className="flex flex-wrap gap-2">
          {onLower && bill.status !== 'PENDING_REVIEW' ? (
            <Button size="sm" variant="outline" onClick={() => onLower(bill)}>
              <ArrowDownToLine className="size-4" aria-hidden />
              {tCredit('action')}
            </Button>
          ) : null}
          {canReview && !bill.review?.current ? (
            <Button size="sm" variant="outline" onClick={() => onReview(bill)}>
              <ClipboardCheck className="size-4" aria-hidden />
              {t('record')}
            </Button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/**
 * Recording what was decided about a bill. It changes nothing on the bill: it
 * says who looked at it, at which figure, and what they will do.
 */
export function BillReviewDialog({
  bill,
  open,
  saving,
  error,
  locale,
  onCancel,
  onConfirm,
}: {
  bill: CorrectionAffectedBill | null;
  open: boolean;
  saving: boolean;
  error: string | null;
  locale: string;
  onCancel: () => void;
  onConfirm: (note: string) => void;
}) {
  const t = useTranslations('fees.corrections.dialog');
  const tCard = useTranslations('fees.corrections.card');
  const tCommon = useTranslations('common');
  const noteId = useId();
  const [note, setNote] = useState('');
  if (!bill) return null;
  const ready = note.trim().length >= 3;

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (value || saving) return;
        setNote('');
        onCancel();
      }}
    >
      <DialogContent className="max-w-lg" closeLabel={tCommon('close')}>
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span aria-hidden className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <ArrowLeftRight className="size-5" />
            </span>
            <div className="min-w-0 space-y-1.5 text-start">
              <DialogTitle>{t('title')}</DialogTitle>
              <DialogDescription>
                {t('body', {
                  title: bill.title,
                  citizen: bill.citizenName,
                  billed: formatLbp(bill.amount, locale),
                  today: figureLabel(bill.now, locale, (key, values) => tCard(key as never, values as never)),
                })}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <p className="flex items-start gap-1.5 rounded-md bg-muted/50 p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t('notice')}
        </p>

        <Field label={t('decided')} htmlFor={noteId} required error={error ?? undefined}>
          <Textarea
            id={noteId}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder={t('placeholder')}
          />
        </Field>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="outline"
            onClick={() => {
              setNote('');
              onCancel();
            }}
            disabled={saving}
            className="h-11 w-full sm:h-10 sm:w-auto"
          >
            {t('cancel')}
          </Button>
          <Button
            onClick={() => onConfirm(note.trim())}
            disabled={!ready || saving}
            className="h-11 w-full sm:h-10 sm:w-auto"
          >
            {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ClipboardCheck className="size-4" aria-hidden />}
            {t('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
