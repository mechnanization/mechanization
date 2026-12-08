import { Prisma } from '../../../generated/tenant-client';

/**
 * «متأخرة» in SQL — the twin of `isOverdueOn` in shared-schemas (BF-43, audit
 * finding 16): the bill's due day is before `day`, the municipal day
 * (`municipalToday(now)`). `citizen_payments."dueDate"` is `TIMESTAMP(3)` with no
 * zone holding 00:00 UTC of the due day, so it is compared with the day as a
 * `date`, never with `now()`: against the clock a bill read overdue from 02:00 or
 * 03:00 Beirut time on its own due day. Change the two together.
 *
 * `dueDate` is the column (`Prisma.sql\`p."dueDate"\``); `day` a bound `YYYY-MM-DD`.
 */
export function overdueSql(dueDate: Prisma.Sql, day: string): Prisma.Sql {
  return Prisma.sql`${dueDate} < ${day}::date`;
}
