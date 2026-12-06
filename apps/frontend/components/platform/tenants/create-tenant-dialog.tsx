'use client';

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { PlatformTenantView } from '@mechanization/shared-schemas';
import { FeaturePicker } from '@/components/platform/tenants/feature-picker';
import { ProvisioningProgress } from '@/components/platform/tenants/provisioning-progress';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { createPlatformTenant } from '@/lib/platform-api';
import {
  CREATE_FIELD_OF_CODE,
  createPayload,
  createProblems,
  emptyCreateDraft,
  slugProblem,
  type CreateDraft,
  type CreateField,
} from '@/lib/platform-tenants';
import type { Locale } from '@/i18n/routing';

/**
 * «بلدية جديدة»: the names, the identifier, an optional رقم مرجعي prefix and the features it starts with,
 * then the set-up, watched (`ProvisioningProgress`). A dialog and not a page: it is not addressable by URL,
 * as no write dialog in the staff portal is.
 *
 * What the form can know it says as the operator types (an identifier the server would refuse for its length,
 * its characters or because it is reserved); what only the server knows (`TENANT_SLUG_TAKEN`) is said under
 * the identifier when it answers. Every other refusal is said at the top, in the words for its code, and
 * nothing is cleared. One press is one request: a double press creates one municipality.
 *
 * The create call carries no retry key, so an answer that never arrived (status 0) leaves the outcome
 * unknown, and the form says to check the list before pressing again: a second press would be refused as an
 * identifier already taken, by the municipality the first press made.
 */
export function CreateTenantDialog({ open, onOpenChange, locale }: { open: boolean; onOpenChange: (open: boolean) => void; locale: Locale }) {
  const t = useTranslations('platform.tenants.create');
  const tErrors = useTranslations('errors');
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CreateDraft>(emptyCreateDraft);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ message: string; field: CreateField | null } | null>(null);
  const [unknownOutcome, setUnknownOutcome] = useState(false);
  const [created, setCreated] = useState<PlatformTenantView | null>(null);
  const inFlight = useRef(false);

  const set = <K extends keyof CreateDraft>(key: K, value: CreateDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setRefusal(null);
  };

  const live = slugProblem(draft.slug);
  const problems = createProblems(draft);
  const fieldError = (field: CreateField): string | undefined => {
    if (field === 'slug' && live) return tErrors(live.code, 'params' in live ? live.params : undefined);
    if (refusal?.field === field) return refusal.message;
    return submitted && problems[field] ? t(`invalid.${field}`) : undefined;
  };

  function closeDialog() {
    if (busy) return;
    onOpenChange(false);
    // The next opening starts from an empty form, and may create another municipality.
    inFlight.current = false;
    setDraft(emptyCreateDraft());
    setSubmitted(false);
    setRefusal(null);
    setUnknownOutcome(false);
    setCreated(null);
    void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
  }

  async function submit() {
    if (inFlight.current) return;
    setSubmitted(true);
    if (Object.keys(problems).length > 0) return;
    inFlight.current = true;
    setBusy(true);
    setRefusal(null);
    setUnknownOutcome(false);
    try {
      const view = await createPlatformTenant(createPayload(draft));
      setCreated(view);
      void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
      // The in-flight ref stays set: the form is gone, and a press cannot create a second one from it.
    } catch (caught) {
      logApiError(caught);
      if (caught instanceof ApiRequestError) {
        setRefusal({ message: caught.message, field: CREATE_FIELD_OF_CODE[caught.code] ?? null });
        setUnknownOutcome(caught.status === 0);
      } else {
        setRefusal({ message: t('failed'), field: null });
      }
      inFlight.current = false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeDialog();
      }}
    >
      <DialogContent className="max-w-2xl" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{created ? t('progressTitle') : t('title')}</DialogTitle>
          <DialogDescription>{created ? t('progressDescription') : t('description')}</DialogDescription>
        </DialogHeader>

        {created ? (
          <ProvisioningProgress tenant={created} locale={locale} onDone={closeDialog} />
        ) : (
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
                {unknownOutcome ? <p className="mt-1">{t('unknownOutcome')}</p> : null}
              </Alert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('nameAr')} htmlFor="tenant-name-ar" required error={submitted && problems.nameAr ? t('invalid.nameAr') : undefined}>
                <Input
                  id="tenant-name-ar"
                  dir="rtl"
                  autoFocus
                  autoComplete="off"
                  value={draft.nameAr}
                  aria-invalid={submitted && Boolean(problems.nameAr)}
                  onChange={(event) => set('nameAr', event.target.value)}
                />
              </Field>
              <Field label={t('name')} htmlFor="tenant-name" required error={submitted && problems.name ? t('invalid.name') : undefined}>
                <Input
                  id="tenant-name"
                  dir="ltr"
                  className="text-start"
                  autoComplete="off"
                  value={draft.name}
                  aria-invalid={submitted && Boolean(problems.name)}
                  onChange={(event) => set('name', event.target.value)}
                />
              </Field>
              <Field label={t('slug')} htmlFor="tenant-slug" required error={fieldError('slug')}>
                <Input
                  id="tenant-slug"
                  dir="ltr"
                  className="text-start font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="none"
                  value={draft.slug}
                  aria-invalid={Boolean(fieldError('slug'))}
                  onChange={(event) => set('slug', event.target.value)}
                />
              </Field>
              <Field label={t('prefix')} htmlFor="tenant-prefix" error={submitted && problems.referencePrefix ? t('invalid.referencePrefix') : undefined}>
                <Input
                  id="tenant-prefix"
                  dir="ltr"
                  className="text-start font-mono uppercase"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={3}
                  value={draft.referencePrefix}
                  aria-invalid={submitted && Boolean(problems.referencePrefix)}
                  onChange={(event) => set('referencePrefix', event.target.value.replace(/[^A-Za-z]/g, ''))}
                />
              </Field>
            </div>

            <FeaturePicker label={t('features')} value={draft.features} onChange={(next) => set('features', next)} error={fieldError('features')} />

            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={closeDialog} disabled={busy} className="w-full sm:w-auto">
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={busy || Boolean(live)} className="w-full sm:w-auto">
                {busy ? t('submitting') : t('submit')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
