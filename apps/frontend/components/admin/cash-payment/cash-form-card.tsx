'use client';

import { type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import {
  Coins,
  Eraser,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import { SharedBillPayerField } from '@/components/admin/fees/shared-bill-payer';
import { formatDate } from '@/lib/dates';
import { formatForeign, formatLbp, formatTypedAmount } from '@/lib/currency';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DatePicker } from '@/components/ui/date-picker';
import { Field } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { ErrorState } from '@/components/ui/states';
import { Textarea } from '@/components/ui/textarea';
import { type RecordedMovement } from '@/components/admin/payment-receipt';
import { cn } from '@/lib/utils';
import type { MunicipalitySettings } from '@/lib/api-client';
import type { CashTender, PayIn } from '@/components/admin/cash-payment/use-cash-tender';
import type { SharedBillPayer } from '@/components/admin/cash-payment/use-shared-bill-payer';

/** The cash page's form: the currency, the rate, the amount, the payer of a shared bill, the day, the note and the reason. */
export function CashFormCard({
  tender,
  payer,
  settings,
  settingsQuery,
  finance,
  busy,
  receipt,
  today,
  locale,
}: {
  tender: CashTender;
  payer: SharedBillPayer;
  settings: MunicipalitySettings | null;
  settingsQuery: { loading: boolean };
  finance: boolean;
  busy: boolean;
  receipt: RecordedMovement | null;
  today: string;
  locale: string;
}): React.JSX.Element {
  const t = useTranslations('counterPayment');
  const en = locale === 'en';
  const {
    payIn,
    setPayIn,
    setForeignRaw,
    setLbp,
    foreignCurrency,
    foreignUnit,
    usesForeign,
    rateOverride,
    officialRate,
    setRateOverride,
    fillWhole,
    exchangeRate,
    foreignRaw,
    foreign,
    lbp,
    local,
    paidOn,
    setPaidOn,
    note,
    setNote,
    needsReason,
    rateOverridden,
    largeChange,
    changeForeignValue,
    largeThreshold,
    backdatedDays,
    reason,
    setReason,
  } = tender;
  const { shared, bill, debtors, paidBy, setPaidBy, otherPayer, payerFile, thirdParty } = payer;
  return (
    <Card>
      <CardContent className="flex flex-col gap-5 p-5">
        <div className="space-y-2">
          <h2 className="font-semibold">{t('cash.paidIn')}</h2>
          <SegmentedControl
            aria-label={t('cash.paidIn')}
            value={payIn}
            onChange={(next) => {
              setPayIn(next as PayIn);
              if (next === 'LBP') setForeignRaw('');
              if (next === 'FOREIGN') setLbp('');
            }}
            options={[
              { value: 'LBP', label: t('cash.lebanesePounds') },
              {
                value: 'FOREIGN',
                label: foreignCurrency === 'EUR' ? (t('cash.euros')) : t('cash.usDollars'),
              },
              { value: 'BOTH', label: t('cash.both', { unit: foreignUnit }) },
            ]}
          />
        </div>

        {/* The rate: the municipality's, shown not typed. A finance role may change it for one payment. */}
        {usesForeign ? (
          rateOverride === null && officialRate ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm">
              <span>
                <span className="text-muted-foreground">{t('cash.officialRate')} </span>
                <bdi dir="ltr" className="font-semibold tabular-nums">
                  1 {foreignUnit} = {formatLbp(officialRate, locale)}
                </bdi>
                {settings?.exchangeRateUpdatedAt ? (
                  <span className="ms-2 text-xs text-muted-foreground">
                    ({t('cash.rateSetOn', { date: formatDate(settings.exchangeRateUpdatedAt) })})
                  </span>
                ) : null}
              </span>
              {finance ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0 gap-1.5"
                  onClick={() => setRateOverride(formatTypedAmount(String(officialRate), 4))}
                >
                  <Pencil className="size-3.5" aria-hidden />
                  {t('cash.anotherRate')}
                </Button>
              ) : null}
            </div>
          ) : !finance ? (
            settingsQuery.loading ? null : (
              <Alert variant="warning" live="alert">
                {t('cash.noRateHere', { currency: foreignCurrency })}
              </Alert>
            )
          ) : (
            <Field
              label={
                t('cash.rateLabel', { unit: foreignUnit })
              }
              htmlFor="tender-rate"
              required
              // A rate is a value the credit is computed from — what `caution` is for.
              caution={
                officialRate
                  ? t('cash.rateCaution', { rate: formatLbp(officialRate, locale) })
                  : t('cash.noRateCaution')
              }
            >
              <div className="flex gap-2">
                <CurrencyInput
                  id="tender-rate"
                  unit="ل.ل"
                  value={rateOverride ?? ''}
                  onChange={(raw) => setRateOverride(formatTypedAmount(raw, 4))}
                  placeholder={t('cash.ratePlaceholder')}
                  className="flex-1"
                />
                {officialRate ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0"
                    title={t('cash.backToOfficialRate')}
                    aria-label={t('cash.backToOfficialRate')}
                    onClick={() => setRateOverride(null)}
                  >
                    <RotateCcw className="size-4" aria-hidden />
                  </Button>
                ) : null}
              </div>
            </Field>
          )
        ) : null}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">{t('cash.amount')}</h2>
            <div className="flex flex-wrap gap-1.5">
              <QuickButton icon={Coins} onClick={fillWhole} disabled={usesForeign && exchangeRate <= 0}>
                {t('cash.wholeBalance')}
              </QuickButton>
              <QuickButton
                icon={Eraser}
                onClick={() => {
                  setLbp('');
                  setForeignRaw('');
                }}
              >
                {t('cash.clear')}
              </QuickButton>
            </div>
          </div>
          <div className={cn('grid gap-4', payIn === 'BOTH' && 'sm:grid-cols-2')}>
            {payIn !== 'LBP' ? (
              <Field label={t('cash.inForeign', { unit: foreignUnit })} htmlFor="tender-foreign" optionalLabel="">
                <CurrencyInput
                  id="tender-foreign"
                  unit={foreignUnit}
                  value={foreignRaw}
                  onChange={(raw) => setForeignRaw(formatTypedAmount(raw, 2))}
                  placeholder={t('cash.foreignPlaceholder')}
                  disabled={exchangeRate <= 0}
                />
                <Equivalent>
                  {foreign > 0 && exchangeRate > 0 ? `= ${formatLbp(Math.round(foreign * exchangeRate), locale)}` : null}
                </Equivalent>
              </Field>
            ) : null}
            {payIn !== 'FOREIGN' ? (
              <Field label={t('cash.inPounds')} htmlFor="tender-lbp" optionalLabel="">
                <CurrencyInput
                  id="tender-lbp"
                  unit="ل.ل"
                  value={lbp}
                  onChange={(raw) => setLbp(formatTypedAmount(raw, 0))}
                  placeholder={t('cash.poundsPlaceholder')}
                />
                <Equivalent>
                  {local > 0 && exchangeRate > 0 ? `≈ ${formatForeign(local / exchangeRate, foreignCurrency)}` : null}
                </Equivalent>
              </Field>
            ) : null}
          </div>
        </div>

        {/* A previous holder's debt paid by the owner of the unit today (D15): both named, the debtor and the payer. */}
        {thirdParty ? (
          thirdParty.file.error && !thirdParty.file.data ? (
            <Alert variant="destructive" live="alert">
              <span className="flex flex-wrap items-center justify-between gap-2">
                {thirdParty.file.error}
                <Button type="button" size="sm" variant="outline" onClick={() => void thirdParty.file.refetch()}>
                  {t('payerRetry')}
                </Button>
              </span>
            </Alert>
          ) : (
            <Alert variant="info" title={t('thirdParty.title')}>
              <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-3">
                <dt className="text-muted-foreground">{t('thirdParty.debtor')}</dt>
                <dd className="font-medium">{thirdParty.debtorName}</dd>
                <dt className="text-muted-foreground">{t('thirdParty.payer')}</dt>
                <dd className="font-medium">{thirdParty.file.data ? thirdParty.file.data.fullName : t('thirdParty.reading')}</dd>
              </dl>
              <p className="mt-2 text-xs">{t('thirdParty.note')}</p>
            </Alert>
          )
        ) : null}

        {/* Who is paying a shared unit bill (0099, D5): this file's citizen to start with, any debtor of the unit. */}
        {shared ? (
          bill.error && !debtors ? (
            <ErrorState compact title={bill.error} onRetry={() => void bill.refetch()} retryLabel={t('payerRetry')} />
          ) : (
            <div className="space-y-2">
              <SharedBillPayerField
                id="tender-payer"
                debtors={debtors ?? []}
                value={paidBy}
                onChange={setPaidBy}
                disabled={!debtors || busy || receipt !== null}
              />
              {otherPayer && payerFile.error && !payerFile.data ? (
                <Alert variant="destructive" live="alert">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    {payerFile.error}
                    <Button type="button" size="sm" variant="outline" onClick={() => void payerFile.refetch()}>
                      {t('payerRetry')}
                    </Button>
                  </span>
                </Alert>
              ) : null}
            </div>
          )
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('cash.paymentDate')}
            htmlFor="tender-date"
            required
          >
            <DatePicker id="tender-date" value={paidOn} onChange={setPaidOn} max={today} locale={en ? 'en' : 'ar'} />
          </Field>
          <Field label={t('cash.note')} htmlFor="tender-note">
            <Textarea
              id="tender-note"
              rows={1}
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('cash.notePlaceholder')}
              className="min-h-10 resize-none"
            />
          </Field>
        </div>

        {needsReason ? (
          <Field
            label={
              rateOverridden
                ? t('cash.whyAnotherRate')
                : largeChange
                  ? t('largeChange.label', {
                      amount: changeForeignValue,
                      unit: foreignUnit,
                      threshold: largeThreshold,
                    })
                  : t('cash.whyBackdated', { days: backdatedDays })
            }
            htmlFor="tender-reason"
            required
          >
            <Textarea
              id="tender-reason"
              rows={2}
              maxLength={300}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={
                t('cash.reasonPlaceholder')
              }
              className="resize-none"
            />
          </Field>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The other currency's worth of a field, under it — kept a line tall so the fields beside it do not jump. */
function Equivalent({ children }: { children: ReactNode }) {
  return <p className="mt-1 h-4 text-xs tabular-nums text-muted-foreground">{children}</p>;
}

function QuickButton({
  icon: Icon,
  onClick,
  disabled,
  children,
}: {
  icon: typeof Coins;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onClick} disabled={disabled}>
      <Icon className="size-3.5" aria-hidden />
      {children}
    </Button>
  );
}
