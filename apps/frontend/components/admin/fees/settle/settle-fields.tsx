'use client';

import { useTranslations } from 'next-intl';
import { getLabels } from '@mechanization/shared-schemas';
import type { StaffSummary } from '@/lib/api-client';
import { currencyUnit, formatLbp, formatTypedAmount } from '@/lib/currency';
import { tafqeet } from '@/lib/tafqeet';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { CurrencyInput } from '@/components/ui/currency-input';
import { ChoiceCard, Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SharedBillPayerField } from '@/components/admin/fees/shared-bill-payer';
import { ThirdPartyPayerField } from '@/components/admin/fees/third-party-payer';
import type { ThirdPartyChoice } from '@/lib/third-party-payer';
import { METHODS, type Method } from './settle-model';

/**
 * «تسجيل دفعة»'s form: the method, what each method needs (a transfer's reference, the collector, a shared bill's
 * payer, or «دفعها شخص آخر» on any other bill, BF-79), the amount with its presets and its words, and the note (PAGE-11: moved out of the settle page unchanged;
 * the amount's unit is `currencyUnit`'s). The page holds every value and judges the press.
 */
export function SettleFields({
  tenant,
  token,
  billCitizenId,
  thirdParty,
  setThirdParty,
  locale,
  method,
  setMethod,
  selfCollector,
  reference,
  setReference,
  missingReference,
  collectedById,
  setCollectedById,
  collectorsFailed,
  pickable,
  shared,
  sharedDebtors,
  paidBy,
  setPaidBy,
  locked,
  amount,
  setAmount,
  received,
  remaining,
  tooMuch,
  isPartial,
  note,
  setNote,
}: {
  tenant: string;
  token: string | null;
  /** The bill's citizen: never offered as «شخص آخر». */
  billCitizenId: string | null;
  thirdParty: ThirdPartyChoice;
  setThirdParty: (next: ThirdPartyChoice) => void;
  locale: string;
  method: Method;
  setMethod: (method: Method) => void;
  /** A collector records in his own name: no cash into the safe, no other collector. */
  selfCollector: boolean;
  reference: string;
  setReference: (reference: string) => void;
  missingReference: boolean;
  collectedById: string;
  setCollectedById: (id: string) => void;
  collectorsFailed: boolean;
  /** Who may be named as the collector. */
  pickable: StaffSummary[];
  shared: boolean;
  sharedDebtors: Parameters<typeof SharedBillPayerField>[0]['debtors'];
  paidBy: string;
  setPaidBy: (citizenId: string) => void;
  locked: boolean;
  amount: string;
  setAmount: (amount: string) => void;
  received: number;
  remaining: number;
  tooMuch: boolean;
  isPartial: boolean;
  note: string;
  setNote: (note: string) => void;
}): React.JSX.Element {
  const t = useTranslations('counterPayment');
  const labels = getLabels(locale);
  const isWhish = method === 'WHISH_MONEY';
  const isCollector = method === 'COLLECTOR';

  return (
    <div className="flex h-full flex-col justify-between space-y-5 rounded-xl border bg-card p-4 shadow-sm">
      <div className="space-y-5">
        {/* Payment Method */}
        <Field label={t('method')} htmlFor="settle-method" required>
          <div className={selfCollector ? 'grid gap-3 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-3'}>
            {(selfCollector ? METHODS.filter((option) => option.value !== 'CASH') : METHODS).map((option) => (
              <ChoiceCard
                key={option.value}
                name="settle-method"
                value={option.value}
                checked={method === option.value}
                onChange={(next) => {
                  setMethod(next as Method);
                  if (next !== 'WHISH_MONEY') setReference('');
                  // A collector's own name stays: it is the only collector he may record.
                  if (next !== 'COLLECTOR' && !selfCollector) setCollectedById('');
                }}
                title={labels.paymentMethod[option.value]}
                description={t(`methodBody.${option.value}`)}
                icon={option.icon}
              />
            ))}
          </div>
        </Field>

        {/* Method-specific fields */}
        {isWhish ? (
          <Field label={t('reference')} htmlFor="settle-reference" required>
            <Input
              id="settle-reference"
              dir="ltr"
              className="text-start font-mono font-semibold"
              placeholder="TRX-000000"
              invalid={missingReference && reference !== ''}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        ) : null}

        {isCollector && selfCollector ? (
          <Alert variant="info" title={t('collector')}>
            {t('selfCollector')}
          </Alert>
        ) : null}

        {/*
          A shared unit bill (0099, D5): owed by everyone registered on the unit, paid
          once by any of them. The clerk says which, from those the bill names.
        */}
        {shared ? (
          <SharedBillPayerField
            id="settle-payer"
            debtors={sharedDebtors}
            value={paidBy}
            onChange={setPaidBy}
            disabled={locked}
          />
        ) : (
          // «دفعها شخص آخر» (D15, BF-79): the charge stays the citizen's; the receipt names who handed the money over.
          <ThirdPartyPayerField
            id="settle-third-party"
            tenant={tenant}
            token={token}
            billCitizenId={billCitizenId}
            value={thirdParty}
            onChange={setThirdParty}
            disabled={locked}
          />
        )}

        {isCollector && !selfCollector ? (
          <Field label={t('collector')} htmlFor="settle-collector" required>
            {collectorsFailed ? (
              <Alert variant="warning">{t('collectorsFailed')}</Alert>
            ) : pickable.length === 0 ? (
              <Alert variant="warning">{t('noCollectors')}</Alert>
            ) : (
              <Select value={collectedById} onValueChange={setCollectedById}>
                <SelectTrigger id="settle-collector">
                  <SelectValue placeholder={t('collectorPlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {pickable.map((collector) => (
                    <SelectItem key={collector.id} value={collector.id}>
                      {collector.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </Field>
        ) : null}

        {/* Amount */}
        <div className="space-y-2">
          <Field
            label={t('amount')}
            htmlFor="settle-amount"
            required
            error={tooMuch ? t('tooMuch', { amount: formatLbp(remaining, locale) }) : undefined}
          >
            {/*
              `CurrencyInput`, not an input with the unit absolutely placed
              over it (PRIM-25). The old markup put «ل.ل» on top of the
              digits: the field is `dir="ltr"` so `pe-16` reserved room on
              its right, while the wrapper inherits the page's RTL so
              `end-0` pinned the unit to the left — opposite sides, and the
              unit landed on the «0». The primitive gives the unit a segment
              of its own, which is the bug its own doc comment describes.
            */}
            <CurrencyInput
              id="settle-amount"
              unit={currencyUnit('LBP', locale)}
              value={amount}
              placeholder="0"
              invalid={tooMuch}
              inputClassName="text-xl sm:text-xl font-bold"
              onChange={(raw) => setAmount(formatTypedAmount(raw, 0))}
            />
          </Field>

          {/* Amount Quick Presets */}
          {remaining > 1 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setAmount(formatTypedAmount(String(Math.round(remaining)), 0))}
              >
                {t('fullBalance', { amount: formatLbp(remaining, locale) })}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => setAmount(formatTypedAmount(String(Math.round(remaining / 2)), 0))}
              >
                {t('half', { amount: formatLbp(Math.round(remaining / 2), locale) })}
              </Button>
            </div>
          ) : null}

          {/* The amount in Arabic words, as the receipt writes it. */}
          {received > 0 && !tooMuch && locale === 'ar' ? (
            <p className="pt-1 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{t('inWords')}</span> {tafqeet(received)}
            </p>
          ) : null}

          {isPartial && !locked ? (
            <Alert variant="warning">
              {t.rich('partial', {
                amount: formatLbp(remaining - received, locale),
                b: (chunks) => <span className="font-semibold">{chunks}</span>,
              })}
            </Alert>
          ) : null}
        </div>
      </div>

      {/* Note at bottom of left card */}
      <div className="pt-2">
        <Field label={t('note')} htmlFor="settle-note">
          <Textarea
            id="settle-note"
            rows={2}
            placeholder={t('notePlaceholder')}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </div>
    </div>
  );
}
