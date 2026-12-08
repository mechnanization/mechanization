import type { FeeTypeRevenue, FeeTypeRevenueRow } from '@mechanization/shared-schemas';

/** One line of «الرسوم حسب النوع»: a fee type, the charges raised before their notice had one, or the bills with none. */
export interface FeeTypeRevenueLine {
  id: string;
  name: string;
  /** The type's budget article, or what the bills with no charge are. */
  hint: string | null;
  charged: number;
  collected: number;
  writtenOff: number;
  owed: number;
}

/**
 * The lines in the server's order (system types first, then `sortOrder`, the typeless last), then the bills
 * that carry no charge when there are any: together, the town's figures (BF-78). Nothing before the read answers.
 */
export function feeTypeRevenueRows(
  revenue: FeeTypeRevenue | undefined,
  words: {
    name: (row: FeeTypeRevenueRow) => string;
    withoutCharges: string;
    withoutChargesHint: string;
    article: (article: string) => string;
  },
): FeeTypeRevenueLine[] {
  if (!revenue) return [];
  const lines: FeeTypeRevenueLine[] = revenue.byType.map((row) => ({
    id: row.feeTypeId ?? 'untyped',
    name: words.name(row),
    hint: row.revenueArticle ? words.article(row.revenueArticle) : null,
    charged: row.charged,
    collected: row.collected,
    writtenOff: row.writtenOff,
    owed: row.owed,
  }));
  const bare = revenue.withoutCharges;
  if (bare.bills > 0) {
    lines.push({
      id: 'without-charges',
      name: words.withoutCharges,
      hint: words.withoutChargesHint,
      charged: bare.charged,
      collected: bare.collected,
      writtenOff: bare.writtenOff,
      owed: bare.owed,
    });
  }
  return lines;
}
