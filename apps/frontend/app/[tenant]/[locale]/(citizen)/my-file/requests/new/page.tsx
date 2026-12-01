'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight, Loader2 } from 'lucide-react';
import {
  getLabels,
  REQUEST_ATTACHMENTS_MAX,
  requestNeedsProperty,
  submitOnlineRequestSchema,
  type ApplicantCapacity,
  type RequestAttachmentType,
  type RequestType,
} from '@mechanization/shared-schemas';
import { getMySummary, logApiError, type CitizenProfileProperty } from '@/lib/api-client';
import { compressPaper } from '@/lib/image-compression';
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
  getOfferedRequestTypes,
  submitMyRequest,
  uploadMyRequestAttachment,
  type RequestTypeSettingView,
} from '@/lib/requests-api';
import { param } from '@/lib/url-state';
import { useCitizenSession } from '@/lib/use-citizen-session';
import { useUrlState } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';
import { PapersStep, type Paper } from '@/components/citizen/request-wizard/papers-step';
import { PropertyStep } from '@/components/citizen/request-wizard/property-step';
import { ReviewStep } from '@/components/citizen/request-wizard/review-step';
import { TypeStep } from '@/components/citizen/request-wizard/type-step';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

const STEPS = ['type', 'property', 'papers', 'review'] as const;
type Step = (typeof STEPS)[number];
const URL_STATE = { step: param.oneOf(STEPS, 'type') };

/** The card's tenancy, read as the capacity the citizen most likely asks in. */
const CAPACITY_FROM_OCCUPANCY: Partial<Record<string, ApplicantCapacity>> = {
  OWNER: 'OWNER',
  TENANT: 'TENANT',
  FREE_OCCUPANT: 'FREE_OCCUPANT',
};

