'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type { PlatformTenantView } from '@mechanization/shared-schemas';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field } from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { deactivatePlatformTenant, reactivatePlatformTenant } from '@/lib/platform-api';
import { CHANGED_SINCE_LOADED } from '@/lib/platform-tenants';

/** Longest reason the server takes (`deactivatePlatformTenantSchema`). */
const REASON_MAX = 500;

interface StateDialogProps {
  tenant: PlatformTenantView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (tenant: PlatformTenantView) => void;
  /** The server says the copy on screen is out of date: the page reads the municipality again. */
  onStale: () => void;
}

/**
 * What a refusal of either call does here: the dialog shows `error.message` (the words for the server's code,
 * and it stays open, so the operator still has a decision to make), and a stale copy is read again behind it
 * so the next press goes out against what the municipality is now.
 */
function failureOf(caught: unknown, onStale: () => void, fallback: string): Error {
  logApiError(caught);
  if (caught instanceof ApiRequestError && caught.code === CHANGED_SINCE_LOADED) onStale();
  return caught instanceof Error ? caught : new Error(fallback);
}

/**
 * «إيقاف البلدية»: a required reason, a plain statement of what it does, and the identifier typed to confirm.
 * The server compares the typed identifier too (`PLATFORM_CONFIRMATION_MISMATCH`), so the box is a safeguard
 * for the reader and never the only one. Not addressable by URL.
 */
export function DeactivateTenantDialog({ tenant, open, onOpenChange, onDone, onStale }: StateDialogProps) {
  const t = useTranslations('platform.tenants.deactivate');
  const language = useLocale();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const name = language === 'en' ? tenant.name : tenant.nameAr;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setReason('');
        onOpenChange(next);
      }}
      destructive
      title={t('title', { name })}
      description={t('effect', { name })}
      confirmLabel={t('confirm')}
      cancelLabel={t('cancel')}
      busyLabel={t('busy')}
      requireText={tenant.slug}
      requireTextHint={t('typeSlug', { slug: tenant.slug })}
      confirmDisabled={reason.trim() === ''}
      onConfirm={async () => {
        try {
          const done = await deactivatePlatformTenant(tenant.id, {
            expectedUpdatedAt: tenant.updatedAt,
            reason: reason.trim(),
            confirmSlug: tenant.slug,
          });
          toast.success(t('done', { name }));
          setReason('');
          onDone(done);
        } catch (caught) {
          throw failureOf(caught, onStale, t('failed'));
        }
      }}
    >
      <Field label={t('reason')} htmlFor="deactivate-reason" required>
        <Textarea id="deactivate-reason" rows={3} maxLength={REASON_MAX} value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
    </ConfirmDialog>
  );
}

/** «إعادة تفعيل البلدية»: the identifier typed, nothing else to say. Not destructive. */
export function ReactivateTenantDialog({ tenant, open, onOpenChange, onDone, onStale }: StateDialogProps) {
  const t = useTranslations('platform.tenants.reactivate');
  const language = useLocale();
  const toast = useToast();
  const name = language === 'en' ? tenant.name : tenant.nameAr;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      destructive={false}
      title={t('title', { name })}
      description={t('effect', { name })}
      confirmLabel={t('confirm')}
      cancelLabel={t('cancel')}
      busyLabel={t('busy')}
      requireText={tenant.slug}
      requireTextHint={t('typeSlug', { slug: tenant.slug })}
      onConfirm={async () => {
        try {
          const done = await reactivatePlatformTenant(tenant.id, { expectedUpdatedAt: tenant.updatedAt, confirmSlug: tenant.slug });
          toast.success(t('done', { name }));
          onDone(done);
        } catch (caught) {
          throw failureOf(caught, onStale, t('failed'));
        }
      }}
    />
  );
}
