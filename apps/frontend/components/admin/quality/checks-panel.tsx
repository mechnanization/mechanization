'use client';

import { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, ExpandedState } from '@tanstack/react-table';
import { ClipboardList, Loader2, Shuffle } from 'lucide-react';
import {
  CHECK_DIFFERENCE,
  getLabels,
  municipalDaysAgo,
  municipalToday,
  qualityLabels,
  type CheckDifference,
} from '@mechanization/shared-schemas';
import { ApiRequestError, logApiError } from '@/lib/api-client';
import {
  assignQualityCheck,
  completeQualityCheck,
  drawQualitySample,
  getQualityChecks,
  type QualityCheck,
} from '@/lib/quality-api';
import { formatDate, formatDateTime } from '@/lib/dates';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';
import { param, useUrlState } from '@/lib/use-url-state';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { DatePicker } from '@/components/ui/date-picker';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

const UNASSIGNED = 'UNASSIGNED';

/** The two lists, in display order — also what `?status=` may name. */
const CHECK_STATUSES = ['OPEN', 'DONE'] as const satisfies readonly QualityCheck['status'][];

/**
 * Which list is showing. The sample's period and share are not here: they are
 * what «سحب عيّنة» draws with, not a view of anything, and a reload or a link
 * from last week should not hand the next draw last week's dates.
 */
export const CHECKS_URL = { status: param.oneOf(CHECK_STATUSES, 'OPEN') };

/**
 * «عيّنة التحقق» — a share of each officer's records, re-checked on the ground
 * by somebody else.
 *
 * The share is per officer on purpose: 5% of the municipality would be mostly
 * the busiest officer's work and would say nothing about anyone else's. What
 * comes back is not a correction — a wrong record is fixed the ordinary way —
 * it is the one number that says how often what was filed matches what is
 * there.
 */
