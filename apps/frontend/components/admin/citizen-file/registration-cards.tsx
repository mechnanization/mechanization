'use client';

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import {
  Calendar,
  FileQuestion,
  FileText,
  StickyNote,
} from 'lucide-react';
import type {
  CitizenProfile,
} from '@/lib/api-client';
import { flagFieldLabel } from '@/lib/field-flags';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { DocumentList } from '@/components/admin/document-list';
import { SummaryList, SummaryRow } from '@/components/ui/summary-list';
import { formatDate } from '@/lib/dates';

import { SubHeading } from '@/components/admin/citizen-file/facts';

/**
 * The file's applications that carry something only they hold: the fields left unconfirmed, with the way to complete
 * them; what the officer wrote down; the scanned papers. Moved out of the page unchanged (PAGE-08).
 */
export function RegistrationCards({
  citizen,
  base,
  tenant,
  token,
  locale,
  canEdit,
  canOpenDocuments,
  onComplete,
}: {
  citizen: CitizenProfile;
  base: string;
  tenant: string;
  token: string | null;
  locale: string;
  canEdit: boolean;
  canOpenDocuments: boolean;
  /** «استكمال البيانات الناقصة»: the dialog lives at the page's root. */
  onComplete: () => void;
}): React.JSX.Element {
  const t = useTranslations('citizenFile');
  return (
    <>
          {citizen.registrations.map((registration, registrationIndex) =>
            registration.flags.length > 0 || registration.notes || registration.documents.length > 0 ? (
              <Card key={registration.id} className="overflow-hidden">
                <CardHeader className="flex-row items-center justify-between space-y-0 gap-3 border-b bg-muted/30 py-3">
                  <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                    <FileText className="size-4 text-muted-foreground" aria-hidden />
                    {t('registration.application')}
                    <bdi dir="ltr" className="font-mono">{registration.referenceNumber}</bdi>
                  </CardTitle>
                  <p className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Calendar className="size-3.5" aria-hidden />
                    {formatDate(registration.submittedAt)}
                  </p>
                </CardHeader>
                <CardContent className="space-y-4 pt-5">
                  {registration.flags.length > 0 ? (
                    <div className="space-y-1.5 rounded-lg border border-warning/40 bg-warning/5 p-3">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-warning">
                        <FileQuestion className="size-4 shrink-0" aria-hidden />
                        {t('registration.requiresReview', { count: registration.flags.length })}
                      </p>
                      {/*
                        One field per row — the field at the start, why it was
                        left open at the far edge — the way «ملخص المنشأة» and
                        the building page read, rather than a dash-joined line
                        per field that left the other half of the box empty.
                      */}
                      <SummaryList className="divide-warning/25">
                        {registration.flags.map((flag) => (
                          <SummaryRow
                            key={flag.path}
                            label={flagFieldLabel(flag.path, locale)}
                            className="font-normal text-muted-foreground"
                          >
                            {flag.reason}
                          </SummaryRow>
                        ))}
                      </SummaryList>
                      {/*
                        Two ways on, and which is offered depends on the record.

                        «استكمال البيانات الناقصة» fills the gaps in place and
                        is what this banner is actually for: the commonest work
                        here is one value somebody phoned back with, and sending
                        a clerk into the four-step form to type it is what left
                        this queue unworked. It is offered only on the newest
                        registration because that is the one the form owns —
                        `/citizens/:id/form` returns the latest claim, so a
                        dialog opened on an older one would silently write the
                        answers onto a different record.

                        The full form stays alongside it rather than being
                        replaced. Some gaps are not one value: «لم نتمكن من جرد
                        وحدات المبنى» is answered by going through the building,
                        and a duplicate verdict is answered by the review the
                        edit form carries.
                      */}
                      {canEdit ? (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          {registrationIndex === 0 ? (
                            <button
                              type="button"
                              onClick={() => onComplete()}
                              className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                            >
                              {t('registration.fillMissingDetails')}
                            </button>
                          ) : null}
                          <Link
                            href={`${base}/citizens/${citizen.id}/edit`}
                            className="text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                          >
                            {t('registration.openFullForm')}
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/*
                    «ملاحظات» — what the last officer learned by standing there.

                    Under the flags and above the properties. It is not a
                    warning, so it does not wear the warning colours the flag
                    block does; it is frequently the most useful line on the
                    page for whoever is about to knock on this door, so it is
                    not buried under the property cards either.

                    `whitespace-pre-line` because a note is written as a note:
                    line breaks the officer typed are part of what they said.
                  */}
                  {registration.notes ? (
                    <div className="space-y-1 rounded-lg border bg-muted/20 p-3">
                      <p className="flex items-center gap-1.5 text-sm font-semibold">
                        <StickyNote className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        {t('registration.notes')}
                      </p>
                      <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                        {registration.notes}
                      </p>
                    </div>
                  ) : null}
                  {registration.documents.length > 0 ? (
                  <div className="space-y-2">
                    <SubHeading icon={FileText}>
                      {t('registration.attachments', { count: registration.documents.length })}
                    </SubHeading>
                    <DocumentList
                      documents={registration.documents}
                      tenant={tenant}
                      base={base}
                      token={token}
                      locale={locale}
                      canOpen={canOpenDocuments}
                      emptyLabel={
                        t('registration.noAttachments')
                      }
                    />
                  </div>
                  ) : null}
                </CardContent>
              </Card>
            ) : null,
          )}
    </>
  );
}
