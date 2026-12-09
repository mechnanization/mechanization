'use client';

import { Pencil } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CITIZEN_RESIDENCE, getLabels, payerPresetOf, unitTypeName } from '@mechanization/shared-schemas';
import type { FeeNoticePreviewResult } from '@mechanization/shared-schemas';
import type { PickedCitizen } from '@/components/admin/citizen-picker';
import { FormSection } from '@/components/admin/fees/form-section';
import {
  PreviewBrackets,
  PreviewFigures,
  PreviewFindings,
  useNoticePreview,
  type NoticePreviewState,
} from '@/components/admin/fees/notice-preview';
import { ScopeWarnings } from '@/components/admin/fees/notice-scope';
import {
  ReviewDistribution,
  ReviewLeftOut,
  ReviewNotBilled,
  ReviewPayers,
  ReviewSentence,
} from '@/components/admin/fees/review-sections';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Money } from '@/components/ui/money';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formatDate, formatDay } from '@/lib/dates';
import { getZones } from '@/lib/api-client';
import { useStaffQuery } from '@/lib/use-staff-query';
import { LatePenaltyText } from '@/components/admin/fees/late-penalty-fields';
import { useUnitTypes } from '@/lib/unit-types';
import {
  duplicatesConfirmed,
  noticePayload,
  noticeWarnings,
  parcelList,
  PROPERTY_KINDS,
  toMatrix,
  typeNamesById,
  typedAmount,
  statesApplyTo,
  unitStatesOf,
  type NoticeDraft,
} from '@/lib/fee-notice-draft';

/** The steps a review row sends the clerk back to. */
export type EditableStep = 'details' | 'brackets' | 'target';

interface NoticeReviewProps {
  values: NoticeDraft;
  set: (patch: Partial<NoticeDraft>) => void;
  locale: string;
  tenant: string;
  base: string;
  token: string | null;
  /** The citizen a notice to one person names, as the picker found them. */
  chosen?: PickedCitizen;
  /** «نوع الرسم»'s name in the page's language, when the notice has a type (BF-29). */
  feeTypeName?: string;
  /** Every earlier step passes the schema: only then is the notice previewed. */
  ready: boolean;
  onPreview: (result: FeeNoticePreviewResult | null) => void;
  /** «تعديل»: back to the step that asks it. */
  onEdit: (step: EditableStep) => void;
}

/**
 * «المراجعة» — the notice read back before «إصدار», in the order it is decided
 * and then what it does:
 *
 *  - what it raises, pinned at the top while the rest is read
 *    (`PreviewFigures`);
 *  - «الرسم»: the fee as the details step set it;
 *  - «جدول الفئات», under TIERED_AREA: each bracket beside the units it counts
 *    and their subtotal (`PreviewBrackets`);
 *  - «النطاق»: who the notice reaches;
 *  - what it leaves unbilled, a row for each kind there is (`PreviewFindings`);
 *  - «قبل الإصدار»: what the clerk must know or confirm, last, beside the
 *    button it unlocks.
 *
 * Each is a row of the step's frame (`FormSection`), as on the steps before
 * it, read with `SummaryList` (PRIM-7), and each row a step decides has its
 * «تعديل», which goes back to that step. Mounted only on the review step, so
 * the preview is read afresh on every visit.
 */
export function NoticeReview(props: NoticeReviewProps) {
  return props.ready ? <ReviewWithPreview {...props} /> : <ReviewBody {...props} preview={null} />;
}

function ReviewWithPreview(props: NoticeReviewProps) {
  const { tenant, base, token, values, onPreview } = props;
  const preview = useNoticePreview({ tenant, base, token, input: noticePayload(values), onResult: onPreview });
  return <ReviewBody {...props} preview={preview} />;
}

