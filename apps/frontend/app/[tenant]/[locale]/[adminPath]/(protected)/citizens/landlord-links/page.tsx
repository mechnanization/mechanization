'use client';

import { use, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ColumnDef } from '@tanstack/react-table';
import { Building2, CircleSlash, HelpCircle, Link2, Search, UserRound, Wallet } from 'lucide-react';
import { getLabels } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  confirmLandlordLink,
  getLandlordLinks,
  getLandlordLinkSummary,
  type LandlordProposal,
  type LandlordProposalCandidate,
} from '@/lib/api-client';
import { landlordAnswerRolesNote } from '@/components/admin/landlord-proposal-card';
import { Consequences } from '@/components/admin/landlord-consequences';
import { useLandlordResolutions } from '@/components/admin/landlord-resolutions';
import { MatchLightLabel as Light } from '@/components/admin/match-light';
import {
  bestCandidate,
  filedBeforeOwner,
  landlordLinkStatus,
  nameLight,
  phoneLight,
  phoneLinkable,
  type LandlordLinkT,
} from '@/lib/landlord-status';
import { formatPhone } from '@/lib/phone';
import { hasRole, LANDLORD_LINK_ANSWER_ROLES, LANDLORD_SUMMARY_READ_ROLES } from '@/lib/staff-roles';
import { useStaffQuery } from '@/lib/use-staff-query';
import { readView } from '@/lib/read-view';
import { blockText } from '@/lib/api-errors';
import { RefreshFailedAlert } from '@/components/admin/refresh-failed-alert';
import { useStaffSession } from '@/lib/use-staff-session';
import { useTableLabels } from '@/lib/use-table-labels';
import { useUrlPagination } from '@/lib/use-url-state';
import { cn } from '@/lib/utils';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CellTag } from '@/components/ui/cell-tag';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { ActionTooltip } from '@/components/ui/tooltip';
import { navLabel } from '@/components/admin/nav';

/**
 * Why «ربط» is not offered on a row, or null when it is. The row links only on
 * a matching phone number — the one certain match (`phoneLinkable`, the
 * status `READY`). A name, a property, or a shared line the name does not
 * settle is checked on «فحص».
 */
function quickLinkRefusal(proposal: LandlordProposal, t: LandlordLinkT): string | null {
  switch (landlordLinkStatus(proposal)) {
    case 'READY':
      return null;
    case 'SEVERAL':
      return t('queue.refusalSeveral');
    case 'NAME_ONLY':
      return t('queue.refusalNameOnly');
    case 'BY_PROPERTY':
      return t('queue.refusalByProperty');
    case 'BLOCKED':
      return t('queue.refusalBlocked');
  }
}


/**
 * «روابط المالكين» — tenancy cards whose named owner is a registered citizen,
 * waiting for somebody to say which citizen.
 *
 * ## Why a queue exists when the form already asks
 *
 * The form asks the officer who is *there*. Two cases escape it, and they are
 * the common ones: the owner registers months after the tenant (when the tenant
 * was filed there was nobody to match), and an officer who did not know
 * answered «لاحقاً». Nothing is stored as a proposal — every row is the match
 * computed on this read — so a row appears the moment an owner registers on
 * the number and leaves the moment somebody answers it.
 *
 * ## Layout
 *
 * A table, as «يتطلب مراجعة» is (UX-1): the occupant (tenant or free
 * occupant), who they said the owner is and on what number, the property,
 * the registered person it most likely is with a light for the name and one
 * for the phone, each in its own column — and two actions: «فحص», the
 * claim's own page, and «ربط», which links from the row after a confirmation,
 * offered only where there is nothing to choose (one person, found by the
 * number). Choosing between people wants room the row does not have, so that
 * stays on «فحص».
 *
 * Every staff role opens the queue; only `LANDLORD_LINK_ANSWER_ROLES` answer
 * it. The others get «فحص» alone — a read of the claim — and no «ربط».
 */
