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
  FeePreviewLeftOutRow,
  FeePreviewPayerRow,
  FeeUnitLeftOutReason,
} from '@mechanization/shared-schemas';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { FormSection } from '@/components/admin/fees/form-section';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/ui/data-table';
import { Money } from '@/components/ui/money';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ApiRequestError, previewFeeLeftOut, previewFeePayerCharges, previewFeePayers, previewFeePayersExport } from '@/lib/api-client';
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
    word: (key: string, label?: string) => string;
  }
  const groups: Group[] = ([
    { id: 'role', title: t('byRole'), rows: breakdowns.byRole, word: (key) => (FEE_PAYER_ROLE_KIND as readonly string[]).includes(key) ? tRoles(key as FeePayerRoleKind) : key },
    { id: 'unitType', title: t('byUnitType'), rows: breakdowns.byUnitType, word: (key) => (labels.unitType as Record<string, string>)[key] ?? key },
    { id: 'propertyKind', title: t('byPropertyKind'), rows: breakdowns.byPropertyKind, word: (key) => (labels.propertyType as Record<string, string>)[key] ?? key },
    { id: 'state', title: t('byState'), rows: breakdowns.byState, word: (key) => (labels.unitStatus as Record<string, string>)[key] ?? key },
    // A zone is named by its label (its name); the code is only the key.
    { id: 'zone', title: t('byZone'), rows: breakdowns.byZone, word: (key, label) => label ?? key },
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
                    <TableHead className="w-16 text-end sm:w-20">{t('units')}</TableHead>
                    <TableHead className="w-28 text-end sm:w-32">{t('amount')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {group.rows.map((row) => (
                    <TableRow key={row.key ?? 'none'}>
                      {/* A name wraps inside its column: at 360px the two figures leave it a few words' width. */}
                      <TableCell className="whitespace-normal break-words">
                        {row.key === null ? t('unknown') : group.word(row.key, row.label)}
                      </TableCell>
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

  // The export reads the whole list in one call (BF-33a) and keeps it in this tab: nothing is stored or sent on.
  const [exporting, setExporting] = useState(false);
  // Why it failed: the server's own words for a refusal it gave a code for (too many people), else null for the generic line.
  const [exportFailed, setExportFailed] = useState<{ refusal: string | null } | null>(null);
  const exportingRef = useRef(false);
  const exportAll = async () => {
    if (exportingRef.current || !token) return;
    exportingRef.current = true;
    setExporting(true);
    setExportFailed(null);
    try {
      const { items: rows } = await previewFeePayersExport(tenant, token, { notice: input, search: search || undefined });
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
    } catch (caught) {
      setExportFailed({ refusal: caught instanceof ApiRequestError && caught.code === 'FEE_PREVIEW_EXPORT_TOO_LARGE' ? caught.message : null });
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
        {exportFailed ? <Alert variant="warning">{exportFailed.refusal ?? t('exportFailed')}</Alert> : null}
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

// ───────────────────────────────────────────────────────────── what is left out

const LEFT_OUT_PAGE_SIZES = [15, 25, 50] as const;

/**
 * «ما لا يُحتسب»: the units the notice leaves out, each once under the reason it is left out. A reason opens its units,
 * paged and searchable by unit or parcel from the server (`previewFeeLeftOut`): which unit, where, of what type, and in
 * what state. Units, never people; the people left out are a section of their own (`ReviewNotBilled`). Also here, because
 * they say why a unit was left out: the files the residence filter dropped, the types the bracket table does not name, and
 * the notices that already charged the period.
 */
export function ReviewLeftOut({
  tenant,
  base,
  token,
  input,
  result,
  locale,
  typeNames,
}: {
  tenant: string;
  base: string;
  token: string | null;
  input: FeeNoticePreviewInput;
  result: FeeNoticePreviewResult;
  locale: string;
  /** The municipality's types by id, lower-cased: a row of units outside the table may be one type of a base (per-type brackets). */
  typeNames?: ReadonlyMap<string, string>;
}) {
  const t = useTranslations('fees.preview.leftOut');
  const tPreview = useTranslations('fees.preview');
  const labels = getLabels(locale);
  const [open, setOpen] = useState<ReadonlySet<FeeUnitLeftOutReason>>(new Set());
  const toggle = (reason: FeeUnitLeftOutReason) =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (!next.delete(reason)) next.add(reason);
      return next;
    });
  const residence = result.notCharged.residenceLeftOut;
  if (result.leftOut.length === 0 && residence === 0 && result.chargedElsewhere.length === 0) return null;

  return (
    <FormSection title={tPreview('notChargedTitle')} description={result.leftOut.length > 0 ? t('hint') : undefined}>
      <div data-review="left-out" className="space-y-2">
        {result.leftOut.length > 0 ? (
          <ul className="divide-y rounded-md border">
            {result.leftOut.map((row) => {
              const expanded = open.has(row.reason);
              const reason = t(`reason.${row.reason}`);
              return (
                <li key={row.reason} data-left-out-reason={row.reason}>
                  <button
                    type="button"
                    className="flex min-h-10 w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-touch"
                    aria-expanded={expanded}
                    aria-label={t(expanded ? 'close' : 'open', { reason })}
                    onClick={() => toggle(row.reason)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <ChevronDown className={`size-4 shrink-0 transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden />
                      <span>{reason}</span>
                    </span>
                    <span className="shrink-0 font-medium tabular-nums">{count(row.units)}</span>
                  </button>
                  {expanded ? (
                    <div className="border-t bg-muted/20 p-2">
                      <LeftOutUnits tenant={tenant} base={base} token={token} input={input} reason={row.reason} locale={locale} />
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}

        {residence > 0 ? <p className="text-sm text-muted-foreground">{t('residence', { count: residence })}</p> : null}

        {/*
          What the table does not price, by type (D11): not charged by this notice. Shown before «إصدار» so a type the clerk
          meant to charge and forgot to put in the table is caught here, not by the residents it was meant for.
        */}
        {result.outsideTable.length > 0 ? (
          <Alert variant="info">
            <p>{tPreview('outsideTable', { count: result.notCharged.outsideTableUnits })}</p>
            <ul className="mt-1 list-disc ps-5">
              {result.outsideTable.map((row) => (
                <li key={`${row.unitType ?? 'none'}:${row.unitTypeId ?? ''}`}>
                  {tPreview('outsideTableLine', {
                    type:
                      (row.unitTypeId ? typeNames?.get(row.unitTypeId.toLowerCase()) : undefined) ??
                      (row.unitType
                        ? ((labels.unitType as Record<string, string>)[row.unitType] ?? row.unitType)
                        : tPreview('outsideTableNoType')),
                    count: row.count,
                  })}
                </li>
              ))}
            </ul>
          </Alert>
        ) : null}

        {/* Which notices of the same fee type already charged those units this period (BF-29): the first notice of a type wins. */}
        {result.chargedElsewhere.length > 0 ? (
          <Alert variant="info">
            <p>{tPreview('chargedElsewhere', { count: result.notCharged.alreadyChargedUnits })}</p>
            <ul className="mt-1 list-disc ps-5">
              {result.chargedElsewhere.map((row) => (
                <li key={row.noticeId}>{tPreview('chargedElsewhereLine', { title: row.title, count: row.unitCount })}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
      </div>
    </FormSection>
  );
}

/** One reason's units: a page at a time, from the server, searchable by unit code or رقم العقار. */
function LeftOutUnits({
  tenant,
  base,
  token,
  input,
  reason,
  locale,
}: {
  tenant: string;
  base: string;
  token: string | null;
  input: FeeNoticePreviewInput;
  reason: FeeUnitLeftOutReason;
  locale: string;
}) {
  const t = useTranslations('fees.preview.leftOut');
  const labels = getLabels(locale);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: LEFT_OUT_PAGE_SIZES[0] });
  const [search, setSearch] = useState('');
  const body = useMemo(() => JSON.stringify(input), [input]);

  const query = useStaffQuery({
    queryKey: ['fee-notice-preview-left-out', tenant, body, reason, search, pagination.pageIndex, pagination.pageSize],
    queryFn: (accessToken, signal) =>
      previewFeeLeftOut(
        tenant,
        accessToken,
        { notice: input, reason, search: search || undefined, limit: pagination.pageSize, offset: pagination.pageIndex * pagination.pageSize },
        signal,
      ),
    tenant,
    base,
    token,
    errorMessage: t('failed'),
    fresh: true,
    keepPrevious: true,
  });
  // A page turn is a new query, so a failed one would empty the list: the page last read stays (`readView`).
  const lastRead = useRef(query.data);
  if (query.data) lastRead.current = query.data;
  const view = readView(query.data ?? lastRead.current, query.error);

  const tableLabels = useTableLabels({ searchAriaLabel: t('search'), searchPlaceholder: t('search'), emptySearch: t('emptySearch') });
  const columns = useMemo<ColumnDef<FeePreviewLeftOutRow>[]>(
    () => [
      {
        id: 'unit',
        header: t('column.unit'),
        cell: ({ row }) => (
          <span dir="ltr" className="font-mono">
            {row.original.unitCode ?? '—'}
          </span>
        ),
        meta: { mobile: 'primary' },
      },
      {
        id: 'parcel',
        header: t('column.parcel'),
        cell: ({ row }) => (
          <span dir="ltr" className="font-mono">
            {row.original.propertyNumber ?? '—'}
          </span>
        ),
      },
      {
        id: 'type',
        header: t('column.type'),
        cell: ({ row }) => {
          const unit = row.original;
          return unit.unitType
            ? ((labels.unitType as Record<string, string>)[unit.unitType] ?? unit.unitType)
            : unit.propertyType
              ? ((labels.propertyType as Record<string, string>)[unit.propertyType] ?? unit.propertyType)
              : '—';
        },
      },
      {
        id: 'area',
        header: t('column.area'),
        cell: ({ row }) => (row.original.area === null ? '—' : <span className="tabular-nums">{t('areaValue', { area: count(row.original.area) })}</span>),
      },
      {
        id: 'state',
        header: t('column.state'),
        cell: ({ row }) => (row.original.state ? ((labels.unitStatus as Record<string, string>)[row.original.state] ?? row.original.state) : '—'),
      },
      {
        id: 'holders',
        header: t('column.holders'),
        cell: ({ row }) => t('holders', { count: row.original.holders }),
      },
    ],
    [t, labels],
  );

  return (
    <div className="space-y-2">
      {view.state === 'ready' && view.refreshFailed ? <RefreshFailedAlert message={t('refreshFailed')} onRetry={query.refetch} /> : null}
      <DataTable
        columns={columns}
        data={view.state === 'ready' ? view.data.items : []}
        labels={tableLabels}
        getRowId={(row, index) => `${row.propertyNumber ?? ''}-${row.unitCode ?? ''}-${index}`}
        manual
        sortable={false}
        loading={view.state === 'loading'}
        error={view.state === 'failed' ? view.error : null}
        onRetry={query.refetch}
        pageCount={view.state === 'ready' ? Math.max(1, Math.ceil(view.data.total / pagination.pageSize)) : 1}
        totalRowCount={view.state === 'ready' ? view.data.total : 0}
        pagination={pagination}
        onPaginationChange={setPagination}
        pageSizeOptions={LEFT_OUT_PAGE_SIZES}
        searchValue={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPagination((previous) => ({ ...previous, pageIndex: 0 }));
        }}
      />
    </div>
  );
}
