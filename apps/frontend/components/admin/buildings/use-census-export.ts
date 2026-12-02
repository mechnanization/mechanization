'use client';

import { useCallback, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { getLabels, municipalToday, type BuildingTypeView } from '@mechanization/shared-schemas';
import { ApiRequestError, getBuildings, logApiError, type BuildingLedgerRow } from '@/lib/api-client';
import { buildingTypeLabel } from '@/lib/building-types';
import { buildCsv, downloadCsv } from '@/lib/csv';
import { useToast } from '@/components/ui/toast';

/**
 * How many rows one export will page through before it stops.
 *
 * Not a guess: this is a municipality's *building stock*. Albazourieh has 1,825
 * parcels, and a parcel with more than a handful of structures on it is
 * remarkable — so ten thousand is roughly five times the largest honest answer,
 * and a run that hits it is reporting a data problem rather than a big town.
 * Stated as a constant so the ceiling is visible rather than implied by a loop.
 */
const EXPORT_CEILING = 10_000;

/** The ledger's filters as `getBuildings` takes them, the page and size left out. */
export type CensusFilter = Omit<Parameters<typeof getBuildings>[2], 'limit' | 'offset'>;

/**
 * The census ledger as a spreadsheet (P4-T3).
 *
 * Exports **what the filters currently select**, not the page on screen and
 * not the whole register: the officer has already said which slice they mean,
 * and an export that quietly ignored that would either be the wrong answer or
 * a very large one. It pages the same endpoint the table reads, so the two
 * cannot disagree about what matches.
 *
 * Client-side rather than a server route, and that is the plan's own call
 * (P4-T3 says to reuse `lib/csv.ts`). The ceiling is real and stated above:
 * this is a municipality's building stock, in the low thousands, not a
 * warehouse of transactions.
 *
 * PAGE-09: moved out of `buildings/page.tsx`, its words in `buildingsLedger.csv`; one export per press (a ref, as a
 * double press read the whole census twice).
 */
export function useCensusExport({
  tenant,
  token,
  locale,
  types,
  filter,
}: {
  tenant: string;
  token: string | null;
  locale: string;
  types: readonly BuildingTypeView[];
  filter: CensusFilter;
}) {
  const t = useTranslations('buildingsLedger');
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const running = useRef(false);

  const exportCsv = useCallback(async () => {
    if (!token || running.current) return;
    running.current = true;
    setExporting(true);
    try {
      const labels = getLabels(locale);
      const collected: BuildingLedgerRow[] = [];
      // 500 is the schema's own ceiling on `limit`; paging at it is the fewest
      // round trips the API allows.
      const pageSize = 500;
      for (let offset = 0; offset < EXPORT_CEILING; offset += pageSize) {
        const page = await getBuildings(tenant, token, { ...filter, limit: pageSize, offset });
        collected.push(...page.buildings);
        if (collected.length >= page.total || page.buildings.length < pageSize) break;
      }

      const header = [
        t('csv.code'),
        t('csv.name'),
        t('csv.posted'),
        t('csv.parcel'),
        t('csv.shared'),
        t('csv.sector'),
        t('csv.structure'),
        t('csv.lifecycle'),
        t('csv.floors'),
        t('csv.units'),
        t('csv.surveyed'),
        t('csv.unsurveyed'),
        /*
          «حالة الضرر», not «الحالة الإنشائية».

          This column holds the UN-Habitat damage level and the Arabic
          header had said "construction status" — a mistranslation of the
          English «Condition» that was merely loose until a real
          construction status existed, and is now a column heading that
          names a different column.
        */
        t('csv.condition'),
        t('csv.latitude'),
        t('csv.longitude'),
        t('csv.notes'),
      ];

      const rows = collected.map((row) => [
        row.code,
        row.name ?? '',
        row.postedNumber ?? '',
        row.parcelNumber,
        (row.sharedParcelNumbers ?? []).join(' / '),
        row.zoneName ?? '',
        buildingTypeLabel(types, row, locale, labels.structureType[row.structureType] ?? row.structureType),
        labels.buildingLifecycle[row.lifecycleStatus] ?? row.lifecycleStatus,
        row.floorsCount,
        row.unitsTotal,
        row.unitsSurveyed,
        Math.max(0, row.unitsTotal - row.unitsSurveyed),
        row.damageLevel ? (labels.damageLevel[row.damageLevel] ?? row.damageLevel) : '',
        row.latitude ?? '',
        row.longitude ?? '',
        row.notes ?? '',
      ]);

      downloadCsv(`building-census-${tenant}-${municipalToday()}.csv`, buildCsv(header, rows));
      toast.success(t('exported'), { description: t('exportedBody', { count: rows.length }) });
    } catch (caught) {
      logApiError(caught);
      toast.error(t('exportFailed'), {
        description: caught instanceof ApiRequestError ? caught.message : undefined,
      });
    } finally {
      running.current = false;
      setExporting(false);
    }
  }, [tenant, token, locale, types, filter, t, toast]);

  return { exporting, exportCsv };
}
