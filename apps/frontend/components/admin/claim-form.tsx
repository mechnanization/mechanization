'use client';

import { Fragment, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Table2,
  Users,
  UserSearch,
} from 'lucide-react';
import { getLabels, feeTypeName, FEE_FREQUENCY, FEE_BASIS } from '@mechanization/shared-schemas';
import type { FeeBasis, FeeFrequency, FeeNoticePreviewResult, FeeTypeView } from '@mechanization/shared-schemas';
import { ChargeFields, ChargeReview, CHARGE_FIELD_ID } from '@/components/admin/fees/charge-claim';
import { FineFields, FineReview, FINE_FIELD_ID } from '@/components/admin/fees/fine-claim';
import { violationTypeName } from '@mechanization/shared-schemas';
import { useViolationTypes } from '@/lib/violation-types';
import { FormSection } from '@/components/admin/fees/form-section';
import { NoticeReview } from '@/components/admin/fees/notice-review';
import { NoticeScopeFields, SCOPE_FIELD_ID, ScopeWarnings } from '@/components/admin/fees/notice-scope';
import { PersonUnits } from '@/components/admin/fees/scope-person-units';
import { ScopeReach } from '@/components/admin/fees/scope-reach';
import { MATRIX_ADD_ID, TieredMatrixEditor } from '@/components/admin/fees/tiered-matrix-editor';
import { bracketFieldId } from '@/components/admin/fees/tiered-matrix-cells';
import {
  duplicatesConfirmed,
  matrixIssues,
  noticeWarnings,
  type BracketField,
  type NoticeDraft,
} from '@/lib/fee-notice-draft';
import { feeReadout } from '@/lib/fee-readout';
import { useUnitTypes } from '@/lib/unit-types';
import { changeFeeType, feeTypeLines, type FeeTypeField } from '@/lib/fee-type-defaults';
import { useFeeTypes } from '@/lib/fee-types';
import {
  claimIssues,
  claimReady,
  claimReducer,
  claimStepIssues,
  claimStepOf,
  claimSteps,
  emptyClaim,
  emptyNotice,
  type CheckedClaimStep,
  type ChargeDraft,
  type ChargeField,
  type FineDraft,
  type FineField,
  type ClaimDraft,
  type ClaimField,
  type ClaimKind,
  type ClaimStep,
} from '@/lib/claim-draft';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CurrencyInput } from '@/components/ui/currency-input';
import { DatePicker } from '@/components/ui/date-picker';
import { ChoiceCard, Field } from '@/components/ui/field';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { BillTypeSelect } from '@/components/admin/bill-type-select';
import { CitizenPicker, type PickedCitizen } from '@/components/admin/citizen-picker';
import { formatTypedAmount } from '@/lib/currency';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { useStaffQuery } from '@/lib/use-staff-query';
import { getMunicipalitySettings } from '@/lib/api-client';
import { LatePenaltyFields } from '@/components/admin/fees/late-penalty-fields';
import { cn } from '@/lib/utils';

const AUDIENCE_ICON = {
  ALL: Users,
  INDIVIDUAL: UserSearch,
} as const;

/** How long a refused «التالي» stays said at the foot of the screen: the toast's warning default. */
const REFUSAL_TOAST_MS = 7000;

/** Where each refused field takes the focus; the bracket table's is its first bad field (`firstBracketFieldId`). */
const FIELD_ID: Record<Exclude<ClaimField, 'matrixBrackets'>, string> = {
  title: 'fee-title',
  amount: 'fee-amount',
  dueDate: 'fee-due',
  latePenaltyPercent: 'fee-late-rate',
  instructions: 'fee-instructions',
  ...SCOPE_FIELD_ID,
  targetCitizenId: 'fee-citizen',
  'charge.citizenId': CHARGE_FIELD_ID.citizenId,
  'charge.title': CHARGE_FIELD_ID.title,
  'charge.amount': CHARGE_FIELD_ID.amount,
  'charge.dueDate': CHARGE_FIELD_ID.dueDate,
  'charge.latePenaltyPercent': CHARGE_FIELD_ID.latePenaltyPercent,
  'fine.citizenId': FINE_FIELD_ID.citizenId,
  'fine.violationTypeId': FINE_FIELD_ID.violationTypeId,
  'fine.amount': FINE_FIELD_ID.amount,
  'fine.referenceNumber': FINE_FIELD_ID.referenceNumber,
  'fine.referenceDate': FINE_FIELD_ID.referenceDate,
  'fine.violationDate': FINE_FIELD_ID.violationDate,
  'fine.reason': FINE_FIELD_ID.reason,
  'fine.unitId': FINE_FIELD_ID.unitId,
  'fine.propertyNumber': FINE_FIELD_ID.propertyNumber,
};

