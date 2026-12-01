'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useQueryClient } from '@tanstack/react-query';
import {
  COMPLAINT_HINT_MAX,
  COMPLAINT_ICON_MAX,
  COMPLAINT_KEY_MAX,
  COMPLAINT_NAME_MAX,
  COMPLAINT_PRIORITY,
  createComplaintCategorySchema,
  getLabels,
  updateComplaintCategorySchema,
  type ComplaintCategoryView,
  type ComplaintPriority,
  type ComplaintTeamView,
} from '@mechanization/shared-schemas';
import { createComplaintCategory, updateComplaintCategory } from '@/lib/api-client';
import {
  complaintFieldErrors,
  complaintKeys,
  complaintText,
  useComplaintFieldWording,
  useComplaintWrite,
} from '@/lib/complaints';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';

const NONE = '__none__';
const ID = (field: string) => `complaint-category-${field}`;
/** The order the form's fields are in, so the first refused one is focused. */
const ORDER = ['key', 'nameAr', 'hintAr', 'icon', 'targetResolutionHours'] as const;

/**
 * Adds a problem type, or edits one, on Day3ati (D3-414, D3-416). The key is
 * chosen once and then shown, locked. Names and hints go in three languages, the
 * Arabic ones first. What the form can check is refused here in the page's words;
 * what only Day3ati knows (a key already taken, an icon it does not have) comes
 * back by code under the same field. An edit sends every field.
 */
