'use client';

import Link from 'next/link';
import { useCallback, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { MessageSquareWarning, Pencil, RefreshCw, UserPlus } from 'lucide-react';
import type { ComplaintReportDetail } from '@mechanization/shared-schemas';
import {
  complaintText,
  isOpenStage,
  useComplaintCategories,
  useComplaintReport,
  useComplaintStatuses,
  useComplaintTeams,
} from '@/lib/complaints';
import { readView } from '@/lib/read-view';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { ErrorState, LoadingState } from '@/components/ui/states';
import { ComplaintOverdueBadge, ComplaintStatusBadge } from './report-badges';
import { AssignDialog, EditDialog, StatusDialog } from './report-dialogs';
import { ReportFacts, ReportRating } from './report-facts';
import { ReportLocation } from './report-location';
import { NearbyReports } from './report-nearby';
import { ReportPhoto, ResolutionPhotos } from './report-photos';
import { ReplyComposer, ReportTimeline } from './report-timeline';

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

/**
 * One report (D3-405): what the resident sent — words, photo, place — and its
 * history; beside it, the acts (status, assignment, edit), its facts, the
 * resident's rating and the nearby reports that may be the same problem; below,
 * the «after» photos and the replies. A report merged into another is read only,
 * and says where it went.
 */
export function ReportDetail({
  tenant,
  base,
  locale,
  token,
  reportId,
}: {
  tenant: string;
  base: string;
  locale: string;
  token: string;
  reportId: string;
}) {
  const t = useTranslations('complaints.report');
  const options = { locale, errorMessage: t('loadError') };
  const query = useComplaintReport(tenant, base, token, reportId, options);
  const statuses = useComplaintStatuses(tenant, base, token, options);
  const categories = useComplaintCategories(tenant, base, token, options);
  const teams = useComplaintTeams(tenant, base, token, options);
  const [dialog, setDialog] = useState<'status' | 'assign' | 'edit' | null>(null);
  const refetch = query.refetch;
  // A photo link that stopped loading: the report is read again for a fresh one.
  const onExpired = useCallback(() => refetch(), [refetch]);
  const close = (): void => setDialog(null);

  const view = readView(query.data, query.error);
  if (view.state === 'loading') return <LoadingState />;
  if (view.state === 'failed') {
    return (
      <ErrorState
        title={t('loadErrorTitle')}
        description={query.refusal ?? view.error}
        offline={query.offline}
        onRetry={query.refetch}
      />
    );
  }

  const report: ComplaintReportDetail = view.data;
  const merged = report.mergedInto;
  const showNearby = !merged && report.location !== null && isOpenStage(report.status.stage);
  const dialogProps = { tenant, token, locale, report, onClose: close };

  return (
    <div className="space-y-6">
      <PageHeader
        icon={MessageSquareWarning}
        title={
          <>
            <bdi dir="ltr" className="font-mono">
              {report.reference}
            </bdi>
            {' · '}
            {report.title}
          </>
        }
        actions={
          merged ? null : (
            <Button variant="outline" onClick={() => setDialog('edit')} disabled={!categories.data}>
              <Pencil className="size-4" aria-hidden />
              {t('edit')}
            </Button>
          )
        }
      />

      {view.refreshFailed ? (
        <RefreshFailedAlert message={query.refusal ?? view.refreshFailed} onRetry={query.refetch} />
      ) : null}
      {merged ? (
        <Alert variant="info" live="status">
          {t.rich('mergedInto', {
            reference: merged.reference,
            link: (chunks) => (
              <Link href={`${base}/complaints/${merged.id}`} className="font-semibold text-primary underline underline-offset-4">
                {chunks}
              </Link>
            ),
          })}
        </Alert>
      ) : null}

      {/* On a phone: the report, then what to do with it, then its history. On a desk: two columns. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
          <Section title={t('sections.report')}>
            {report.description ? (
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{report.description}</p>
            ) : (
              <p className="text-sm text-muted-foreground">{t('noDescription')}</p>
            )}
            {report.photo ? <ReportPhoto photo={report.photo} onExpired={onExpired} /> : null}
            {report.location ? (
              <ReportLocation location={report.location} locale={locale} />
            ) : (
              <p className="text-sm text-muted-foreground">{t('noLocation')}</p>
            )}
          </Section>
        </div>

        <aside className="min-w-0 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Section title={t('sections.handling')}>
            <div className="flex flex-wrap items-center gap-2">
              <ComplaintStatusBadge status={report.status} locale={locale} />
              {report.isOverdue ? <ComplaintOverdueBadge /> : null}
            </div>
            <p className="text-sm">
              {report.team ? (
                <>
                  <span className="font-medium">{complaintText(report.team.name, locale)}</span>
                  {report.assignee ? (
                    <span className="text-muted-foreground"> · {report.assignee.name ?? t('unnamed')}</span>
                  ) : null}
                </>
              ) : (
                <span className="text-muted-foreground">{t('unassigned')}</span>
              )}
            </p>
            {merged ? null : (
              <div className="flex flex-col gap-2">
                <Button onClick={() => setDialog('status')} disabled={!statuses.data}>
                  <RefreshCw className="size-4" aria-hidden />
                  {t('changeStatus')}
                </Button>
                <Button variant="outline" onClick={() => setDialog('assign')} disabled={!teams.data}>
                  <UserPlus className="size-4" aria-hidden />
                  {t('assign')}
                </Button>
              </div>
            )}
          </Section>

          {report.rating !== null ? (
            <Section title={t('sections.rating')}>
              <ReportRating rating={report.rating} comment={report.ratingComment} />
            </Section>
          ) : null}

          <Section title={t('sections.facts')}>
            <ReportFacts report={report} locale={locale} />
          </Section>

          {showNearby ? (
            <Section title={t('sections.nearby')}>
              <NearbyReports tenant={tenant} base={base} token={token} locale={locale} report={report} />
            </Section>
          ) : null}
        </aside>

        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
          <Section title={t('sections.resolutionPhotos')}>
            <ResolutionPhotos
              tenant={tenant}
              token={token}
              locale={locale}
              report={report}
              canAdd={!merged}
              onExpired={onExpired}
            />
          </Section>
          <Section title={t('sections.timeline')}>
            <ReportTimeline report={report} locale={locale} />
            {merged ? null : (
              <div className="border-t pt-4">
                <ReplyComposer tenant={tenant} token={token} locale={locale} reportId={report.id} />
              </div>
            )}
          </Section>
        </div>
      </div>

      {dialog === 'status' && statuses.data ? <StatusDialog {...dialogProps} statuses={statuses.data} /> : null}
      {dialog === 'assign' && teams.data ? <AssignDialog {...dialogProps} teams={teams.data} /> : null}
      {dialog === 'edit' && categories.data ? <EditDialog {...dialogProps} categories={categories.data} /> : null}
    </div>
  );
}