function ReviewBody({
  values,
  set,
  locale,
  chosen,
  feeTypeName,
  tenant,
  base,
  token,
  onEdit,
  preview,
}: NoticeReviewProps & { preview: NoticePreviewState | null }) {
  const t = useTranslations('fees.issueForm');
  const tScope = useTranslations('fees.scope');
  const tLate = useTranslations('fees.latePenalty');
  const labels = getLabels(locale);

  const flat = values.basis === 'FLAT';
  const tiered = values.basis === 'TIERED_AREA';
  const bulk = values.audience === 'ALL';
  const recurring = values.frequency !== 'ONCE';
  const amount = typedAmount(values.amount);
  const warnings = noticeWarnings(values);
  const separator = tScope('separator');
  // Active notices that bill the same people for the same period (finding F11); the server refuses them unconfirmed.
  const duplicates = preview?.result?.duplicates ?? [];
  const duplicatesOk = duplicatesConfirmed(values, duplicates);

  // The names the ids of the scope stand for (BF-32): the same cached reads the step drew them from.
  const unitTypes = useUnitTypes(tenant, base, token, { includeInactive: true, errorMessage: tScope('types.failed') });
  const zones = useStaffQuery({
    queryKey: ['zones', tenant],
    queryFn: (accessToken) => getZones(tenant, accessToken),
    tenant,
    base,
    token: values.zoneIds.length > 0 ? token : null,
    errorMessage: tScope('place.failed'),
    reference: true,
  });
  // The municipality's types a bracket or a row left out names (per-type brackets): the table's own rows first, since they carry the
  // names the clerk saw, then the list for a type read back from a stored notice.
  const bracketTypeNames = new Map<string, string>();
  for (const type of unitTypes.data ?? []) bracketTypeNames.set(type.id.toLowerCase(), unitTypeName(type, locale));
  for (const [id, name] of typeNamesById(values.matrixBrackets, locale)) bracketTypeNames.set(id, name);
  const typed = values.unitTypeIds !== null;
  const chosenUnits = !bulk && values.unitIds !== null;
  const parcels = bulk ? parcelList(values.parcels) : [];
  const everyKind = PROPERTY_KINDS.every((kind) => values.categories.includes(kind));
  const kindsSentence = everyKind
    ? t('review.allCitizens')
    : t('review.categories', { categories: values.categories.map((kind) => labels.feeTargetCategory[kind]).join(separator) });
  const person = chosen ? `${chosen.fullName} — ${chosen.referenceNumber ?? '—'}` : '—';
  const appliesTo = !bulk
    ? chosenUnits
      ? t('review.personUnits', { person, count: values.unitIds!.length.toLocaleString('en-US') })
      : person
    : kindsSentence;
  const typeNames = typed
    ? (values.unitTypeIds ?? []).map((id) => {
        const type = (unitTypes.data ?? []).find((candidate) => candidate.id === id);
        return type ? unitTypeName(type, locale) : id;
      })
    : [];
  const placeNames = [
    ...values.zoneIds.map((id) => (zones.data?.zones ?? []).find((zone) => zone.id === id)?.name ?? id),
    ...(parcels.length > 0 ? [t('review.parcels', { count: parcels.length.toLocaleString('en-US') })] : []),
  ];
  const parcelsWithNothing = preview?.result?.notCharged.parcelsWithNothing ?? [];
  /** «من يدفع» in words: the preset the choice is, else the statuses ticked box by box. */
  const payerPreset = payerPresetOf(values.bearer, values.unitStates);
  const payer = payerPreset
    ? labels.feePayerPreset[payerPreset]
    : unitStatesOf(values)
        .map((state) => labels.unitStatus[state])
        .join(separator);
  const residences = CITIZEN_RESIDENCE.every((kind) => values.residences.includes(kind))
    ? t('review.allResidences')
    : values.residences.map((kind) => labels.citizenResidence[kind]).join(separator);

  /** «تعديل» on a row: named with its row for a screen reader, which hears the buttons apart. */
  const edit = (step: EditableStep, section: string) => (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => onEdit(step)}
      aria-label={t('review.editSection', { section })}
    >
      <Pencil className="size-3.5" aria-hidden />
      {t('review.edit')}
    </Button>
  );

  const feeTitle = t('sections.fee.title');
  const scopeTitle = t('steps.target');

  return (
    <>
      {/* The whole notice in one sentence, from the draft and the preview; then the figures, pinned as the rest is read. */}
      {preview?.result ? <ReviewSentence draft={values} result={preview.result} locale={locale} /> : null}
      {preview ? <PreviewFigures state={preview} locale={locale} /> : null}

      <div className="divide-y">
        <FormSection title={feeTitle} action={edit('details', feeTitle)}>
          <SummaryList>
            <SummaryRow label={t('feeType.label')}>{feeTypeName ?? t('feeTypeNone')}</SummaryRow>
            <SummaryRow label={t('title')}>{values.title.trim() || '—'}</SummaryRow>
            <SummaryRow label={t('review.basis')}>{labels.feeBasis[values.basis]}</SummaryRow>
            {tiered ? null : (
              // The rate's unit beside it: «500,000» per m² read as a flat fee is the mistake this guards.
              <SummaryRow label={t('amount', { basis: values.basis })}>
                <span dir="ltr" className="tabular-nums">
                  {amount ? amount.toLocaleString('en-US') : '—'}
                </span>{' '}
                <span className="font-normal text-muted-foreground">
                  {t('review.rateUnit', { basis: values.basis })}
                </span>
              </SummaryRow>
            )}
            {/* Who pays is read back once, under «النطاق», as the preset it is: a row here said it a second time (BF-36). */}
            <SummaryRow label={t('review.frequency')}>
              {recurring
                ? t('review.recurring', { frequency: labels.feeFrequency[values.frequency] })
                : labels.feeFrequency[values.frequency]}
            </SummaryRow>
            <SummaryRow label={t('review.dueDate')}>
              {values.dueDate ? formatDay(values.dueDate) : '—'}
            </SummaryRow>
            <SummaryRow label={tLate('review.label')}>
              <LatePenaltyText choice={values} />
            </SummaryRow>
            {values.instructions.trim() ? (
              <SummaryRow label={t('review.instructions')}>{values.instructions.trim()}</SummaryRow>
            ) : null}
          </SummaryList>
        </FormSection>

        {tiered ? (
          <PreviewBrackets
            brackets={toMatrix(values.matrixBrackets)}
            counts={preview?.result?.brackets ?? null}
            locale={locale}
            typeNames={bracketTypeNames}
            action={edit('brackets', t('review.brackets'))}
          />
        ) : null}

        <FormSection title={scopeTitle} action={edit('target', scopeTitle)}>
          <SummaryList>
            <SummaryRow label={t('review.appliesTo')}>{appliesTo}</SummaryRow>
            {typed && !chosenUnits ? (
              <SummaryRow label={t('review.unitTypes')}>
                {typeNames.length > 0 ? typeNames.join(separator) : '—'}
              </SummaryRow>
            ) : null}
            {placeNames.length > 0 ? <SummaryRow label={t('review.place')}>{placeNames.join(separator)}</SummaryRow> : null}
            {/* «من يشمل الإشعار» read back: the statuses it charges, and for a notice to everyone the kinds of file. */}
            {statesApplyTo(values) ? <SummaryRow label={t('payer.label')}>{payer}</SummaryRow> : null}
            {bulk ? <SummaryRow label={t('review.residences')}>{residences}</SummaryRow> : null}
          </SummaryList>
          {parcelsWithNothing.length > 0 ? (
            <Alert variant="warning" title={t('review.parcelsWithNothing.title')}>
              {t('review.parcelsWithNothing.body', { parcels: parcelsWithNothing.join(separator) })}
            </Alert>
          ) : null}
        </FormSection>

        {preview?.result ? (
          <>
            <ReviewDistribution breakdowns={preview.result.breakdowns} locale={locale} />
            <ReviewPayers tenant={tenant} base={base} token={token} input={noticePayload(values)} locale={locale} />
            <ReviewNotBilled people={preview.result.people} />
            <ReviewLeftOut
              tenant={tenant}
              base={base}
              token={token}
              input={noticePayload(values)}
              result={preview.result}
              locale={locale}
              typeNames={bracketTypeNames}
            />
            <PreviewFindings result={preview.result} locale={locale} />
          </>
        ) : null}

        {bulk || warnings.length > 0 || duplicates.length > 0 ? (
          <FormSection title={t('review.sections.confirm')}>
            {/*
              Another notice already bills these people for this period: two
              issuers, or one in two tabs, each with a key of their own (F11).
              Named first, before the town-wide warning, and confirmed by id —
              the server takes the ids, so a notice issued since is asked again.
            */}
            {duplicates.length > 0 ? (
              <div className="space-y-2">
                <Alert variant="warning" title={t('duplicates.title', { count: duplicates.length })}>
                  <ul className="mt-1 space-y-1">
                    {duplicates.map((duplicate) => (
                      <li key={duplicate.id}>
                        <span className="font-medium">{duplicate.title}</span>
                        {' — '}
                        {duplicate.basis === 'TIERED_AREA' ? null : (
                          <>
                            <Money amount={duplicate.amount} exact />
                            {' — '}
                          </>
                        )}
                        {t('duplicates.item', {
                          frequency: labels.feeFrequency[duplicate.frequency],
                          issuedAt: formatDate(duplicate.issuedAt),
                          count: duplicate.billCount,
                        })}
                        {duplicate.scopeUnreadable ? <span className="block text-xs">{t('duplicates.scopeUnreadable')}</span> : null}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2">{t('duplicates.body')}</p>
                </Alert>
                <label
                  htmlFor="fee-confirm-duplicates"
                  className="flex cursor-pointer select-none items-start gap-2.5 rounded-md border border-warning/40 p-3 text-sm font-medium"
                >
                  <Checkbox
                    id="fee-confirm-duplicates"
                    className="mt-0.5"
                    checked={duplicatesOk}
                    onCheckedChange={(next) =>
                      set({ duplicatesConfirmed: next === true ? duplicates.map((duplicate) => duplicate.id) : [] })
                    }
                  />
                  {t('duplicates.confirm', { count: duplicates.length })}
                </label>
                {duplicatesOk ? null : (
                  <p className="text-xs text-muted-foreground">{t('duplicates.confirmNeeded')}</p>
                )}
              </div>
            ) : null}

            {bulk ? (
              <Alert variant="warning">
                {/* Said per basis: under TIERED_AREA a shared unit is one bill for several people, not one each (M4). */}
                <p>{t(flat ? 'bulk.FLAT' : tiered ? 'bulk.TIERED_AREA' : 'bulk.holdings')}</p>
                {recurring ? <p className="mt-1">{t('bulk.recurring')}</p> : null}
              </Alert>
            ) : null}

            {/*
              A scope that departs from the law (0100) is said again here, and
              «إصدار» waits for the clerk to confirm it: the server refuses it
              unconfirmed too (`acknowledgedWarnings`).
            */}
            {warnings.length > 0 ? (
              <div className="space-y-2">
                <ScopeWarnings values={values} locale={locale} />
                <label
                  htmlFor="fee-confirm-scope"
                  className="flex cursor-pointer select-none items-start gap-2.5 rounded-md border border-warning/40 p-3 text-sm font-medium"
                >
                  <Checkbox
                    id="fee-confirm-scope"
                    className="mt-0.5"
                    checked={values.scopeConfirmed}
                    onCheckedChange={(next) => set({ scopeConfirmed: next === true })}
                  />
                  {t('confirmScope')}
                </label>
                {values.scopeConfirmed ? null : (
                  <p className="text-xs text-muted-foreground">{t('confirmScopeNeeded')}</p>
                )}
              </div>
            ) : null}
          </FormSection>
        ) : null}
      </div>
    </>
  );
}
