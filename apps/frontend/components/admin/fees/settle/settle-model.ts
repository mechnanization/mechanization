import { Banknote, CreditCard, UserCheck } from 'lucide-react';
import type { AdminPaymentItem, CitizenProfilePayment, settlePayment } from '@/lib/api-client';

/** The three ways a bill is settled at the counter, in the order they are offered. */
export const METHODS = [
  { value: 'CASH', icon: Banknote },
  { value: 'WHISH_MONEY', icon: CreditCard },
  { value: 'COLLECTOR', icon: UserCheck },
] as const;

export type Method = (typeof METHODS)[number]['value'];

export type SettleResult = Awaited<ReturnType<typeof settlePayment>>;

/**
 * The bill as the receipt prints it once money has moved: the citizen's own
 * row when his file has it, else the row this page loaded, carrying the
 * figures the server returned. Either way the balance is the server's.
 *
 * PAGE-11: moved out of the settle page unchanged.
 */
export function receiptPayment(
  item: AdminPaymentItem,
  fromFile: CitizenProfilePayment | undefined,
  result: SettleResult,
  method: Method,
): CitizenProfilePayment {
  const row: CitizenProfilePayment = fromFile ?? {
    id: item.id,
    title: item.title,
    amount: item.amount,
    paidAmount: result.paidAmount,
    remaining: result.remaining,
    currency: item.currency,
    dueDate: item.dueDate,
    paymentStatus: result.paymentStatus,
    paymentMethod: item.paymentMethod ?? method,
    invoiceNumber: item.invoiceNumber,
    whishTransactionRef: item.whishTransactionRef,
    paidAt: item.paidAt,
    reviewNote: null,
    frequency: item.frequency,
    assessment: item.assessment ?? null,
    // An old debt keeps its «ARR-» number and its line on the receipt (task 10).
    arrears: item.arrears ?? null,
  };
  return { ...row, remaining: result.remaining };
}