export function ChecksPanel({
  tenant,
  base,
  locale,
  token,
  canReview,
  officers,
}: {
  tenant: string;
  base: string;
  locale: string;
  token: string | null;
  /** Supervisors draw and assign; an officer only answers what is theirs to do. */
  canReview: boolean;
  officers: Array<{ id: string; name: string }>;
}) {
  const en = locale === 'en';
  const quality = qualityLabels(locale);
  const toast = useToast();
  const t = useTranslations('qualityChecks');
  const tCommon = useTranslations('common');

  const [{ status }, setList] = useUrlState(CHECKS_URL);
  const [from, setFrom] = useState(municipalDaysAgo(7));
  const [to, setTo] = useState(municipalToday());
  const [percent, setPercent] = useState('5');
  const [drawing, setDrawing] = useState(false);
  /** The checks a write is being saved for: their controls are held. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /* The same two, as of this instant: two presses in one tick see them, where state is a render late (STA-3). */
  const inFlight = useRef(new Set<string>());
  const drawingRef = useRef(false);
  const queryClient = useQueryClient();
  const [answering, setAnswering] = useState<string | null>(null);

  const query = useStaffQuery({
    queryKey: ['quality-checks', tenant, status],
    queryFn: (tok, signal) => getQualityChecks(tenant, tok, { status }, signal),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
    keepPrevious: true,
  });

  /*
    A draw, an assignment or a result changes both lists of checks, what «حسب الموظف» counts and
    what the checker has waiting.
  */
  const reread = (): Promise<unknown> => {
    void queryClient.invalidateQueries({ queryKey: ['quality-officers', tenant] });
    void queryClient.invalidateQueries({ queryKey: ['quality-my-tasks', tenant] });
    return queryClient.invalidateQueries({ queryKey: ['quality-checks', tenant] });
  };

  const draw = async () => {
    if (!token || drawingRef.current) return;
    drawingRef.current = true;
    setDrawing(true);
    try {
      const result = await drawQualitySample(tenant, token, { from, to, percent: Number(percent) || 5 });
      toast.success(result.sampled > 0 ? t('sample.drawn', { count: result.sampled }) : t('sample.covered'));
      await reread();
    } catch (caught) {
      logApiError(caught);
      toast.error(caught instanceof ApiRequestError ? caught.message : t('sample.drawFailed'));
    } finally {
      drawingRef.current = false;
      setDrawing(false);
    }
  };

  const run = async (id: string, work: () => Promise<unknown>, done: string) => {
    if (!token || inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setBusy(new Set(inFlight.current));
    try {
      await work();
      toast.success(done);
      // Only the answer of the check just saved: another may be half written.
      setAnswering((current) => (current === id ? null : current));
      await reread();
    } catch (caught) {
      logApiError(caught);
      toast.error(caught instanceof ApiRequestError ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current.delete(id);
      setBusy(new Set(inFlight.current));
    }
  };

  const view = readView(query.data, query.error);

  const tableLabels = useTableLabels({ empty: t(`empty.${status}`) });
  /** The one row open is the check being answered: its form is the row's only content (see `DataTable.expanded`). */
  const open: ExpandedState = answering ? { [answering]: true } : {};

  const citizenColumn: ColumnDef<QualityCheck> = {
    id: 'citizen',
    header: t('table.citizen'),
    meta: { mobile: 'primary' },
    cell: ({ row: { original: check } }) => <CheckCitizen check={check} base={base} />,
  };
  const propertiesColumn: ColumnDef<QualityCheck> = {
    id: 'properties',
    header: t('table.properties'),
    cell: ({ row: { original: check } }) => <CheckProperties check={check} locale={locale} />,
  };
  const filedColumn: ColumnDef<QualityCheck> = {
    id: 'filed',
    header: t('card.filedBy'),
    cell: ({ row: { original: check } }) => (
      <div className="space-y-0.5">
        <p>{check.originalOfficer?.name ?? '—'}</p>
        <p className="text-xs text-muted-foreground">{formatDate(check.filedAt)}</p>
      </div>
    ),
  };

  const openColumns: ColumnDef<QualityCheck>[] = [
    citizenColumn,
    propertiesColumn,
    filedColumn,
    {
      id: 'assigned',
      header: t('card.assignedTo'),
      cell: ({ row: { original: check } }) =>
        canReview ? (
          <AssignSelect
            check={check}
            officers={officers}
            disabled={busy.has(check.id)}
            onAssign={(officerId) =>
              run(check.id, () => assignQualityCheck(tenant, token!, check.id, officerId), t('card.assigned'))
            }
          />
        ) : check.assignedTo ? (
          check.assignedTo.name
        ) : (
          <span className="text-muted-foreground">{t('card.unassigned')}</span>
        ),
    },
    {
      id: 'actions',
      header: '',
      meta: { align: 'end', mobile: 'actions' },
      cell: ({ row: { original: check } }) =>
        answering === check.id ? null : (
          <Button
            size="sm"
            disabled={busy.has(check.id)}
            onClick={() => setAnswering(check.id)}
          >
            {t('card.record')}
          </Button>
        ),
    },
  ];

  const doneColumns: ColumnDef<QualityCheck>[] = [
    citizenColumn,
    propertiesColumn,
    filedColumn,
    {
      id: 'result',
      header: t('table.result'),
      /*
        The result keeps its badge: it is the one state of the record this row is
        about, and a check with no marker is one you have to read to know the answer.
      */
      cell: ({ row: { original: check } }) => (
        <div className="space-y-1">
          <Badge variant={check.result === 'MATCHES' ? 'soft-success' : 'soft-destructive'}>
            {quality.checkResult[check.result ?? 'MATCHES']}
          </Badge>
          {check.differences.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              {check.differences.map((code) => quality.checkDifference[code] ?? code).join(tCommon('listSeparator'))}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      id: 'checkedBy',
      header: t('table.checkedBy'),
      cell: ({ row: { original: check } }) => (
        <div className="space-y-0.5">
          <p>{check.checkedBy ?? '—'}</p>
          {check.checkedAt ? <p className="text-xs text-muted-foreground">{formatDateTime(check.checkedAt)}</p> : null}
        </div>
      ),
    },
    {
      id: 'notes',
      header: t('table.notes'),
      cell: ({ row: { original: check } }) =>
        check.notes ? <p className="max-w-sm text-xs">{check.notes}</p> : <span className="text-muted-foreground">—</span>,
    },
  ];

  return (
    <div className="space-y-4">
      {canReview ? (
        <section className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="sample-from" className="text-xs text-muted-foreground">
              {t('sample.from')}
            </Label>
            <DatePicker id="sample-from" value={from} onChange={setFrom} max={to} locale={en ? 'en' : 'ar'} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sample-to" className="text-xs text-muted-foreground">
              {t('sample.to')}
            </Label>
            <DatePicker id="sample-to" value={to} onChange={setTo} max={municipalToday()} locale={en ? 'en' : 'ar'} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sample-percent" className="text-xs text-muted-foreground">
              {t('sample.share')}
            </Label>
            <Input
              id="sample-percent"
              inputMode="numeric"
              dir="ltr"
              className="h-10 text-start"
              value={percent}
              onChange={(event) => setPercent(event.target.value.replace(/\D/g, '').slice(0, 2))}
            />
          </div>
          <Button className="h-10 gap-1.5" onClick={draw} disabled={drawing || !from || !to}>
            {drawing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Shuffle className="size-4" aria-hidden />}
            {t('sample.draw')}
          </Button>
        </section>
      ) : null}

      <div className="flex gap-1.5">
        {CHECK_STATUSES.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={status === value}
            onClick={() => setList({ status: value })}
            className={cn(
              'min-h-9 rounded-md border px-3 text-sm transition-colors',
              status === value ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-accent',
            )}
          >
            {t(`status.${value}`)}
          </button>
        ))}
      </div>

      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}
      {view.state === 'failed' ? (
        <ErrorState description={view.error} offline={query.offline} onRetry={query.refetch} />
      ) : view.state === 'loading' ? (
        <LoadingState label={t('loading')} />
      ) : view.data.items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={t(`empty.${status}`)}
          description={canReview && status === 'OPEN' ? t('empty.openBody') : undefined}
        />
      ) : (
        /*
          A table (the product owner's request, 2026-11-30): one row per check,
          the columns its list asks — an open check is to be assigned and done, a
          finished one is read for its result. «تسجيل ما وجدته» opens its form
          under the row, and the open row is the one being answered (`open`).
        */
        <DataTable
          columns={status === 'OPEN' ? openColumns : doneColumns}
          data={view.data.items}
          labels={tableLabels}
          getRowId={(check) => check.id}
          searchable={false}
          sortable={false}
          paginated={false}
          expanded={open}
          getRowCanExpand={() => true}
          renderSubRow={(row) =>
            answering === row.original.id ? (
              <AnswerForm
                locale={locale}
                busy={busy.has(row.original.id)}
                onCancel={() => setAnswering(null)}
                onSubmit={(input) =>
                  run(
                    row.original.id,
                    () => completeQualityCheck(tenant, token!, row.original.id, input),
                    t('card.recorded'),
                  )
                }
              />
            ) : null
          }
        />
      )}
    </div>
  );
}

