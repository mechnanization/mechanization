'use client';

import { useTranslations } from 'next-intl';
import type { DashboardArrearsStats } from '@mechanization/shared-schemas';
import { DashboardCard } from '@/components/admin/dashboard/dashboard-card';
import { Money } from '@/components/ui/money';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const COLUMNS = ['billed', 'collected', 'owed'] as const;
const APART = ['cancelled', 'writtenOff', 'waiting'] as const;
/** Four columns have to fit a 360px phone, so the cells are tighter than a data table's and a unit may wrap. */
const CELL = 'px-1.5 py-2';

/**
 * «متأخرات سنوات سابقة»: what each earlier year's debts came to, in ليرة. The same money is inside «نسبة التحصيل حسب
 * السنة», so the two cards are never added together.
 */
export function ArrearsCard({ arrears, locale }: { arrears: DashboardArrearsStats | undefined; locale: string }) {
  const t = useTranslations('dashboard.arrears');
  const rows = arrears?.byYear ?? [];
  const total = (key: (typeof COLUMNS)[number] | (typeof APART)[number]) => rows.reduce((sum, row) => sum + row[key], 0);
  const money = (amount: number) => <Money amount={amount} locale={locale} wrap />;

  return (
    <DashboardCard title={t('title')} description={t('description')}>
      {!arrears ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      ) : (
        <>
          <Table className="text-xs">
            <TableHeader>
              <TableRow>
                <TableHead className={CELL}>{t('year')}</TableHead>
                {COLUMNS.map((key) => (
                  <TableHead key={key} className={CELL}>
                    {t(key)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.year}>
                  <TableHead scope="row" className={`${CELL} tabular-nums text-foreground`}>
                    {row.year}
                  </TableHead>
                  {COLUMNS.map((key) => (
                    <TableCell key={key} className={CELL}>
                      {money(row[key])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              <TableRow className="border-t font-semibold">
                <TableHead scope="row" className={`${CELL} font-semibold text-foreground`}>
                  {t('total')}
                </TableHead>
                {COLUMNS.map((key) => (
                  <TableCell key={key} className={CELL}>
                    {money(total(key))}
                  </TableCell>
                ))}
              </TableRow>
            </TableBody>
          </Table>
          <p className="flex flex-wrap justify-between gap-x-3 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            {APART.map((key) => (
              <span key={key}>
                {t(key)}: {money(total(key))}
              </span>
            ))}
          </p>
        </>
      )}
    </DashboardCard>
  );
}
