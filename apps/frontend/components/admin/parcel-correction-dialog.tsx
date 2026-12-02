'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, CheckCircle2, ExternalLink, Hash, Loader2, MapPinOff } from 'lucide-react';
import {
  ApiRequestError,
  correctBuildingParcel,
  duplicateBuildingsOf,
  getParcelCorrectionPreview,
  logApiError,
  type DuplicateBuildingCandidate,
  type ParcelCorrectionPreview,
  type ParcelCorrectionResult,
} from '@/lib/api-client';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

const PREVIEW_DEBOUNCE_MS = 400;

/**
 * «تصحيح رقم العقار» — the building was filed under the wrong parcel.
 *
 * Not a move, and the dialog says so first: the structure keeps its units, its
 * occupants and its history, and takes the code the right parcel gives it.
 * Everything else is read from the server's dry run for the number typed
 * (`getParcelCorrectionPreview`) before anything is asked:
 *
 *  - the code, old → new, and that the old one stays findable and is never
 *    given to another building;
 *  - what the cadastre knows — an unknown parcel, a different sector, a pin
 *    outside the right parcel's outline — said, not refused;
 *  - structures already on the right parcel: the one question that has to be
 *    answered, because correcting a building onto its own duplicate makes two
 *    records of one structure;
 *  - which citizen cards and cases follow the number, which do not, and why.
 *
 * The reason is required: anyone who can edit the building can correct it,
 * and the reason is what the audit row and the retired code keep.
 */
