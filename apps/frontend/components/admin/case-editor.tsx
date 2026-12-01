'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ClipboardList, Loader2, Save } from 'lucide-react';
import { useTranslations } from 'next-intl';
import {
  CASE_FIELD_MAP,
  createCaseSchema,
  getLabels,
  LAND_TYPE,
  PROPERTY_TYPE,
} from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  createCase,
  getCase,
  logApiError,
  updateCase,
} from '@/lib/api-client';
import {
  caseCreatePayload,
  caseUpdatePayload,
  valuesForPropertyType,
  type CaseFormValues,
} from '@/lib/case-payload';
import { CENSUS_KEY_SCOPES, replayWords, sendWithRetryKey } from '@/lib/census-retry-keys';
import { clearSession } from '@/lib/session';
import { readView } from '@/lib/read-view';
import { useStaffSession } from '@/lib/use-staff-session';
import { useStaffQuery } from '@/lib/use-staff-query';
import { CASE_WRITE_ROLES, hasRole } from '@/lib/staff-roles';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ErrorState, LoadingState } from '@/components/ui/states';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const EMPTY: CaseFormValues = {
  notes: '',
  propertyNumber: '',
  neighborhood: '',
  propertyType: '',
  buildingName: '',
  floor: '',
  side: '',
  landType: '',
  tentLocation: '',
};

/**
 * Log or correct one حالة, on a page of its own.
 *
 * A page rather than a dialog — a dialog that scrolls internally on a phone
 * puts the "حفظ الحالة" button and the field a clerk is typing in two
 * different scroll contexts, which is exactly the friction a form filled out
 * standing at someone's door should not have.
 */
