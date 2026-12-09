'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getLabels, unitLevelsLabel } from '@mechanization/shared-schemas';
import { typeNamesById, type BracketDraft, type CoverageScale } from '@/lib/fee-notice-draft';
import { cn } from '@/lib/utils';
import { focusField } from './tiered-matrix-cells';

/* PAGE-11 (cleanup sprint, 2026-12-01): moved out of `tiered-matrix-editor.tsx` unchanged. */

/**
 * «تغطية المساحات» — one bar per scale, its brackets in order of area, so the
 * clerk sees the whole table at a glance: a gap between two brackets is its
 * own block in `warning`, a bracket that starts inside the one before it is
 * drawn in `destructive`, each with an icon and words (COL-3). Each bracket is
 * a button that takes the focus to its row. Equal widths, not areas: the top
 * bracket has no ceiling to scale by, and the point is the order and the joins.
 */
export function CoverageBars({
  scales,
  value,
  locale,
}: {
  scales: CoverageScale[];
  value: readonly BracketDraft[];
  locale: string;
}) {
  const t = useTranslations('fees.matrix.coverage');
  const tm = useTranslations('fees.matrix');
  const labels = getLabels(locale);
  const typeNames = typeNamesById(value, locale);
  const steps = scales.flatMap((scale) => scale.steps);
  const gaps = steps.filter((step) => step.kind === 'gap').length;
  const overlaps = steps.filter((step) => step.kind === 'bracket' && step.overlaps).length;
  // «متصل» only of the whole table: a bracket whose areas are not figures yet is not on a bar.
  const drawn = new Set(steps.flatMap((step) => (step.kind === 'bracket' ? [step.index] : [])));
  const complete = drawn.size === value.length;
  const figure = (area: number) => area.toLocaleString('en-US');

  return (
    <section aria-labelledby="matrix-coverage-title" className="space-y-3 rounded-md bg-muted/40 p-3">
      <h3 id="matrix-coverage-title" className="text-sm font-semibold">
        {t('title')}
      </h3>
      {scales.map((scale) => {
        const scaleName = t('scale', {
          types: [
            ...scale.unitTypes.map((type) => labels.unitType[type]),
            ...scale.unitTypeIds.map((id) => typeNames.get(id) ?? id),
          ].join(tm('separator')),
          levels: unitLevelsLabel(scale.levels, locale) ?? tm('oneLevel'),
        });
        let tone = 0;
        return (
          <div key={`${scale.levels}:${scale.unitTypes.join(',')}:${scale.unitTypeIds.join(',')}`} className="space-y-1">
            <p className="text-xs text-muted-foreground">{scaleName}</p>
            <ol aria-label={scaleName} className="flex w-full gap-0.5">
              {scale.steps.map((step) => {
                if (step.kind === 'gap') {
                  const sentence = t('gap', { from: figure(step.from), to: figure(step.to) });
                  return (
                    <li
                      key={`gap-${step.from}-${step.to}`}
                      title={sentence}
                      className="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-md bg-warning/10 px-1 py-1.5 text-xs text-warning"
                    >
                      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                      <span className="sr-only">{sentence}</span>
                      <span aria-hidden dir="ltr" className="hidden max-w-full truncate tabular-nums sm:block">
                        {figure(step.from)}–{figure(step.to)}
                      </span>
                    </li>
                  );
                }
                const draft = value[step.index]!;
                const code = step.code || tm('newBracket');
                const range =
                  step.max === null ? `${figure(step.min)}+` : `${figure(step.min)}–${figure(step.max)}`;
                const sentence =
                  step.max === null
                    ? t(step.overlaps ? 'openOverlap' : 'open', { code, min: figure(step.min) })
                    : t(step.overlaps ? 'bracketOverlap' : 'bracket', {
                        code,
                        min: figure(step.min),
                        max: figure(step.max),
                      });
                tone += 1;
                return (
                  <li key={draft.key} className="flex min-w-0 flex-1">
                    <button
                      type="button"
                      title={sentence}
                      aria-label={sentence}
                      onClick={() => focusField(draft.key, 'minArea')}
                      className={cn(
                        'flex min-h-10 w-full min-w-0 flex-col items-center justify-center rounded-md px-1 py-1.5 text-xs transition-colors coarse:min-h-touch',
                        step.overlaps
                          ? 'bg-destructive/10 text-destructive hover:bg-destructive/15'
                          : tone % 2 === 0
                            ? 'bg-primary/15 text-foreground hover:bg-primary/25'
                            : 'bg-primary/5 text-foreground hover:bg-primary/15',
                      )}
                    >
                      <span className="flex max-w-full items-center gap-0.5 font-mono font-semibold">
                        {step.overlaps ? <AlertTriangle className="size-3.5 shrink-0" aria-hidden /> : null}
                        <span className="truncate">{code}</span>
                      </span>
                      <span dir="ltr" className="hidden max-w-full truncate tabular-nums text-muted-foreground sm:block">
                        {range}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        );
      })}
      {gaps === 0 && overlaps === 0 ? (
        complete ? (
          <p className="flex items-center gap-1.5 text-xs text-success">
            <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
            {t('continuous')}
          </p>
        ) : null
      ) : (
        <p className="flex items-center gap-1.5 text-xs text-warning">
          <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
          {t('problems', { gaps, overlaps })}
        </p>
      )}
    </section>
  );
}
