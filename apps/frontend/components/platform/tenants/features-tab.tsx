'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Lock } from 'lucide-react';
import { getLabels, TIER_KEYS, type FeatureKey, type PlatformFeaturesView, type TierKey } from '@mechanization/shared-schemas';
import { FeatureChangeDialog } from '@/components/platform/tenants/feature-change-dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { formatDateTime } from '@/lib/dates';
import { getPlatformFeatures } from '@/lib/platform-api';
import {
  FEATURE_GROUPS,
  anyTierDefined,
  changeOf,
  diffOf,
  enabledOf,
  flip,
  hasChange,
  presetOf,
  toggleState,
} from '@/lib/platform-features-ui';
import { usePlatformQuery } from '@/lib/use-platform-query';
import { cn } from '@/lib/utils';

/** What no switch hides: the keys of `platform.tenants.featuresTab.core.items`, from the routes marked `@CoreFeature`. */
const CORE_ITEMS = ['citizens', 'staff', 'settings', 'audit', 'documents'] as const;

/**
 * The «الميزات» tab: the catalogue grouped, each feature on or off, a tier picker, and what no switch hides.
 *
 * A feature is switched by hand in a draft, and **only a switch the server would accept is offered**: one that
 * other enabled features need is held on and says who needs it, one that needs a feature that is off is held off
 * and says what to turn on first. Both come from the shared catalogue's `requires`, the data the server judges
 * by. Nothing is sent until «مراجعة التغييرات», which opens the preview; one edit is one change.
 *
 * If the municipality's features change under the open tab (another operator saved), the draft is cleared and
 * the operator told: a draft is a set, and applying it over a set it was not made from would silently undo that
 * other operator's change. A draft the operator just saved does not trigger this.
 */
export function FeaturesTab({ tenantId }: { tenantId: string }) {
  const t = useTranslations('platform.tenants.featuresTab');
  const query = usePlatformQuery({
    queryKey: ['tenants', 'features', tenantId],
    queryFn: (signal) => getPlatformFeatures(tenantId, signal),
    errorMessage: t('loadError'),
  });

  if (query.loading) return <LoadingState label={t('loading')} />;
  if (!query.data) return <ErrorState offline={query.offline} title={query.refusal ?? query.error ?? t('loadError')} onRetry={query.refetch} />;
  return <FeaturesEditor tenantId={tenantId} view={query.data} refetch={query.refetch} />;
}