export function CategoryDialog({
  tenant,
  token,
  locale,
  editing,
  teams,
  onClose,
}: {
  tenant: string;
  token: string;
  locale: string;
  editing: ComplaintCategoryView | null;
  teams: readonly ComplaintTeamView[];
  onClose: () => void;
}) {
  const t = useTranslations('complaints.settings.categories.dialog');
  const labels = getLabels(locale);
  const toast = useToast();
  const client = useQueryClient();
  const wording = useComplaintFieldWording();
  const write = useComplaintWrite(t('failed'));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    key: editing?.key ?? '',
    nameAr: editing?.name.ar ?? '',
    nameEn: editing?.name.en ?? '',
    nameFr: editing?.name.fr ?? '',
    hintAr: editing?.hint?.ar ?? '',
    hintEn: editing?.hint?.en ?? '',
    hintFr: editing?.hint?.fr ?? '',
    icon: editing?.icon ?? '',
    defaultPriority: (editing?.defaultPriority ?? 'normal') as ComplaintPriority,
    targetResolutionHours: editing?.targetResolutionHours?.toString() ?? '',
    requiresPhoto: editing?.requiresPhoto ?? true,
    requiresLocation: editing?.requiresLocation ?? true,
    defaultTeamId: editing?.defaultTeamId ?? NONE,
  });

  const set = <K extends keyof typeof form>(field: K, value: (typeof form)[K]): void => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: '' }));
  };
  const focusFirst = (found: Record<string, string>): void => {
    const first = ORDER.find((field) => found[field]);
    if (first) document.getElementById(ID(first))?.focus();
  };
  const refuse = (found: Record<string, string>): void => {
    setErrors(found);
    focusFirst(found);
  };

  // A switched-off team takes no new report; the one already set stays listed.
  const teamChoices = teams.filter((team) => team.isActive || team.id === editing?.defaultTeamId);

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const hours = form.targetResolutionHours.trim();
    const body = {
      ...form,
      targetResolutionHours: hours === '' ? null : Number(hours),
      defaultTeamId: form.defaultTeamId === NONE ? null : form.defaultTeamId,
    };
    const parsed = editing
      ? updateComplaintCategorySchema.safeParse({ ...body, isActive: editing.isActive })
      : createComplaintCategorySchema.safeParse(body);

    if (!parsed.success) {
      // The page's own words for what the form can check; the schema's text is not shown.
      const found: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? '');
        if (field in found) continue;
        if (field === 'key') found.key = t(form.key.trim() === '' ? 'keyRequired' : 'keyInvalid');
        else if (field === 'nameAr') found.nameAr = t(form.nameAr.trim() === '' ? 'nameRequired' : 'tooLong');
        else if (field === 'hintAr') found.hintAr = t(form.hintAr.trim() === '' ? 'hintArRequired' : 'tooLong');
        else if (field === 'targetResolutionHours') found.targetResolutionHours = t('targetInvalid');
        else found[field] = t('tooLong');
      }
      refuse(found);
      return;
    }

    setErrors({});
    const done = await write.run(
      async () => {
        if (editing) await updateComplaintCategory(tenant, token, locale, editing.id, parsed.data as never);
        else await createComplaintCategory(tenant, token, locale, parsed.data as never);
        await client.invalidateQueries({ queryKey: complaintKeys.categories(tenant) });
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

  const text = (
    field: 'nameAr' | 'nameEn' | 'nameFr' | 'icon',
    options: { required?: boolean; ltr?: boolean; max?: number; placeholder?: string } = {},
  ) => (
    <Field htmlFor={ID(field)} label={t(field)} error={errors[field] || undefined} required={options.required}>
      <Input
        id={ID(field)}
        dir={options.ltr ? 'ltr' : undefined}
        value={form[field]}
        maxLength={options.max ?? COMPLAINT_NAME_MAX}
        placeholder={options.placeholder}
        invalid={Boolean(errors[field])}
        disabled={write.busy}
        onChange={(event) => set(field, event.target.value)}
      />
    </Field>
  );

  const hint = (field: 'hintAr' | 'hintEn' | 'hintFr') => (
    <Field htmlFor={ID(field)} label={t(field)} error={errors[field] || undefined}>
      <Textarea
        id={ID(field)}
        dir={field === 'hintAr' ? 'rtl' : 'ltr'}
        value={form[field]}
        maxLength={COMPLAINT_HINT_MAX}
        disabled={write.busy}
        onChange={(event) => set(field, event.target.value)}
        className="min-h-16"
      />
    </Field>
  );

  const requirement = (field: 'requiresPhoto' | 'requiresLocation') => (
    <label className="flex items-center gap-3 text-sm">
      <Checkbox checked={form[field]} disabled={write.busy} onCheckedChange={(on) => set(field, on === true)} />
      <span>{t(field)}</span>
    </label>
  );

  return (
    <Dialog open onOpenChange={(open) => (open || write.busy ? undefined : onClose())}>
      <DialogContent className="max-w-2xl" closeLabel={t('close')}>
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
              placeholder="street-lights"
              invalid={Boolean(errors.key)}
              disabled={Boolean(editing) || write.busy}
              onChange={(event) => set('key', event.target.value)}
            />
          </Field>
          {editing ? null : <p className="text-xs text-muted-foreground">{t('keyHint')}</p>}
          {text('nameAr', { required: true })}
          <div className="grid gap-4 sm:grid-cols-2">
            {text('nameEn', { ltr: true })}
            {text('nameFr', { ltr: true })}
          </div>
          {hint('hintAr')}
          <div className="grid gap-4 sm:grid-cols-2">
            {hint('hintEn')}
            {hint('hintFr')}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {text('icon', { ltr: true, max: COMPLAINT_ICON_MAX, placeholder: 'construction' })}
            <Field htmlFor={ID('defaultPriority')} label={t('defaultPriority')} required>
              <Select
                value={form.defaultPriority}
                disabled={write.busy}
                onValueChange={(value) => set('defaultPriority', value as ComplaintPriority)}
              >
                <SelectTrigger id={ID('defaultPriority')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMPLAINT_PRIORITY.map((value) => (
                    <SelectItem key={value} value={value}>
                      {labels.complaintPriority[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field
              htmlFor={ID('targetResolutionHours')}
              label={t('targetResolutionHours')}
              error={errors.targetResolutionHours || undefined}
            >
              <Input
                id={ID('targetResolutionHours')}
                dir="ltr"
                inputMode="numeric"
                value={form.targetResolutionHours}
                placeholder={t('targetNone')}
                invalid={Boolean(errors.targetResolutionHours)}
                disabled={write.busy}
                onChange={(event) => set('targetResolutionHours', event.target.value.replace(/\D/g, ''))}
              />
            </Field>
            <Field htmlFor={ID('defaultTeamId')} label={t('defaultTeam')} error={errors.defaultTeamId || undefined}>
              <Select value={form.defaultTeamId} disabled={write.busy} onValueChange={(value) => set('defaultTeamId', value)}>
                <SelectTrigger id={ID('defaultTeamId')}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>{t('noTeam')}</SelectItem>
                  {teamChoices.map((team) => (
                    <SelectItem key={team.id} value={team.id}>
                      {complaintText(team.name, locale)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <div className="flex flex-col gap-3">
            {requirement('requiresPhoto')}
            {requirement('requiresLocation')}
          </div>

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
