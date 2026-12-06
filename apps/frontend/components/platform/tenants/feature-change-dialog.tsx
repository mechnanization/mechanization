'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import {
  getLabels,
  type FeatureChangeInput,
  type FeatureChangePreview,
  type FeatureKey,
  type PlatformFeaturesView,
  type TierKey,
} from '@mechanization/shared-schemas';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast';
import { ApiRequestError, logApiError } from '@/lib/api/core';
import { applyPlatformFeatureChange, previewPlatformFeatureChange } from '@/lib/platform-api';
import { applyBody, diffOf, openWorkTotal } from '@/lib/platform-features-ui';
import { CHANGED_SINCE_LOADED } from '@/lib/platform-tenants';

/** A failed preview keeps the server's words, or null for a failure that was not the API's (said in ours). */
type Preview = { state: 'loading' } | { state: 'failed'; message: string | null } | { state: 'ready'; data: FeatureChangePreview };

/** The code the server refuses an apply with when the open work moved after the operator saw it. */
const OPEN_WORK_UNCONFIRMED = 'PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED';

/**
 * «مراجعة التغيير»: what a change to a municipality's features would turn on and off, and what it would hide.
 *
 * Nothing is written until «حفظ». The preview (`POST …/features/preview`) is read when the dialog opens, and
 * what it says is the whole decision: the features that go on, the features that go off, the open work in
 * the ones that go off (a count, never a row), and — said plainly — that the data is kept and hidden, not
 * deleted. When there is open work the operator must acknowledge it, and the apply (`PUT`) carries exactly the
 * counts that were shown (`confirmedOpenWork`) with the version the tab loaded. If the open work moved
 * meanwhile the server refuses (`PLATFORM_FEATURE_OPEN_WORK_UNCONFIRMED`): the dialog reads the preview again,
 * clears the acknowledgement and says so, so the next confirmation is of what is true now. A stale copy
 * (`PLATFORM_TENANT_CHANGED_SINCE_LOADED`) closes the dialog, says so, and asks the tab to read again.
 *
 * One change is one request and one audit row, however many switches it holds.
 */