/** What the fee's fields read while the flow is a charge, whose draft has none of them; they are never drawn then. */
const NO_NOTICE = emptyNotice();

const BRACKET_FIELD_ORDER: BracketField[] = ['code', 'labelAr', 'minArea', 'maxArea', 'levels', 'amount', 'unitTypes'];

/**
 * The first field to fix in the bracket table, its first bracket when the
 * problem is across it (a gap), or «أضف فئة» when it has none.
 */
function firstBracketFieldId(values: NoticeDraft): string {
  const { rows } = matrixIssues(values.matrixBrackets);
  for (const [index, row] of rows.entries()) {
    const field = BRACKET_FIELD_ORDER.find((name) => row[name]);
    const draft = values.matrixBrackets[index];
    // An extension types only its amount: anything else it is refused for is its base's field to fix.
    const owner = draft?.extendsKey && field !== 'amount' ? draft.extendsKey : draft?.key;
    if (field && owner) return bracketFieldId(owner, field);
  }
  const first = values.matrixBrackets[0];
  return first ? bracketFieldId(first.key, 'minArea') : MATRIX_ADD_ID;
}

/**
 * «إصدار مطالبة» — one flow for what a clerk raises on citizens, on its own page.
 *
 * Its kinds are a fee (`fees/new?kind=fee`, the notice that fans out over the
 * register) and a direct charge (`?kind=charge`, one citizen, one amount), each
 * with the steps its kind and basis need (`claimSteps`) and one draft
 * (`claimReducer`) in place of the state each used to keep for itself.
 *
 * It was a dialog, which BAN-10 refuses for a task that needs neither
 * interruption nor protected focus: issuing a fee is a wizard that decides what
 * every household in the town owes, and it is read and re-read before the last
 * button. A route gives it an address, a back button that means what it says,
 * and no overlay for a half-filled wizard to be lost to; leaving it by a link or
 * a reload once anything is typed asks first (`useLeaveGuard`).
 *
 * Each step is checked against the schema the server checks the act by
 * (`claimIssues`), when «التالي» is pressed: the step's refusals show under
 * their fields and the focus goes to the first (FRM-2), rather than a disabled
 * button that never says why.
 *
 * Every step takes the page's width, and lays it out for what it asks: the
 * details and the scope as rows of questions (`FormSection`), each named
 * beside its fields, the bracket table's eight columns, and on the review the
 * read-back beside the preview it is checked against. The actions stay pinned to the foot of the scroll, so
 * «إصدار» is in reach under a town-wide preview's tables. A change of step moves
 * the focus to the new step's heading, which says where the clerk is.
 *
 * The flow owns the submit and what follows it (`useClaimSubmit`: the retry
 * key, the counts of what went unbilled); this owns the steps and the fields.
 */
