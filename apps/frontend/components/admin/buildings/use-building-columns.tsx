'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { Grid3x3, Pencil, Trash2 } from 'lucide-react';
import { getLabels, isImpairedDamage, type BuildingTypeView } from '@mechanization/shared-schemas';
import type { BuildingLedgerRow } from '@/lib/api-client';
import { buildingTypeLabel } from '@/lib/building-types';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { CellTag } from '@/components/ui/cell-tag';
import { ActionTooltip } from '@/components/ui/tooltip';

/**
 * «سجل المباني»'s columns (PAGE-09: moved out of `buildings/page.tsx` unchanged, their words in
 * `buildingsLedger.columns`). The page owns what each action opens.
 */
export function useBuildingColumns({
  locale,
  types,
  canWrite,
  canDelete,
  onOpenMatrix,
  onEdit,
  onDelete,
}: {
  locale: string;
  /** «أنواع المباني» (0106), every one, so a building whose type was switched off is still named. */
  types: readonly BuildingTypeView[];
  canWrite: boolean;
  canDelete: boolean;
  onOpenMatrix: (row: BuildingLedgerRow) => void;
  onEdit: (row: BuildingLedgerRow) => void;
  onDelete: (row: BuildingLedgerRow) => void;
}): ColumnDef<BuildingLedgerRow>[] {
  const t = useTranslations('buildingsLedger.columns');

  return useMemo<ColumnDef<BuildingLedgerRow>[]>(() => {
    const labels = getLabels(locale);
    return [
      {
        accessorKey: 'code',
        header: t('code'),
        cell: ({ row }) => (
          <div className="space-y-0.5">
            {/*
              `<bdi>` inside the block, never `dir` on the block itself.
              `dir="ltr"` on a block-level element also decides which edge its
              text starts at, so the code flew to the left of its column while
              «الرمز» stayed on the right — the heading and its own values on
              opposite sides. `<bdi>` is inline: it isolates «A1-411-H» so the
              Latin reads left-to-right without moving where it sits. Same rule
              as `FactCell`.
            */}
            <span className="block font-mono text-sm font-bold">
              <bdi dir="ltr">{row.original.code}</bdi>
            </span>
            {/* Found by a code «تصحيح رقم العقار» retired — say so, or the row looks like the wrong answer. */}
            {row.original.matchedPreviousCode ? (
              <span className="block text-xs text-muted-foreground">
                {t('was')}{' '}
                <bdi dir="ltr" className="font-mono">
                  {row.original.matchedPreviousCode}
                </bdi>
              </span>
            ) : null}
            {row.original.postedNumber ? (
              <span className="block text-xs text-muted-foreground">
                {t('door')} <span dir="ltr">{row.original.postedNumber}</span>
              </span>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: 'name',
        header: t('name'),
        cell: ({ row }) => row.original.name ?? <span className="text-xs text-muted-foreground">—</span>,
      },
      {
        accessorKey: 'parcelNumber',
        header: t('parcel'),
        /*
          The shared parcels beside the own one. A parcel search now returns a
          building filed under a neighbouring عقار that covers the one searched
          for, and a row reading only «10» under a search for 25 would look like
          a wrong result.
        */
        cell: ({ row }) => (
          <span dir="ltr" className="font-mono text-xs">
            {row.original.parcelNumber}
            {row.original.sharedParcelNumbers?.length ? (
              <span className="ms-1 text-muted-foreground">+{row.original.sharedParcelNumbers.join(', ')}</span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: 'zoneName',
        header: t('sector'),
        cell: ({ row }) =>
          row.original.zoneName ? (
            <span className="text-xs">{row.original.zoneName}</span>
          ) : (
            <span className="text-xs text-muted-foreground">{t('unassigned')}</span>
          ),
      },
      {
        accessorKey: 'structureType',
        header: t('structure'),
        cell: ({ row }) => (
          <div className="space-y-0.5">
            {/*
              Each on its own block, with the tag left inline inside it.
              `CellTag` is `inline-flex`, so it goes where the containing
              block's text alignment puts it — the start edge in the table, the
              end edge in the phone card's `<dd>`. Making the tag itself a
              flex block would pin it to one of those and leave it out of line
              with every other value on the other.
            */}
            <div>
              <CellTag>
                {buildingTypeLabel(types, row.original, locale, labels.structureType[row.original.structureType])}
              </CellTag>
            </div>
            {/*
              Under the type rather than in a column of its own, and only when
              it is not the ordinary answer.

              «قائم ومستعمل» is nineteen rows in twenty; printing it on all of
              them would add a column of noise to hide the one row that says
              «قيد الإنشاء». The exception is what the reader is scanning for.

              On its own line, not beside it. These were two badges, and the
              boxes were what kept them apart — set as plain text on one line
              they run together into «سكني - تجاري قيد الإنشاء», which reads as
              a single phrase describing a single thing. Stacking says what the
              boxes used to: two facts, the second qualifying the first. Same
              shape as «الرمز», which puts the posted number under the code.
            */}
            {row.original.lifecycleStatus !== 'IN_USE' ? (
              <div>
                <CellTag tone="warning" className="text-xs">
                  {labels.buildingLifecycle[row.original.lifecycleStatus]}
                </CellTag>
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'survey',
        header: t('survey'),
        cell: ({ row }) => {
          const { unitsSurveyed, unitsTotal } = row.original;
          const percent = unitsTotal > 0 ? Math.round((unitsSurveyed / unitsTotal) * 100) : 0;
          return (
            <div className="min-w-24 space-y-1">
              <p className="text-xs font-medium">
                <span dir="ltr">
                  {unitsSurveyed}/{unitsTotal}
                </span>
                {unitsTotal > 0 ? <span className="ms-1 text-muted-foreground">({percent}%)</span> : null}
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="presentation">
                <div
                  className={cn(
                    // `scaleX` from the reading start, not `width`: only transform and opacity animate (MOT-4).
                    'h-full w-full origin-left rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none rtl:origin-right',
                    percent === 100 ? 'bg-success' : percent > 0 ? 'bg-primary' : 'bg-transparent',
                  )}
                  style={{ transform: `scaleX(${percent / 100})` }}
                />
              </div>
              {unitsTotal === 0 ? <p className="text-xs text-muted-foreground">{t('noMatrix')}</p> : null}
            </div>
          );
        },
      },
      {
        accessorKey: 'damageLevel',
        header: t('condition'),
        cell: ({ row }) => {
          const level = row.original.damageLevel;
          if (!level) return <span className="text-xs text-muted-foreground">{t('notAssessed')}</span>;
          return (
            <CellTag tone={isImpairedDamage(level) ? 'destructive' : 'success'}>{labels.damageLevel[level]}</CellTag>
          );
        },
      },
      {
        id: 'actions',
        header: t('actions'),
        enableSorting: false,
        meta: { mobile: 'actions' },
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <ActionTooltip label={t('openMatrix')}>
              <Button variant="outline" size="icon-sm" aria-label={t('openMatrix')} onClick={() => onOpenMatrix(row.original)}>
                <Grid3x3 className="size-4" aria-hidden />
              </Button>
            </ActionTooltip>

            {canWrite ? (
              <ActionTooltip label={t('edit')}>
                <Button variant="secondary" size="icon-sm" aria-label={t('edit')} onClick={() => onEdit(row.original)}>
                  <Pencil className="size-4" aria-hidden />
                </Button>
              </ActionTooltip>
            ) : null}

            {canDelete ? (
              <ActionTooltip label={t('delete')}>
                <Button
                  variant="outline"
                  size="icon-sm"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={t('delete')}
                  onClick={() => onDelete(row.original)}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </ActionTooltip>
            ) : null}
          </div>
        ),
      },
    ];
  }, [t, locale, types, canWrite, canDelete, onOpenMatrix, onEdit, onDelete]);
}
