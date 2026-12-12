'use client';

import { useTranslations } from 'next-intl';
import { ScopeBox } from '@/components/admin/fees/scope-parts';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { latePenaltyReadout, type LatePenaltyChoice } from '@/lib/late-penalty-choice';

/**
 * «تُحتسب غرامة التأخير» (art. 109; 0134, BF-90) on the fee's step and the charge's: one box, and under it, while it is
 * ticked, the rate a month. The box starts as the fee type says (ticked with no type) and the rate at the
 * municipality's; a type that takes no penalty draws the box unticked and locked, with the line that says why. The
 * server fixes both on every bill at issue, so a bill keeps them whatever the setting becomes.
 */
export function LatePenaltyFields({
  choice,
  set,
  idPrefix,
  lockedBy,
  rateError,
}: {
  choice: LatePenaltyChoice;
  set: (patch: Partial<LatePenaltyChoice>) => void;
  /** `fee` or `charge`: the box is `<prefix>-late-fee`, the rate `<prefix>-late-rate`. */
  idPrefix: string;
  /** The name of a fee type that takes no penalty, which locks the box off; null when nothing locks it. */
  lockedBy: string | null;
  rateError?: string;
}) {
  const t = useTranslations('fees.latePenalty');
  const locked = lockedBy !== null;
  return (
    <div className="space-y-3">
      <ScopeBox
        id={`${idPrefix}-late-fee`}
        checked={!locked && choice.lateFeeApplies}
        disabled={locked}
        onChange={(lateFeeApplies) => set({ lateFeeApplies })}
        title={t('box')}
        hint={locked ? t('lockedByType', { name: lockedBy }) : t('boxHint')}
      />
      {!locked && choice.lateFeeApplies ? (
        <Field label={t('rate')} htmlFor={`${idPrefix}-late-rate`} required error={rateError} errorElsewhere className="max-w-xs">
          <div className="flex items-center gap-2">
            <Input
              id={`${idPrefix}-late-rate`}
              inputMode="decimal"
              dir="ltr"
              className="w-24 text-start tabular-nums"
              invalid={Boolean(rateError)}
              value={choice.latePenaltyPercent}
              onChange={(event) => set({ latePenaltyPercent: event.target.value.replace(/[^\d.٠-٩٫]/g, '') })}
            />
            <span className="text-sm text-muted-foreground">{t('perMonth')}</span>
          </div>
        </Field>
      ) : null}
    </div>
  );
}

/** The choice read back on the review: «بلا غرامة تأخير», «غرامة تأخير 3% شهرياً», or the municipality's rate. */
export function LatePenaltyText({ choice }: { choice: LatePenaltyChoice }) {
  const t = useTranslations('fees.latePenalty');
  const readout = latePenaltyReadout(choice);
  return (
    <span data-readout="late-penalty">
      {readout.kind === 'rate' ? t('review.rate', { rate: readout.rate }) : t(`review.${readout.kind}`)}
    </span>
  );
}
