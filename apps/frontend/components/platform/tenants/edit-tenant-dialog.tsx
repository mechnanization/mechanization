'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { PlatformTenantView } from '@mechanization/shared-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { updatePlatformTenant } from '@/lib/platform-api';
import {
  CHANGED_SINCE_LOADED,
  EDIT_FIELD_OF_CODE,
  editDraftOf,
  updatePayload,
  updateProblems,
  type EditDraft,
  type EditField,
} from '@/lib/platform-tenants';

/** A colour as the form wants it, said in the refusal (a placeholder: an Arabic message never writes a «#»). */
const COLOUR_EXAMPLE = '#1A5F7A';

/**
 * «تعديل البلدية»: what P4 allows to change — the two names, the support phone, the branding and, until a
 * رقم مرجعي has been issued, the prefix. The identifier is shown with the reason it cannot change.
 *
 * Only what changed is sent, with the version the form was opened on (`updatePayload`); «حفظ» is off until
 * something differs. If another operator changed the municipality meanwhile the server refuses
 * (`PLATFORM_TENANT_CHANGED_SINCE_LOADED`): the dialog says so, asks the page to read the municipality again
 * (`onStale`) and **keeps what was typed**, now compared against the new copy, so the operator sees what is
 * still different before pressing again. The form's state lives in a child that exists only while the dialog
 * is open, so every opening starts from the municipality as it is now.
 */
export function EditTenantDialog({
  tenant,
  open,
  onOpenChange,
  onSaved,
  onStale,
}: {
  tenant: PlatformTenantView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (tenant: PlatformTenantView) => void;
  onStale: () => void;
}) {
  const t = useTranslations('platform.tenants.edit');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <EditForm tenant={tenant} onClose={() => onOpenChange(false)} onSaved={onSaved} onStale={onStale} />
      </DialogContent>
    </Dialog>
  );
}

function EditForm({
  tenant,
  onClose,
  onSaved,
  onStale,
}: {
  tenant: PlatformTenantView;
  onClose: () => void;
  onSaved: (tenant: PlatformTenantView) => void;
  onStale: () => void;
}) {
  const t = useTranslations('platform.tenants.edit');
  const toast = useToast();
  const [draft, setDraft] = useState<EditDraft>(() => editDraftOf(tenant));
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ message: string; field: EditField | null } | null>(null);
  const inFlight = useRef(false);

  const payload = updatePayload(tenant, draft);
  const problems = payload ? updateProblems(payload) : {};

  const set = (key: EditField, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setRefusal(null);
  };
  const fieldError = (field: EditField): string | undefined => {
    if (refusal?.field === field) return refusal.message;
    return submitted && problems[field] ? t(`invalid.${field}`, { example: COLOUR_EXAMPLE }) : undefined;
  };

  async function submit() {
    if (inFlight.current || !payload) return;
    setSubmitted(true);
    if (Object.keys(problems).length > 0) return;
    inFlight.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const saved = await updatePlatformTenant(tenant.id, payload);
      toast.success(t('saved'));
      onSaved(saved);
      onClose();
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError) {
        setRefusal({ message: caught.message, field: EDIT_FIELD_OF_CODE[caught.code] ?? null });
        if (caught.code === CHANGED_SINCE_LOADED) onStale();
      } else {
        setRefusal({ message: t('failed'), field: null });
      }
      inFlight.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {refusal && refusal.field === null ? (
        <Alert variant="destructive" live="alert">
          {refusal.message}
        </Alert>
      ) : null}

      <SummaryList>
        <SummaryRow label={t('slug')} className="font-mono">
          <span dir="ltr">{tenant.slug}</span>
        </SummaryRow>
      </SummaryList>
      <p className="-mt-2 text-xs text-muted-foreground">{t('slugLocked')}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('nameAr')} htmlFor="edit-name-ar" required error={fieldError('nameAr')}>
          <Input id="edit-name-ar" dir="rtl" autoComplete="off" value={draft.nameAr} aria-invalid={Boolean(fieldError('nameAr'))} onChange={(event) => set('nameAr', event.target.value)} />
        </Field>
        <Field label={t('name')} htmlFor="edit-name" required error={fieldError('name')}>
          <Input id="edit-name" dir="ltr" className="text-start" autoComplete="off" value={draft.name} aria-invalid={Boolean(fieldError('name'))} onChange={(event) => set('name', event.target.value)} />
        </Field>
        <Field label={t('supportPhone')} htmlFor="edit-phone" error={fieldError('supportPhone')}>
          <Input id="edit-phone" type="tel" dir="ltr" className="text-start" autoComplete="off" value={draft.supportPhone} aria-invalid={Boolean(fieldError('supportPhone'))} onChange={(event) => set('supportPhone', event.target.value)} />
        </Field>
        <div className="space-y-1.5">
          <Field label={t('prefix')} htmlFor="edit-prefix" error={fieldError('referencePrefix')}>
            <Input
              id="edit-prefix"
              dir="ltr"
              className="text-start font-mono uppercase"
              autoComplete="off"
              spellCheck={false}
              maxLength={3}
              disabled={tenant.referencePrefixFrozen}
              value={draft.referencePrefix}
              aria-invalid={Boolean(fieldError('referencePrefix'))}
              onChange={(event) => set('referencePrefix', event.target.value.replace(/[^A-Za-z]/g, ''))}
            />
          </Field>
          {tenant.referencePrefixFrozen ? <p className="text-xs text-muted-foreground">{t('prefixFrozen')}</p> : null}
        </div>
        <Field label={t('primaryColor')} htmlFor="edit-primary" error={fieldError('primaryColor')}>
          <ColourInput id="edit-primary" value={draft.primaryColor} invalid={Boolean(fieldError('primaryColor'))} onChange={(value) => set('primaryColor', value)} />
        </Field>
        <Field label={t('accentColor')} htmlFor="edit-accent" error={fieldError('accentColor')}>
          <ColourInput id="edit-accent" value={draft.accentColor} invalid={Boolean(fieldError('accentColor'))} onChange={(value) => set('accentColor', value)} />
        </Field>
        <Field label={t('logoUrl')} htmlFor="edit-logo" error={fieldError('logoUrl')} className="sm:col-span-2">
          <Input id="edit-logo" type="url" dir="ltr" className="text-start" autoComplete="off" spellCheck={false} value={draft.logoUrl} aria-invalid={Boolean(fieldError('logoUrl'))} onChange={(event) => set('logoUrl', event.target.value)} />
        </Field>
      </div>

      <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onClose} disabled={busy} className="w-full sm:w-auto">
          {t('cancel')}
        </Button>
        <Button type="submit" disabled={busy || !payload} className="w-full sm:w-auto">
          {busy ? t('saving') : t('save')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A hex colour typed, with the colour it makes beside it so a wrong one is seen before it is saved. */
function ColourInput({ id, value, invalid, onChange }: { id: string; value: string; invalid: boolean; onChange: (value: string) => void }) {
  const valid = /^#[0-9a-fA-F]{6}$/.test(value.trim());
  return (
    <div className="flex items-center gap-2">
      <Input id={id} dir="ltr" className="text-start font-mono" autoComplete="off" spellCheck={false} placeholder="#1A5F7A" value={value} aria-invalid={invalid} onChange={(event) => onChange(event.target.value)} />
      <span
        aria-hidden
        className="size-9 shrink-0 rounded-md border"
        // The swatch shows the operator's own value: a colour typed in a field cannot be a design token.
        style={valid ? { backgroundColor: value.trim() } : undefined}
      />
    </div>
  );
}
