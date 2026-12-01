'use client';

import { useTranslations } from 'next-intl';
import { ArrowLeftRight } from 'lucide-react';
import { CURRENCY_CODES as CURRENCIES, type CurrencyCode } from '@mechanization/shared-schemas';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlignedFieldGrid, FieldGroup, SettingsField } from './settings-ui';
import { formatNumber, type FinanceDraft } from './finance-draft';

/**
 * «العملات وسعر الصرف»: the base and secondary currencies, the rate between them and what a million of the base
 * is worth, and the rule an exchange is judged by (PAGE-15: moved out of `finance-section.tsx` unchanged, its words
 * in `settings.finance` and `finance.exchangeRules`).
 */
export function FinanceCurrencyFields({
  local,
  setLocal,
  exchange,
  exchangeValid,
  toleranceValid,
  thresholdValid,
}: {
  local: FinanceDraft;
  setLocal: (next: FinanceDraft) => void;
  /** The typed rate, parsed; null when it is not a number. */
  exchange: number | null;
  exchangeValid: boolean;
  toleranceValid: boolean;
  thresholdValid: boolean;
}): React.JSX.Element {
  const t = useTranslations('settings.finance');
  const tRules = useTranslations('finance.exchangeRules');
  const currencyName = (code: CurrencyCode) => t(`currencies.${code}`);

  return (
    <FieldGroup icon={ArrowLeftRight} title={t('currencyHeading')}>
      <AlignedFieldGrid>
        <SettingsField label={t('baseCurrency')} htmlFor="base-currency">
          <Select
            value={local.baseCurrency}
            onValueChange={(next) => setLocal({ ...local, baseCurrency: next as CurrencyCode })}
          >
            <SelectTrigger id="base-currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((code) => (
                <SelectItem key={code} value={code}>
                  {currencyName(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsField>

        <SettingsField label={t('secondaryCurrency')} htmlFor="secondary-currency">
          <Select
            value={local.secondaryCurrency || 'NONE'}
            onValueChange={(next) =>
              setLocal({
                ...local,
                secondaryCurrency: next === 'NONE' ? '' : (next as CurrencyCode),
              })
            }
          >
            <SelectTrigger id="secondary-currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="NONE">{t('secondaryNone')}</SelectItem>
              {CURRENCIES.filter((code) => code !== local.baseCurrency).map((code) => (
                <SelectItem key={code} value={code}>
                  {currencyName(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsField>
      </AlignedFieldGrid>

      {local.secondaryCurrency ? (
        <div className="mt-3 grid items-start gap-5">
          <div>
            <SettingsField
              label={t('exchangeRate')}
              htmlFor="exchange-rate"
              error={exchangeValid ? undefined : t('invalidExchange')}
            >
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded-md bg-muted px-2.5 py-2 text-xs font-semibold text-muted-foreground" dir="ltr">
                  1 {local.secondaryCurrency} =
                </span>
                <Input
                  id="exchange-rate"
                  inputMode="decimal"
                  dir="ltr"
                  invalid={!exchangeValid}
                  className="text-start font-mono font-medium"
                  value={local.exchangeRate}
                  onChange={(e) => setLocal({ ...local, exchangeRate: e.target.value })}
                />
                <span className="shrink-0 rounded-md bg-muted px-2.5 py-2 text-xs font-semibold text-muted-foreground">
                  {local.baseCurrency}
                </span>
              </div>
            </SettingsField>
          </div>

          <div>
            <SettingsField label={t('conversionPreview')} htmlFor="conversion-preview">
              <div className="flex items-center gap-2">
                <span className="shrink-0 rounded-md bg-muted px-2.5 py-2 text-xs font-semibold text-muted-foreground" dir="ltr">
                  {local.baseCurrency === 'LBP' ? '1,000,000' : '1'} {local.baseCurrency} =
                </span>
                <Input
                  id="conversion-preview"
                  readOnly
                  dir="ltr"
                  tabIndex={-1}
                  className="cursor-default bg-muted/40 text-start font-mono font-medium"
                  value={
                    exchangeValid && exchange
                      ? formatNumber((local.baseCurrency === 'LBP' ? 1_000_000 : 1) / exchange, local.secondaryCurrency)
                      : '—'
                  }
                />
                <span className="shrink-0 rounded-md bg-muted px-2.5 py-2 text-xs font-semibold text-muted-foreground">
                  {local.secondaryCurrency}
                </span>
              </div>
            </SettingsField>
          </div>

          {/*
            The rule an exchange is judged by (docs/finance.md §6.3): beyond
            the tolerance it needs a written reason, and beyond it or above
            the threshold an auditor reviews it afterwards.
          */}
          <AlignedFieldGrid>
            <SettingsField
              label={tRules('tolerance')}
              htmlFor="exchange-tolerance"
              error={toleranceValid ? undefined : tRules('invalidTolerance')}
            >
              <div className="flex items-center gap-2">
                <Input
                  id="exchange-tolerance"
                  inputMode="decimal"
                  dir="ltr"
                  invalid={!toleranceValid}
                  className="text-start font-mono font-medium"
                  value={local.tolerancePercent}
                  onChange={(e) => setLocal({ ...local, tolerancePercent: e.target.value })}
                />
                <span className="shrink-0 rounded-md bg-muted px-2.5 py-2 text-xs font-semibold text-muted-foreground">
                  %
                </span>
              </div>
            </SettingsField>
            <SettingsField
              label={tRules('threshold')}
              htmlFor="exchange-threshold"
              error={thresholdValid ? undefined : tRules('invalidThreshold')}
            >
              <div className="flex items-center gap-2">
                <Input
                  id="exchange-threshold"
                  inputMode="decimal"
                  dir="ltr"
                  invalid={!thresholdValid}
                  className="text-start font-mono font-medium"
                  value={local.largeExchangeThreshold}
                  onChange={(e) => setLocal({ ...local, largeExchangeThreshold: e.target.value })}
                />
                <span className="shrink-0 rounded-md bg-muted px-2.5 py-2 text-xs font-semibold text-muted-foreground">
                  {local.secondaryCurrency}
                </span>
              </div>
            </SettingsField>
          </AlignedFieldGrid>
          <p className="text-xs text-muted-foreground">{tRules('hint')}</p>
        </div>
      ) : null}
    </FieldGroup>
  );
}
