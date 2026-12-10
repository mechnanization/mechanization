'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Coins, Layers, Percent, Smartphone, UserCheck, Zap } from 'lucide-react';
import { DEFAULT_LEVEL_FACTORS, latePenaltyPercentSchema, TREASURY_ADMIN_ROLES } from '@mechanization/shared-schemas';
import { typedRate } from '@/lib/late-penalty-choice';
import { hasRole } from '@/lib/staff-roles';
import { useStaffRole } from '@/lib/use-staff-session';
import { LevelFactorsEditor } from '@/components/admin/unit-levels';
import { ApiRequestError, logApiError, updateMunicipalitySettings } from '@/lib/api-client';
import { currencyUnit, formatTypedAmount } from '@/lib/currency';
import { ceilingChange, ceilingToSend } from '@/lib/urgent-ceiling';
import { useFeatureShown } from '@/lib/tenant-features';

import { Alert } from '@/components/ui/alert';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { AlignedFieldGrid, SectionSaveRow, SettingsCard, FieldGroup, SettingsField } from './settings-ui';
import { EMPTY_FINANCE, parseNumber, toFinanceDraft, type FinanceDraft } from './finance-draft';
import { FinanceCurrencyFields } from './finance-currency-fields';
import { SettingsReadNotice, useMunicipalitySettings } from './use-municipality-settings';

/**
 * المالية — what a new invoice assumes before anyone edits it, and the one
 * limit the treasury sets on its own staff: the urgent-payment ceiling.
 *
 * PAGE-15 (2026-12-01): read through `useMunicipalitySettings` under the key every other screen reads the settings
 * by (it was an effect), seeded once so a re-read never overwrites what is being typed; the words are
 * `settings.finance` (`settingsCopy` is gone); the draft is `finance-draft.ts` and the currencies
 * `finance-currency-fields.tsx`.
 */
