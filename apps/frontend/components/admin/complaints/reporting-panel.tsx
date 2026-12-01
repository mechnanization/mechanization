'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  COMPLAINT_CURRENCY,
  complaintSettingsSchema,
  normalizeDigits,
  type ComplaintCurrency,
  type ComplaintSettingsView,
} from '@mechanization/shared-schemas';
import { saveComplaintSettings } from '@/lib/api-client';
import {
  complaintFieldErrors,
  complaintKeys,
  useComplaintFieldWording,
  useComplaintSettings,
  useComplaintWrite,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';

/**
 * How many reports a resident may send free in 24 hours, and what one more
 * costs (D3-438). Zero as the price means no report is taken past the free ones.
 */
export function ReportingPanel({
  tenant,
  base,
  token,
  locale,
}: {
  tenant: string;
  base: string;
  token: string;
  locale: string;
}) {
  const t = useTranslations('complaints.settings.reporting');
  const settings = useComplaintSettings(tenant, base, token, { locale, errorMessage: t('loadError') });

  const view = readView(settings.data, settings.error);
  if (view.state === 'loading') return <LoadingState />;
  if (view.state === 'failed') {
    return (
      <ErrorState
        title={t('loadErrorTitle')}
        description={settings.refusal ?? view.error}
        offline={settings.offline}
        onRetry={settings.refetch}
      />
    );
  }
  return (
    <div className="space-y-4">
      {view.refreshFailed ? (
        <RefreshFailedAlert message={settings.refusal ?? view.refreshFailed} onRetry={settings.refetch} />
      ) : null}
      {view.data.paymentsAvailable ? null : <Alert variant="info">{t('noPayments')}</Alert>}
      {/* Filled once from the first read: a re-read never replaces what is being typed. */}
      <ReportingForm tenant={tenant} token={token} locale={locale} saved={view.data} />
    </div>
  );
}

/** Digits as typed, Arabic ones too, with at most one point for a price. */
const digits = (value: string, decimals: boolean): string => {
  const latin = normalizeDigits(value).replace(decimals ? /[^\d.]/g : /\D/g, '');
  const [whole = '', ...rest] = latin.split('.');
  return rest.length > 0 ? `${whole}.${rest.join('').slice(0, 2)}` : whole;
};

function ReportingForm({
  tenant,
  token,
  locale,
  saved,
}: {
  tenant: string;
  token: string;
  locale: string;
  saved: ComplaintSettingsView;
}) {
  const t = useTranslations('complaints.settings.reporting');
  const toast = useToast();
  const client = useQueryClient();
  const wording = useComplaintFieldWording();
  const write = useComplaintWrite(t('failed'));
  const [unlimited, setUnlimited] = useState(saved.freeReportsPerDay === null);
  const [free, setFree] = useState(saved.freeReportsPerDay?.toString() ?? '');
  const [price, setPrice] = useState(String(saved.extraReportPrice));
  const [currency, setCurrency] = useState<ComplaintCurrency>(
    (COMPLAINT_CURRENCY as readonly string[]).includes(saved.currency) ? (saved.currency as ComplaintCurrency) : 'USD',
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const parsed = complaintSettingsSchema.safeParse({
      freeReportsPerDay: unlimited ? null : free === '' ? Number.NaN : Number(free),
      extraReportPrice: price === '' ? Number.NaN : Number(price),
      currency,
    });
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (field === 'freeReportsPerDay') found[field] = t('freeInvalid');
        else if (field === 'extraReportPrice') found[field] = t('priceInvalid');
      }
      setErrors(found);
      return;
    }
    setErrors({});
    await write.run(
      async () => {
        const answer = await saveComplaintSettings(tenant, token, locale, parsed.data);
        await client.cancelQueries({ queryKey: complaintKeys.settings(tenant) });
        client.setQueryData(complaintKeys.settings(tenant), answer);
        toast.success(t('saved'));
      },
      (caught) => {
        const fields = complaintFieldErrors(caught, wording);
        if (!fields.settings && !fields.freeReportsPerDay && !fields.extraReportPrice) return false;
        setErrors(fields);
        return true;
      },
    );
  };

  return (
    <Card className="max-w-xl">
      <CardContent className="pt-6">
        <form noValidate className="space-y-4" onSubmit={save}>
          {errors.settings ? (
            <Alert variant="destructive" live="alert">
              {errors.settings}
            </Alert>
          ) : null}
          <div className="space-y-2">
            <Field htmlFor="complaint-free" label={t('free')} error={errors.freeReportsPerDay || undefined} required>
              <Input
                id="complaint-free"
                dir="ltr"
                inputMode="numeric"
                value={unlimited ? '' : free}
                placeholder={unlimited ? t('unlimited') : undefined}
                disabled={unlimited || write.busy}
                invalid={Boolean(errors.freeReportsPerDay)}
                onChange={(event) => setFree(digits(event.target.value, false))}
              />
            </Field>
            <label className="flex items-center gap-3 text-sm">
              <Checkbox checked={unlimited} disabled={write.busy} onCheckedChange={(on) => setUnlimited(on === true)} />
              <span>{t('unlimited')}</span>
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field htmlFor="complaint-price" label={t('price')} error={errors.extraReportPrice || undefined} required>
              <Input
                id="complaint-price"
                dir="ltr"
                inputMode="decimal"
                value={price}
                disabled={write.busy}
                invalid={Boolean(errors.extraReportPrice)}
                onChange={(event) => setPrice(digits(event.target.value, true))}
              />
            </Field>
            <Field htmlFor="complaint-currency" label={t('currency')} required>
              <Select value={currency} disabled={write.busy} onValueChange={(value) => setCurrency(value as ComplaintCurrency)}>
                <SelectTrigger id="complaint-currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMPLAINT_CURRENCY.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`currencies.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">{t('priceHint')}</p>
          {write.failure ? (
            <Alert variant="destructive" live="alert">
              {write.failure}
            </Alert>
          ) : null}
          <div className="flex justify-end">
            <Button type="submit" disabled={write.busy}>
              {write.busy ? t('saving') : t('save')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