/**
 * «طلب جديد» — a citizen asks the municipality for a paper online (open
 * decisions §20 D8): what they need, for which of their properties and in what
 * capacity, with a copy of their identity card (D2), in four steps.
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
export default function NewMyRequestPage({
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

  const [types, setTypes] = useState<RequestTypeSettingView[] | null>(null);
  const [properties, setProperties] = useState<CitizenProfileProperty[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [requestType, setRequestType] = useState<RequestType | ''>('');
  const [propertyEntryId, setPropertyEntryId] = useState('');
  const [buildingUnitId, setBuildingUnitId] = useState('');
  const [capacity, setCapacity] = useState<ApplicantCapacity | ''>('');
  const [purpose, setPurpose] = useState('');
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
        const [offered, summary] = await Promise.all([
          getOfferedRequestTypes(tenant, token, signal),
          getMySummary(tenant, token),
        ]);
        if (signal?.aborted) return;
        setTypes(offered.filter((setting) => setting.enabled));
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

  const chosenType = types?.find((setting) => setting.requestType === requestType);
  const needsProperty = requestType ? requestNeedsProperty(requestType) : false;
  const property = properties?.find((card) => card.id === propertyEntryId);
  const units = (property?.units ?? []).filter((unit) => !unit.endedAt);
  const identity = papers.find((paper) => paper.type === 'IDENTITY');

  /** The first step whose answer is missing; `review` when every step has one. */
  const firstMissing = useMemo<Step>(() => {
    if (!requestType) return 'type';
    if ((needsProperty && !propertyEntryId) || !capacity) return 'property';
    if (!identity) return 'papers';
    return 'review';
  }, [requestType, needsProperty, propertyEntryId, capacity, identity]);

  /*
    A reload, or an address typed straight to a later step, has nothing chosen:
    the page shows the first unanswered step, whatever the address says, and
    then puts the address right. Shown from state rather than waiting on the
    address: a `replaceState` made while the page mounts can run before the
    router listens for it, and the screen stayed on the empty later step.
  */
  const step: Step = STEPS.indexOf(urlStep) > STEPS.indexOf(firstMissing) ? firstMissing : urlStep;
  useEffect(() => {
    if (step !== urlStep) window.history.replaceState(null, '', `${window.location.pathname}?step=${step}`);
  }, [step, urlStep]);

  const goTo = (next: Step) => {
    setStepError(null);
    window.history.pushState(null, '', `${window.location.pathname}?step=${next}`);
    window.scrollTo({ top: 0 });
  };

  const forward = () => {
    if (step === 'type' && !requestType) return setStepError(t('required.type'));
    if (step === 'property') {
      if (needsProperty && !propertyEntryId) return setStepError(t('required.property'));
      if (!capacity) return setStepError(t('required.capacity'));
    }
    if (step === 'papers' && !identity) return setStepError(t('required.identity'));
    goTo(STEPS[STEPS.indexOf(step) + 1]);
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

  // ── papers ────────────────────────────────────────────────────────────────────

  const addPapers = async (files: File[], type?: RequestAttachmentType) => {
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
        accepted.push({ key: newRequestId(), file, type: type ?? 'OTHER' });
      }
      if (accepted.length) {
        setPapers((current) =>
          // One identity copy: a new one replaces the old.
          type === 'IDENTITY' ? [...current.filter((paper) => paper.type !== 'IDENTITY'), ...accepted] : [...current, ...accepted],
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
    const parsed = submitOnlineRequestSchema.safeParse({
      requestType: requestType || undefined,
      applicantCapacity: capacity || undefined,
      propertyEntryId: propertyEntryId || undefined,
      buildingUnitId: buildingUnitId || undefined,
      purpose,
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
        await uploadMyRequestAttachment(tenant, token, { id, type: paper.type, file: paper.file, fileName: paper.file.name });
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

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('lead')}</p>
      </div>

      <ol className="grid grid-cols-4 gap-2" aria-label={t('stepsLabel')}>
        {STEPS.map((name, index) => {
          const current = name === step;
          const done = STEPS.indexOf(step) > index;
          return (
            <li key={name} aria-current={current ? 'step' : undefined} className="space-y-1.5">
              <span
                aria-hidden
                className={cn('block h-1 rounded-full', current || done ? 'bg-primary' : 'bg-muted')}
              />
              <span className={cn('block text-xs', current ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                {t('stepCount', { index: index + 1, total: STEPS.length })}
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
          ) : !types || !properties ? (
            <div className="space-y-2" aria-busy="true">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : types.length === 0 ? (
            <Alert variant="info">{t('noTypes')}</Alert>
          ) : step === 'type' ? (
            <TypeStep
              t={t}
              locale={locale}
              types={types}
              requestType={requestType}
              onChange={(value) => {
                setRequestType(value);
                setStepError(null);
              }}
            />
          ) : step === 'property' ? (
            <PropertyStep
              t={t}
              locale={locale}
              needsProperty={needsProperty}
              properties={properties}
              propertyEntryId={propertyEntryId}
              property={property}
              units={units}
              buildingUnitId={buildingUnitId}
              capacity={capacity}
              purpose={purpose}
              onPickProperty={pickProperty}
              onUnitChange={(value) => setBuildingUnitId(value === 'WHOLE' ? '' : value)}
              onCapacityChange={(value) => {
                setCapacity(value);
                setStepError(null);
              }}
              onPurposeChange={setPurpose}
              propertyLabel={propertyLabel}
            />
          ) : step === 'papers' ? (
            <PapersStep
              t={t}
              locale={locale}
              identity={identity}
              papers={papers}
              preparing={preparing}
              paperError={paperError}
              onAddPapers={(files, type) => void addPapers(files, type)}
              onRemovePaper={removePaper}
              onChangePaperType={(key, type) =>
                setPapers((current) => current.map((entry) => (entry.key === key ? { ...entry, type } : entry)))
              }
            />
          ) : (
            <ReviewStep
              t={t}
              locale={locale}
              requestType={requestType}
              property={property}
              propertyLabel={propertyLabel}
              capacity={capacity}
              papers={papers}
              chosenType={chosenType}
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

      {types && types.length > 0 && properties ? (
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
