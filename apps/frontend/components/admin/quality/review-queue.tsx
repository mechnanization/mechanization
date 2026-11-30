'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import type { ColumnDef, ExpandedState } from '@tanstack/react-table';
import { ClipboardCheck, FileQuestion } from 'lucide-react';
import { getLabels, qualityLabels } from '@mechanization/shared-schemas';
import { ApiRequestError, logApiError } from '@/lib/api-client';
import {
  approveRecord,
  getReviewQueue,
  returnRecord,
  type ReviewQueueItem,
  type ReviewTab,
} from '@/lib/quality-api';
import { CompleteRecordDialog } from '@/components/admin/complete-record-dialog';
import { formatDateTime, formatRelative } from '@/lib/dates';
import { flagFieldLabel } from '@/lib/field-flags';
import { useStaffQuery } from '@/lib/use-staff-query';
import { usePagerLabels } from '@/lib/use-pager-labels';
import { useTableLabels } from '@/lib/use-table-labels';
import { param, useUrlPagination, useUrlState } from '@/lib/use-url-state';
import { pageWithRows } from '@/lib/url-state';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Label } from '@/components/ui/label';
import { Pager } from '@/components/ui/pager';
import { Tabs, TabsContent, TabsCount, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { RecordActions } from './review/record-actions';
import { RecordDetails, RecordHeading } from './review/record-details';
import { RecordHistory } from './review/record-history';
import { ReturnForm } from './review/return-form';

const ANY = 'ANY';

/** The queue's tabs, in display order — also what `?tab=` may name. */
const REVIEW_TABS = ['TO_REVIEW', 'RETURNED', 'APPROVED'] as const satisfies readonly ReviewTab[];

/**
 * The queue's filters, in the URL so a reload keeps them. `queue` is the state
 * filter (it was `tab` until «الجودة» became one page with `?tab=` of its own,
 * NAV-03). The officer is a staff row id, never a name. Which card has its «إعادة إلى الموظف» form or
 * «استكمال» dialog open is not here: both write.
 */
export const REVIEW_QUEUE_URL = {
  queue: param.oneOf(REVIEW_TABS, 'TO_REVIEW'),
  officer: param.id(),
  flagged: param.flag(),
};

/** Records a page: rows, each a decision, so fewer than a register's rows. */
const REVIEW_PAGE_SIZE = 30;

/**
 * «اعتماد السجلات» — a second pair of eyes on what the field filed.
 *
 * One row per record, carrying what a reviewer decides on: who filed it, when,
 * what property it claims, what they left «غير مؤكَّد». The answers sit at the
 * row's end; the record in full and its review history open under the row, and
 * «إعادة إلى الموظف» opens its reason there rather than in a dialog, because the
 * reason is the decision and a modal would hide the record it is about.
 */
export function ReviewQueue({
  tenant,
  base,
  locale,
  token,
  officers,
}: {
  tenant: string;
  base: string;
  locale: string;
  token: string | null;
  officers: Array<{ id: string; name: string }>;
}) {
  const en = locale === 'en';
  const labels = getLabels(locale);
  const quality = qualityLabels(locale);
  const toast = useToast();
  const t = useTranslations('recordReview');
  const tCommon = useTranslations('common');

  const [filters, setFilters] = useUrlState(REVIEW_QUEUE_URL);
  const { queue: tab, officer: officerId, flagged: flaggedOnly } = filters;
  // `?page=`, reset by every filter below in the same write (`clear: ['page']`).
  const [pagination, setPagination] = useUrlPagination({
    defaultSize: REVIEW_PAGE_SIZE,
    sizes: [REVIEW_PAGE_SIZE],
  });
  const offset = pagination.pageIndex * pagination.pageSize;
  const listTop = useRef<HTMLDivElement | null>(null);
  /** The records a decision is being saved for: their cards' buttons are held. */
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** The same, as of this instant: two presses in one tick see it, where state is a render late (STA-3). */
  const inFlight = useRef(new Set<string>());
  const queryClient = useQueryClient();
  const [returning, setReturning] = useState<string | null>(null);
  /** The row whose «استكمال البيانات الناقصة» dialog is open, or none. */
  const [completing, setCompleting] = useState<ReviewQueueItem | null>(null);
  /** The rows showing the record in full, by registration id; «إعادة» opens one too (see `DataTable.expanded`). */
  const [open, setOpen] = useState<ExpandedState>({});
  const isOpen = (id: string): boolean => open === true || Boolean(open[id]);
  const toggle = (id: string): void =>
    setOpen((current) => {
      const next = { ...(current === true ? {} : current) };
      if (next[id]) delete next[id];
      else next[id] = true;
      return next;
    });

  const pagerLabels = usePagerLabels();
  const tableLabels = useTableLabels({ empty: t('empty.TO_REVIEW') });
  const query = useStaffQuery({
    queryKey: ['quality-reviews', tenant, tab, officerId, flaggedOnly, pagination.pageSize, offset],
    queryFn: (tok, signal) =>
      getReviewQueue(
        tenant,
        tok,
        { tab, officerId: officerId || undefined, flaggedOnly, limit: pagination.pageSize, offset },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('loadFailed'),
    keepPrevious: true,
  });

  /*
    A decision moves its record to another tab, so the last decision on the
    last page empties it — and a stale `?page=` can point past the end. Either
    way the reader is stepped back to the last page with records, once the
    answer for this page is in (not the previous page's, kept while it loads).
  */
  const total = query.data?.total ?? 0;
  useEffect(() => {
    if (!query.data || query.fetching) return;
    const page = pageWithRows(pagination.pageIndex, pagination.pageSize, query.data.total);
    if (page !== pagination.pageIndex) setPagination((current) => ({ ...current, pageIndex: page }));
  }, [query.data, query.fetching, pagination.pageIndex, pagination.pageSize, setPagination]);

  const counts = query.data?.counts;
  // Keyed by tab so a tab added to `REVIEW_TABS` without a label fails to compile.
  const tabLabel: Record<ReviewTab, string> = {
    TO_REVIEW: t('tabs.TO_REVIEW'),
    RETURNED: t('tabs.RETURNED'),
    APPROVED: t('tabs.APPROVED'),
  };
  const tabCount: Record<ReviewTab, number | undefined> = {
    TO_REVIEW: counts ? counts.NEW + counts.CORRECTED + counts.CHANGED : undefined,
    RETURNED: counts?.RETURNED,
    APPROVED: counts?.APPROVED,
  };
  const tabs = REVIEW_TABS.map((key) => ({ key, label: tabLabel[key], count: tabCount[key] }));

  /*
    A decision, or a record completed from here, changes which queue the record is in and what
    «حسب الموظف» counts: every page of both is stale, not only the one on screen.
  */
  const reread = (): Promise<unknown> => {
    void queryClient.invalidateQueries({ queryKey: ['quality-officers', tenant] });
    return queryClient.invalidateQueries({ queryKey: ['quality-reviews', tenant] });
  };

  const act = async (registrationId: string, run: () => Promise<unknown>, done: string) => {
    if (!token || inFlight.current.has(registrationId)) return;
    inFlight.current.add(registrationId);
    setBusy(new Set(inFlight.current));
    try {
      await run();
      toast.success(done);
      // Only the form of the record just decided: another may be half written.
      setReturning((current) => (current === registrationId ? null : current));
      // Held until the queue is read again, so the card cannot be decided twice while it is still drawn.
      await reread();
    } catch (caught) {
      logApiError(caught);
      toast.error(caught instanceof ApiRequestError ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current.delete(registrationId);
      setBusy(new Set(inFlight.current));
    }
  };

  const view = readView(query.data, query.error);

  const columns: ColumnDef<ReviewQueueItem>[] = [
    {
      id: 'citizen',
      header: t('table.citizen'),
      meta: { mobile: 'primary' },
      cell: ({ row: { original: item } }) => <RecordHeading item={item} base={base} />,
    },
    {
      id: 'officer',
      header: t('card.filedBy'),
      cell: ({ row: { original: item } }) => item.officer?.name ?? t('card.unknown'),
    },
    {
      id: 'submitted',
      header: t('table.submitted'),
      cell: ({ row: { original: item } }) => (
        <span className="whitespace-nowrap" title={formatDateTime(item.submittedAt)}>
          {formatRelative(item.submittedAt, locale)}
        </span>
      ),
    },
    {
      id: 'properties',
      header: t('card.properties'),
      cell: ({ row: { original: item } }) =>
        item.properties.length === 0 ? (
          <span className="text-muted-foreground">{t('card.noProperty')}</span>
        ) : (
          <span>
            {item.properties
              .map((card) => {
                const type = labels.propertyType[card.propertyType as never] ?? card.propertyType;
                return card.propertyNumber ? `${type} · ${card.propertyNumber}` : type;
              })
              .join(tCommon('listSeparator'))}
          </span>
        ),
    },
    {
      id: 'flags',
      header: t('card.unconfirmed'),
      // The fields themselves, not a count: which field is unconfirmed is what decides a review.
      cell: ({ row: { original: item } }) =>
        item.flags.length === 0 ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <span className="text-warning">
            {item.flags.map((flag) => flagFieldLabel(flag.path, locale)).join(tCommon('listSeparator'))}
          </span>
        ),
    },
    {
      id: 'actions',
      // No heading: the phone card pins a headless column to its foot (`meta.mobile`).
      header: '',
      meta: { align: 'end', mobile: 'actions' },
      cell: ({ row: { original: item } }) => (
        <RecordActions
          item={item}
          busy={busy.has(item.registrationId)}
          open={isOpen(item.registrationId)}
          onToggleDetails={() => toggle(item.registrationId)}
          onReturn={() => {
            setReturning(item.registrationId);
            setOpen((current) => ({ ...(current === true ? {} : current), [item.registrationId]: true }));
          }}
          onFill={() => setCompleting(item)}
          onApprove={() =>
            act(item.registrationId, () => approveRecord(tenant, token!, item.registrationId), t('actions.approved'))
          }
        />
      ),
    },
  ];

  return (
    <Tabs
      ref={listTop}
      value={tab}
      onValueChange={(next) => setFilters({ queue: next as ReviewTab }, { clear: ['page'] })}
      dir={en ? 'ltr' : 'rtl'}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end gap-3">
        <TabsList variant="pill" aria-label={t('filters.state')}>
          {tabs.map((option) => (
            <TabsTrigger key={option.key} value={option.key}>
              {option.label}
              {option.count !== undefined ? <TabsCount>{option.count}</TabsCount> : null}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="min-w-[12rem] space-y-1">
          <Label htmlFor="review-officer" className="text-xs text-muted-foreground">
            {t('filters.officer')}
          </Label>
          <Select value={officerId || ANY} onValueChange={(value) => setFilters({ officer: value === ANY ? '' : value }, { clear: ['page'] })}>
            <SelectTrigger id="review-officer" className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{t('filters.everyone')}</SelectItem>
              {officers.map((officer) => (
                <SelectItem key={officer.id} value={officer.id}>
                  {officer.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button
          variant={flaggedOnly ? 'default' : 'outline'}
          size="sm"
          className="h-9 gap-1.5"
          aria-pressed={flaggedOnly}
          onClick={() => setFilters((current) => ({ flagged: !current.flagged }), { clear: ['page'] })}
        >
          <FileQuestion className="size-4" aria-hidden />
          {t('filters.flagged')}
        </Button>
      </div>

      <TabsContent value={tab} className="space-y-4">
        {view.state === 'ready' && view.refreshFailed ? (
          <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
        ) : null}
        {view.state === 'failed' ? (
          <ErrorState description={view.error} offline={query.offline} onRetry={query.refetch} />
        ) : view.state === 'loading' ? (
          <LoadingState label={t('loading')} />
        ) : view.data.items.length === 0 && total === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title={t(`empty.${tab}`)}
            description={tab === 'TO_REVIEW' ? t('empty.toReviewBody') : undefined}
          />
        ) : (
          /*
            A table (the product owner's request, 2026-11-30): one row per record
            with what a reviewer scans down — who, filed by whom and when, what it
            claims, what was left unconfirmed — and the answers at the row's end.
            The record in full (its facts, properties, flags, note and review
            history) opens under its row, and so does «إعادة إلى الموظف»'s form,
            so the reason is written under the record it is about. Which rows are
            open is held here (`open`), because «إعادة» opens its row as it
            opens the form.
          */
          <DataTable
            columns={columns}
            data={view.data.items}
            labels={tableLabels}
            getRowId={(item) => item.registrationId}
            searchable={false}
            sortable={false}
            paginated={false}
            expanded={open}
            onExpandedChange={setOpen}
            getRowCanExpand={() => true}
            renderSubRow={(row) => {
              const item = row.original;
              return (
                <div className="space-y-3 text-start">
                  <RecordDetails item={item} locale={locale} labels={labels} />
                  <RecordHistory item={item} quality={quality} />
                  {returning === item.registrationId ? (
                    <ReturnForm
                      locale={locale}
                      busy={busy.has(item.registrationId)}
                      onCancel={() => setReturning(null)}
                      onSubmit={(input) =>
                        act(
                          item.registrationId,
                          () => returnRecord(tenant, token!, item.registrationId, input),
                          t('actions.returned'),
                        )
                      }
                    />
                  ) : null}
                </div>
              );
            }}
          />
        )}

        {view.state === 'ready' ? (
          <Pager
            page={pagination.pageIndex}
            pageSize={pagination.pageSize}
            total={total}
            onPageChange={(page) => setPagination((current) => ({ ...current, pageIndex: page }))}
            labels={pagerLabels}
            disabled={query.fetching}
            label={t('pages')}
            scrollTarget={listTop}
          />
        ) : null}
      </TabsContent>

      {/*
        One dialog for the whole list, keyed by the row it was opened from, so
        it remounts — and therefore refetches — when a reviewer works two
        records in a row. Rendered outside the `<ol>` because a dialog belonging
        to a list item disappears with it when `refetch` replaces the list.
      */}
      {completing ? (
        <CompleteRecordDialog
          key={completing.registrationId}
          open
          onOpenChange={(next) => {
            if (!next) setCompleting(null);
          }}
          tenant={tenant}
          base={base}
          token={token}
          citizenId={completing.citizen.id}
          citizenName={completing.citizen.name}
          locale={locale}
          onSaved={() => {
            setCompleting(null);
            void reread();
          }}
        />
      ) : null}
    </Tabs>
  );
}