export function ClaimForm({
  kind,
  tenant,
  base,
  token,
  submitting,
  error,
  onSubmit,
  onEdit,
  backHref,
  locale = 'ar',
  existingTitles = [],
}: {
  kind: ClaimKind;
  tenant: string;
  /** `/{tenant}/{locale}/{adminPath}`, for the preview's read. */
  base: string;
  /** The staff session's token; the citizen picker searches the register with it. */
  token: string | null;
  submitting: boolean;
  error: string | null;
  onSubmit: (draft: ClaimDraft) => Promise<void>;
  /** Any field changed: a failed issue's message no longer describes the notice on screen (N3). */
  onEdit?: () => void;
  /** Where «إلغاء» goes from the first step. */
  backHref: string;
  locale?: string;
  existingTitles?: string[];
}) {
  const labels = getLabels(locale);
  const t = useTranslations('fees.issueForm');
  const tMatrix = useTranslations('fees.matrix');
  const tScope = useTranslations('fees.scope');
  const tCharge = useTranslations('fees.charge');
  const tFine = useTranslations('fees.fine');
  const tCommon = useTranslations('common');
  const tLate = useTranslations('fees.latePenalty');
  const toast = useToast();
  /** The refusal the last toast said, and when: a second press of the same one is not stacked. */
  const lastRefusal = useRef<{ said: string; at: number } | null>(null);
  const [initial] = useState(() => emptyClaim(kind));
  const [draft, dispatch] = useReducer(claimReducer, initial);
  /** The fee's fields; a charge has none, and the fee's steps are not drawn then. */
  const values = draft.kind === 'fee' ? draft.notice : NO_NOTICE;
  /** The preview's answer for the notice on screen; «إصدار» waits for it. */
  const [preview, setPreview] = useState<FeeNoticePreviewResult | null>(null);
  const onPreview = useCallback((result: FeeNoticePreviewResult | null) => setPreview(result), []);
  /** The file chosen in the picker (`CitizenPicker`), whose id the draft's citizen carries. */
  const [picked, setPicked] = useState<PickedCitizen | null>(null);
  /** A type the clerk chose over fields they had edited, held until they say whether it replaces them. */
  const [pendingType, setPendingType] = useState<{ type: FeeTypeView; patch: Partial<NoticeDraft>; overwrites: FeeTypeField[] } | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  /** The new step's heading takes the focus after a move the clerk made, never on the first paint or a failed issue's return. */
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  const goTo = (next: number) => {
    if (next === stepIndex) return;
    moved.current = true;
    setStepIndex(next);
  };
  /** The steps whose «التالي» has been pressed: their refusals show from then on, and clear as they are fixed. */
  const [checked, setChecked] = useState<Record<CheckedClaimStep, boolean>>({
    details: false,
    brackets: false,
    target: false,
    charge: false,
    fine: false,
  });
  /** «لا يطال هذا الرسم أحداً»: issuing it anyway is asked once more (S7). */
  const [confirmZero, setConfirmZero] = useState(false);

  // Art. 109's rate a month (0134, BF-90): the rate field starts at the municipality's, read under the key every screen shares.
  const settings = useStaffQuery({
    queryKey: ['municipality-settings', tenant],
    queryFn: (tok) => getMunicipalitySettings(tenant, tok),
    tenant,
    base,
    token: draft.kind === 'fine' ? null : token,
    errorMessage: tLate('settingFailed'),
  });
  const settingRate = settings.data?.latePenaltyPercent ?? null;
  useEffect(() => {
    if (settingRate !== null) dispatch({ type: 'seedRate', rate: settingRate });
  }, [settingRate]);

  // Anything typed is something to lose; the reducer makes a new draft for every edit. Seeding the rate is not an edit:
  // a draft equal to the empty one with the setting's rate in it has nothing to lose.
  const pristine =
    draft === initial ||
    (settingRate !== null && JSON.stringify(draft) === JSON.stringify(claimReducer(initial, { type: 'seedRate', rate: settingRate })));
  const guard = useLeaveGuard(!pristine && !submitting);

  // «حسب فئة المساحة» (0098): the brackets carry the money, on a step of their own; there is no amount to type.
  const tiered = values.basis === 'TIERED_AREA';
  const steps: ClaimStep[] = claimSteps(draft);
  const lastStep = steps.length - 1;
  /**
   * A failed submit sends the clerk back to المراجعة.
   *
   * Without this a server rejection ("مبلغ كبير جداً") would be shown under
   * whichever step they had since navigated to, describing a field that is not
   * on screen.
   */
  useEffect(() => {
    if (error) setStepIndex(lastStep);
  }, [error, lastStep]);

  const set = (patch: Partial<NoticeDraft>) => {
    dispatch({ type: 'notice', patch });
    onEdit?.();
  };
  const setCharge = (patch: Partial<ChargeDraft>) => {
    dispatch({ type: 'charge', patch });
    onEdit?.();
  };
  const setFine = (patch: Partial<FineDraft>) => {
    dispatch({ type: 'fine', patch });
    onEdit?.();
  };

  /** The picked file, while it is the one the draft names. */
  const citizenId = draft.kind === 'fee' ? values.targetCitizenId : draft.kind === 'fine' ? draft.fine.citizenId : draft.charge.citizenId;
  const chosen = picked && picked.id === citizenId ? picked : undefined;
  const chargeWords: Record<ChargeField, string> = {
    citizenId: tCharge('errors.citizenId'),
    title: tCharge('errors.title'),
    amount: tCharge('errors.amount'),
    dueDate: tCharge('errors.dueDate'),
    latePenaltyPercent: tLate('rateInvalid'),
  };
  const fineWords: Record<FineField, string> = {
    citizenId: tFine('errors.citizenId'),
    violationTypeId: tFine('errors.violationTypeId'),
    amount: tFine('errors.amount'),
    referenceNumber: tFine('errors.referenceNumber'),
    referenceDate: tFine('errors.referenceDate'),
    // A date that is set and refused is one that has not come yet: the words say that, not «choose a date».
    violationDate: draft.kind === 'fine' && draft.fine.violationDate ? tFine('errors.violationDateAhead') : tFine('errors.violationDate'),
    reason: tFine('errors.reason'),
    unitId: tFine('errors.unitId'),
    propertyNumber: tFine('errors.propertyNumber'),
  };
  // «أنواع المخالفات»: read for a fine only, to name the type the review reads back.
  const fineTypes = useViolationTypes(tenant, base, draft.kind === 'fine' ? token : null, { errorMessage: tFine('typeFailed') });
  const fineTypeName =
    draft.kind === 'fine'
      ? (() => {
          const type = (fineTypes.data ?? []).find((candidate) => candidate.id === draft.fine.violationTypeId);
          return type ? violationTypeName(type, locale) : null;
        })()
      : null;
  const recurring = values.frequency !== 'ONCE';
  /** The sentence under «طريقة الاحتساب», by the draft's basis. */
  const readout = feeReadout(values);
  // «أنواع الرسوم» (BF-28): the active ones, read for a fee only (a charge has no type).
  const feeTypes = useFeeTypes(tenant, base, draft.kind === 'fee' ? token : null, { errorMessage: t('feeType.loadFailed') });
  const activeTypes = feeTypes.data ?? [];
  const pickedType = activeTypes.find((type) => type.id === values.feeTypeId) ?? null;
  const typeLines = feeTypeLines(pickedType);
  /** Picking a type fills the fields it knows; over fields the clerk edited, it asks first (BF-31). */
  const pickType = (id: string) => {
    const next = activeTypes.find((type) => type.id === id);
    if (!next || next.id === values.feeTypeId) return;
    const change = changeFeeType(values, pickedType, next);
    if (change.overwrites.length > 0) setPendingType({ type: next, ...change });
    else set(change.patch);
  };

  const issues = claimIssues(draft, chargeWords, fineWords);
  // A fee is refused in the schema's own (Arabic) words, the toast's included; the rate has its own, said in the page's language.
  if (issues.latePenaltyPercent) issues.latePenaltyPercent = tLate('rateInvalid');
  const stepIssues = (step: CheckedClaimStep): ClaimField[] => claimStepIssues(draft, step, issues);
  /** A field's refusal, once its step has been checked. */
  const fieldError = (field: ClaimField): string | undefined => (checked[claimStepOf(field)] ? issues[field] : undefined);
  const fieldErrorOfCharge = (field: ChargeField): string | undefined => fieldError(`charge.${field}`);
  const fieldErrorOfFine = (field: FineField): string | undefined => fieldError(`fine.${field}`);

  const current = steps[Math.min(stepIndex, lastStep)]!;
  const isLast = stepIndex === lastStep;
  // «أنواع الوحدات» (per-type brackets): every type, read only while the bracket table is on screen, for the table's unit-type menu.
  // The scope step reads the same list under the same key, so one read serves both.
  const bracketTypes = useUnitTypes(tenant, base, draft.kind === 'fee' && current === 'brackets' ? token : null, {
    includeInactive: true,
    errorMessage: tScope('types.failed'),
  });
  // A preview answers for the notice it was read for: leaving the review step drops it.
  useEffect(() => {
    if (current !== 'review') setPreview(null);
  }, [current]);
  // The button pressed may be gone with the step it was on; the heading says which step this is (A11Y-5).
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    stepHeading.current?.focus();
  }, [current]);
  // Every checked step passes: nothing to refuse outside TIERED_AREA's table, where none is sent.
  const stepsOk = claimReady(draft, issues);
  // «من يشمل الإشعار»: a scope that departs from the law is issued only once the clerk confirms it.
  const warnings = draft.kind === 'fee' ? noticeWarnings(values) : [];
  const scopeOk = warnings.length === 0 || values.scopeConfirmed;
  // An active notice that bills the same people for the same period (F11) is issued beside only once confirmed.
  const duplicatesOk = draft.kind !== 'fee' || (preview !== null && duplicatesConfirmed(values, preview.duplicates));
  // A fee is issued only once the preview has answered for it: the clerk has seen what it raises.
  const canSubmit = stepsOk && scopeOk && duplicatesOk;
  const billsNobody = draft.kind === 'fee' && preview !== null && preview.billedCitizens === 0 && preview.sharedBills === 0;

  /** «التالي»: on to the next step, or the step's refusals shown and the focus on the first. */
  const advance = () => {
    if (current === 'review') return;
    const step = current;
    const refused = stepIssues(step);
    if (refused.length === 0) {
      goTo(stepIndex + 1);
      return;
    }
    setChecked((previous) => ({ ...previous, [step]: true }));
    // Every bracket shows its problems now, not only the ones the focus has left.
    if (refused.includes('matrixBrackets')) dispatch({ type: 'touchBrackets' });
    const first = refused[0]!;
    /*
      Said at the foot of the screen, as a toast that never takes the focus
      (A11Y-5), and not under the field: the user's decision (2026-10-27),
      FRM-2's exception for this wizard. The field keeps its mark once the
      toast has closed — a red label (`Field`'s `errorElsewhere`) or a red
      border on a bracket cell — and its message for a screen reader. The same
      refusal pressed again while its toast is up is not stacked a second time.
    */
    const said = refused.map((field) => issues[field]).join('\n');
    const now = Date.now();
    if (lastRefusal.current?.said !== said || now - lastRefusal.current.at > REFUSAL_TOAST_MS) {
      lastRefusal.current = { said, at: now };
      toast.warning(issues[first]!, {
        description: refused.length > 1 ? t('refused.more', { count: refused.length - 1 }) : undefined,
        duration: REFUSAL_TOAST_MS,
      });
    }
    const id = first === 'matrixBrackets' ? firstBracketFieldId(values) : FIELD_ID[first];
    // After the paint that shows the message, so the field is read with it.
    if (id) requestAnimationFrame(() => document.getElementById(id)?.focus());
  };

  const issue = () => {
    if (billsNobody) {
      setConfirmZero(true);
      return;
    }
    void onSubmit(draft);
  };

  return (
    // No `overflow-clip` or `-hidden`: a date field's calendar opens inside this card and a clip cut it off at the
    // card's bottom edge. Neither is needed for the corners: the one full-width fill, the pinned actions' bar, is
    // rounded itself, and a scroll container would take the sticky figures and the bar away from the page's scroll.
    <div className="w-full rounded-lg border bg-card">
      <div className="border-b p-4 sm:px-6">
        <Stepper
          label={t('stepsLabel')}
          index={stepIndex}
          steps={steps.map((step) => ({ id: step, title: t(`steps.${step}`) }))}
          onSelect={(next) => goTo(Math.min(next, stepIndex))}
        />
      </div>

      <div className="space-y-5 p-4 sm:p-6">
        {/* Read when the focus lands on it; the stepper above already shows the same to the eye. */}
        <h2 ref={stepHeading} tabIndex={-1} className="sr-only">
          {t('stepHeading', { step: stepIndex + 1, total: steps.length, title: t(`steps.${current}`) })}
        </h2>

        {/* The primitive CTL-12 asked for, in place of this file's hand-rolled banner. */}
        {error ? (
          <Alert variant="destructive" live="alert">
            {error}
          </Alert>
        ) : null}

        {/*
          Keyed by the step, so the one that arrives fades in (MOT-2, MOT-4):
          opacity only, 150ms, cut to nothing under reduced motion (MOT-6). A
          slide would say the steps are places side by side; they are a sequence.
        */}
        <div key={current} className="space-y-5 duration-150 ease-out animate-in fade-in-0">
          {current === 'details' ? (
            // Two questions, each a row (`FormSection`): what is charged, then when it falls due and how it is paid.
            <div className="divide-y">
              <FormSection title={t('sections.fee.title')} description={t('sections.fee.hint')}>
                {/*
                  «نوع الرسم» (BF-28, BF-31): the catalogue's entry, which fills the title, the basis, who pays and the
                  frequency, all but the last still the clerk's to change. Optional here: the notice names its type on the
                  wire in BF-29, and a notice for a type nobody has added yet must still be issued. Its legal basis is a
                  line under it, derived from the type (`feeTypeLines`), not a hint `Field` would leave out.
                */}
                <Field label={t('feeType.label')} htmlFor="fee-type">
                  {feeTypes.loading ? (
                    <Skeleton className="h-10 w-full" />
                  ) : (
                    <Select value={values.feeTypeId} onValueChange={pickType} disabled={activeTypes.length === 0}>
                      <SelectTrigger id="fee-type">
                        <SelectValue placeholder={t('feeType.placeholder')} />
                      </SelectTrigger>
                      <SelectContent>
                        {activeTypes.map((type) => (
                          <SelectItem key={type.id} value={type.id}>
                            {feeTypeName(type, locale)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
                {feeTypes.error ? (
                  <p className="text-sm text-muted-foreground" data-readout="feeTypeFailed">
                    {feeTypes.error}
                  </p>
                ) : !feeTypes.loading && activeTypes.length === 0 ? (
                  <p className="text-sm text-muted-foreground" data-readout="feeTypeNone">
                    {t('feeType.none')}
                  </p>
                ) : null}
                {typeLines.legalBasis ? (
                  <p className="text-sm text-muted-foreground" data-readout="legalBasis">
                    {t('feeType.legalBasis', { basis: typeLines.legalBasis })}
                  </p>
                ) : null}

                <Field label={t('billTitle')} htmlFor="fee-title" required error={fieldError('title')} errorElsewhere>
                  <BillTypeSelect
                    id="fee-title"
                    locale={locale}
                    value={values.title}
                    onChange={(title) => set({ title })}
                    existingTitles={existingTitles}
                    placeholder={t('titlePlaceholder')}
                  />
                </Field>

                {/* `grid-cols-1`, not the implicit `auto` track, which grows to its widest content and runs past a phone. */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label={t('basis')} htmlFor="fee-basis" required>
                    <Select value={values.basis} onValueChange={(next) => set({ basis: next as FeeBasis })}>
                      <SelectTrigger id="fee-basis">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FEE_BASIS.map((option) => (
                          <SelectItem key={option} value={option}>
                            {labels.feeBasis[option]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>

                  {tiered ? (
                    // No amount here: the next step's table carries the money. Set where the amount would be.
                    <p className="flex items-center gap-2 rounded-md bg-muted/40 p-3 text-sm text-muted-foreground sm:self-end">
                      <Table2 className="size-4 shrink-0" aria-hidden />
                      {t('tieredNext')}
                    </p>
                  ) : (
                    <Field
                      label={t('amount', { basis: values.basis })}
                      htmlFor="fee-amount"
                      required
                      error={fieldError('amount')}
                      errorElsewhere
                    >
                      <CurrencyInput
                        id="fee-amount"
                        unit={t('lbp')}
                        placeholder="500,000"
                        value={values.amount}
                        invalid={Boolean(fieldError('amount'))}
                        // At both breakpoints: `Input`'s `sm:text-sm` wins from 640px otherwise (PRIM-25).
                        inputClassName="text-lg font-semibold sm:text-lg"
                        onChange={(raw) => set({ amount: formatTypedAmount(raw, 0) })}
                      />
                    </Field>
                  )}
                </div>

                {/*
                  What one charge is per, as a sentence that follows the choice (`feeReadout`). Not a hint under
                  the control, which `Field` leaves out by decision: it is derived from the draft and changes with
                  it, so it is announced when it does.
                */}
                <p className="text-sm text-muted-foreground" aria-live="polite" data-readout="count">
                  {t(`readout.count.${readout.count}`)}
                </p>
              </FormSection>

              <FormSection title={t('sections.schedule.title')} description={t('sections.schedule.hint')}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field label={t('dueDate')} htmlFor="fee-due" required error={fieldError('dueDate')} errorElsewhere>
                    <DatePicker
                      id="fee-due"
                      value={values.dueDate}
                      onChange={(dueDate) => set({ dueDate })}
                      locale={locale === 'en' ? 'en' : 'ar'}
                    />
                  </Field>

                  <Field label={t('frequency')} htmlFor="fee-frequency" required>
                    {/* A typed notice bills on its type's frequency: the server refuses any other, so it is not asked. */}
                    <Select
                      value={values.frequency}
                      onValueChange={(next) => set({ frequency: next as FeeFrequency })}
                      // A type fixes it (S5): «once per fee type per period» has one meaning only if a type has one frequency.
                      disabled={typeLines.frequencyFixed}
                    >
                      <SelectTrigger id="fee-frequency">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FEE_FREQUENCY.map((option) => (
                          <SelectItem key={option} value={option}>
                            {labels.feeFrequency[option]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
                {typeLines.frequencyFixed ? (
                  <p className="text-sm text-muted-foreground" data-readout="frequency">
                    {t('feeType.frequencyFixed')}
                  </p>
                ) : null}

                <LatePenaltyFields
                  choice={values}
                  set={set}
                  idPrefix="fee"
                  lockedBy={typeLines.penaltyLockedOff && pickedType ? feeTypeName(pickedType, locale) : null}
                  // The schema words its refusal in Arabic; the step says it in the page's language.
                  rateError={fieldError('latePenaltyPercent')}
                />

                {/* Kept with the notice: part of it, so asked with it rather than with who it reaches. */}
                <Field label={t('instructions')} htmlFor="fee-instructions" error={fieldError('instructions')} errorElsewhere>
                  <Textarea
                    id="fee-instructions"
                    rows={3}
                    value={values.instructions}
                    onChange={(event) => set({ instructions: event.target.value })}
                  />
                </Field>
              </FormSection>
            </div>
          ) : null}

          {current === 'brackets' ? (
            <section aria-labelledby="fee-brackets-title" className="space-y-3">
              <h3 id="fee-brackets-title" className="text-base font-semibold">
                {tMatrix('field')} <span className="text-destructive" aria-hidden>*</span>
              </h3>
              <TieredMatrixEditor
                value={values.matrixBrackets}
                onChange={(matrixBrackets) => set({ matrixBrackets })}
                locale={locale}
                unitTypes={bracketTypes.data ?? []}
                showErrors={checked.brackets}
              />
            </section>
          ) : null}

          {current === 'target' ? (
            <>
              {/* Who first, then «من يشمل الإشعار» (0100): حالة الوحدة، نوع الإقامة، نوع العقار — in that order. */}
              <div className="divide-y">
                <FormSection title={t('target')} required>
                  <div role="radiogroup" aria-label={t('target')} className="grid gap-3 sm:grid-cols-2">
                    {(['ALL', 'INDIVIDUAL'] as const).map((option) => (
                      <ChoiceCard
                        key={option}
                        name="fee-target"
                        value={option}
                        checked={values.audience === option}
                        onChange={(next) => set({ audience: next as NoticeDraft['audience'], targetCitizenId: '' })}
                        title={t(`audience.${option}.title`)}
                        description={t(`audience.${option}.hint`)}
                        icon={AUDIENCE_ICON[option]}
                      />
                    ))}
                  </div>

                  {values.audience === 'INDIVIDUAL' ? (
                    <Field
                      label={t('citizen')}
                      htmlFor="fee-citizen"
                      required
                      error={fieldError('targetCitizenId')}
                      errorElsewhere
                      // A name and a reference read in a line: the section's width only puts the answer far from the box.
                      className="md:max-w-xl"
                    >
                      <CitizenPicker
                        id="fee-citizen"
                        tenant={tenant}
                        token={token}
                        value={chosen ?? null}
                        onChange={(citizen) => {
                          setPicked(citizen);
                          // Another person is another file: the units chosen from the last one are not carried over (BF-25).
                          set({ targetCitizenId: citizen?.id ?? '', unitIds: null });
                        }}
                      />
                    </Field>
                  ) : null}

                  {values.audience === 'INDIVIDUAL' && values.targetCitizenId ? (
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-muted-foreground">{tScope('units.legend')}</p>
                      <PersonUnits
                        tenant={tenant}
                        base={base}
                        token={token}
                        citizenId={values.targetCitizenId}
                        unitIds={values.unitIds}
                        onChange={(unitIds) => set({ unitIds })}
                        locale={locale}
                        error={fieldError('unitIds')}
                      />
                    </div>
                  ) : null}
                </FormSection>

                <NoticeScopeFields
                  values={values}
                  set={set}
                  locale={locale}
                  fieldError={fieldError}
                  tenant={tenant}
                  base={base}
                  token={token}
                />
              </div>

              {/* What this scope departs from in the law, said as it is ticked; the review asks to confirm it. */}
              <ScopeWarnings values={values} locale={locale} />

              {/* How many people and units the notice reaches now: a light read, debounced, never a gate (BF-32). */}
              <ScopeReach values={values} tenant={tenant} base={base} token={token} />
            </>
          ) : null}

          {current === 'charge' && draft.kind === 'charge' ? (
            <ChargeFields
              charge={draft.charge}
              set={setCharge}
              tenant={tenant}
              token={token}
              locale={locale}
              chosen={chosen ?? null}
              onPick={setPicked}
              existingTitles={existingTitles}
              fieldError={fieldErrorOfCharge}
            />
          ) : null}

          {current === 'fine' && draft.kind === 'fine' ? (
            <FineFields
              fine={draft.fine}
              set={setFine}
              tenant={tenant}
              base={base}
              token={token}
              locale={locale}
              chosen={chosen ?? null}
              onPick={setPicked}
              fieldError={fieldErrorOfFine}
            />
          ) : null}

          {current === 'review' && draft.kind === 'fee' ? (
            // Read back as rows, with what it raises pinned over them and the confirmation last (`NoticeReview`).
            <NoticeReview
              values={values}
              set={set}
              locale={locale}
              tenant={tenant}
              base={base}
              token={token}
              chosen={chosen}
              feeTypeName={pickedType ? feeTypeName(pickedType, locale) : undefined}
              ready={stepsOk}
              onPreview={onPreview}
              onEdit={(step) => goTo(steps.indexOf(step))}
            />
          ) : null}

          {current === 'review' && draft.kind === 'charge' ? (
            <ChargeReview charge={draft.charge} chosen={chosen ?? null} onEdit={() => goTo(steps.indexOf('charge'))} />
          ) : null}

          {current === 'review' && draft.kind === 'fine' ? (
            <FineReview fine={draft.fine} chosen={chosen ?? null} typeName={fineTypeName} onEdit={() => goTo(steps.indexOf('fine'))} />
          ) : null}
        </div>
      </div>

      {/*
        Pinned to the foot of the page's scroll while the step runs past it —
        the scope's boxes, a town's preview — so the way on is never a scroll
        away; at the card's foot otherwise. Clear of a phone's home indicator.
      */}
      <div className="sticky bottom-0 z-10 flex flex-row items-center justify-between gap-2 rounded-b-lg border-t bg-card px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
        {stepIndex === 0 ? (
          <Button asChild variant="ghost">
            <Link href={backHref}>{t('cancel')}</Link>
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => goTo(stepIndex - 1)} disabled={submitting}>
            {/* Back points back: drawn for LTR, flipped in Arabic, and «التالي» below takes the opposite arrow (RTL-3). */}
            <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
            {t('back')}
          </Button>
        )}

        {isLast ? (
          <Button disabled={!canSubmit || submitting} onClick={issue}>
            {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" aria-hidden />}
            {draft.kind === 'fine' ? tFine('record') : t('issue')}
          </Button>
        ) : (
          <Button onClick={advance}>
            {t('next')}
            <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmZero}
        onOpenChange={setConfirmZero}
        title={t('zero.title')}
        description={t('zero.body', { recurring: String(recurring) })}
        confirmLabel={t('zero.confirm')}
        cancelLabel={t('zero.cancel')}
        destructive={false}
        onConfirm={() => onSubmit(draft)}
      />

      <ConfirmDialog
        open={pendingType !== null}
        onOpenChange={(open) => {
          if (!open) setPendingType(null);
        }}
        title={t('feeType.switch.title')}
        description={
          pendingType
            ? t('feeType.switch.description', {
                type: feeTypeName(pendingType.type, locale),
                fields: pendingType.overwrites.map((field) => t(`feeType.switch.fields.${field}`)).join(tCommon('listSeparator')),
              })
            : ''
        }
        confirmLabel={t('feeType.switch.confirm')}
        cancelLabel={t('feeType.switch.cancel')}
        destructive={false}
        onConfirm={() => {
          if (pendingType) set(pendingType.patch);
          setPendingType(null);
        }}
      />

      <ConfirmDialog
        open={guard.pendingHref !== null}
        onOpenChange={(open) => {
          if (!open) guard.stay();
        }}
        title={t('leave.title')}
        description={t('leave.body')}
        confirmLabel={t('leave.confirm')}
        cancelLabel={t('leave.cancel')}
        onConfirm={guard.leave}
      />
    </div>
  );
}

/**
 * The steps across the card's width, each joined to the next by a rule that
 * fills the space between them. Below `sm` only the current step keeps its
 * title on screen, the others their number; the titles stay in the
 * accessibility tree, so every button is still named.
 */
function Stepper({
  label,
  index,
  steps,
  onSelect,
}: {
  label: string;
  index: number;
  steps: Array<{ id: ClaimStep; title: string }>;
  onSelect: (index: number) => void;
}) {
  return (
    <ol className="flex items-center gap-2" aria-label={label}>
      {steps.map((step, position) => {
        const isActive = position === index;
        // Behind is done: «التالي» moves on only from a step the schema takes.
        const done = position < index;
        const last = position === steps.length - 1;

        return (
          <li
            key={step.id}
            className={cn(
              'flex min-w-0 items-center gap-2',
              // On a phone the current step takes the room its title needs; from `sm` the rules share it.
              isActive ? 'flex-1' : 'shrink-0',
              last ? 'sm:flex-none' : 'sm:flex-1',
            )}
          >
            <button
              type="button"
              onClick={() => onSelect(position)}
              disabled={position > index}
              aria-current={isActive ? 'step' : undefined}
              className={cn(
                'flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm transition-colors coarse:min-h-touch',
                position <= index ? 'hover:bg-accent' : 'cursor-default',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ring-1',
                  isActive
                    ? 'bg-primary text-primary-foreground ring-primary'
                    : done
                      ? 'bg-success/10 text-success ring-success/40'
                      : 'bg-muted text-muted-foreground ring-border',
                )}
              >
                {/* Latin digits in both locales, as every other figure on the screen (TYP-4). */}
                {done ? <Check className="size-3.5" /> : position + 1}
              </span>
              <span
                className={cn(
                  'truncate font-medium',
                  isActive ? 'text-foreground' : 'sr-only text-muted-foreground sm:not-sr-only',
                )}
              >
                {step.title}
              </span>
            </button>
            {last ? null : (
              <span aria-hidden className={cn('h-px min-w-3 flex-1', done ? 'bg-primary/40' : 'bg-border')} />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The wizard's frame while the session and the titles in use are read: the
 * stepper, the details step's rows and the actions, where they will be, so
 * nothing moves when the form arrives.
 */
export function ClaimFormSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className="w-full rounded-lg border bg-card">
      <span className="sr-only">{label}</span>
      <div className="flex items-center gap-2 border-b p-4 sm:px-6" aria-hidden>
        {[0, 1, 2].map((step) => (
          <Fragment key={step}>
            <Skeleton className="size-6 shrink-0 rounded-full" />
            <Skeleton className="hidden h-4 w-20 shrink-0 sm:block" />
            {step < 2 ? <Skeleton className="h-px min-w-3 flex-1" /> : null}
          </Fragment>
        ))}
      </div>
      {/* The details step's two rows as `FormSection` draws them: a heading and its line, then the fields. */}
      <div className="divide-y p-4 sm:p-6" aria-hidden>
        {[3, 3].map((fields, row) => (
          <div
            key={row}
            className="grid grid-cols-1 gap-x-10 gap-y-4 py-6 first:pt-0 last:pb-0 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]"
          >
            <div className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-40" />
            </div>
            <div className="grid max-w-4xl grid-cols-1 gap-4 sm:grid-cols-2">
              {Array.from({ length: fields }, (_, field) => (
                <div key={field} className={cn('space-y-2', field === 0 && 'sm:col-span-2')}>
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-10 w-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t p-4 sm:px-6" aria-hidden>
        <Skeleton className="h-10 w-20" />
        <Skeleton className="h-10 w-28" />
      </div>
    </div>
  );
}
