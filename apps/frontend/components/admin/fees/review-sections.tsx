'use client';

import { useMemo, useRef, useState } from 'react';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { ChevronDown, Download, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { FEE_PAYER_ROLE_KIND, getLabels } from '@mechanization/shared-schemas';
import type {
  FeeNoticePreviewInput,
  FeeNoticePreviewResult,
  FeePayerRoleKind,
  FeePreviewBreakdownRow,
  FeePreviewChargeRow,
  FeePreviewPayerRow,
} from '@mechanization/shared-schemas';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { FormSection } from '@/components/admin/fees/form-section';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Money } from '@/components/ui/money';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { previewFeePayerCharges, previewFeePayers } from '@/lib/api-client';
import { downloadCsv } from '@/lib/csv';
import { formatDay } from '@/lib/dates';
import { reviewSentence, partText, payersCsv } from '@/lib/fee-review';
import type { NoticeDraft } from '@/lib/fee-notice-draft';
import { readView } from '@/lib/read-view';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';

/*
  The parts of «المراجعة» that read the preview (BF-34, D3-479). Every figure is the preview's, never worked out here:
  this file formats, words and lays out. The sentence, the distribution, the people left out and the list of payers
  are separate components so the review can place them in the order a clerk reads a notice, and each is tested alone.
*/

/** Whole numbers with thousands separators and Latin digits on both pages (TYP-4). */
const count = (value: number) => value.toLocaleString('en-US');

/** The payer list's page sizes: it grows with the town, so it pages on the server. */
const PAYER_PAGE_SIZES = [15, 25, 50] as const;
/** The export reads the list a hundred at a time, the server's own page limit. */
const EXPORT_PAGE = 100;

// ───────────────────────────────────────────────────────────── the sentence

/**
 * One sentence that says the whole notice: what is issued, to how many, for how many units, for how much, due when and
 * whether it repeats. Written from the draft (the name, the date, the frequency) and the preview (every figure).
 */
export function ReviewSentence({
  draft,
  result,
  locale,
}: {
  draft: NoticeDraft;
  result: FeeNoticePreviewResult;
  locale: string;
}) {
  const t = useTranslations('fees.preview.sentence');
  const labels = getLabels(locale);
  const sentence = reviewSentence(draft, result);
  const body =
    sentence.variant === 'none'
      ? t('none')
      : t(sentence.variant, {
          // Isolated (FSI … PDI): the name is typed by a clerk in either script, and must not reorder the sentence round it.
          title: sentence.title ? `\u2068${sentence.title}\u2069` : '—',
          people: sentence.people,
          peopleText: count(sentence.people),
          units: sentence.units,
          unitsText: count(sentence.units),
          total: count(sentence.total),
          dueDate: sentence.dueDate ? formatDay(sentence.dueDate) : '—',
        });
  return (
    <p className="text-base font-medium leading-relaxed" data-review="sentence">
      {body}
      {sentence.variant !== 'none' && sentence.repeats ? ` ${t('repeats', { frequency: labels.feeFrequency[sentence.repeats] })}` : null}
    </p>
  );
}

// ───────────────────────────────────────────────────────────── the distribution

/**
 * «التوزيع»: the charges grouped four ways, small tables of units and money. Each unit counts once under a heading, so a
 * group adds up to the total; a notice with no unit (FLAT) has nothing to group and draws no section.
 */
