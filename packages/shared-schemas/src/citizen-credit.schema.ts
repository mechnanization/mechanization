import { z } from 'zod';
import { ADJUSTMENT_REASON_MIN } from './cash-policy';
import { hasAtMostTwoDecimals, positiveMoneyAmount } from './money-amount';
import { typeError } from './type-error';

/**
 * Credits on a person's file (0131; S7 of 2026-12-03, BF-74; docs/billing-charges-plan.md §2.4).
 *
 * A charge already paid and then lowered — a correction, an accepted appeal — moves what was paid above its new
 * amount off the bill into a credit (the product owner's choice of 2026-12-06): the charge, the bill's amount and
 * its `paidAmount` drop together, and the money stays in the safe. The credit is used against the person's next
 * charges (`applyCreditSchema`) or paid out in cash only by the manager's voucher (`refundCreditSchema`). A credit
 * never blocks «براءة ذمة».
 */

const MONEY_MAX = 999_999_999_999;

/** «تخفيض البند»: a charge's new amount (below what it is now; 0 lowers it to nothing) and why. */
export const lowerChargeSchema = z.object({
  amount: z
    .number(typeError({ required: 'اكتب المبلغ الجديد', invalid: 'المبلغ رقم' }))
    .finite('المبلغ رقم')
    .min(0, 'المبلغ لا يقلّ عن صفر')
    .max(MONEY_MAX, 'المبلغ كبير جداً')
    .refine(hasAtMostTwoDecimals, 'خانتان عشريتان على الأكثر'),
  reason: z
    .string(typeError({ required: 'اكتب سبب التخفيض' }))
    .trim()
    .min(ADJUSTMENT_REASON_MIN, 'اكتب سبب التخفيض')
    .max(500, 'السبب طويل جداً'),
});
export type LowerChargeInput = z.infer<typeof lowerChargeSchema>;

/**
 * «استعمال الرصيد الدائن» on one bill: the person's open credits, oldest first, pay the bill's open charges in the
 * order a receipt would. `amount` caps it (the clerk may use part); absent, as much as both allow. The retry key is
 * required: a pressed-twice use would spend the credit twice.
 */
export const applyCreditSchema = z.object({
  amount: positiveMoneyAmount(MONEY_MAX).optional(),
  clientRequestId: z.string().guid(),
});
export type ApplyCreditInput = z.infer<typeof applyCreditSchema>;

/** «صرف رصيد دائن»: the manager's voucher paying (part of) one credit out in cash, from a wallet of its currency. */
export const refundCreditSchema = z.object({
  accountId: z.string().guid('اختر الحساب الذي سيُدفع منه'),
  amount: positiveMoneyAmount(MONEY_MAX),
  clientRequestId: z.string().guid(),
});
export type RefundCreditInput = z.infer<typeof refundCreditSchema>;

/** What became of part of a credit. */
export interface CitizenCreditUseView {
  id: string;
  kind: 'APPLIED' | 'REFUNDED';
  /** Negative on a use taken back (a refund voucher voided). */
  amount: number;
  /** APPLIED: the charge it paid and that charge's bill. */
  chargeId: string | null;
  billId: string | null;
  invoiceNumber: string | null;
  /** REFUNDED: the voucher that paid it out. */
  voucherNumber: string | null;
  at: string;
}

export interface CitizenCreditView {
  id: string;
  amount: number;
  currency: string;
  /** What is left of it: its amount less its live uses. */
  balance: number;
  /** The charge that was lowered, and from what to what. */
  sourceChargeId: string;
  sourceBillId: string;
  sourceInvoiceNumber: string | null;
  chargeAmountBefore: number;
  chargeAmountAfter: number;
  reason: string;
  /** Staff only: who lowered the charge. Null on the portal. */
  raisedBy: string | null;
  at: string;
  uses: CitizenCreditUseView[];
}

/** A person's open credit, per currency: what the file, the portal and the counter show. Empty when none is open. */
export type CitizenCreditBalance = Array<{ currency: string; balance: number }>;

/** The answer of «تخفيض البند». */
export interface LowerChargeResult {
  chargeId: string;
  billId: string;
  chargeAmount: number;
  billAmount: number;
  billPaidAmount: number;
  /** The credit raised, when the charge had been paid above its new amount; null otherwise. */
  credit: { id: string; amount: number; currency: string } | null;
}

/** The answer of «استعمال الرصيد الدائن». */
export interface ApplyCreditResult {
  billId: string;
  /** What the credits paid on this bill. */
  applied: number;
  paidAmount: number;
  remaining: number;
  paymentStatus: string;
  /** True when this answers a retry already recorded. */
  replayed: boolean;
}

/** The answer of «صرف رصيد دائن». */
export interface RefundCreditResult {
  creditId: string;
  voucherId: string;
  voucherNumber: string;
  amount: number;
  balance: number;
  replayed: boolean;
}
