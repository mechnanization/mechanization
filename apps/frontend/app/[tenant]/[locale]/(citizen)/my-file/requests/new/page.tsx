'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import {
  getLabels,
  REQUEST_ATTACHMENTS_MAX,
  submitOnlineFormRequestSchema,
  type ApplicantCapacity,
  type OfferedRequestForm,
  type RequestAnswerIssueCode,
  type RequestAttachmentType,
} from '@mechanization/shared-schemas';
import { PortalFeatureGuard } from '@/lib/portal-features';
import { ApiRequestError, getMySummary, logApiError, type CitizenProfileProperty } from '@/lib/api-client';
import { compressPaper } from '@/lib/image-compression';
import {
  answerIssues,
  answersToSend,
  blockedFields,
  firstMissingStep,
  hasIdentityQuestion,
  issuesOfRefusal,
  stepsFor,
  typedFields,
  copiedFields,
  unansweredPapers,
  type AnswerInput,
  type FillStep,
} from '@/lib/request-form-fill';
import { getMyOfferedForms } from '@/lib/request-forms-api';
import { attachmentProblem, REQUEST_ATTACHMENT_MAX_MB } from '@/lib/request-attachments';
import {
  heldInDoubt,
  heldKey,
  keyIsSpent,
  markInDoubt,
  newRequestId,
  outcomeInDoubt,
  spendKey,
  type KeyScope,
} from '@/lib/request-id';
import {
  submitMyRequest,
  uploadMyRequestAttachment,
} from '@/lib/requests-api';
import { param } from '@/lib/url-state';
import { useCitizenSession } from '@/lib/use-citizen-session';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';
import { AnswerFields } from '@/components/request-forms/form-renderer';
import { PapersStep, type Paper } from '@/components/citizen/request-wizard/papers-step';
import { PropertyStep } from '@/components/citizen/request-wizard/property-step';
import { ReviewStep } from '@/components/citizen/request-wizard/review-step';
import { TypeStep } from '@/components/citizen/request-wizard/type-step';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const ALL_STEPS = ['type', 'property', 'answers', 'papers', 'review'] as const satisfies readonly FillStep[];
const URL_STATE = { step: param.oneOf(ALL_STEPS, 'type') };

/** The card's tenancy, read as the capacity the citizen most likely asks in. */
const CAPACITY_FROM_OCCUPANCY: Partial<Record<string, ApplicantCapacity>> = {
  OWNER: 'OWNER',
  TENANT: 'TENANT',
  FREE_OCCUPANT: 'FREE_OCCUPANT',
};

/** What the first step chooses: a form the manager defined (open decisions §29 F1: there are no built-in types). */
type Choice = { kind: 'form'; id: string } | null;

/**
 * «طلب جديد» — a citizen asks the municipality for a paper online (open
 * decisions §20 D8): what they need, for which of their properties and in what
 * capacity, with a copy of their identity card (D2), in a few steps.
 *
 * What they need is one of the built-in types or one of the forms the manager
 * defined (open decisions §29). A form has the steps it needs: «العقار» only when
 * it asks the card, the capacity or the purpose, «الأجوبة» for its questions
 * (those copied from the file are shown, never asked, F4), «المستندات» always,
 * because every online request carries an identity copy (F12), then «المراجعة».
 *
 * The step is in the URL, so the phone's back button walks back through them;
 * what was chosen lives only in this page's memory and never in storage — an
 * identity photo does not belong in a browser's storage on a shared phone. A
 * reload starts again from the first step that is missing its answer.
 *
 * The request is filed first, then the papers sent one at a time (photos shrunk
 * first, `compressPaper`); the citizen lands on the request's own page, which
 * says where to pay the fee (the municipality's cash office while online payment
 * is paused, `lib/online-payment.ts`) and where a paper that failed can be added
 * again. The retry
 * key is held under `request:mine:<citizenId>`, so a lost answer and a second press file
 * the request once.
 */
function NewMyRequestPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string }>;
}) {
  const { tenant, locale } = use(params);
  const base = `/${tenant}/${locale}`;
  const t = useTranslations('citizenRequests.wizard');
  const labels = getLabels(locale);
  const router = useRouter();
  const { token, citizenId, endIfSignedOut } = useCitizenSession(tenant, base);
  /** One retry key per citizen (`lib/request-id.ts`): a shared phone changes hands. */
  const scope: KeyScope = `request:mine:${citizenId ?? ''}`;
  const [{ step: urlStep }] = useUrlState(URL_STATE);

  const [forms, setForms] = useState<OfferedRequestForm[] | null>(null);
  const [properties, setProperties] = useState<CitizenProfileProperty[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [choice, setChoice] = useState<Choice>(null);
  const [propertyEntryId, setPropertyEntryId] = useState('');
  const [buildingUnitId, setBuildingUnitId] = useState('');
  const [capacity, setCapacity] = useState<ApplicantCapacity | ''>('');
  const [purpose, setPurpose] = useState('');
  const [answers, setAnswers] = useState<Record<string, AnswerInput | undefined>>({});
  const [refusedIssues, setRefusedIssues] = useState<Record<string, RequestAnswerIssueCode>>({});
  const [showIssues, setShowIssues] = useState(false);
  const [papers, setPapers] = useState<Paper[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [paperError, setPaperError] = useState<string | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [sending, setSending] = useState<'filing' | 'papers' | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!token) return;
      try {
        const [offeredForms, summary] = await Promise.all([
          getMyOfferedForms(tenant, token, signal),
          getMySummary(tenant, token),
        ]);
        if (signal?.aborted) return;
        setForms(offeredForms);
        // A card whose tenancy ended is history: nothing to certify on it.
        setProperties(summary.properties.filter((card) => !card.endedAt));
        setLoadError(null);
      } catch (caught) {
        if (signal?.aborted) return;
        logApiError(caught);
        if (endIfSignedOut(caught)) return;
        setLoadError(t('loadError'));
      }
    },
    [tenant, token, endIfSignedOut, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const chosenForm = choice?.kind === 'form' ? (forms?.find((form) => form.id === choice.id) ?? null) : null;
  const steps = useMemo(() => stepsFor(chosenForm), [chosenForm]);

  // What the chosen thing asks of the person.
  const needsProperty = chosenForm ? chosenForm.propertyMode === 'REQUIRED' : false;
  const asksProperty = chosenForm ? chosenForm.propertyMode !== 'NONE' : true;
  const asksCapacity = chosenForm ? chosenForm.askCapacity : true;
  const asksPurpose = chosenForm ? chosenForm.askPurpose : true;
  const fee = chosenForm ? chosenForm.feeAmount : 0;

  const property = properties?.find((card) => card.id === propertyEntryId);
  const units = (property?.units ?? []).filter((unit) => !unit.endedAt);

  // The identity copy every online request carries (D2, F12): a form's own question stands in for the standard one.
  const ownIdentity = chosenForm ? hasIdentityQuestion(chosenForm) : false;
  const identity = papers.find((paper) => paper.type === 'IDENTITY' && !paper.fieldKey);
  const identityMissing = ownIdentity ? false : !identity;
  const blocked = chosenForm ? blockedFields(chosenForm) : [];
  const issues = chosenForm ? answerIssues(chosenForm, answers) : {};
  const missingFilePapers = chosenForm ? unansweredPapers(chosenForm, papers.map((paper) => paper.fieldKey)) : [];

  /** The first step whose answer is missing; `review` when every step has one. */
  const firstMissing = firstMissingStep({
    steps,
    chosen: choice !== null,
    needsProperty,
    hasProperty: propertyEntryId !== '',
    capacityMissing: asksCapacity && !capacity,
    answersMissing: Object.keys(issues).length > 0,
    blocked: blocked.length > 0,
    papersMissing: identityMissing || missingFilePapers.length > 0,
  });

  /*
    A reload, or an address typed straight to a later step, has nothing chosen:
    the page shows the first unanswered step, whatever the address says, and
    then puts the address right. Shown from state rather than waiting on the
    address: a `replaceState` made while the page mounts can run before the
    router listens for it, and the screen stayed on the empty later step.
  */
  const beyond = (a: FillStep, b: FillStep) => ALL_STEPS.indexOf(a) > ALL_STEPS.indexOf(b);
  const step: FillStep = beyond(urlStep, firstMissing) || !steps.includes(urlStep) ? (steps.includes(firstMissing) ? firstMissing : 'type') : urlStep;
  useEffect(() => {
    if (step !== urlStep) window.history.replaceState(null, '', `${window.location.pathname}?step=${step}`);
  }, [step, urlStep]);

  const goTo = (next: FillStep) => {
    setStepError(null);
    window.history.pushState(null, '', `${window.location.pathname}?step=${next}`);
    window.scrollTo({ top: 0 });
  };

  const forward = () => {
    if (step === 'type') {
      if (!choice) return setStepError(t('required.type'));
      if (blocked.length > 0) return setStepError(t('required.fileComplete'));
    }
    if (step === 'property') {
      if (needsProperty && !propertyEntryId) return setStepError(t('required.property'));
      if (asksCapacity && !capacity) return setStepError(t('required.capacity'));
    }
    if (step === 'answers' && Object.keys(issues).length > 0) {
      setShowIssues(true);
      return setStepError(t('required.answers'));
    }
    if (step === 'papers') {
      if (identityMissing) return setStepError(t('required.identity'));
      if (missingFilePapers.length > 0) {
        setShowIssues(true);
        return setStepError(t('required.papers'));
      }
    }
    const next = steps[steps.indexOf(step) + 1];
    if (next) goTo(next);
  };

  const pickProperty = (id: string) => {
    setPropertyEntryId(id);
    setBuildingUnitId('');
    const card = properties?.find((entry) => entry.id === id);
    const suggested = card ? CAPACITY_FROM_OCCUPANCY[card.occupancyType] : undefined;
    if (suggested && !capacity) setCapacity(suggested);
    setStepError(null);
  };

  const propertyLabel = (card: CitizenProfileProperty): string =>
    (labels.propertyType as Record<string, string>)[card.propertyType] ?? card.propertyType;

  /** Another choice is another request: what was answered for the last one does not follow. */
  const choose = (next: Choice) => {
    setChoice(next);
    setAnswers({});
    setRefusedIssues({});
    setShowIssues(false);
    setPapers([]);
    setStepError(null);
  };

  // ── papers ────────────────────────────────────────────────────────────────────

  const addPapers = async (files: File[], type?: RequestAttachmentType, fieldKey?: string) => {
    setPaperError(null);
    setPreparing(true);
    try {
      const accepted: Paper[] = [];
      for (const picked of files) {
        if (papers.length + accepted.length >= REQUEST_ATTACHMENTS_MAX) {
          setPaperError(t('papersFull', { max: REQUEST_ATTACHMENTS_MAX }));
          break;
        }
        // Shrunk first, then judged: a 6 MB phone photo is a 400 KB paper once shrunk.
        const file = await compressPaper(picked);
        const problem = attachmentProblem(file);
        if (problem) {
          setPaperError(t(`fileProblem.${problem}`, { name: picked.name, max: REQUEST_ATTACHMENT_MAX_MB }));
          continue;
        }
        accepted.push({ key: newRequestId(), file, type: type ?? 'OTHER', ...(fieldKey ? { fieldKey } : {}) });
      }
      if (accepted.length) {
        setPapers((current) =>
          // One identity copy: a new one replaces the old.
          type === 'IDENTITY' && !fieldKey
            ? [...current.filter((paper) => !(paper.type === 'IDENTITY' && !paper.fieldKey)), ...accepted]
            : [...current, ...accepted],
        );
        setStepError(null);
      }
    } finally {
      setPreparing(false);
    }
  };

  const removePaper = (key: string) => setPapers((current) => current.filter((paper) => paper.key !== key));

  // ── sending ───────────────────────────────────────────────────────────────────

  const send = async () => {
    if (inFlight.current || !token || !citizenId) return;
    setSendError(null);
    if (!chosenForm) {
      goTo('type');
      return;
    }
    const parsed = submitOnlineFormRequestSchema.safeParse({
          formId: chosenForm.id,
          formVersionId: chosenForm.versionId,
          answers: answersToSend(chosenForm, answers),
          applicantCapacity: asksCapacity ? capacity || undefined : undefined,
          propertyEntryId: asksProperty ? propertyEntryId || undefined : undefined,
          buildingUnitId: asksProperty ? buildingUnitId || undefined : undefined,
          purpose: asksPurpose ? purpose : undefined,
          clientRequestId: heldKey(tenant, scope),
        });
    if (!parsed.success) {
      goTo(firstMissing === 'review' ? 'property' : firstMissing);
      return;
    }

    inFlight.current = true;
    setSending('filing');
    let id: string;
    try {
      id = (await submitMyRequest(tenant, token, parsed.data)).id;
    } catch (caught) {
      logApiError(caught);
      if (endIfSignedOut(caught)) return;
      if (keyIsSpent(caught)) spendKey(tenant, scope);
      else if (outcomeInDoubt(caught)) markInDoubt(tenant, scope);
      // A refusal of the answers goes back to the question it names (the server judged what the screen could not).
      if (caught instanceof ApiRequestError && caught.code === 'REQUEST_ANSWERS_INVALID') {
        const named = issuesOfRefusal(caught.payload.details);
        if (Object.keys(named).length > 0) {
          setRefusedIssues(named);
          setShowIssues(true);
          goTo('answers');
        }
      }
      setSendError(caught instanceof Error && caught.message ? caught.message : t('sendFailed'));
      inFlight.current = false;
      setSending(null);
      return;
    }
    spendKey(tenant, scope);

    // The identity copy first: it is what the fee waits for (D2).
    setSending('papers');
    const ordered = [...papers].sort((a, b) => Number(b.type === 'IDENTITY') - Number(a.type === 'IDENTITY'));
    let failed = 0;
    for (const paper of ordered) {
      try {
        await uploadMyRequestAttachment(
          tenant,
          token,
          paper.fieldKey
            ? { id, fieldKey: paper.fieldKey, file: paper.file, fileName: paper.file.name }
            : { id, type: paper.type, file: paper.file, fileName: paper.file.name },
        );
      } catch (caught) {
        logApiError(caught);
        failed += 1;
      }
    }
    router.replace(`${base}/my-file/requests/${id}?filed=1${failed ? `&failed=${failed}` : ''}`);
  };

  if (!token) return null;

  const busy = sending !== null;
  const retrying = heldInDoubt(tenant, scope);
  const nothingOffered = forms !== null && forms.length === 0;
  const shownIssues: Record<string, RequestAnswerIssueCode | undefined> = showIssues ? { ...issues, ...refusedIssues } : refusedIssues;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
      </div>

      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }} aria-label={t('stepsLabel')}>
        {steps.map((name, index) => {
          const current = name === step;
          const done = steps.indexOf(step) > index;
          return (
            <li key={name} aria-current={current ? 'step' : undefined} className="space-y-1.5">
              <span
                aria-hidden
                className={cn('block h-1 rounded-full', current || done ? 'bg-primary' : 'bg-muted')}
              />
              <span className={cn('block text-xs', current ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                {t('stepCount', { index: index + 1, total: steps.length })}
                <span className="hidden sm:inline"> · {t(`steps.${name}`)}</span>
              </span>
            </li>
          );
        })}
      </ol>

      <Card>
        <CardContent className="space-y-5 p-4 sm:p-6">
          <h2 className="text-lg font-semibold">{t(`steps.${step}`)}</h2>

          {loadError ? (
            <div className="space-y-3">
              <Alert variant="destructive" live="alert">
                {loadError}
              </Alert>
              <Button type="button" variant="outline" onClick={() => void load()}>
                {t('retry')}
              </Button>
            </div>
          ) : !forms || !properties ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : nothingOffered ? (
            <Alert variant="info">{t('noTypes')}</Alert>
          ) : step === 'type' ? (
            <TypeStep
              t={t}
              locale={locale}
              forms={forms}
              chosenId={choice?.kind === 'form' ? choice.id : null}
              choose={choose}
              blocked={blocked}
            />
          ) : step === 'property' ? (
            <PropertyStep
              t={t}
              locale={locale}
              asksProperty={asksProperty}
              needsProperty={needsProperty}
              properties={properties}
              propertyEntryId={propertyEntryId}
              pickProperty={pickProperty}
              propertyLabel={propertyLabel}
              property={property}
              units={units}
              buildingUnitId={buildingUnitId}
              setBuildingUnitId={setBuildingUnitId}
              asksCapacity={asksCapacity}
              capacity={capacity}
              setCapacity={setCapacity}
              setStepError={setStepError}
              asksPurpose={asksPurpose}
              purpose={purpose}
              setPurpose={setPurpose}
            />
          ) : step === 'answers' && chosenForm ? (
            <AnswerFields
              fields={[...typedFields(chosenForm), ...copiedFields(chosenForm)].sort((a, b) => a.position - b.position)}
              values={answers}
              issues={shownIssues}
              locale={locale}
              disabled={busy}
              idPrefix="request-answer"
              onChange={(key, value) => {
                setAnswers((current) => ({ ...current, [key]: value }));
                setRefusedIssues((current) => {
                  if (!(key in current)) return current;
                  const { [key]: _gone, ...rest } = current;
                  return rest;
                });
                setStepError(null);
              }}
            />
          ) : step === 'papers' ? (
            <PapersStep
              t={t}
              locale={locale}
              chosenForm={chosenForm}
              papers={papers}
              setPapers={setPapers}
              identity={identity}
              ownIdentity={ownIdentity}
              preparing={preparing}
              paperError={paperError}
              showIssues={showIssues}
              missingFilePapers={missingFilePapers}
              addPapers={addPapers}
              removePaper={removePaper}
            />
          ) : (
            <ReviewStep
              t={t}
              locale={locale}
              chosenForm={chosenForm}
              asksProperty={asksProperty}
              property={property}
              propertyLabel={propertyLabel}
              asksCapacity={asksCapacity}
              capacity={capacity}
              papers={papers}
              fee={fee}
              retrying={retrying}
              sendError={sendError}
            />
          )}

          {stepError ? (
            <p role="alert" className="text-sm text-destructive">
              {stepError}
            </p>
          ) : null}
        </CardContent>
      </Card>

      {forms && !nothingOffered && properties ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {step === 'type' ? (
            <Button type="button" variant="outline" onClick={() => router.push(`${base}/my-file`)} disabled={busy}>
              {t('cancel')}
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={() => window.history.back()} disabled={busy}>
              <ArrowLeft className="size-4 rtl:rotate-180" aria-hidden />
              {t('back')}
            </Button>
          )}
          {step === 'review' ? (
            <Button type="button" onClick={() => void send()} disabled={busy}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {sending === 'filing' ? t('sending') : sending === 'papers' ? t('sendingPapers') : t('send')}
            </Button>
          ) : (
            <Button type="button" onClick={forward} disabled={preparing}>
              {t('next')}
              <ArrowRight className="size-4 rtl:rotate-180" aria-hidden />
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The page of a feature the platform may have switched off (D3-201): the app's own not-found when it is, drawn
 * and read before nothing.
 */
export default function NewMyRequestPagePage(props: ComponentProps<typeof NewMyRequestPage>) {
  return (
    <PortalFeatureGuard feature="requests">
      <NewMyRequestPage {...props} />
    </PortalFeatureGuard>
  );
}