export function ReviewDistribution({ breakdowns, locale }: { breakdowns: FeeNoticePreviewResult['breakdowns']; locale: string }) {
  const t = useTranslations('fees.preview.distribution');
  const tRoles = useTranslations('fees.preview.roles');
  const labels = getLabels(locale);
  interface Group {
    id: string;
    title: string;
    rows: readonly FeePreviewBreakdownRow[];
    word: (key: string) => string;
  }
  const groups: Group[] = ([
    { id: 'role', title: t('byRole'), rows: breakdowns.byRole, word: (key) => (FEE_PAYER_ROLE_KIND as readonly string[]).includes(key) ? tRoles(key as FeePayerRoleKind) : key },
    { id: 'unitType', title: t('byUnitType'), rows: breakdowns.byUnitType, word: (key) => (labels.unitType as Record<string, string>)[key] ?? key },
    { id: 'propertyKind', title: t('byPropertyKind'), rows: breakdowns.byPropertyKind, word: (key) => (labels.propertyType as Record<string, string>)[key] ?? key },
    { id: 'state', title: t('byState'), rows: breakdowns.byState, word: (key) => (labels.unitStatus as Record<string, string>)[key] ?? key },
  ] as Group[]).filter((group) => group.rows.length > 0);
  if (groups.length === 0) return null;

  return (
    <FormSection title={t('title')} description={t('hint')}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" data-review="distribution">
        {groups.map((group) => (
          <div key={group.id} className="min-w-0 space-y-1.5">
            <h4 className="text-sm font-medium">{group.title}</h4>
            <div className="overflow-x-auto rounded-md border">
              {/* Fixed, so the four tables line their columns up under each other instead of each sizing to its own rows. */}
              <Table className="table-fixed">
                <TableHeader className="bg-muted/40">
                  <TableRow>
                    <TableHead>{t('key')}</TableHead>
                    <TableHead className="w-20 text-end">{t('units')}</TableHead>
                    <TableHead className="w-32 text-end">{t('amount')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.rows.map((row) => (
                    <TableRow key={row.key ?? 'none'}>
                      <TableCell>{row.key === null ? t('unknown') : group.word(row.key)}</TableCell>
                      <TableCell className="text-end tabular-nums">{count(row.units)}</TableCell>
                      <TableCell className="text-end">
                        <Money amount={row.amount} locale={locale} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ))}
      </div>
    </FormSection>
  );
}

// ───────────────────────────────────────────────────────────── the people left out

/** «مشمولون ولا مطالبة عليهم»: the people the filters reach and the notice would not bill, by the reason each is left out. */
export function ReviewNotBilled({ people }: { people: FeeNoticePreviewResult['people'] }) {
  const t = useTranslations('fees.preview.notBilled');
  if (people.notBilled === 0) return null;
  return (
    <FormSection title={t('title')} description={t('hint')}>
      <ul className="divide-y rounded-md border text-sm" data-review="not-billed">
        {people.notBilledByReason.map((row) => (
          <li key={row.reason} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>{t(`reason.${row.reason}`)}</span>
            <span className="shrink-0 font-medium tabular-nums">{count(row.count)}</span>
          </li>
        ))}
      </ul>
    </FormSection>
  );
}

// ───────────────────────────────────────────────────────────── who pays

/**
 * «من يدفع»: the people the notice would bill, a page at a time and searchable by name, the largest bill first. A row
 * opens that person's bill unit by unit. The page is read from the server (`previewFeePayers`): a town-wide notice
 * names thousands, and the answer is the preview's, never the browser's.
 */
export function ReviewPayers({
  tenant,
  base,
  token,
  input,
  locale,
}: {
  tenant: string;
  base: string;
  token: string | null;
  input: FeeNoticePreviewInput;
  locale: string;
}) {
  const t = useTranslations('fees.preview.payers');
  const tRoles = useTranslations('fees.preview.roles');
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: PAYER_PAGE_SIZES[0] });
  const [search, setSearch] = useState('');
  const body = useMemo(() => JSON.stringify(input), [input]);

  const query = useStaffQuery({
    queryKey: ['fee-notice-preview-payers', tenant, body, search, pagination.pageIndex, pagination.pageSize],
    queryFn: (accessToken, signal) =>
      previewFeePayers(
        tenant,
        accessToken,
        {
          notice: input,
          search: search || undefined,
          limit: pagination.pageSize,
          offset: pagination.pageIndex * pagination.pageSize,
        },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('failed'),
    // The people a notice would bill are the register's now, as the figures above are: read afresh, never kept.
    fresh: true,
    keepPrevious: true,
  });
  /*
    The last page that was read. A page turn is a new query, and TanStack shows the old page only while the new one is
    out: once it fails the data is gone. A failed read takes nothing away (`readView`), so the page the clerk was reading
    stays, with the alert above it, until a read succeeds.
  */
  const lastRead = useRef(query.data);
  if (query.data) lastRead.current = query.data;
  const view = readView(query.data ?? lastRead.current, query.error);

  const labels = useTableLabels({
    searchAriaLabel: t('search'),
    searchPlaceholder: t('search'),
    emptySearch: t('emptySearch'),
  });
  const columns = useMemo<ColumnDef<FeePreviewPayerRow>[]>(
    () => [
      {
        id: 'name',
        header: t('name'),
        cell: ({ row }) => (
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1.5 rounded-sm py-1 text-start font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-touch"
            aria-expanded={row.getIsExpanded()}
            aria-label={t(row.getIsExpanded() ? 'close' : 'open', { name: row.original.name })}
            onClick={() => row.toggleExpanded()}
          >
            <ChevronDown className="size-4 shrink-0 transition-transform data-[open=true]:rotate-180" data-open={row.getIsExpanded()} aria-hidden />
            {row.original.name}
          </button>
        ),
        meta: { mobile: 'primary' },
      },
      {
        id: 'units',
        header: t('units'),
        cell: ({ row }) => <span className="tabular-nums">{count(row.original.units)}</span>,
        meta: { align: 'end' },
      },
      {
        id: 'amount',
        header: t('amount'),
        cell: ({ row }) => <Money amount={row.original.amount} locale={locale} exact />,
        meta: { align: 'end' },
      },
      {
        id: 'roles',
        header: t('roles'),
        cell: ({ row }) => row.original.roles.map((role) => tRoles(role)).join(' · ') || '—',
      },
    ],
    [t, tRoles, locale],
  );

  // The export reads the whole list, a hundred at a time, and keeps it in this tab: nothing is stored or sent on.
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const exportingRef = useRef(false);
  const exportAll = async () => {
    if (exportingRef.current || !token) return;
    exportingRef.current = true;
    setExporting(true);
    setExportFailed(false);
    try {
      const rows: FeePreviewPayerRow[] = [];
      let total = Infinity;
      while (rows.length < total) {
        const page = await previewFeePayers(tenant, token, { notice: input, search: search || undefined, limit: EXPORT_PAGE, offset: rows.length });
        rows.push(...page.items);
        total = page.total;
        if (page.items.length === 0) break;
      }
      downloadCsv(
        `${t('fileName')}.csv`,
        payersCsv(rows, {
          name: t('name'),
          units: t('units'),
          amount: t('amount'),
          roles: t('roles'),
          role: { owner: tRoles('owner'), tenant: tRoles('tenant'), freeOccupant: tRoles('freeOccupant'), ownerOfEmpty: tRoles('ownerOfEmpty') },
          separator: ' / ',
        }),
      );
    } catch {
      setExportFailed(true);
    } finally {
      exportingRef.current = false;
      setExporting(false);
    }
  };

  return (
    <FormSection
      title={t('title')}
      description={t('hint')}
      action={
        <Button type="button" variant="outline" size="sm" onClick={exportAll} disabled={exporting || view.state !== 'ready' || view.data.total === 0}>
          {exporting ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
          {exporting ? t('exporting') : t('export')}
        </Button>
      }
    >
      <div data-review="payers" className="space-y-2">
        {exportFailed ? <Alert variant="warning">{t('exportFailed')}</Alert> : null}
        {view.state === 'ready' && view.refreshFailed ? (
          <RefreshFailedAlert message={t('refreshFailed')} onRetry={query.refetch} />
        ) : null}
        <DataTable
          columns={columns}
          data={view.state === 'ready' ? view.data.items : []}
          labels={labels}
          getRowId={(row) => row.citizenId}
          manual
          sortable={false}
          loading={view.state === 'loading'}
          error={view.state === 'failed' ? view.error : null}
          onRetry={query.refetch}
          pageCount={view.state === 'ready' ? Math.max(1, Math.ceil(view.data.total / pagination.pageSize)) : 1}
          totalRowCount={view.state === 'ready' ? view.data.total : 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          pageSizeOptions={PAYER_PAGE_SIZES}
          searchValue={search}
          onSearchChange={(value) => {
            setSearch(value);
            setPagination((previous) => ({ ...previous, pageIndex: 0 }));
          }}
          getRowCanExpand={() => true}
          renderSubRow={(row) => (
            <PayerCharges tenant={tenant} base={base} token={token} input={input} citizenId={row.original.citizenId} locale={locale} />
          )}
        />
      </div>
    </FormSection>
  );
}

/** One person's charges unit by unit: the bill they would receive, and why each unit is theirs. */
function PayerCharges({
  tenant,
  base,
  token,
  input,
  citizenId,
  locale,
}: {
  tenant: string;
  base: string;
  token: string | null;
  input: FeeNoticePreviewInput;
  citizenId: string;
  locale: string;
}) {
  const t = useTranslations('fees.preview.payers');
  const tCharge = useTranslations('fees.preview.payers.charge');
  const tRoles = useTranslations('fees.preview.roles');
  const labels = getLabels(locale);
  const query = useStaffQuery({
    queryKey: ['fee-notice-preview-payer', tenant, JSON.stringify(input), citizenId],
    queryFn: (accessToken, signal) => previewFeePayerCharges(tenant, accessToken, input, citizenId, signal),
    tenant,
    base,
    token,
    errorMessage: t('chargesFailed'),
    fresh: true,
  });
  const view = readView(query.data, query.error);

  if (view.state === 'loading') {
    return (
      <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        {t('chargesLoading')}
      </p>
    );
  }
  if (view.state === 'failed') {
    return (
      <Alert variant="warning">
        <span>{view.error}</span>{' '}
        <Button type="button" size="sm" variant="outline" onClick={query.refetch}>
          {t('chargesRetry')}
        </Button>
      </Alert>
    );
  }
  const rows: readonly FeePreviewChargeRow[] = view.data.items;
  if (rows.length === 0) return <p className="p-3 text-sm text-muted-foreground">{t('chargesEmpty')}</p>;

  /** The unit's type, as the register words it. */
  const typeOf = (row: FeePreviewChargeRow) =>
    row.unitType
      ? ((labels.unitType as Record<string, string>)[row.unitType] ?? row.unitType)
      : row.propertyType
        ? ((labels.propertyType as Record<string, string>)[row.propertyType] ?? row.propertyType)
        : '—';
  const sizeOf = (row: FeePreviewChargeRow) =>
    row.bracketCode ? tCharge('bracket', { code: row.bracketCode }) : row.area !== null ? tCharge('area', { area: count(row.area) }) : '—';
  const whyOf = (row: FeePreviewChargeRow) =>
    row.role
      ? tCharge('whyLine', {
          role: tRoles(row.role),
          state: row.state ? ((labels.unitStatus as Record<string, string>)[row.state] ?? row.state) : '—',
        })
      : '—';

  return (
    // `w-0 min-w-full`: an expanded row sits in a table cell, whose width is its widest content; without it this block
    // widens the whole payers table past its card (seen at 768px), and the last column is clipped.
    <div data-review="payer-charges" className="w-0 min-w-full">
      {/*
        Below `lg` a table of seven columns is a strip to scroll sideways (it did at 768px), and the amount and the reason,
        the two things read for, are the last two: each charge is a block of its own there (BF-36).
      */}
      <ul className="divide-y rounded-md border bg-card lg:hidden">
        {rows.map((row, index) => {
          const part = partText(row.part);
          return (
            <li key={`${row.unitCode ?? 'card'}-${row.propertyNumber ?? ''}-${index}`} className="space-y-1 p-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-medium">
                  {typeOf(row)} <span dir="ltr" className="font-mono text-muted-foreground">{row.unitCode ?? '—'}</span>
                </span>
                <Money amount={row.amount} locale={locale} exact />
              </div>
              <p className="text-xs text-muted-foreground">
                {tCharge('parcel')} <span dir="ltr" className="font-mono">{row.propertyNumber ?? '—'}</span> · {sizeOf(row)} · {tCharge('part')}{' '}
                <span dir="ltr">{part ?? tCharge('partWhole')}</span>
              </p>
              <p className="text-xs">{whyOf(row)}</p>
            </li>
          );
        })}
      </ul>
      <div className="hidden overflow-x-auto rounded-md border bg-card lg:block">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>{tCharge('unit')}</TableHead>
              <TableHead>{tCharge('parcel')}</TableHead>
              <TableHead>{tCharge('type')}</TableHead>
              <TableHead>{tCharge('size')}</TableHead>
              <TableHead>{tCharge('part')}</TableHead>
              <TableHead className="text-end">{tCharge('amount')}</TableHead>
              <TableHead>{tCharge('why')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, index) => {
              const part = partText(row.part);
              return (
                <TableRow key={`${row.unitCode ?? 'card'}-${row.propertyNumber ?? ''}-${index}`}>
                  <TableCell dir="ltr" className="font-mono">{row.unitCode ?? '—'}</TableCell>
                  <TableCell dir="ltr" className="font-mono">{row.propertyNumber ?? '—'}</TableCell>
                  <TableCell>{typeOf(row)}</TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">{sizeOf(row)}</TableCell>
                  <TableCell dir="ltr" className="tabular-nums">{part ?? tCharge('partWhole')}</TableCell>
                  <TableCell className="text-end">
                    <Money amount={row.amount} locale={locale} exact />
                  </TableCell>
                  <TableCell>{whyOf(row)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
