import type { DashboardArrearsStats } from '@mechanization/shared-schemas';
import { Prisma } from '../../../../generated/tenant-client';
import type { ArrearsReportService } from '../../arrears/arrears-report.service';

type Figure = 'billed' | 'collected' | 'cancelled' | 'writtenOff' | 'owed' | 'waiting';

/** «تقرير المتأخرات»'s own rows, its fee types added up. The report also names who prepared each batch: only the sums are read. */
export async function arrearsStats(report: Pick<ArrearsReportService, 'report'>): Promise<DashboardArrearsStats> {
  const { rows } = await report.report();
  const years = [...new Set(rows.map((row) => row.year))].sort((a, b) => a - b);
  return {
    byYear: years.map((year) => {
      const ofYear = rows.filter((row) => row.year === year);
      const total = (figure: Figure) =>
        ofYear.reduce((sum, row) => sum.plus(row[figure]), new Prisma.Decimal(0)).toNumber();
      return {
        year,
        billed: total('billed'),
        collected: total('collected'),
        cancelled: total('cancelled'),
        writtenOff: total('writtenOff'),
        owed: total('owed'),
        waiting: total('waiting'),
      };
    }),
  };
}
