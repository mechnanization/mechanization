'use client';

import { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  Building2,
  Check,
  ClipboardCheck,
  FileText,
  Loader2,
  ShieldX,
  UserRound,
} from 'lucide-react';
import { citizenDisplayName, getLabels, type CitizenResidence } from '@mechanization/shared-schemas';
import {
  OpenQuestionList,
  RecordCompletionEmpty,
  RecordCompletionNotices,
  RecordCompletionSummary,
  saveLabel,
  useRecordCompletion,
  type OpenItem,
} from '@/components/admin/complete-record-dialog';
import { HeaderBackLink } from '@/components/admin/header-back-link';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { SkeletonText } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/dates';
import { formatPhone } from '@/lib/phone';
import { CITIZEN_RECORD_EDIT_ROLES, hasRole } from '@/lib/staff-roles';
import { useStaffSession } from '@/lib/use-staff-session';
import { ReviewPropertyCard, SolvedBadge } from '@/components/admin/citizens/review-property-card';

/** A form value as display text, or null when it holds nothing. */
function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}



/**
 * «فحص الملف» — one record from «يتطلب مراجعة», laid out in the order a
 * reviewer reads a file:
 *
 *  1. **The citizen**, always first: who this is and how to reach them, with
 *     any open personal or contact field highlighted in the same card.
 *  2. **One card per property that has an open field** (`ReviewPropertyCard`,
 *     the properties page's own card): the drawing, the units, the property
 *     and the building in their tabs, the open fields marked in them, and
 *     the boxes to answer them under the panels.
 *
 * A record with nothing left to answer is not a dead end: it says why, and
 * «إغلاق المراجعة» saves it as it is (`closesReview`).
 *
 * The questions, their rules and the save are `useRecordCompletion` — the
 * same as the «استكمال البيانات الناقصة» dialog on the citizen's file. The
 * save validates with the server's own schema first, marks the rows it
 * refuses and focuses the first (FRM-2).
 *
 * The queue is open to every staff role, but the record's form is not
 * (`CITIZEN_RECORD_EDIT_ROLES`, CODE-4): an auditor or an accountant who
 * reaches this page by its URL is told so and pointed at the file they can
 * read, rather than shown a load failure whose retry can only fail again.
 */