/** Who the check is about and the record's reference: a row's first cell. */
function CheckCitizen({ check, base }: { check: QualityCheck; base: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <Link
        href={`${base}/citizens/${encodeURIComponent(check.citizen.id)}`}
        className="font-semibold text-primary underline-offset-4 hover:underline"
      >
        {check.citizen.name}
      </Link>
      <span dir="ltr" className="font-mono text-xs text-muted-foreground">
        {check.referenceNumber}
      </span>
    </div>
  );
}

/**
 * The property or properties the check is about, one line each: type, رقم العقار,
 * building and the units the record names — the same facts «اعتماد السجلات» shows.
 */
function CheckProperties({ check, locale }: { check: QualityCheck; locale: string }) {
  const t = useTranslations('qualityChecks.card');
  const tCommon = useTranslations('common');
  const labels = getLabels(locale);
  return (
    <ul className="space-y-0.5">
      {check.properties.map((card, index) => (
        <li key={`${check.id}-${index}`}>
          {[
            labels.propertyType[card.propertyType as never] ?? card.propertyType,
            card.occupancyType ? (labels.occupancyType[card.occupancyType as never] ?? card.occupancyType) : null,
            card.propertyNumber ? `${t('parcel')} ${card.propertyNumber}` : null,
            [card.buildingCode, card.buildingName].filter(Boolean).join(' — ') || null,
            card.units.length > 0 ? card.units.join(tCommon('listSeparator')) : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </li>
      ))}
    </ul>
  );
}

/**
 * Whom an open check is assigned to, changed in place by a supervisor.
 *
 * Its own id (`useId`): the table mounts a row twice, the phone card and the
 * table row, and two controls may not share one. Named by `aria-label`, since
 * the column's heading says what it is.
 */
function AssignSelect({
  check,
  officers,
  disabled,
  onAssign,
}: {
  check: QualityCheck;
  officers: Array<{ id: string; name: string }>;
  disabled: boolean;
  onAssign: (officerId: string | null) => void;
}) {
  const t = useTranslations('qualityChecks.card');
  const id = `assign-${check.id}-${useId()}`;
  return (
    <Select
      value={check.assignedTo?.id ?? UNASSIGNED}
      disabled={disabled}
      onValueChange={(value) => onAssign(value === UNASSIGNED ? null : value)}
    >
      <SelectTrigger id={id} aria-label={t('assignedTo')} className="h-9 w-[12rem]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={UNASSIGNED}>{t('anyone')}</SelectItem>
        {officers
          .filter((officer) => officer.id !== check.originalOfficer?.id)
          .map((officer) => (
            <SelectItem key={officer.id} value={officer.id}>
              {officer.name}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  );
}

/** What the checker found on the ground. «مختلف» has to say what and write it down. */
export function AnswerForm({
  locale,
  busy,
  onCancel,
  onSubmit,
}: {
  locale: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: (input: { result: 'MATCHES' | 'DIFFERS'; differences: CheckDifference[]; notes?: string }) => void;
}) {
  const t = useTranslations('qualityChecks.answer');
  const quality = qualityLabels(locale);
  const [result, setResult] = useState<'MATCHES' | 'DIFFERS' | null>(null);
  const [differences, setDifferences] = useState<CheckDifference[]>([]);
  const [notes, setNotes] = useState('');
  const ready = result === 'MATCHES' || (result === 'DIFFERS' && differences.length > 0 && notes.trim().length > 0);

  return (
    <div className="mt-3 space-y-3 rounded-lg border bg-muted/20 p-3">
      <div role="radiogroup" className="grid gap-1.5 sm:grid-cols-2">
        {(['MATCHES', 'DIFFERS'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={result === value}
            onClick={() => setResult(value)}
            className={cn(
              'min-h-11 rounded-md border px-3 text-start text-sm transition-colors',
              result === value ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-accent',
            )}
          >
            {value === 'MATCHES' ? t('matches') : t('differs')}
          </button>
        ))}
      </div>

      {result === 'DIFFERS' ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {CHECK_DIFFERENCE.map((code) => {
              const on = differences.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setDifferences((current) => (on ? current.filter((value) => value !== code) : [...current, code]))
                  }
                  className={cn(
                    'min-h-8 rounded-md border px-2.5 text-xs transition-colors',
                    on ? 'border-primary bg-primary/10 font-medium text-primary' : 'hover:bg-accent',
                  )}
                >
                  {quality.checkDifference[code]}
                </button>
              );
            })}
          </div>
          <Textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
            className="min-h-[72px] text-base sm:text-sm"
            placeholder={t('notes')}
          />
        </>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          {t('cancel')}
        </Button>
        <Button
          size="sm"
          disabled={!ready || busy}
          onClick={() => onSubmit({ result: result!, differences, notes: notes.trim() || undefined })}
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          {t('save')}
        </Button>
      </div>
    </div>
  );
}
