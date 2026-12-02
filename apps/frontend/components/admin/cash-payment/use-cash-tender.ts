'use client';

import type { MunicipalitySettings } from '@/lib/api-client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ADJUSTMENT_REASON_MIN,
  DEFAULT_LARGE_EXCHANGE_THRESHOLD,
  BACKDATE_WINDOW_DAYS,
  daysBetween,
  roundRate,
} from '@mechanization/shared-schemas';
import {
  type CitizenProfilePayment,
} from '@/lib/api-client';
import { formatLbp, formatTypedAmount, parseAmount } from '@/lib/currency';

/** What the citizen is paying in. «BOTH» is «20$ و200,000 ليرة» handed over together. */
export type PayIn = 'LBP' | 'FOREIGN' | 'BOTH';

/**
 * What is handed over at the counter, and what the page makes of it before the press: the currency, the notes, the
 * rate, the day, the reason and the note; the credit, the change and what is left; and the one problem that holds the
 * press. Moved out of the cash page unchanged (PAGE-08).
 */
export function useCashTender({
  settings,
  payment,
  today,
  finance,
  locale,
}: {
  settings: MunicipalitySettings | null;
  payment: CitizenProfilePayment | null;
  today: string;
  finance: boolean;
  locale: string;
}) {
  const t = useTranslations('counterPayment');
  const [payIn, setPayIn] = useState<PayIn>('LBP');
  const [lbp, setLbp] = useState('');
  const [foreignRaw, setForeignRaw] = useState('');
  /** A rate typed for this payment only (finance roles); null means the municipality's. */
  const [rateOverride, setRateOverride] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  /** The municipality's second currency and its rate — the only pair the counter takes. */
  const foreignCurrency = settings?.secondaryCurrency === 'EUR' ? 'EUR' : 'USD';
  const foreignUnit = foreignCurrency === 'EUR' ? '€' : '$';
  const officialRate =
    settings?.secondaryCurrency === foreignCurrency && settings.exchangeRate ? settings.exchangeRate : null;
  const usesForeign = payIn !== 'LBP';
  const exchangeRate = roundRate(rateOverride !== null ? parseAmount(rateOverride) : (officialRate ?? 0));

  const local = payIn === 'FOREIGN' ? 0 : parseAmount(lbp);
  const foreign = payIn === 'LBP' ? 0 : parseAmount(foreignRaw);
  const remaining = payment ? payment.remaining : 0;
  // The server's arithmetic, shown before it is sent.
  const worth = Math.round(local + foreign * exchangeRate);
  const change = foreign > 0 && local <= remaining + 0.5 && worth > remaining + 0.5 ? Math.round(worth - remaining) : 0;
  const credit = change > 0 ? remaining : worth;
  const after = remaining - credit;
  const settlesIt = credit > 0 && Math.abs(after) <= 0.5;

  const rateOverridden = foreign > 0 && (officialRate === null || exchangeRate !== roundRate(officialRate));
  const backdatedDays = paidOn && paidOn < today ? daysBetween(paidOn, today) : 0;
  /*
    «الباقي» is an exchange: change worth more, in the foreign currency, than
    the manager's large-exchange threshold needs a reason (finding F19, the
    server's rule in `settleInPerson`), judged as the server judges it — the
    change over the rate, to the cent.
  */
  const largeThreshold = settings?.largeExchangeThreshold ?? DEFAULT_LARGE_EXCHANGE_THRESHOLD;
  const changeForeignValue = change > 0 && exchangeRate > 0 ? Math.round((change / exchangeRate) * 100) / 100 : 0;
  const largeChange = Math.round(changeForeignValue * 100) > Math.round(largeThreshold * 100);
  const needsReason = rateOverridden || backdatedDays > 0 || largeChange;

  const problem: string | null = (() => {
    if (usesForeign && exchangeRate <= 0) {
      return finance
        ? t('cash.enterRate', { currency: foreignCurrency })
        : t('cash.noRate', { currency: foreignCurrency });
    }
    if (worth <= 0) return t('cash.enterAmountPaid');
    if (worth > remaining + 0.5 && change === 0) {
      return t('cash.tooManyPounds', { amount: formatLbp(worth - remaining, locale) });
    }
    if (!paidOn) return t('cash.choosePaymentDate');
    if (backdatedDays > BACKDATE_WINDOW_DAYS && !finance) {
      return t('cash.backdateTooFar', { days: BACKDATE_WINDOW_DAYS });
    }
    if (needsReason && reason.trim().length < ADJUSTMENT_REASON_MIN) {
      return rateOverridden
        ? t('cash.rateReasonNeeded')
        : largeChange
          ? t('largeChange.needed')
          : t('cash.backdateReasonNeeded');
    }
    return null;
  })();

  /**
   * The whole balance in the chosen currency. In the foreign currency alone,
   * rounded up to the cent — the few ليرة over come back as change; with both,
   * whole cents in the foreign currency and the rest in ليرة, exactly.
   */
  const fillWhole = () => {
    if (payIn === 'LBP') {
      setLbp(formatTypedAmount(String(Math.round(remaining)), 0));
      return;
    }
    if (exchangeRate <= 0) return;
    if (payIn === 'FOREIGN') {
      setForeignRaw(formatTypedAmount(String(Math.ceil((remaining / exchangeRate) * 100) / 100), 2));
      return;
    }
    const whole = Math.floor((remaining / exchangeRate) * 100) / 100;
    const rest = Math.max(0, Math.round(remaining - whole * exchangeRate));
    setForeignRaw(formatTypedAmount(String(whole), 2));
    setLbp(rest > 0 ? formatTypedAmount(String(rest), 0) : '');
  };

  return {
    payIn,
    setPayIn,
    lbp,
    setLbp,
    foreignRaw,
    setForeignRaw,
    rateOverride,
    setRateOverride,
    paidOn,
    setPaidOn,
    reason,
    setReason,
    note,
    setNote,
    foreignCurrency: foreignCurrency as 'EUR' | 'USD',
    foreignUnit,
    officialRate,
    usesForeign,
    exchangeRate,
    local,
    foreign,
    remaining,
    worth,
    change,
    credit,
    after,
    settlesIt,
    rateOverridden,
    backdatedDays,
    largeThreshold,
    changeForeignValue,
    largeChange,
    needsReason,
    problem,
    fillWhole,
  };
}

export type CashTender = ReturnType<typeof useCashTender>;
