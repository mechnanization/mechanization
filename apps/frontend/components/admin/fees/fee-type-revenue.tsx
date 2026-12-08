'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { Layers } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { feeTypeName } from '@mechanization/shared-schemas';
import { getFeeTypeRevenue } from '@/lib/api-client';
import { feeTypeRevenueRows, type FeeTypeRevenueLine } from '@/lib/fee-type-revenue';
import { useStaffQuery } from '@/lib/use-staff-query';
import { useTableLabels } from '@/lib/use-table-labels';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { DataTable } from '@/components/ui/data-table';
import { Money } from '@/components/ui/money';

/**
 * «الرسوم حسب النوع» (BF-78): under the fee screen's headline figures, folded until asked for, each fee type's
 * charges — what they asked, what was collected, what «شطب» forgave and what is still owed — from
 * `GET fee-types/revenue`, then one line for the bills that carry no charge, so the lines add up to the town's
 * figures. Its own read: a failure here leaves the strip and the register alone. Rules: `lib/fee-type-revenue.ts`.
 */
export function FeeTypeRevenueSection({
  tenant,
  base,
  token,
  locale,
}: {
  tenant: string;
  base: string;
  token: string | null;
  locale: string;
}) {
  const t = useTranslations('fees.register.byType');
  const query = useStaffQuery({
    queryKey: ['fee-type-revenue', tenant],
    queryFn: (accessToken, signal) => getFeeTypeRevenue(tenant, accessToken, signal),
    tenant,
    base,
    token,
    errorMessage: t('failed'),
  });
  const rows = useMemo(
    () =>
      feeTypeRevenueRows(query.data, {
        name: (row) => (row.nameAr ? feeTypeName({ nameAr: row.nameAr, nameEn: row.nameEn }, locale) : t('untyped')),
        withoutCharges: t('withoutCharges'),
        withoutChargesHint: t('withoutChargesHint'),
        article: (article) => t('article', { article }),
      }),
    [query.data, locale, t],
  );
  const labels = useTableLabels({ searchAriaLabel: t('search'), searchPlaceholder: t('search'), empty: t('empty'), emptySearch: t('emptySearch') });

  const columns = useMemo<ColumnDef<FeeTypeRevenueLine>[]>(
    () => [
      {
        id: 'type',
        header: t('type'),
        accessorFn: (row) => `${row.name} ${row.hint ?? ''}`,
        cell: ({ row }) => (
          <span className="space-y-0.5">
            <span className="block font-medium">{row.original.name}</span>
            {row.original.hint ? <span className="block text-xs text-muted-foreground">{row.original.hint}</span> : null}
          </span>
        ),
        meta: { mobile: 'primary' },
      },
      ...(['charged', 'collected', 'writtenOff', 'owed'] as const).map(
        (key): ColumnDef<FeeTypeRevenueLine> => ({
          id: key,
          header: t(key),
          accessorFn: (row) => row[key],
          cell: ({ row }) => <Money amount={row.original[key]} exact wrap locale={locale} />,
          meta: { align: 'end' },
        }),
      ),
    ],
    [t, locale],
  );

  return (
    <CollapsibleSection title={t('title')} icon={Layers} summary={t('summary')} defaultOpen={false} id="fees-by-type">
      <DataTable
        columns={columns}
        data={rows}
        labels={labels}
        getRowId={(row) => row.id}
        sortable={false}
        loading={query.loading}
        error={query.data ? null : query.error}
        onRetry={query.refetch}
      />
    </CollapsibleSection>
  );
}
