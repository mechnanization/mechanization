import {
  DEFAULT_EXCHANGE_TOLERANCE_PERCENT,
  DEFAULT_LARGE_EXCHANGE_THRESHOLD,
  LATE_PENALTY_PERCENT_DEFAULT,
  type CurrencyCode,
  type FeeFrequency,
} from '@mechanization/shared-schemas';
import type { MunicipalitySettings } from '@/lib/api-client';
import { ceilingDraft } from '@/lib/urgent-ceiling';

/**
 * The finance form's working copy (PAGE-15: moved out of `finance-section.tsx` unchanged, with the helpers below).
 */
export interface FinanceDraft {
  whishMoneyNumber: string;
  defaultFrequency: FeeFrequency;
  dueDays: string;
  priceDisplay: 'compact' | 'exact';
  defaultRatePercent: string;
  baseCurrency: CurrencyCode;
  /** `''` is "none" — a municipality quoting only in LBP is the common case. */
  secondaryCurrency: CurrencyCode | '';
  exchangeRate: string;
  /** Read-only here: the server stamps it, and only when the rate changes. */
  exchangeRateUpdatedAt: string;
  /** «سقف الدفع العاجل», as typed (grouped); `''` is no ceiling. */
  urgentCeilingLbp: string;
  urgentCeilingUsd: string;
  /** «سقف صرف الرواتب» (0091), as typed (grouped); `''` is no ceiling. */
  salaryCeilingLbp: string;
  salaryCeilingUsd: string;
  /** How far an exchange may stray from the rate before it needs a reason, in percent (0084). */
  tolerancePercent: string;
  /** Above this, in the secondary currency, an exchange is reviewed whatever its rate (0084). */
  largeExchangeThreshold: string;
  /** Art. 109's rate a month, as typed (0134, BF-90); the manager's to change. */
  latePenaltyPercent: string;
}

export const EMPTY_FINANCE: FinanceDraft = {
  whishMoneyNumber: '',
  defaultFrequency: 'ANNUALLY',
  dueDays: '30',
  priceDisplay: 'compact',
  defaultRatePercent: '0',
  baseCurrency: 'LBP',
  secondaryCurrency: '',
  exchangeRate: '',
  exchangeRateUpdatedAt: '',
  urgentCeilingLbp: '',
  urgentCeilingUsd: '',
  salaryCeilingLbp: '',
  salaryCeilingUsd: '',
  tolerancePercent: String(DEFAULT_EXCHANGE_TOLERANCE_PERCENT),
  largeExchangeThreshold: String(DEFAULT_LARGE_EXCHANGE_THRESHOLD),
  latePenaltyPercent: String(LATE_PENALTY_PERCENT_DEFAULT),
};

export function toFinanceDraft(settings: MunicipalitySettings): FinanceDraft {
  return {
    whishMoneyNumber: settings.whishMoneyNumber ?? '',
    defaultFrequency: settings.defaultFeeFrequency,
    dueDays: String(settings.defaultDueDays),
    priceDisplay: settings.priceDisplay,
    defaultRatePercent: String(settings.defaultRatePercent),
    baseCurrency: settings.baseCurrency,
    secondaryCurrency: settings.secondaryCurrency ?? '',
    exchangeRate: settings.exchangeRate === null ? '' : String(settings.exchangeRate),
    exchangeRateUpdatedAt: settings.exchangeRateUpdatedAt ?? '',
    urgentCeilingLbp: ceilingDraft(settings.urgentExpenseCeilingLbp, 0),
    urgentCeilingUsd: ceilingDraft(settings.urgentExpenseCeilingUsd, 2),
    salaryCeilingLbp: ceilingDraft(settings.salaryUrgentCeilingLbp, 0),
    salaryCeilingUsd: ceilingDraft(settings.salaryUrgentCeilingUsd, 2),
    // Always sent to staff; the defaults only cover a response that left them out.
    tolerancePercent: String(settings.exchangeRateTolerancePercent ?? DEFAULT_EXCHANGE_TOLERANCE_PERCENT),
    largeExchangeThreshold: String(settings.largeExchangeThreshold ?? DEFAULT_LARGE_EXCHANGE_THRESHOLD),
    latePenaltyPercent: String(settings.latePenaltyPercent ?? LATE_PENALTY_PERCENT_DEFAULT),
  };
}

/** `'12.5'` → `12.5`, and anything unparseable → `null`. */
export function parseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

export function formatNumber(amount: number, currency: CurrencyCode): string {
  const digits = currency === 'LBP' ? 0 : 2;
  return amount.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