export function FeatureChangeDialog({
  open,
  onOpenChange,
  tenantId,
  view,
  saved,
  change,
  tier,
  onApplied,
  onStale,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenantId: string;
  /** The features as the tab loaded them: its `updatedAt` is the version the change is applied against. */
  view: PlatformFeaturesView;
  /** The enabled set the change starts from. */
  saved: readonly FeatureKey[];
  change: FeatureChangeInput;
  /** The tier the change applies, if it is one. */
  tier: TierKey | null;
  onApplied: (view: PlatformFeaturesView) => void;
  onStale: () => void;
}) {
  const t = useTranslations('platform.tenants.featureChange');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const toast = useToast();
  const [preview, setPreview] = useState<Preview>({ state: 'loading' });
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const inFlight = useRef(false);

  // The change is keyed by its content, so a caller that builds it again each render does not read the preview again.
  const changeKey = JSON.stringify(change);
  const read = useCallback(
    (signal?: AbortSignal) => {
      setPreview({ state: 'loading' });
      setAcknowledged(false);
      previewPlatformFeatureChange(tenantId, JSON.parse(changeKey) as FeatureChangeInput, signal)
        .then((data) => setPreview({ state: 'ready', data }))
        .catch((caught: unknown) => {
          if (signal?.aborted) return;
          logApiError(caught);
          setPreview({ state: 'failed', message: caught instanceof ApiRequestError ? caught.message : null });
        });
    },
    [tenantId, changeKey],
  );

  useEffect(() => {
    if (!open) return;
    setRefusal(null);
    const controller = new AbortController();
    read(controller.signal);
    return () => controller.abort();
  }, [open, read]);

  const ready = preview.state === 'ready' ? preview.data : null;
  const diff = ready ? diffOf(saved, ready.resulting) : { enable: [], disable: [] };
  const openWork = ready?.openWork ?? [];
  const needsAck = openWorkTotal(openWork) > 0;
  const blocked = !ready || ready.problems.length > 0 || (needsAck && !acknowledged);
  const hides = diff.disable.length > 0;

  async function confirm() {
    if (inFlight.current || !ready || blocked) return;
    inFlight.current = true;
    setBusy(true);
    setRefusal(null);
    try {
      const done = await applyPlatformFeatureChange(tenantId, applyBody(change, view.updatedAt, openWork));
      toast.success(t('saved'));
      onApplied(done);
      onOpenChange(false);
    } catch (caught) {
      logApiError(caught);
      const message = caught instanceof ApiRequestError ? caught.message : t('failed');
      if (caught instanceof ApiRequestError && caught.code === CHANGED_SINCE_LOADED) {
        toast.warning(message);
        onStale();
        onOpenChange(false);
      } else {
        setRefusal(message);
        // The open work moved after it was shown: show it again before anything is confirmed.
        if (caught instanceof ApiRequestError && caught.code === OPEN_WORK_UNCONFIRMED) read();
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent className="max-w-lg" closeLabel={t('close')}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        {preview.state === 'loading' ? (
          <div role="status" className="flex items-center gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
            <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden />
            {t('loading')}
          </div>
        ) : null}

        {preview.state === 'failed' ? (
          <Alert variant="destructive" live="alert">
            <p>{preview.message ?? t('readFailed')}</p>
            <Button variant="outline" size="sm" className="mt-2" onClick={() => read()}>
              {t('retry')}
            </Button>
          </Alert>
        ) : null}

        {ready ? (
          <div className="space-y-4">
            {tier ? <p className="text-sm">{t('tierApplied', { tier: labels.tierKey[tier] })}</p> : null}
            <ChangeList title={t('turnOn')} keys={diff.enable} labels={labels.featureKey} />
            <ChangeList title={t('turnOff')} keys={diff.disable} labels={labels.featureKey} />

            {ready.problems.map((problem) => (
              <Alert key={`${problem.feature}-${problem.requires}`} variant="destructive" live="alert">
                {t('problem', { feature: labels.featureKey[problem.feature], requires: labels.featureKey[problem.requires] })}
              </Alert>
            ))}

            {needsAck ? (
              <section aria-labelledby="open-work-title" className="space-y-2 rounded-lg border border-warning/40 bg-warning/5 p-3">
                <h3 id="open-work-title" className="text-sm font-semibold">
                  {t('openWorkTitle')}
                </h3>
                <ul className="space-y-1 text-sm">
                  {openWork
                    .filter((item) => item.count > 0)
                    .map((item) => (
                      <li key={`${item.feature}-${item.kind}`} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium">{labels.featureKey[item.feature]}:</span>
                        <span>{t.has(`openWork.${item.kind}`) ? t(`openWork.${item.kind}`, { count: item.count }) : t('openWork.other', { count: item.count })}</span>
                      </li>
                    ))}
                </ul>
                <label htmlFor="open-work-ack" className="flex cursor-pointer items-start gap-2.5 pt-1 text-sm">
                  <Checkbox id="open-work-ack" className="mt-0.5" checked={acknowledged} onCheckedChange={(next) => setAcknowledged(next === true)} />
                  {t('acknowledge')}
                </label>
              </section>
            ) : null}

            {hides ? <p className="text-sm text-muted-foreground">{t('kept')}</p> : null}
          </div>
        ) : null}

        {refusal ? (
          <Alert variant="destructive" live="alert">
            {refusal}
          </Alert>
        ) : null}

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="w-full sm:w-auto">
            {t('cancel')}
          </Button>
          <Button type="button" variant={hides ? 'destructive' : 'default'} onClick={() => void confirm()} disabled={busy || blocked} className="w-full sm:w-auto">
            {busy ? t('saving') : hides ? t('confirmOff') : t('confirmOn')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChangeList({ title, keys, labels }: { title: string; keys: readonly FeatureKey[]; labels: Record<FeatureKey, string> }) {
  if (keys.length === 0) return null;
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <ul className="flex flex-wrap gap-1.5">
        {keys.map((key) => (
          <li key={key} className="rounded-md border bg-muted/40 px-2 py-1 text-sm font-medium">
            {labels[key]}
          </li>
        ))}
      </ul>
    </div>
  );
}
