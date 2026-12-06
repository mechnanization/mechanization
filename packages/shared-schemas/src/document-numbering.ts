import { municipalToday } from './cash-policy';

/**
 * The numbering on every document the municipality issues.
 *
 * «INV-2610-0001» — the book, the year and month it was issued in, and a
 * counter that restarts at 0001 on the first of each month. Five books share
 * the scheme so a number read over the phone says which one it came from:
 * «ألفان وستمئة وعشرة» on its own could be either half of the same payment.
 *
 * The counter lives in `document_counters` (migration 0079) rather than a
 * Postgres sequence, because `nextval` only ever climbs and nothing resets it
 * monthly without racing whatever is drawing from it. See the migration for
 * what that costs and what it buys.
 *
 * Documents issued before 0079 keep their six-digit form («RCP-000014»). The
 * two shapes coexist deliberately: renumbering a receipt already handed to a
 * resident would make the paper in their hand disagree with the register.
 */

/**
 * The five books, and the letters each one's numbers carry.
 *
 * The key is what `document_counters.kind` stores, so it is never renamed:
 * `VOUCHER` is the expense book because it was the only voucher book when 0079
 * named it, and income arrived later as `REVENUE_VOUCHER`. The column is text,
 * so a new book needs no migration.
 */
export const DOCUMENT_PREFIX = {
  /** فاتورة — the bill a resident is handed. */
  INVOICE: 'INV',
  /** وصل قبض — the receipt for money actually taken. */
  RECEIPT: 'RCP',
  /** أمر صرف — an expense voucher. */
  VOUCHER: 'PV',
  /** سند مناقلة — money moved between the municipality's own wallets. */
  TRANSFER: 'TR',
  /** سند قبض إيرادات — income that is not a citizen's fee (migration 0080). */
  REVENUE_VOUCHER: 'RV',
  /**
   * وصل قبض بلدي مجمّع — several of one citizen's bills settled in one act
   * (migration 0085). Each bill keeps its own «RCP-»; this is the master number.
   */
  BULK_RECEIPT: 'BRC',
  /** طلب معاملة أو إفادة — a municipal request (migration 0092). */
  REQUEST: 'REQ',
  /**
   * فاتورة متأخرات سنوات سابقة — an old debt brought in from the municipality's
   * books (0108, docs/old-debts-plan.md §7). Never «INV-»: that would say the bill
   * was issued this month. YYMM is the month it entered the system; the debt's
   * own year is on the bill.
   */
  ARREARS: 'ARR',
  /**
   * غرامة مخالفة — a violation fine's bill (0130, BF-41, S4). Its own book, never «INV-»: a fine is decided, not billed
   * by a notice, and is reported apart from fees.
   */
  FINE: 'FIN',
} as const;

export type DocumentKind = keyof typeof DOCUMENT_PREFIX;

/**
 * «YYMM» on the municipality's own calendar — '2610' for October 2026.
 *
 * Derived from `municipalToday`, so the month turns over in Beirut rather than
 * wherever the server happens to run. A payment taken at 1am Beirut time on the
 * first belongs to the new month's book, which is what the clerk who took it
 * will say it belongs to.
 */
export function municipalPeriod(today: string = municipalToday()): string {
  // `municipalToday` is YYYY-MM-DD; the last two of the year, then the month.
  return `${today.slice(2, 4)}${today.slice(5, 7)}`;
}

/**
 * One document's number.
 *
 * Padded to four digits and never truncated: a month that somehow issues more
 * than 9,999 documents gets a five-digit counter rather than a number that
 * repeats one from earlier in the month.
 */
export function formatDocumentNumber(kind: DocumentKind, period: string, value: number): string {
  return `${DOCUMENT_PREFIX[kind]}-${period}-${String(value).padStart(4, '0')}`;
}