export function FinanceSection({
  tenant,
  token,
  base,
  locale,
}: {
  tenant: string;
  token: string;
  base: string;
  locale: string;
}) {
  const toast = useToast();
  const t = useTranslations('settings.finance');
  const tCommon = useTranslations('settings.common');
  const tCeiling = useTranslations('settings.urgentCeiling');
  const tSalary = useTranslations('settings.salaryCeiling');
  const tRules = useTranslations('finance.exchangeRules');
  const tLate = useTranslations('settings.latePenalty');
  /** Art. 109's rate is the manager's (BF-89): anyone else reads it and is sent nothing for it. */
  const mayEditRate = hasRole(TREASURY_ADMIN_ROLES, useStaffRole(tenant));
  // D3-201: the treasury's ceilings, Whish and the roofs' factors are drawn only while the platform has their feature on.
  const treasuryShown = useFeatureShown('treasury');
  const feesShown = useFeatureShown('fees');
  /** «معامل السقوف» (0095, D28) — saved on its own, not with the section's draft. */
  const tFactors = useTranslations('unitLevels.factors');
  const settings = useMunicipalitySettings({ tenant, base, token });
  const read = settings.view.state === 'ready' ? settings.view.data : undefined;

  const [saved, setSaved] = useState<FinanceDraft | null>(null);
  const [local, setLocal] = useState<FinanceDraft>(EMPTY_FINANCE);
  const [saving, setSaving] = useState(false);
  /** A failed *save*. The read says its own failure (`SettingsReadNotice`). */
  const [error, setError] = useState<string | null>(null);
  const [factors, setFactors] = useState<Record<string, number>>({ ...DEFAULT_LEVEL_FACTORS });
  const [savingFactors, setSavingFactors] = useState(false);
  // SUBMIT-04: `saving` is React state, set asynchronously, so a double-click can pass
  // its stale read. The ref is checked and set first, and released when the write settles.
  const savingRef = useRef(false);
  const savingFactorsRef = useRef(false);

  // Seeded from the first answer only: a later re-read must not replace what is being typed.
  useEffect(() => {
    if (read && saved === null) {
      const next = toFinanceDraft(read);
      setSaved(next);
      setLocal(next);
      if (read.levelFactors) setFactors(read.levelFactors);
    }
  }, [read, saved]);

  const exchange = parseNumber(local.exchangeRate);
  const exchangeValid = !local.secondaryCurrency || (exchange !== null && exchange > 0);
  const dueDays = parseNumber(local.dueDays);
  const tolerance = parseNumber(local.tolerancePercent);
  const toleranceValid = tolerance !== null && tolerance >= 0 && tolerance <= 100;
  const threshold = parseNumber(local.largeExchangeThreshold);
  const thresholdValid = threshold !== null && threshold > 0;
  const dueDaysValid = dueDays !== null && Number.isInteger(dueDays) && dueDays >= 0 && dueDays <= 365;
  const lateRate = typedRate(local.latePenaltyPercent);
  const lateRateValid = latePenaltyPercentSchema.safeParse(lateRate).success;
  /** Sent only when the manager changed it, so a save about something else never writes it. */
  const lateRateChanged = mayEditRate && saved !== null && local.latePenaltyPercent !== saved.latePenaltyPercent;
  /*
    Judged against what the field showed when read: an untouched ceiling is not
    sent, so a save about something else never rewrites it (the field shows a
    stored LBP ceiling rounded, and sending that back would round the ceiling).
  */
  const ceilingLbp = ceilingChange(local.urgentCeilingLbp, saved?.urgentCeilingLbp);
  const ceilingUsd = ceilingChange(local.urgentCeilingUsd, saved?.urgentCeilingUsd);
  const salaryLbp = ceilingChange(local.salaryCeilingLbp, saved?.salaryCeilingLbp);
  const salaryUsd = ceilingChange(local.salaryCeilingUsd, saved?.salaryCeilingUsd);
  const ceilingsValid = [ceilingLbp, ceilingUsd, salaryLbp, salaryUsd].every((change) => change.kind !== 'invalid');

  const dirty = useMemo(
    () => saved !== null && JSON.stringify(local) !== JSON.stringify(saved),
    [local, saved],
  );

  const save = useCallback(async () => {
    if (!exchangeValid) {
      toast.error(t('invalidExchange'));
      return;
    }
    if (!dueDaysValid) {
      toast.error(t('invalidDueDays'));
      return;
    }
    if (!ceilingsValid) {
      toast.error(tCeiling('invalid'));
      return;
    }
    if (lateRateChanged && !lateRateValid) {
      toast.error(tLate('invalid'));
      return;
    }
    if (local.secondaryCurrency && (!toleranceValid || !thresholdValid)) {
      toast.error(toleranceValid ? tRules('invalidThreshold') : tRules('invalidTolerance'));
      return;
    }

    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const result = await updateMunicipalitySettings(tenant, token, {
        whishMoneyNumber: local.whishMoneyNumber,
        defaultFeeFrequency: local.defaultFrequency,
        defaultDueDays: dueDays,
        priceDisplay: local.priceDisplay,
        defaultRatePercent: Number(local.defaultRatePercent) || 0,
        baseCurrency: local.baseCurrency,
        secondaryCurrency: local.secondaryCurrency === '' ? null : local.secondaryCurrency,
        exchangeRate: local.secondaryCurrency === '' ? null : exchange,
        // Only a changed ceiling is sent; emptied, it is «بلا سقف» (`null`), which clears it.
        urgentExpenseCeilingLbp: ceilingToSend(ceilingLbp),
        urgentExpenseCeilingUsd: ceilingToSend(ceilingUsd),
        salaryUrgentCeilingLbp: ceilingToSend(salaryLbp),
        salaryUrgentCeilingUsd: ceilingToSend(salaryUsd),
        // Only sent with a secondary currency: with none there is nothing to exchange.
        ...(local.secondaryCurrency && tolerance !== null && threshold !== null
          ? { exchangeRateTolerancePercent: tolerance, largeExchangeThreshold: threshold }
          : {}),
        ...(lateRateChanged && lateRate !== undefined ? { latePenaltyPercent: lateRate } : {}),
      });
      settings.written(result);
      const next = toFinanceDraft(result);
      setSaved(next);
      setLocal(next);
      toast.success(tCommon('saved'));
      setError(null);
    } catch (caught) {
      logApiError(caught);
      const message = caught instanceof ApiRequestError ? caught.message : tCommon('saveError');
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
      savingRef.current = false;
    }
  }, [
    tenant,
    token,
    local,
    exchange,
    dueDays,
    exchangeValid,
    tolerance,
    toleranceValid,
    threshold,
    thresholdValid,
    tRules,
    dueDaysValid,
    ceilingLbp,
    ceilingUsd,
    salaryLbp,
    salaryUsd,
    ceilingsValid,
    lateRate,
    lateRateValid,
    lateRateChanged,
    tLate,
    toast,
    t,
    tCommon,
    tCeiling,
    settings,
  ]);

  const discard = useCallback(() => {
    if (saved) setLocal(saved);
  }, [saved]);

  /** Sends the table alone: every other setting is left as it is on the server. */
  const saveFactors = useCallback(
    async (table: Record<string, number>) => {
      if (savingFactorsRef.current) return;
      savingFactorsRef.current = true;
      setSavingFactors(true);
      try {
        const result = await updateMunicipalitySettings(tenant, token, { levelFactors: table });
        settings.written(result);
        setFactors(result.levelFactors ?? table);
        toast.success(tFactors('saved'));
      } catch (caught) {
        logApiError(caught);
        toast.error(caught instanceof ApiRequestError ? caught.message : tCommon('saveError'));
      } finally {
        setSavingFactors(false);
        savingFactorsRef.current = false;
      }
    },
    [tenant, token, toast, tFactors, tCommon, settings],
  );

  if (settings.view.state === 'failed') {
    return <SettingsReadNotice settings={settings} />;
  }
  if (saved === null) {
    return <Skeleton className="h-[34rem] rounded-lg" />;
  }

  return (
    <div className="space-y-4">
      <SettingsReadNotice settings={settings} />
      {error ? (
        <Alert variant="destructive" live="alert">
          {error}
        </Alert>
      ) : null}

      <SettingsCard icon={Coins} title={t('title')} hint={t('description')}>
        <div className="space-y-5">
          <FieldGroup icon={Coins} title={t('defaultsHeading')}>
            <AlignedFieldGrid>
              <SettingsField
                label={t('dueDays')}
                htmlFor="due-days"
                error={dueDaysValid ? undefined : t('invalidDueDays')}
              >
                <Input
                  id="due-days"
                  inputMode="numeric"
                  dir="ltr"
                  invalid={!dueDaysValid}
                  className="text-start"
                  value={local.dueDays}
                  onChange={(e) => setLocal({ ...local, dueDays: e.target.value.replace(/\D/g, '') })}
                />
              </SettingsField>

              <SettingsField label={t('priceDisplay')} htmlFor="price-display">
                <Select
                  value={local.priceDisplay}
                  onValueChange={(next) => setLocal({ ...local, priceDisplay: next as FinanceDraft['priceDisplay'] })}
                >
                  <SelectTrigger id="price-display">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="compact">{t('priceDisplayCompact')}</SelectItem>
                    <SelectItem value="exact">{t('priceDisplayExact')}</SelectItem>
                  </SelectContent>
                </Select>
              </SettingsField>
            </AlignedFieldGrid>
          </FieldGroup>

          <FinanceCurrencyFields
            local={local}
            setLocal={setLocal}
            exchange={exchange}
            exchangeValid={exchangeValid}
            toleranceValid={toleranceValid}
            thresholdValid={thresholdValid}
          />

          {treasuryShown ? (
            <>
              {/*
                The manager's limit on the accountant's art. 35 path (D6,
                docs/finance.md §5.1): per voucher, per currency, empty for none.
                Above it the accountant's expense goes as a request for the order.
              */}
              <FieldGroup icon={Zap} title={tCeiling('heading')}>
                <p className="text-xs leading-relaxed text-muted-foreground">{tCeiling('hint')}</p>
                <AlignedFieldGrid>
                  <SettingsField
                    label={tCeiling('lbp')}
                    htmlFor="urgent-ceiling-lbp"
                    error={ceilingLbp.kind === 'invalid' ? tCeiling('invalid') : undefined}
                  >
                    <CurrencyInput
                      id="urgent-ceiling-lbp"
                      unit={currencyUnit('LBP', locale)}
                      value={local.urgentCeilingLbp}
                      placeholder={tCeiling('none')}
                      invalid={ceilingLbp.kind === 'invalid'}
                      onChange={(raw) => setLocal({ ...local, urgentCeilingLbp: formatTypedAmount(raw, 0) })}
                    />
                  </SettingsField>
                  <SettingsField
                    label={tCeiling('usd')}
                    htmlFor="urgent-ceiling-usd"
                    error={ceilingUsd.kind === 'invalid' ? tCeiling('invalid') : undefined}
                  >
                    <CurrencyInput
                      id="urgent-ceiling-usd"
                      unit={currencyUnit('USD', locale)}
                      value={local.urgentCeilingUsd}
                      placeholder={tCeiling('none')}
                      invalid={ceilingUsd.kind === 'invalid'}
                      onChange={(raw) => setLocal({ ...local, urgentCeilingUsd: formatTypedAmount(raw, 2) })}
                    />
                  </SettingsField>
                </AlignedFieldGrid>
                <p className="text-xs leading-relaxed text-muted-foreground">{tCeiling('emptyHint')}</p>
              </FieldGroup>

              {/*
                «سقف صرف الرواتب» (0091, the owner's decision of 2026-10-12): an
                accountant's salary payout leaves before the order (art. 35, D7) up to
                this, per currency, empty for none. Above it the manager pays it.
              */}
              <FieldGroup icon={UserCheck} title={tSalary('heading')}>
                <p className="text-xs leading-relaxed text-muted-foreground">{tSalary('hint')}</p>
                <AlignedFieldGrid>
                  <SettingsField
                    label={tSalary('lbp')}
                    htmlFor="salary-ceiling-lbp"
                    error={salaryLbp.kind === 'invalid' ? tCeiling('invalid') : undefined}
                  >
                    <CurrencyInput
                      id="salary-ceiling-lbp"
                      unit={currencyUnit('LBP', locale)}
                      value={local.salaryCeilingLbp}
                      placeholder={tCeiling('none')}
                      invalid={salaryLbp.kind === 'invalid'}
                      onChange={(raw) => setLocal({ ...local, salaryCeilingLbp: formatTypedAmount(raw, 0) })}
                    />
                  </SettingsField>
                  <SettingsField
                    label={tSalary('usd')}
                    htmlFor="salary-ceiling-usd"
                    error={salaryUsd.kind === 'invalid' ? tCeiling('invalid') : undefined}
                  >
                    <CurrencyInput
                      id="salary-ceiling-usd"
                      unit={currencyUnit('USD', locale)}
                      value={local.salaryCeilingUsd}
                      placeholder={tCeiling('none')}
                      invalid={salaryUsd.kind === 'invalid'}
                      onChange={(raw) => setLocal({ ...local, salaryCeilingUsd: formatTypedAmount(raw, 2) })}
                    />
                  </SettingsField>
                </AlignedFieldGrid>
                <p className="text-xs leading-relaxed text-muted-foreground">{tCeiling('emptyHint')}</p>
              </FieldGroup>
            </>
          ) : null}

          {feesShown ? (
            // Art. 109 (0134, BF-90): the rate a new billing starts at; a bill keeps the rate it was issued with.
            <FieldGroup icon={Percent} title={tLate('heading')}>
              <AlignedFieldGrid>
                <SettingsField
                  label={tLate('label')}
                  htmlFor="late-penalty-percent"
                  error={lateRateChanged && !lateRateValid ? tLate('invalid') : undefined}
                >
                  <div className="flex items-center gap-2">
                    <Input
                      id="late-penalty-percent"
                      inputMode="decimal"
                      dir="ltr"
                      className="w-24 text-start tabular-nums"
                      readOnly={!mayEditRate}
                      aria-describedby="late-penalty-percent-hint"
                      invalid={lateRateChanged && !lateRateValid}
                      value={local.latePenaltyPercent}
                      onChange={(e) =>
                        setLocal({ ...local, latePenaltyPercent: e.target.value.replace(/[^\d.٠-٩٫]/g, '') })
                      }
                    />
                    <span className="text-sm text-muted-foreground">{tLate('perMonth')}</span>
                  </div>
                </SettingsField>
              </AlignedFieldGrid>
              <p id="late-penalty-percent-hint" className="text-xs leading-relaxed text-muted-foreground">
                {mayEditRate ? tLate('hint') : tLate('managerOnly')}
              </p>
            </FieldGroup>
          ) : null}

          {feesShown ? (
            <FieldGroup icon={Smartphone} title={t('whishHeading')}>
              <AlignedFieldGrid>
                <SettingsField label={t('whishNumber')} htmlFor="whish-number">
                  <Input
                    id="whish-number"
                    type="tel"
                    inputMode="tel"
                    dir="ltr"
                    className="text-start"
                    value={local.whishMoneyNumber}
                    onChange={(e) => setLocal({ ...local, whishMoneyNumber: e.target.value })}
                  />
                </SettingsField>
              </AlignedFieldGrid>
            </FieldGroup>
          ) : null}
        </div>

        <SectionSaveRow dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={discard} />
      </SettingsCard>

      {feesShown ? (
        <SettingsCard icon={Layers} title={tFactors('title')} hint={tFactors('description')}>
          <LevelFactorsEditor
            value={factors}
            canEdit
            busy={savingFactors}
            locale={locale}
            onSave={(table) => void saveFactors(table)}
          />
        </SettingsCard>
      ) : null}
    </div>
  );
}