function FeaturesEditor({ tenantId, view, refetch }: { tenantId: string; view: PlatformFeaturesView; refetch: () => void }) {
  const t = useTranslations('platform.tenants.featuresTab');
  const separator = useTranslations('common')('listSeparator');
  const language = useLocale();
  const labels = getLabels(language === 'en' ? 'en' : 'ar');
  const queryClient = useQueryClient();
  const saved = useMemo(() => enabledOf(view), [view]);
  const [draft, setDraft] = useState<FeatureKey[]>(saved);
  const [tier, setTier] = useState<TierKey | null>(null);
  const [staleNotice, setStaleNotice] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const baseline = useRef({ saved, updatedAt: view.updatedAt });

  const diff = diffOf(saved, draft);
  const dirty = hasChange(diff);
  const change = useMemo(() => changeOf(diffOf(saved, draft), tier), [saved, draft, tier]);
  const lookup = (key: FeatureKey) => view.features.find((feature) => feature.key === key);

  // The features moved on the server: start again from what they are, and say so if anything was in progress.
  useEffect(() => {
    if (baseline.current.updatedAt === view.updatedAt) return;
    const wasDirty = hasChange(diffOf(baseline.current.saved, draft));
    baseline.current = { saved, updatedAt: view.updatedAt };
    setDraft(saved);
    setTier(null);
    setStaleNotice(wasDirty);
    // `draft` is read for the comparison only: this runs when the version changes, not on every toggle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.updatedAt]);

  const toggle = (key: FeatureKey) => {
    setDraft((current) => flip(current, key));
    setTier(null);
    setStaleNotice(false);
  };

  const pickTier = (value: string) => {
    const picked = value as TierKey;
    const preset = presetOf(picked);
    if (!preset) return;
    setDraft([...preset]);
    setTier(picked);
    setStaleNotice(false);
  };

  const shownTier = tier ?? (dirty ? null : view.tier);

  return (
    <div className="space-y-6">
      {staleNotice ? (
        <Alert variant="warning" live="status">
          {t('stale')}
        </Alert>
      ) : null}

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="space-y-1">
            <p className="text-sm font-medium">{t('tier.label')}</p>
            <p className="text-xs text-muted-foreground">
              {anyTierDefined() ? t('tier.current', { tier: view.tier ? labels.tierKey[view.tier] : t('tier.custom') }) : t('tier.undecided')}
            </p>
          </div>
          <Select value={shownTier ?? ''} onValueChange={pickTier} disabled={!anyTierDefined()}>
            <SelectTrigger aria-label={t('tier.label')} className="w-full sm:w-56">
              <SelectValue placeholder={t('tier.custom')} />
            </SelectTrigger>
            <SelectContent>
              {TIER_KEYS.map((key) => (
                <SelectItem key={key} value={key} disabled={!presetOf(key)}>
                  {labels.tierKey[key]}
                  {presetOf(key) ? '' : ` (${t('tier.notDefined')})`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      {FEATURE_GROUPS.map((group) => (
        <section key={group.id} aria-labelledby={`group-${group.id}`} className="space-y-3">
          <h2 id={`group-${group.id}`} className="text-sm font-semibold text-muted-foreground">
            {t(`groups.${group.id}`)}
          </h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {group.features.map((key) => {
              const state = toggleState(draft, key);
              const on = draft.includes(key);
              const held = state.kind !== 'free';
              const id = `feature-${key}`;
              const changed = lookup(key);
              const meta = changed?.changedAt
                ? changed.changedBy
                  ? t('changedMeta', { when: formatDateTime(changed.changedAt), who: changed.changedBy.displayName })
                  : t('changedMetaNoWho', { when: formatDateTime(changed.changedAt) })
                : null;
              const hint =
                state.kind === 'needed'
                  ? t('neededBy', { names: state.by.map((name) => labels.featureKey[name]).join(separator) })
                  : state.kind === 'blocked'
                    ? t('needs', { names: state.needs.map((name) => labels.featureKey[name]).join(separator) })
                    : null;
              return (
                <label
                  key={key}
                  htmlFor={id}
                  className={cn(
                    'flex select-none items-start gap-3 rounded-lg border bg-card p-3 text-sm transition-colors sm:p-4',
                    held ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-accent',
                    on && 'border-primary/50',
                  )}
                >
                  <Checkbox
                    id={id}
                    className="mt-0.5"
                    checked={on}
                    disabled={held}
                    aria-describedby={hint ? `${id}-hint` : undefined}
                    onCheckedChange={() => toggle(key)}
                  />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                      <span className="font-semibold">{labels.featureKey[key]}</span>
                      <span className={cn('text-xs font-medium', on ? 'text-success' : 'text-muted-foreground')}>{on ? t('on') : t('off')}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground">{t(`descriptions.${key}`)}</span>
                    {hint ? (
                      <span id={`${id}-hint`} className="block text-xs font-medium text-foreground">
                        {hint}
                      </span>
                    ) : null}
                    {meta ? <span className="block text-xs text-muted-foreground">{meta}</span> : null}
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Lock className="size-4" aria-hidden />
            {t('core.title')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">{t('core.reason')}</p>
          <ul className="flex flex-wrap gap-2">
            {CORE_ITEMS.map((item) => (
              <li key={item} className="rounded-md border bg-muted/40 px-2 py-1 text-sm">
                {t(`core.items.${item}`)}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      {dirty ? (
        <div role="region" aria-label={t('review')} className="sticky bottom-0 z-20 -mx-4 flex flex-col gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:-mx-8 lg:px-8">
          <p role="status" className="text-sm font-medium">
            {t('unsaved', { count: diff.enable.length + diff.disable.length })}
            {tier ? <span className="ms-2 font-normal text-muted-foreground">{t('tierPending', { tier: labels.tierKey[tier] })}</span> : null}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => {
                setDraft(saved);
                setTier(null);
              }}
            >
              {t('discard')}
            </Button>
            <Button onClick={() => setReviewing(true)}>{t('review')}</Button>
          </div>
        </div>
      ) : null}

      <FeatureChangeDialog
        open={reviewing}
        onOpenChange={setReviewing}
        tenantId={tenantId}
        view={view}
        saved={saved}
        change={change}
        tier={tier}
        onApplied={(applied) => {
          // What was just saved is the new baseline, so reading it back is not «changed under you».
          baseline.current = { saved: draft, updatedAt: baseline.current.updatedAt };
          setTier(null);
          queryClient.setQueryData(['platform', 'tenants', 'features', tenantId], applied);
          void queryClient.invalidateQueries({ queryKey: ['platform', 'tenants'] });
        }}
        onStale={refetch}
      />
    </div>
  );
}
