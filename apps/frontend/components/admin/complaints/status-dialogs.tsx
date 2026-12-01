'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  COMPLAINT_ICON_MAX,
  COMPLAINT_KEY_MAX,
  COMPLAINT_NAME_MAX,
  COMPLAINT_STAGE,
  COMPLAINT_TONE,
  createComplaintStatusSchema,
  getLabels,
  updateComplaintStatusSchema,
  type ComplaintStage,
  type ComplaintStatusView,
  type ComplaintTone,
} from '@mechanization/shared-schemas';
import { createComplaintStatus, logApiError, removeComplaintStatus, updateComplaintStatus } from '@/lib/api-client';
import {
  complaintFieldErrors,
  complaintKeys,
  complaintText,
  complaintToneVariant,
  inProgressOrder,
  useComplaintFieldWording,
  useComplaintWrite,
} from '@/lib/complaints';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';

const ID = (field: string) => `complaint-status-form-${field}`;
const ORDER = ['key', 'nameAr', 'icon'] as const;
const NONE = '__none__';

/**
 * Adds a status, or edits one (D3-402, D3-417). The key and the stage are chosen
 * once. Where new reports start is set here, on a status of «جديدة», and moved
 * only by choosing another: Day3ati keeps exactly one.
 */
export function StatusFormDialog({
  tenant,
  token,
  locale,
  editing,
  stage,
  onClose,
}: {
  tenant: string;
  token: string;
  locale: string;
  editing: ComplaintStatusView | null;
  /** The stage a new status starts on: the one its «إضافة» was pressed in. */
  stage: ComplaintStage;
  onClose: () => void;
}) {
  const t = useTranslations('complaints.settings.statuses.dialog');
  const labels = getLabels(locale);
  const toast = useToast();
  const client = useQueryClient();
  const wording = useComplaintFieldWording();
  const write = useComplaintWrite(t('failed'));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    key: editing?.key ?? '',
    stage: editing?.stage ?? stage,
    nameAr: editing?.name.ar ?? '',
    nameEn: editing?.name.en ?? '',
    nameFr: editing?.name.fr ?? '',
    tone: (editing?.tone ?? 'info') as ComplaintTone,
    icon: editing?.icon ?? '',
    isInitial: editing?.isInitial ?? false,
  });

  const set = <K extends keyof typeof form>(field: K, value: (typeof form)[K]): void => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  };
  const refuse = (found: Record<string, string>): void => {
    setErrors(found);
    const first = ORDER.find((field) => found[field]);
    if (first) document.getElementById(ID(first))?.focus();
  };

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const parsed = editing
      ? updateComplaintStatusSchema.safeParse(form)
      : createComplaintStatusSchema.safeParse(form);
    if (!parsed.success) {
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (field in found) continue;
        if (field === 'key') found.key = t(form.key.trim() === '' ? 'keyRequired' : 'keyInvalid');
        else if (field === 'nameAr') found.nameAr = t(form.nameAr.trim() === '' ? 'nameRequired' : 'tooLong');
        else found[field] = t('tooLong');
      }
      refuse(found);
      return;
    }
    setErrors({});
    const done = await write.run(
      async () => {
        if (editing) await updateComplaintStatus(tenant, token, locale, editing.id, parsed.data as never);
        else await createComplaintStatus(tenant, token, locale, parsed.data as never);
        await client.invalidateQueries({ queryKey: complaintKeys.statuses(tenant) });
      },
      (caught) => {
        const fields = complaintFieldErrors(caught, wording);
        if (Object.keys(fields).length === 0) return false;
        refuse(fields);
        return true;
      },
    );
    if (done) {
      toast.success(t(editing ? 'saved' : 'added'));
      onClose();
    }
  };

  const name = (field: 'nameAr' | 'nameEn' | 'nameFr') => (
    <Field htmlFor={ID(field)} label={t(field)} error={errors[field] || undefined} required={field === 'nameAr'}>
      <Input
        id={ID(field)}
        dir={field === 'nameAr' ? undefined : 'ltr'}
        value={form[field]}
        maxLength={COMPLAINT_NAME_MAX}
        invalid={Boolean(errors[field])}
        disabled={write.busy}
        onChange={(event) => set(field, event.target.value)}
      />
    </Field>
  );

  return (
    <Dialog open onOpenChange={(open) => (open || write.busy ? undefined : onClose())}>
      <DialogContent className="max-w-md" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t(editing ? 'editTitle' : 'addTitle')}</DialogTitle>
        </DialogHeader>
        <form noValidate className="space-y-4" onSubmit={save}>
          <Field htmlFor={ID('key')} label={t('key')} error={errors.key || undefined} required>
            <Input
              id={ID('key')}
              dir="ltr"
              value={form.key}
              maxLength={COMPLAINT_KEY_MAX}
              placeholder="waiting-for-parts"
              invalid={Boolean(errors.key)}
              disabled={Boolean(editing) || write.busy}
              onChange={(event) => set('key', event.target.value)}
            />
          </Field>
          <Field htmlFor={ID('stage')} label={t('stage')} required>
            <Select
              value={form.stage}
              disabled={Boolean(editing) || write.busy}
              onValueChange={(value) => set('stage', value as ComplaintStage)}
            >
              <SelectTrigger id={ID('stage')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMPLAINT_STAGE.map((value) => (
                  <SelectItem key={value} value={value}>
                    {labels.complaintStage[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {name('nameAr')}
          <div className="grid gap-4 sm:grid-cols-2">
            {name('nameEn')}
            {name('nameFr')}
          </div>
          <Field htmlFor={ID('tone')} label={t('tone')} required>
            <Select value={form.tone} disabled={write.busy} onValueChange={(value) => set('tone', value as ComplaintTone)}>
              <SelectTrigger id={ID('tone')}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMPLAINT_TONE.map((value) => (
                  <SelectItem key={value} value={value}>
                    <Badge variant={complaintToneVariant(value)}>{labels.complaintTone[value]}</Badge>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field htmlFor={ID('icon')} label={t('icon')} error={errors.icon || undefined}>
            <Input
              id={ID('icon')}
              dir="ltr"
              value={form.icon}
              maxLength={COMPLAINT_ICON_MAX}
              placeholder="hourglass"
              invalid={Boolean(errors.icon)}
              disabled={write.busy}
              onChange={(event) => set('icon', event.target.value)}
            />
          </Field>
          {editing && form.stage === 'new' ? (
            <div className="space-y-1">
              <label className="flex items-center gap-3 text-sm">
                <Checkbox
                  checked={form.isInitial}
                  disabled={editing.isInitial || write.busy}
                  onCheckedChange={(on) => set('isInitial', on === true)}
                />
                <span>{t('initial')}</span>
              </label>
              {editing.isInitial ? <p className="text-xs text-muted-foreground">{t('initialKept')}</p> : null}
            </div>
          ) : null}

          {write.failure ? (
            <Alert variant="destructive" live="alert">
              {write.failure}
            </Alert>
          ) : null}
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={onClose} disabled={write.busy} className="w-full sm:w-auto">
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={write.busy} className="w-full sm:w-auto">
              {write.busy ? t('saving') : t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Removes a status (D3-419): Day3ati deletes one no report ever had, and
 * otherwise retires it — still read on past reports, never chosen again — and
 * moves its reports to a replacement of the same stage. The initial status needs
 * a replacement, which becomes the initial one.
 */
export function RemoveStatusDialog({
  tenant,
  token,
  locale,
  status,
  statuses,
  onClose,
}: {
  tenant: string;
  token: string;
  locale: string;
  status: ComplaintStatusView;
  statuses: readonly ComplaintStatusView[];
  onClose: () => void;
}) {
  const t = useTranslations('complaints.settings.statuses.remove');
  const toast = useToast();
  const client = useQueryClient();
  const replacements = inProgressOrder(
    statuses.filter((other) => other.retiredAt === null && other.stage === status.stage && other.id !== status.id),
  );
  const [replacementId, setReplacementId] = useState(replacements[0]?.id ?? NONE);

  const remove = async (): Promise<void> => {
    try {
      await removeComplaintStatus(
        tenant,
        token,
        locale,
        status.id,
        replacementId === NONE ? undefined : replacementId,
      );
    } catch (caught) {
      logApiError(caught);
      // Shown in the dialog, which stays open: «the last resolved status cannot go» needs another choice.
      throw new Error(caught instanceof Error ? caught.message : t('failed'));
    }
    toast.success(t('removed'));
    await Promise.all([
      client.invalidateQueries({ queryKey: complaintKeys.statuses(tenant) }),
      client.invalidateQueries({ queryKey: complaintKeys.queue(tenant) }),
      client.invalidateQueries({ queryKey: complaintKeys.counts(tenant) }),
    ]);
  };

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={t('title', { name: complaintText(status.name, locale) })}
      description={t(status.isInitial ? 'initialDescription' : 'description')}
      confirmLabel={t('confirm')}
      cancelLabel={t('cancel')}
      busyLabel={t('working')}
      confirmDisabled={status.isInitial && replacementId === NONE}
      onConfirm={remove}
    >
      <Field htmlFor={ID('replacement')} label={t('replacement')} required={status.isInitial}>
        <Select value={replacementId} onValueChange={setReplacementId}>
          <SelectTrigger id={ID('replacement')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {status.isInitial ? null : <SelectItem value={NONE}>{t('noReplacement')}</SelectItem>}
            {replacements.map((other) => (
              <SelectItem key={other.id} value={other.id}>
                {complaintText(other.name, locale)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {status.isInitial && replacements.length === 0 ? (
        <Alert variant="warning">{t('needsAnother')}</Alert>
      ) : null}
    </ConfirmDialog>
  );
}