export default function ReviewFilePage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string; citizenId: string }>;
}) {
  const { tenant, locale, adminPath, citizenId } = use(params);
  const en = locale === 'en';
  const t = useTranslations('reviewFile');
  const base = `/${tenant}/${locale}/${adminPath}`;
  const labels = getLabels(locale);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token, user } = useStaffSession(tenant, base);
  /** Null until the session has been read — both arrive in the same effect. */
  const permitted = user ? hasRole(CITIZEN_RECORD_EDIT_ROLES, user.role) : null;

  const state = useRecordCompletion({
    /*
      Not before the session is read: until then `token` is null, which the
      hook takes for a lapsed session (`enabled`). A missing session never
      gets here — `useStaffSession` sends it to the login page.
    */
    enabled: Boolean(token) && permitted === true,
    tenant,
    token,
    citizenId,
    locale,
    onSaved: (stillOpen) => {
      // The register and the queue both count this record.
      void queryClient.invalidateQueries({ queryKey: ['citizens'] });
      // Finished: back to the queue for the next one. Not yet: read the file again for its new version.
      if (stillOpen === 0) router.push(`${base}/citizens/review`);
      else state.reload();
    },
  });
  const { values, record, items, saving, loadError } = state;

  /*
    The questions, by what they are about. A path names its section:
    `personal.*` and `contact.*` are the citizen's own (with the record-level
    «سجل مشابه»), `properties.<n>.*` — units included — are that property's.
  */
  const { personalItems, propertySections } = useMemo(() => {
    const personal: OpenItem[] = [];
    const byCard = new Map<number, OpenItem[]>();
    for (const item of items) {
      const [head, index] = item.path.split('.');
      if (head === 'properties') {
        const card = Number(index);
        byCard.set(card, [...(byCard.get(card) ?? []), item]);
      } else {
        personal.push(item);
      }
    }
    return {
      personalItems: personal,
      propertySections: [...byCard.entries()].sort(([a], [b]) => a - b),
    };
  }, [items]);

  /*
    «الحقل التالي» — on a file with many open fields, the next one still
    without an answer, after the one the cursor is in (wrapping round), in the
    order the page shows them: the citizen's, then each property's. Its card
    opens the tab it sits in (`jumpTo`), then the box is scrolled to and
    focused — once that tab has been drawn, hence the frame's wait.
  */
  const [jump, setJump] = useState<{ path: string; at: number } | null>(null);
  const ordered = [...personalItems, ...propertySections.flatMap(([, sectionItems]) => sectionItems)];
  const nextOpen = () => {
    const open = ordered.filter((item) => state.stillOpen(item) && item.answerable);
    if (open.length === 0) return;
    const here = typeof document !== 'undefined' ? document.activeElement?.id ?? '' : '';
    const at = ordered.findIndex((item) => here.startsWith(`complete-${item.path.replace(/\./g, '-')}`));
    const next = open.find((item) => ordered.indexOf(item) > at) ?? open[0]!;
    setJump({ path: next.path, at: Date.now() });
  };
  useEffect(() => {
    if (!jump) return;
    const id = `complete-${jump.path.replace(/\./g, '-')}`;
    const timer = window.setTimeout(() => {
      const input = document.getElementById(id);
      // Instant under reduced motion (MOT-6).
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      input?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
      input?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jump]);

  const personal = values?.personal ?? {};
  const contact = values?.contact ?? {};
  const residence = values?.residence as CitizenResidence | undefined;
  // «ورثة المرحوم …» for an estate (0076), as the register names it.
  const fullName =
    citizenDisplayName(
      {
        firstName: text(personal.firstName) || null,
        middleName: text(personal.middleName) || null,
        lastName: text(personal.lastName) || null,
        residence,
      },
      { locale },
    ) || (t('page.unnamed'));
  const phone = text(contact.phone);
  const dash = <span className="text-muted-foreground">—</span>;

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <HeaderBackLink
        fallbackHref={`${base}/citizens/review`}
        label={t('page.back')}
      />
      {/*
        Who first: the page is about one person, so their name is the heading
        and «فحص الملف» with their الرقم المرجعي sits under it. The record's
        status stands beside the way to the full file — on a phone, the two
        share a row under the title while they fit, and the button wraps to a
        full-width line of its own when the status grows («محلول — احفظ لإغلاقه»).
        Announced as it changes (A11Y-5): it flips while the clerk types.
      */}
      <PageHeader
        icon={ClipboardCheck}
        title={values ? fullName : t('page.title')}
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-nowrap">
            {values ? (
              <span role="status" aria-live="polite" className="shrink-0">
                <SolvedBadge open={state.remaining} size="lg" />
              </span>
            ) : null}
            {/* A role that cannot review has the same link as the way out of the state below. */}
            {permitted === false ? null : (
              <Link
                href={`${base}/citizens/${citizenId}`}
                className={cn(buttonVariants({ variant: 'outline' }), 'flex-1 basis-40 sm:flex-none sm:basis-auto')}
              >
                <FileText className="size-4" aria-hidden />
                {t('page.openFullFile')}
              </Link>
            )}
          </div>
        }
      />

      {permitted === false ? (
        <Card>
          <CardContent className="p-4">
            <EmptyState
              icon={ShieldX}
              title={t('page.notPermittedTitle')}
              description={
                t('page.notPermittedBody')
              }
              action={
                <Link href={`${base}/citizens/${citizenId}`} className={buttonVariants({ variant: 'outline' })}>
                  <FileText className="size-4" aria-hidden />
                  {t('page.openFullFile')}
                </Link>
              }
            />
          </CardContent>
        </Card>
      ) : loadError ? (
        <ErrorState
          title={loadError}
          onRetry={state.reload}
          retryLabel={t('page.tryAgain')}
        />
      ) : !values ? (
        <Card>
          <CardContent className="p-4">
            <SkeletonText lines={6} />
          </CardContent>
        </Card>
      ) : (
        <>
          {/* 1 — The citizen, always first, with their own open fields. */}
          <Card>
            <CardHeader className="border-b px-4 py-3.5">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base font-semibold">
                <UserRound className="size-5 text-primary" aria-hidden />
                <h2>{t('page.personalInformation')}</h2>
                {personalItems.length > 0 ? (
                  <SolvedBadge open={personalItems.filter(state.stillOpen).length} />
                ) : (
                  <Badge variant="soft-success">{t('page.complete')}</Badge>
                )}
              </CardTitle>
            </CardHeader>
            {/* One column, full width: the facts, then the open fields answered in place. */}
            <CardContent className="p-4">
              <div className="space-y-4">
              <SummaryList>
                <SummaryRow label={t('page.fullName')}>{fullName}</SummaryRow>
                <SummaryRow label={t('page.motherName')}>
                  {text(personal.motherName) ?? dash}
                </SummaryRow>
                <SummaryRow label={t('page.referenceNo')} className="font-mono">
                  {record?.citizenReferenceNumber ?? dash}
                </SummaryRow>
                <SummaryRow label={t('page.phone')}>
                  {phone ? (
                    <a href={`tel:${phone}`} dir="ltr" className="tabular-nums text-primary underline-offset-2 hover:underline">
                      {formatPhone(phone)}
                    </a>
                  ) : (
                    dash
                  )}
                </SummaryRow>
                <SummaryRow label={t('page.fileType')}>
                  {labels.citizenResidence[residence ?? 'RESIDENT']}
                </SummaryRow>
                {record?.lastStaffEdit ? (
                  <SummaryRow label={t('page.lastChanged')}>
                    <span className="tabular-nums">{formatDate(record.lastStaffEdit.at)}</span>
                    {record.lastStaffEdit.name ? ` · ${record.lastStaffEdit.name}` : null}
                  </SummaryRow>
                ) : null}
                {/* The open fields as rows of the same read-back, as on the property cards. */}
                {personalItems.length > 0 ? (
                  <OpenQuestionList
                    state={state}
                    items={personalItems}
                    base={base}
                    citizenId={citizenId}
                    locale={locale}
                    variant="row"
                  />
                ) : null}
              </SummaryList>
              </div>
            </CardContent>
          </Card>

          {/* 2 — One section per property with an open field: all it holds, and its gaps. */}
          {propertySections.length > 0 ? (
            <section className="space-y-3" aria-labelledby="review-properties">
              <h2 id="review-properties" className="flex items-center gap-2 text-base font-semibold">
                <Building2 className="size-5 text-primary" aria-hidden />
                {t('page.properties')}
                <span className="text-sm font-normal tabular-nums text-muted-foreground">
                  ({propertySections.length})
                </span>
              </h2>
              {propertySections.map(([index, sectionItems]) => {
                const card = values.properties[index];
                return (
                  <ReviewPropertyCard
                    key={index}
                    values={values}
                    index={index}
                    items={sectionItems}
                    census={record?.propertyRefs?.find((entry) => entry.propertyId === card?.id)}
                    state={state}
                    base={base}
                    citizenId={citizenId}
                    locale={locale}
                    jumpTo={jump}
                  />
                );
              })}
            </section>
          ) : null}

          {/* A record in the queue with nothing to answer: said, with the way out. */}
          {items.length === 0 ? (
            <Card>
              <CardContent className="p-4">
                <RecordCompletionEmpty state={state} locale={locale} />
              </CardContent>
            </Card>
          ) : null}

          {/* The save, kept in reach however long the file is. */}
          {state.canSave || state.saveError || state.blockedElsewhere.length > 0 ? (
            <div className="sticky bottom-0 z-10 -mx-4 space-y-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
              <RecordCompletionNotices state={state} base={base} citizenId={citizenId} locale={locale} />
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <RecordCompletionSummary state={state} locale={locale} />
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                {state.remaining > 0 ? (
                  <Button type="button" variant="outline" className="flex-1 gap-1.5 sm:flex-none" onClick={nextOpen}>
                    <ArrowDownToLine className="size-4" aria-hidden />
                    {t('page.nextField', { count: state.remaining })}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  className="flex-1 gap-1.5 sm:flex-none"
                  disabled={saving || !state.canSave}
                  onClick={() => void state.save()}
                >
                  {saving ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : (
                    <Check className="size-4" aria-hidden />
                  )}
                  {saveLabel(state, en)}
                </Button>
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