export default function LandlordLinksPage({
  params,
}: {
  params: Promise<{ tenant: string; locale: string; adminPath: string }>;
}) {
  const { tenant, locale, adminPath } = use(params);
  const base = `/${tenant}/${locale}/${adminPath}`;
  const t = useTranslations('landlordLink');
  const { token, user } = useStaffSession(tenant, base);
  // Every staff role reads the queue; only these answer it (`POST …/confirm`).
  // The rest see «فحص» and no «ربط» — a button the server can only refuse.
  const canAnswer = hasRole(LANDLORD_LINK_ANSWER_ROLES, user?.role);

  // In the URL (`?page=` / `?limit=`), so a reload or Back from a citizen's
  // file returns to the same page of the queue.
  const [pagination, setPagination] = useUrlPagination({ defaultSize: 25 });
  const queryClient = useQueryClient();
  const { resolve } = useLandlordResolutions({ tenant, token: token ?? '' });
  const [linking, setLinking] = useState<{ proposal: LandlordProposal; candidate: LandlordProposalCandidate } | null>(
    null,
  );

  /*
    «ربط» from the row: the same call «فحص» makes, after a confirmation that
    says who and what. The toast carries the undo; the row leaves the queue on
    the refetch.
  */
  /*
    One request per confirmation (STA-4). `ConfirmDialog` guards with `busy`
    state, so a second tap in the same frame still calls this. It gets the
    request already in flight rather than an early return: an early return
    reads to the dialog as success and closes it, and a refusal of the first
    request would then land in a dialog nobody can see.
  */
  const linkInFlight = useRef<Promise<void> | null>(null);
  const link = (): Promise<void> => {
    if (linkInFlight.current) return linkInFlight.current;
    if (!linking || !token) return Promise.resolve();
    const { proposal, candidate } = linking;
    const run = async () => {
      try {
        await confirmLandlordLink(tenant, token, proposal.propertyEntryId, candidate.id);
      } catch (caught) {
        throw new Error(
          caught instanceof ApiRequestError
            ? caught.message
            : t('queue.linkFailed'),
        );
      }
      resolve({
        kind: 'linked',
        propertyEntryId: proposal.propertyEntryId,
        ownerName: candidate.name,
        candidateIds: [candidate.id],
      });
      void queryClient.invalidateQueries({ queryKey: ['landlord-links', tenant] });
      void queryClient.invalidateQueries({ queryKey: ['landlord-links-summary', tenant] });
      void queryClient.invalidateQueries({ queryKey: ['landlord-link', tenant, proposal.propertyEntryId] });
    };
    const pending = run().finally(() => {
      linkInFlight.current = null;
    });
    linkInFlight.current = pending;
    return pending;
  };

  const query = useStaffQuery({
    queryKey: ['landlord-links', tenant, pagination.pageIndex, pagination.pageSize],
    queryFn: (accessToken, signal) =>
      getLandlordLinks(
        tenant,
        accessToken,
        { limit: pagination.pageSize, offset: pagination.pageIndex * pagination.pageSize },
        signal,
      ),
    tenant,
    base,
    token,
    keepPrevious: true,
    errorMessage: t('queue.loadFailed'),
  });

  const canSeeSummary = hasRole(LANDLORD_SUMMARY_READ_ROLES, user?.role);
  const summary = useStaffQuery({
    queryKey: ['landlord-links-summary', tenant],
    queryFn: (accessToken) => getLandlordLinkSummary(tenant, accessToken),
    tenant,
    base,
    token: canSeeSummary ? token : null,
    errorMessage: t('queue.summaryFailed'),
  });

  const occupancyLabels = getLabels(locale).occupancyType as Record<string, string>;
  /*
    A failed re-read — a refocus, or the invalidation after a link — keeps the rows and says so above them (STA-1):
    the table's error line used to replace them. «تحديث» is gone with it: the read refreshes itself, as every
    other page's does since the page passes.
  */
  const view = readView(query.data, query.error);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  const tableLabels = useTableLabels({ empty: t('queue.empty'), emptyHint: t('queue.emptyHint') });

  const columns = useMemo<ColumnDef<LandlordProposal>[]>(
    () => [
      {
        id: 'occupant',
        header: t('queue.occupant'),
        meta: { mobile: 'primary' },
        cell: ({ row }) => {
          const proposal = row.original;
          const name = proposal.filedBy?.name ?? (t('queue.unknown'));
          const standing = occupancyLabels[proposal.occupancyType] ?? proposal.occupancyType;
          return (
            <div className="min-w-0">
              <p className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
                <UserRound className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate" title={name}>
                  {name}
                </span>
              </p>
              {/* Tenant or free occupant — the queue is every resident who is not the owner. */}
              <p className="truncate ps-5 text-xs text-muted-foreground">{standing}</p>
            </div>
          );
        },
      },
      {
        id: 'claim',
        header: t('queue.saidOwner'),
        cell: ({ row }) => {
          const proposal = row.original;
          const typed = proposal.landlordName?.trim();
          return (
            <div className="min-w-0 space-y-0.5">
              <p className={cn('truncate text-sm', typed ? 'font-medium' : 'text-muted-foreground')} title={typed}>
                {typed || (proposal.landlordPhone ? (t('queue.noNameGiven')) : t('queue.doesNotKnowOwner'))}
              </p>
              {proposal.landlordPhone ? (
                <p dir="ltr" className="text-xs tabular-nums text-muted-foreground rtl:text-end">
                  {formatPhone(proposal.landlordPhone)}
                </p>
              ) : typed ? (
                <p className="text-xs text-muted-foreground">{t('queue.noPhoneGiven')}</p>
              ) : (
                <p className="text-xs text-muted-foreground">{t('queue.noNamePhone')}</p>
              )}
            </div>
          );
        },
      },
      {
        id: 'property',
        header: t('queue.propertyNo'),
        cell: ({ row }) => {
          const proposal = row.original;
          const reference = proposal.buildingCode ?? proposal.propertyNumber;
          const blocked = landlordLinkStatus(proposal) === 'BLOCKED';
          // Worded from its refusal in the page's language (ERR-05), never the server's Arabic sentence.
          const block = proposal.blocked ?? proposal.candidates.find((c) => c.blocked)?.blocked ?? null;
          return (
            <div className="min-w-0 space-y-0.5">
              {reference ? (
                <CellTag className="font-mono" dir="ltr" title={proposal.buildingName ?? undefined}>
                  {reference}
                </CellTag>
              ) : (
                <CellTag tone="muted">—</CellTag>
              )}
              {/* A link that cannot be made yet stays visible without a status column of its own. */}
              {blocked ? (
                <p
                  className="flex items-center gap-1 text-xs text-warning"
                  title={block ? blockText(block, locale) : undefined}
                >
                  <CircleSlash className="size-3 shrink-0" aria-hidden />
                  {t('queue.cannotLinkYet')}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'match',
        header: t('queue.registeredOwner'),
        cell: ({ row }) => {
          const proposal = row.original;
          const candidate = bestCandidate(proposal);
          if (!candidate) return <CellTag tone="muted">—</CellTag>;
          const others = proposal.candidates.length - 1;
          return (
            <div className="min-w-0 space-y-1">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-sm font-medium">
                <span className="truncate" title={candidate.name}>
                  {candidate.name}
                </span>
                {others > 0 ? (
                  <span className="text-xs font-normal text-muted-foreground tabular-nums">
                    {t('queue.more', { count: others })}
                  </span>
                ) : null}
              </p>
              {candidate.matchedBy === 'PROPERTY' ? (
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Building2 className="size-3 shrink-0" aria-hidden />
                  {t('queue.ownerOfProperty')}
                </p>
              ) : null}
              {/* The case this queue is for: the occupant came first, the owner registered since. */}
              {filedBeforeOwner(proposal, candidate) ? (
                <p className="text-xs text-muted-foreground">
                  {t('queue.filedBeforeOwner')}
                </p>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'nameMatch',
        header: t('queue.nameMatch'),
        cell: ({ row }) => {
          const candidate = bestCandidate(row.original);
          return candidate ? <Light light={nameLight(row.original, candidate, locale)} /> : <CellTag tone="muted">—</CellTag>;
        },
      },
      {
        id: 'phoneMatch',
        header: t('queue.phoneMatch'),
        cell: ({ row }) => {
          const candidate = bestCandidate(row.original);
          return candidate ? <Light light={phoneLight(row.original, candidate, locale)} /> : <CellTag tone="muted">—</CellTag>;
        },
      },
      {
        id: 'actions',
        header: t('queue.actions'),
        meta: { align: 'end', mobile: 'actions' },
        cell: ({ row }) => {
          const proposal = row.original;
          const typed = proposal.landlordName?.trim() || (t('queue.thisOwner'));
          const candidate = phoneLinkable(proposal);
          const refusal = quickLinkRefusal(proposal, t);
          const refusalId = `link-refusal-${proposal.propertyEntryId}`;
          const linkLabel = t('queue.link');
          return (
            <div className="flex items-center justify-end gap-2">
              <Link
                href={`${base}/citizens/landlord-links/${proposal.propertyEntryId}`}
                aria-label={t('queue.checkLinkTo', { name: typed })}
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-8 gap-1.5 text-xs')}
              >
                <Search className="size-3.5" aria-hidden />
                {t('queue.check')}
              </Link>
              {!canAnswer ? null : refusal ? (
                /*
                  Closed, with the reason one hover or one Tab away (PRIM-19).
                  A disabled button takes no focus and shows no tooltip, so the
                  focusable wrapper carries the name, the state and the reason;
                  the button inside is only the picture of it.
                */
                <>
                  <ActionTooltip label={refusal}>
                    <span
                      role="button"
                      tabIndex={0}
                      aria-disabled="true"
                      aria-label={linkLabel}
                      aria-describedby={refusalId}
                      className="inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Button
                        type="button"
                        size="sm"
                        aria-hidden
                        tabIndex={-1}
                        disabled
                        className="pointer-events-none h-8 gap-1.5 text-xs"
                      >
                        <Link2 className="size-3.5" aria-hidden />
                        {linkLabel}
                      </Button>
                    </span>
                  </ActionTooltip>
                  <span id={refusalId} className="sr-only">
                    {refusal}
                  </span>
                </>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  className="h-8 gap-1.5 text-xs"
                  disabled={!candidate || !token}
                  aria-label={candidate ? t('queue.linkAsOwner', { name: candidate.name }) : undefined}
                  onClick={() => candidate && setLinking({ proposal, candidate })}
                >
                  <Link2 className="size-3.5" aria-hidden />
                  {linkLabel}
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [t, base, locale, occupancyLabels, token, canAnswer],
  );

  return (
    <div className="w-full space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        icon={Link2}
        title={navLabel('ownerLinks', locale)}
      />

      <details className="group rounded-lg border bg-card px-4 py-3 text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-2 font-medium [&::-webkit-details-marker]:hidden">
          <HelpCircle className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {t('queue.howTitle')}
        </summary>
        <ol className="mt-3 list-decimal space-y-1.5 ps-5 leading-relaxed text-muted-foreground">
          <li>
            {t('queue.how1')}
          </li>
          <li>
            {t('queue.how2')}
          </li>
          <li>
            {t('queue.how3')}
          </li>
          <li>
            {t('queue.how4')}
          </li>
          <li>
            {t('queue.how5')}
          </li>
          <li>
            {t('queue.how6')}
          </li>
        </ol>
      </details>

      {/*
        What the register knows and does not bill — context for the work, one
        line, not a banner competing with the queue for the top of the page.
      */}
      {summary.data && summary.data.units > 0 ? (
        <details className="rounded-lg border bg-card px-4 py-3 text-sm">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 [&::-webkit-details-marker]:hidden">
            <Wallet className="size-4 shrink-0 text-warning" aria-hidden />
            <span>
              {t.rich('queue.unbilled', {
                units: summary.data.units,
                owners: summary.data.owners,
                b: (chunks) => <span className="font-semibold tabular-nums">{chunks}</span>,
              })}
            </span>
            <span className="text-xs font-medium text-primary">{t('queue.why')}</span>
          </summary>
          <p className="mt-2 leading-relaxed text-muted-foreground">
            {t('queue.unbilledWhy')}
          </p>
        </details>
      ) : null}

      {view.state === 'ready' && view.refreshFailed ? (
        <RefreshFailedAlert message={view.refreshFailed} onRetry={query.refetch} />
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader className="border-b px-4 py-3.5 sm:px-6">
          <CardTitle className="flex items-center gap-2 text-base font-semibold">
            <Link2 className="size-5 text-primary" aria-hidden />
            {t('queue.waitingDecision')}
            {query.data ? (
              <span className="text-sm font-normal tabular-nums text-muted-foreground">({total})</span>
            ) : null}
          </CardTitle>
          {/* Said once, so a reviewer reads a row with no «ربط» as their role, not a fault. */}
          {user && !canAnswer ? (
            <p className="mt-1 text-xs text-muted-foreground">{landlordAnswerRolesNote(locale, t)}</p>
          ) : null}
        </CardHeader>
        <CardContent className="p-0">
          {/* One frame: the card's (BAN-4). */}
          <DataTable
            className="rounded-none border-0 shadow-none"
            columns={columns}
            data={items}
            labels={tableLabels}
            getRowId={(row) => row.propertyEntryId}
            loading={query.loading}
            error={view.state === 'failed' ? view.error : null}
            onRetry={query.refetch}
            emptyIcon={<Link2 className="size-10 text-muted-foreground/60" />}
            manualPagination
            manualFiltering
            sortable={false}
            searchable={false}
            pageCount={Math.max(Math.ceil(total / pagination.pageSize), 1)}
            totalRowCount={total}
            pagination={pagination}
            onPaginationChange={setPagination}
          />
        </CardContent>
      </Card>

      <ConfirmDialog
        open={linking !== null}
        onOpenChange={(open) => !open && setLinking(null)}
        destructive={false}
        title={
          linking ? t('queue.confirmTitle', { name: linking.candidate.name }) : ''
        }
        description={
          linking
            ? t('queue.confirmBody', {
                occupant: linking.proposal.filedBy?.name ?? t('queue.theOccupant'),
                typed: linking.proposal.landlordName?.trim() || '—',
                property: linking.proposal.buildingCode ?? linking.proposal.propertyNumber ?? t('queue.thisProperty'),
              })
            : undefined
        }
        confirmLabel={t('queue.link')}
        cancelLabel={t('queue.cancel')}
        busyLabel={t('queue.working')}
        onConfirm={link}
      >
        {linking ? (
          <div className="space-y-3">
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">{t('queue.nameMatch')}</dt>
              <dd>
                <Light light={nameLight(linking.proposal, linking.candidate, locale)} />
              </dd>
              <dt className="text-muted-foreground">{t('queue.phoneMatch')}</dt>
              <dd>
                <Light light={phoneLight(linking.proposal, linking.candidate, locale)} />
              </dd>
            </dl>
            <Consequences
              candidate={linking.candidate}
              units={linking.proposal.units.map((unit) => unit.unitCode).filter(Boolean) as string[]}
            />
            <p className="text-xs text-muted-foreground">
              {t('queue.undoHint')}
            </p>
          </div>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