export function ParcelCorrectionDialog({
  tenant,
  token,
  building,
  open,
  onOpenChange,
  onCorrected,
}: {
  tenant: string;
  token: string;
  building: { id: string; code: string; parcelNumber: string; updatedAt: string | null };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCorrected: (result: ParcelCorrectionResult) => void;
}) {
  const t = useTranslations('buildingEditor.parcelCorrection');
  /** The page's own comma: «،» in Arabic, «, » in English (it was «،» on both). */
  const separator = useTranslations('common')('listSeparator');
  /** Read outside the preview's effect, so the effect depends on the words and not on the translator. */
  const previewFailed = t('previewFailed');
  const toast = useToast();
  const parcelId = useId();
  const reasonId = useId();
  const params = useParams<{ tenant?: string; locale?: string; adminPath?: string }>();
  const base =
    params?.tenant && params?.locale && params?.adminPath
      ? `/${params.tenant}/${params.locale}/${params.adminPath}`
      : null;

  const [parcel, setParcel] = useState('');
  const [preview, setPreview] = useState<ParcelCorrectionPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [neighbours, setNeighbours] = useState<DuplicateBuildingCandidate[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const [keepOld, setKeepOld] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  // `busy` is React state, set asynchronously: a double-click can pass its stale read
  // before a re-render commits (SUBMIT-03). The ref is checked and set first.
  const runningRef = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);

  const typed = parcel.trim();
  const sameNumber = typed !== '' && typed === building.parcelNumber;

  useEffect(() => {
    if (open) return;
    setParcel('');
    setPreview(null);
    setPreviewing(false);
    setPreviewError(null);
    setNeighbours([]);
    setAcknowledged(false);
    setKeepOld(false);
    setReason('');
    setBusy(false);
    runningRef.current = false;
    setFailure(null);
  }, [open]);

  // The dry run for the number typed — debounced, and the answer to an older number discarded.
  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setPreviewError(null);
    setNeighbours([]);
    setAcknowledged(false);
    setFailure(null);
    if (!typed || sameNumber) {
      setPreviewing(false);
      return;
    }
    const controller = new AbortController();
    setPreviewing(true);
    const timer = setTimeout(() => {
      getParcelCorrectionPreview(tenant, token, building.id, typed, controller.signal)
        .then((found) => {
          if (controller.signal.aborted) return;
          setPreview(found);
          setNeighbours(found.neighbours);
        })
        .catch((caught) => {
          if (controller.signal.aborted) return;
          logApiError(caught);
          setPreviewError(caught instanceof ApiRequestError ? caught.message : previewFailed);
        })
        .finally(() => {
          if (!controller.signal.aborted) setPreviewing(false);
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, typed, sameNumber, tenant, token, building.id, previewFailed]);

  const reasonOk = reason.trim().length >= 3;
  const ready =
    Boolean(preview) &&
    !previewing &&
    reasonOk &&
    (neighbours.length === 0 || acknowledged) &&
    !busy;

  const run = async () => {
    if (!preview || !ready || runningRef.current) return;
    runningRef.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const result = await correctBuildingParcel(tenant, token, building.id, {
        parcelNumber: preview.next.parcelNumber,
        reason: reason.trim(),
        ...(neighbours.length > 0 ? { acknowledgedDuplicates: true } : {}),
        ...(keepOld ? { keepOldAsShared: true } : {}),
        ...(building.updatedAt ? { expectedUpdatedAt: building.updatedAt } : {}),
      });
      toast.success(
        t('corrected', { previous: result.previousCode, code: result.building.code }) +
          (result.cardsCorrected > 0 ? t('correctedCards', { count: result.cardsCorrected }) : ''),
      );
      onOpenChange(false);
      onCorrected(result);
    } catch (caught) {
      logApiError(caught);
      // A structure appeared on the right parcel since the preview: ask about it here.
      const candidates = duplicateBuildingsOf(caught);
      if (candidates) {
        setNeighbours(candidates.filter((row) => row.id !== building.id));
        setAcknowledged(false);
      }
      setFailure(caught instanceof ApiRequestError ? caught.message : t('correctFailed'));
      setBusy(false);
      runningRef.current = false;
    }
  };

  /** A code or a parcel number inside a sentence: `<mono>` in the message. */
  const mono = (chunks: React.ReactNode) => (
    <bdi dir="ltr" className="font-mono">
      {chunks}
    </bdi>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <DialogContent className="max-w-lg" closeLabel={t('close')}>
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span
              aria-hidden
              className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
            >
              <Hash className="size-5" />
            </span>
            <div className="min-w-0 space-y-1.5 text-start">
              <DialogTitle>{t('title')}</DialogTitle>
              <DialogDescription>
                {t.rich('intro', { code: building.code, parcel: building.parcelNumber, mono })}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <Field label={t('parcelLabel')} htmlFor={parcelId} required>
            <div className="relative" dir="ltr">
              <Input
                id={parcelId}
                value={parcel}
                onChange={(event) => setParcel(event.target.value)}
                dir="ltr"
                inputMode="numeric"
                autoComplete="off"
                placeholder={building.parcelNumber}
                className="pe-9 text-start font-mono text-base font-medium"
                aria-describedby={`${parcelId}-state`}
              />
              {previewing ? (
                <Loader2
                  className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                  aria-hidden
                />
              ) : null}
            </div>
            <div id={`${parcelId}-state`} aria-live="polite">
              {sameNumber ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {t('sameNumber')}
                </p>
              ) : previewError ? (
                <p role="alert" className="mt-1.5 text-xs text-destructive">
                  {previewError}
                </p>
              ) : preview?.cadastre.known === true ? (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-success">
                  <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
                  {t('inCadastre')}
                </p>
              ) : preview?.cadastre.known === false ? (
                <p className="mt-1.5 inline-flex items-start gap-1.5 text-xs font-medium text-warning">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  {t('notInCadastre')}
                </p>
              ) : null}
            </div>
          </Field>

          {preview ? (
            <>
              {/* ── The code, old → new ── */}
              <div className="rounded-md border bg-muted/30 p-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  {t('buildingCode')}
                </p>
                <p className="flex flex-wrap items-center gap-2 text-base font-bold" dir="ltr">
                  <span className="font-mono text-muted-foreground line-through decoration-1">{preview.building.code}</span>
                  <ArrowLeft className="size-4 rotate-180 text-muted-foreground" aria-hidden />
                  <span className="font-mono text-foreground">{preview.next.code}</span>
                </p>
                {preview.next.reclaimsOwnCode ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('reclaimsOwnCode')}
                  </p>
                ) : null}
                {preview.next.zoneChanged ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t('sector', { from: preview.building.zoneName ?? t('none'), to: preview.next.zoneName ?? t('none') })}
                  </p>
                ) : null}
              </div>

              {preview.cadastre.pinInside === false ? (
                <p className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-2.5 text-xs leading-relaxed text-foreground">
                  <MapPinOff className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                  {t('pinOutside', { parcel: preview.next.parcelNumber })}
                </p>
              ) : null}

              {preview.next.wasSharedParcel ? (
                <p className="rounded-md bg-muted/50 p-2.5 text-xs leading-relaxed text-muted-foreground">
                  {t('wasShared', { parcel: preview.next.parcelNumber })}
                </p>
              ) : null}

              {/* ── Structures already on the right parcel ── */}
              {neighbours.length > 0 ? (
                <div role="alert" className="space-y-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                  <p className="flex items-start gap-2 font-medium text-warning">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {neighbours.length === 1
                      ? t('neighboursOne', { parcel: preview.next.parcelNumber })
                      : t('neighboursMany', { parcel: preview.next.parcelNumber, count: neighbours.length })}
                  </p>
                  <ul className="space-y-1.5">
                    {neighbours.map((row) => (
                      <li key={row.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-foreground">
                        <span className="font-mono font-medium" dir="ltr">
                          {row.code}
                        </span>
                        {row.name ? <span>{row.name}</span> : null}
                        <span className="text-muted-foreground">
                          {t('neighbourUnits', { count: row.unitsTotal })}
                          {row.distanceMetres != null ? t('neighbourDistance', { metres: row.distanceMetres }) : ''}
                        </span>
                        {base ? (
                          <Link
                            href={`${base}/buildings/${encodeURIComponent(row.id)}/matrix`}
                            target="_blank"
                            rel="noopener"
                            className="inline-flex min-h-8 items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
                          >
                            {t('open')}
                            <ExternalLink className="size-3" aria-hidden />
                          </Link>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs leading-relaxed text-foreground">
                    {t('duplicateHint')}
                  </p>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-warning/40 bg-background px-3 py-2 text-sm">
                    <Checkbox
                      checked={acknowledged}
                      onCheckedChange={(value) => setAcknowledged(value === true)}
                      className="size-5"
                    />
                    <span>
                      {t('acknowledge')}
                    </span>
                  </label>
                </div>
              ) : null}

              <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5 text-sm hover:bg-accent">
                <Checkbox
                  checked={keepOld}
                  onCheckedChange={(value) => setKeepOld(value === true)}
                  className="mt-0.5 size-5"
                />
                <span className="min-w-0">
                  <span className="block font-medium">
                    {t.rich('keepOld', { parcel: preview.building.parcelNumber, mono })}
                  </span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {t('keepOldHint')}
                  </span>
                </span>
              </label>

              {/* ── What will happen ── */}
              <div className="rounded-md bg-muted/40 p-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">{t('whatWillHappen')}</p>
                <ul className="list-disc space-y-1.5 ps-5 text-sm leading-relaxed">
                  <li>{t.rich('oldCode', { code: preview.building.code, mono })}</li>
                  {keepOld ? (
                    <li>{t.rich('cardsKept', { parcel: preview.building.parcelNumber, mono })}</li>
                  ) : preview.cards.toRewrite > 0 ? (
                    <li>
                      {t('cardsRewritten', { cards: preview.cards.toRewrite, citizens: preview.cards.citizenCount })}
                      {preview.cards.toRewrite > preview.cards.current
                        ? t('cardsEnded', { count: preview.cards.toRewrite - preview.cards.current })
                        : ''}
                      {preview.cards.citizens.length > 0 ? (
                        <span className="block text-xs text-muted-foreground">
                          {preview.cards.citizens.map((row) => row.name).join(separator)}
                          {preview.cards.citizenCount > preview.cards.citizens.length
                            ? t('moreCitizens', { count: preview.cards.citizenCount - preview.cards.citizens.length })
                            : ''}
                        </span>
                      ) : null}
                    </li>
                  ) : (
                    <li>{t('noCards')}</li>
                  )}
                  {!keepOld && preview.cases > 0 ? <li>{t('cases', { count: preview.cases })}</li> : null}
                  {preview.cards.underSharedParcel > 0 ? (
                    <li className="text-muted-foreground">{t('underShared', { count: preview.cards.underSharedParcel })}</li>
                  ) : null}
                  {preview.cards.otherNumber > 0 ? (
                    <li className="text-muted-foreground">{t('otherNumber', { count: preview.cards.otherNumber })}</li>
                  ) : null}
                  {preview.unlinkedOnOldParcel > 0 ? (
                    <li className="text-muted-foreground">
                      {t('unlinkedOld', { count: preview.unlinkedOnOldParcel, parcel: preview.building.parcelNumber })}
                    </li>
                  ) : null}
                  {preview.unlinkedOnNewParcel > 0 ? (
                    <li className="text-muted-foreground">
                      {t('unlinkedNew', { count: preview.unlinkedOnNewParcel, parcel: preview.next.parcelNumber })}
                    </li>
                  ) : null}
                  <li className="text-muted-foreground">{t('noBillChange')}</li>
                </ul>
              </div>

              <Field label={t('reasonLabel')} htmlFor={reasonId} required>
                <Textarea
                  id={reasonId}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={2}
                  maxLength={500}
                  placeholder={t('reasonPlaceholder', { next: preview.next.parcelNumber, old: preview.building.parcelNumber })}
                  aria-describedby={`${reasonId}-help`}
                />
                <p id={`${reasonId}-help`} className="mt-1 text-xs text-muted-foreground">
                  {t('reasonHelp')}
                </p>
              </Field>
            </>
          ) : null}

          {failure ? (
            <Alert variant="destructive" live="alert">
              {failure}
            </Alert>
          ) : null}
        </div>

        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="h-11 w-full sm:h-10 sm:w-auto">
            {t('cancel')}
          </Button>
          <Button
            onClick={() => void run()}
            disabled={!ready}
            className={cn(
              'h-11 w-full transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:transform-none sm:h-10 sm:w-auto',
            )}
          >
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Hash className="size-4" aria-hidden />}
            {t('title')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
