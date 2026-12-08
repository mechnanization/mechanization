'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  PUBLIC_HOLIDAY_NAME_MAX,
  createPublicHolidaySchema,
  updatePublicHolidaySchema,
  type PublicHolidayView,
} from '@mechanization/shared-schemas';
import { createPublicHoliday, logApiError, updatePublicHoliday } from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

/**
 * Lists a public holiday, or corrects one (0132, BF-80). The manager's; the server refuses anyone else, and a day
 * already listed (`PUBLIC_HOLIDAY_DAY_TAKEN`, worded by the message files).
 */
export function PublicHolidayDialog({
  tenant,
  token,
  locale,
  editing,
  onClose,
}: {
  tenant: string;
  token: string;
  locale: string;
  /** The holiday being corrected, or null to add one. */
  editing: PublicHolidayView | null;
  onClose: () => void;
}) {
  const t = useTranslations('publicHolidays');
  const queryClient = useQueryClient();
  const [day, setDay] = useState(editing?.day ?? '');
  const [nameAr, setNameAr] = useState(editing?.nameAr ?? '');
  const [nameEn, setNameEn] = useState(editing?.nameEn ?? '');
  const [dayError, setDayError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    if (inFlight.current) return;
    const nextDayError = day ? null : t('dayRequired');
    const nextNameError = nameAr.trim().length >= 2 ? null : t('nameRequired');
    setDayError(nextDayError);
    setNameError(nextNameError);
    if (nextDayError || nextNameError) {
      document.getElementById(nextDayError ? 'public-holiday-day' : 'public-holiday-name')?.focus();
      return;
    }
    // An edit sends null for a cleared English name; a new day leaves it out.
    const english = editing ? nameEn.trim() || null : nameEn.trim() || undefined;
    const parsed = editing
      ? updatePublicHolidaySchema.safeParse({ day, nameAr, nameEn: english })
      : createPublicHolidaySchema.safeParse({ day, nameAr, nameEn: english });
    if (!parsed.success) {
      setFormError(t('saveFailed'));
      return;
    }
    setFormError(null);
    inFlight.current = true;
    setBusy(true);
    try {
      if (editing) await updatePublicHoliday(tenant, token, editing.id, parsed.data as never);
      else await createPublicHoliday(tenant, token, parsed.data as never);
      await queryClient.invalidateQueries({ queryKey: ['public-holidays', tenant] });
      onClose();
    } catch (caught) {
      logApiError(caught);
      // Already the localised text for the code (TXT-6).
      setFormError(caught instanceof Error ? caught.message : t('saveFailed'));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => (open || busy ? undefined : onClose())}>
      <DialogContent className="max-w-md" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{editing ? t('editTitle') : t('addTitle')}</DialogTitle>
          <DialogDescription>{t('dialogDescription')}</DialogDescription>
        </DialogHeader>

        <form noValidate className="space-y-4" onSubmit={submit}>
          <Field htmlFor="public-holiday-day" label={t('day')} error={dayError ?? undefined} required>
            <DatePicker
              id="public-holiday-day"
              value={day}
              locale={locale === 'en' ? 'en' : 'ar'}
              onChange={(value) => {
                setDay(value);
                setDayError(null);
              }}
            />
          </Field>
          <Field htmlFor="public-holiday-name" label={t('nameAr')} error={nameError ?? undefined} required>
            <Input
              id="public-holiday-name"
              value={nameAr}
              maxLength={PUBLIC_HOLIDAY_NAME_MAX}
              placeholder={t('nameArPlaceholder')}
              invalid={Boolean(nameError)}
              onChange={(event) => {
                setNameAr(event.target.value);
                setNameError(null);
              }}
            />
          </Field>
          <Field htmlFor="public-holiday-name-en" label={t('nameEn')}>
            <Input
              id="public-holiday-name-en"
              dir="ltr"
              value={nameEn}
              maxLength={PUBLIC_HOLIDAY_NAME_MAX}
              placeholder={t('nameEnPlaceholder')}
              onChange={(event) => setNameEn(event.target.value)}
            />
          </Field>

          {formError ? (
            <Alert variant="destructive" live="alert">
              {formError}
            </Alert>
          ) : null}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={busy} className="w-full sm:w-auto">
              {busy ? t('saving') : editing ? t('save') : t('add')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