export function CaseEditor({
  tenant,
  locale,
  adminPath,
  /** Absent = creating. */
  caseId,
}: {
  tenant: string;
  locale: string;
  adminPath: string;
  caseId?: string;
}) {
  const router = useRouter();
  const base = `/${tenant}/${locale}/${adminPath}`;
  const editing = Boolean(caseId);

  const staff = useStaffSession(tenant, base);
  // A role that cannot write cases gets no token, so nothing below reads for it while it is sent
  // back to the list. The server is the enforcement.
  const mayWrite = staff.user === null ? null : hasRole(CASE_WRITE_ROLES, staff.user.role);
  const token = mayWrite ? staff.token : null;
  const [values, setValues] = useState<CaseFormValues>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const t = useTranslations('cases.editor');
  const toast = useToast();
  const tCommon = useTranslations('common');
  const labels = getLabels(locale);
  const cancelHref = `${base}/cases`;

  const handleApiError = useCallback(
    (caught: unknown, fallback: string): string => {
      logApiError(caught);
      if (caught instanceof ApiRequestError && caught.status === 401) {
        clearSession(tenant);
        router.replace(`${base}/login`);
        return fallback;
      }
      return caught instanceof ApiRequestError ? caught.message : fallback;
    },
    [tenant, base, router],
  );

  useEffect(() => {
    // Sent back to the list, not shown a form every save would refuse.
    if (mayWrite === false) router.replace(`${base}/cases`);
  }, [mayWrite, base, router]);

  const query = useStaffQuery({
    queryKey: ['case', tenant, caseId ?? ''],
    queryFn: (tok) => getCase(tenant, tok, caseId as string),
    tenant,
    base,
    token: editing ? token : null,
    errorMessage: t('loadFailed'),
  });
  /** A failed re-read never touches the form; the record is read once, to seed it (STA-1). */
  const view = readView(query.data, query.error);

  /** Seeded once, the first time the record arrives — never again, so a later background re-read cannot overwrite what the clerk is typing. */
  const seeded = useRef(false);
  useEffect(() => {
    if (!query.data || seeded.current) return;
    seeded.current = true;
    const item = query.data;
    setValues({
      notes: item.notes,
      propertyNumber: item.propertyNumber ?? '',
      neighborhood: item.neighborhood ?? '',
      propertyType: item.propertyType ?? '',
      buildingName: item.buildingName ?? '',
      floor: item.floor ?? '',
      side: item.side ?? '',
      landType: item.landType ?? '',
      tentLocation: item.tentLocation ?? '',
    });
  }, [query.data]);

  const set = (patch: Partial<CaseFormValues>) =>
    setValues((previous) => ({ ...previous, ...patch }));

  /**
   * Which type-specific fields to show — a plot of land has no floor, a tent
   * has no building name. Switching type also drops whatever the previous
   * type had filled in for a field the new one does not carry, so a stray
   * «الطابق ٣» left over from a BUILDING card never rides along under LAND;
   * a field the new type carries too is kept (`valuesForPropertyType`).
   */
  const visible: readonly string[] = values.propertyType
    ? (CASE_FIELD_MAP[values.propertyType as keyof typeof CASE_FIELD_MAP] ?? [])
    : [];

  const changePropertyType = (propertyType: string) => {
    setValues((previous) => valuesForPropertyType(previous, propertyType));
  };

  const check = createCaseSchema.shape.notes.safeParse(values.notes);
  const notesError = touched && !check.success ? check.error.issues[0]?.message : undefined;
  const complete = values.notes.trim().length >= 3;

  /*
    Synchronous, unlike `submitting`, which lands a render after a fast second
    press — and a second press on «حفظ» filed a second حالة (STA-4). Kept after
    a save that landed: the form stays locked while the page leaves.
  */
  const inFlight = useRef(false);

  const submit = useCallback(async () => {
    if (!token || inFlight.current) return;
    setTouched(true);
    if (!complete) return;

    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    let landed = false;
    try {
      // An edit sends an emptied field as null so it is cleared (`caseUpdatePayload`).
      if (caseId) {
        await updateCase(tenant, token, caseId, caseUpdatePayload(values));
      } else {
        // The new case's retry key (SUBMIT-09): a press repeated after a lost answer gets the first case back.
        const opened = await sendWithRetryKey(tenant, CENSUS_KEY_SCOPES.newCase, (clientRequestId) =>
          createCase(tenant, token, { ...caseCreatePayload(values), clientRequestId }),
        );
        if (opened.replayed) toast.warning(replayWords(locale)('caseOpened'));
      }
      landed = true;
      router.push(cancelHref);
    } catch (caught) {
      setError(handleApiError(caught, t('saveFailed')));
    } finally {
      if (!landed) {
        inFlight.current = false;
        setSubmitting(false);
      }
    }
  }, [token, complete, values, caseId, tenant, router, cancelHref, handleApiError, t, toast, locale]);

  if (!token) return null;

  if (editing && view.state === 'failed') {
    return (
      <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <HeaderBackLink fallbackHref={cancelHref} label={t('back')} />
        <ErrorState compact description={view.error} offline={query.offline} onRetry={query.refetch} />
        <Link href={cancelHref} className={buttonVariants({ variant: 'outline' })}>
          {t('back')}
        </Link>
      </div>
    );
  }

  if (editing && view.state === 'loading') return <LoadingState fullHeight />;

  return (
    <div className="w-full space-y-3.5 sm:space-y-6 px-3 py-3 sm:px-6 sm:py-6 lg:px-8 pb-20 sm:pb-8">
      <HeaderBackLink fallbackHref={cancelHref} label={t('back')} />

      {editing && view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 border-b pb-3 sm:pb-4">
        <span
          aria-hidden
          className="flex size-8 sm:size-10 shrink-0 items-center justify-center rounded-lg sm:rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20"
        >
          <ClipboardList className="size-4 sm:size-5" />
        </span>
        <div className="min-w-0 space-y-0.5">
          <h1 className="truncate text-base sm:text-2xl font-bold tracking-tight text-foreground">
            {editing ? t('titleEdit') : t('titleNew')}
          </h1>
          <p className="text-xs sm:text-xs text-muted-foreground hidden sm:block">
            {t('intro')}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="space-y-5 p-4 sm:p-6">
          {error ? (
            <Alert variant="destructive" live="alert">
              {error}
            </Alert>
          ) : null}

          <Field
            label={t('notes')}
            htmlFor="notes"
            required
            error={notesError}
          >
            <Textarea
              id="notes"
              rows={3}
              value={values.notes}
              onChange={(event) => {
                setTouched(true);
                set({ notes: event.target.value });
              }}
            />
          </Field>

          <div className="grid gap-3.5 sm:gap-5">
            <Field label={t('propertyNumber')} htmlFor="propertyNumber">
              <Input
                id="propertyNumber"
                inputMode="numeric"
                dir="ltr"
                className="text-start"
                value={values.propertyNumber}
                onChange={(event) => set({ propertyNumber: event.target.value })}
              />
            </Field>
            <Field label={t('neighborhood')} htmlFor="neighborhood">
              <Input
                id="neighborhood"
                value={values.neighborhood}
                onChange={(event) => set({ neighborhood: event.target.value })}
              />
            </Field>
          </div>

          <Field label={t('propertyType')} htmlFor="propertyType">
            <Select
              value={values.propertyType || '__none'}
              onValueChange={(next) => changePropertyType(next === '__none' ? '' : next)}
            >
              <SelectTrigger id="propertyType">
                <SelectValue placeholder={t('unknown')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none">{t('unknown')}</SelectItem>
                {PROPERTY_TYPE.map((type) => (
                  <SelectItem key={type} value={type}>
                    {labels.propertyType[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {/*
            Each نوع العقار has different attributes, exactly like the citizen
            registration form's property card — a plot of land has no floor, a
            tent has no building name, so only what applies to the chosen type
            is asked.
          */}
          {visible.includes('buildingName') || visible.includes('side') ? (
            <div className="grid gap-3.5 sm:gap-5">
              {visible.includes('buildingName') ? (
                <Field
                  label={t('buildingName')}
                  htmlFor="buildingName"
                >
                  <Input
                    id="buildingName"
                    value={values.buildingName}
                    onChange={(event) => set({ buildingName: event.target.value })}
                  />
                </Field>
              ) : null}
              {visible.includes('side') ? (
                <Field label={t('side')} htmlFor="side">
                  <Input
                    id="side"
                    placeholder={t('sidePlaceholder')}
                    value={values.side}
                    onChange={(event) => set({ side: event.target.value })}
                  />
                </Field>
              ) : null}
            </div>
          ) : null}

          {visible.includes('floor') ? (
            <Field label={t('floor')} htmlFor="floor">
              <Input
                id="floor"
                value={values.floor}
                onChange={(event) => set({ floor: event.target.value })}
              />
            </Field>
          ) : null}

          {visible.includes('landType') ? (
            <Field label={t('landType')} htmlFor="landType">
              <Select
                value={values.landType || '__none'}
                onValueChange={(next) => set({ landType: next === '__none' ? '' : next })}
              >
                <SelectTrigger id="landType">
                  <SelectValue placeholder={t('unknown')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">{t('unknown')}</SelectItem>
                  {LAND_TYPE.map((type) => (
                    <SelectItem key={type} value={type}>
                      {labels.landType[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}

          {visible.includes('tentLocation') ? (
            <Field
              label={t('tentLocation')}
              htmlFor="tentLocation"
            >
              <Input
                id="tentLocation"
                placeholder={t('tentLocationPlaceholder')}
                value={values.tentLocation}
                onChange={(event) => set({ tentLocation: event.target.value })}
              />
            </Field>
          ) : null}
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end sm:gap-3">
        <Link href={cancelHref} className={buttonVariants({ variant: 'outline' })}>
          {tCommon('cancel')}
        </Link>
        <Button disabled={submitting} onClick={() => void submit()}>
          {submitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Save className="size-4" aria-hidden />
          )}
          {editing ? t('saveChanges') : t('saveCase')}
        </Button>
      </div>
    </div>
  );
}
