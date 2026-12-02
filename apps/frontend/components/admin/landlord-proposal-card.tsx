'use client';

import type { LandlordLinkT } from '@/lib/landlord-status';
import { useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Building2,
  Check,
  Loader2,
  Phone,
  UserRound,
  X,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { getLabels } from '@mechanization/shared-schemas';
import {
  ApiRequestError,
  confirmLandlordLink,
  dismissLandlordLink,
  logApiError,
  type LandlordProposal,
} from '@/lib/api-client';
import { compareNames } from '@/lib/landlord-display';
import { formatPhone } from '@/lib/phone';
import { formatDate } from '@/lib/dates';
import { LANDLORD_LINK_ANSWER_ROLES } from '@/lib/staff-roles';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { CandidateCompare, CandidateRow, ClaimFacts } from '@/components/admin/landlord-candidates';
import { BlockNotice, Consequences } from '@/components/admin/landlord-consequences';
import { PRESSABLE, type LandlordResolution } from '@/components/admin/landlord-resolutions';

/**
 * One owner claim, laid out as the single question it asks:
 * **«من هو المالك الذي ذكره هذا المستأجر؟»**
 *
 * ## Why it reads top to bottom as a sentence
 *
 * The old card put the typed name in one box, the phone on a hinge, and — when
 * the number was a shared household line — the registered people *only inside
 * the button labels*. The officer had to compare a name against two blue
 * buttons that looked identical and did opposite things. Here the claim is one
 * line («ذكر أن المالك: … ☎ …»), the people are a list under it, each marked
 * with how their name compares, and nothing happens until one is chosen.
 *
 * ## Why choosing and confirming are two steps
 *
 * A link moves a flat onto somebody's bill. One tap on the wrong row of two
 * similar names is the one mistake this screen exists to prevent, so the row
 * selects and a single button — which names the person it will link — commits.
 * An exact name match is preselected (nothing links itself), so the common case
 * still costs one tap.
 *
 * ## What the consequences line is for
 *
 * The server says, per candidate, what the link will do on the owner's file —
 * a new card, a unit added to their card, already on file — and the flats it
 * covers. That is stated under the selection before the button is pressed,
 * rather than discovered afterwards from a toast.
 */
export function LandlordProposalCard({
  tenant,
  token,
  proposal,
  citizenHref,
  onResolved,
  locale = 'ar',
  variant = 'card',
  canAnswer,
}: {
  tenant: string;
  token: string;
  proposal: LandlordProposal;
  citizenHref: (citizenId: string) => string;
  onResolved: (resolution: LandlordResolution) => void;
  locale?: string;
  /**
   * Whether the signed-in role may answer — `LANDLORD_LINK_ANSWER_ROLES`.
   * Off, the comparison stays (it is what a reviewer came to read) and the two
   * answers give way to a line naming who gives them, rather than buttons the
   * server can only refuse. The server stays the enforcement. Required, so a
   * new caller decides rather than inheriting a default that fails open.
   */
  canAnswer: boolean;
  /**
   * `card` — one claim in a list, saying whose and where in its own header.
   * `panel` — the decision on «فحص الرابط», where the page already says who
   * filed it and what the property is: no header of its own, the occupant's
   * words set apart as what each person is compared against, and the people
   * side by side when there are several, so six owners of one building do not
   * make a page six screens long.
   */
  variant?: 'card' | 'panel';
}) {
  const panel = variant === 'panel';
  const t = useTranslations('landlordLink');
  const toast = useToast();
  const titleId = useId();

  const matches = useMemo(
    () =>
      new Map(
        proposal.candidates.map((candidate) => [
          candidate.id,
          compareNames(proposal.landlordName, candidate.name),
        ]),
      ),
    [proposal],
  );

  /*
    Preselected only on an exact name match, and only when exactly one
    linkable person has it. Two «SAME» rows is a father and son with one name,
    which is precisely where the officer has to look.
  */
  /*
    And only among people the card's *number* found. A candidate found by the
    typed name alone is by construction a «SAME» name, so preselecting it would
    turn the weaker match into the default one — the reverse of what the name
    match was added for.
  */
  const preselected = useMemo(() => {
    if (proposal.blocked) return null;
    const same = proposal.candidates.filter(
      (candidate) =>
        !candidate.blocked &&
        candidate.matchedBy === 'PHONE' &&
        matches.get(candidate.id) === 'SAME',
    );
    return same.length === 1 ? same[0]!.id : null;
  }, [proposal, matches]);
  const foundByName = proposal.candidates.some((candidate) => candidate.matchedBy === 'NAME');
  const foundByProperty = proposal.candidates.some((candidate) => candidate.matchedBy === 'PROPERTY');
  // Where the people below were found — said in the question, so a list of owners is not read as a list of matches.
  const foundOn = foundByProperty
    ? t('card.foundByProperty')
    : foundByName
      ? t('card.foundByNumberOrName')
      : t('card.foundByNumber');

  const [selectedId, setSelectedId] = useState<string | null>(preselected);
  const [busy, setBusy] = useState<'link' | 'dismiss' | null>(null);
  // `busy` disables the buttons on the next render; a second tap inside the
  // same frame still sees the old value. The ref closes that gap (STA-4).
  const inFlight = useRef(false);

  const selected = proposal.candidates.find((candidate) => candidate.id === selectedId) ?? null;
  const shared = proposal.candidates.length > 1;

  const link = async () => {
    if (!selected || inFlight.current) return;
    inFlight.current = true;
    setBusy('link');
    try {
      await confirmLandlordLink(tenant, token, proposal.propertyEntryId, selected.id);
      onResolved({
        kind: 'linked',
        propertyEntryId: proposal.propertyEntryId,
        ownerName: selected.name,
        candidateIds: [selected.id],
      });
    } catch (caught) {
      logApiError(caught);
      toast.error(t('card.linkFailed'), {
        description:
          caught instanceof ApiRequestError
            ? caught.message
            : t('card.checkConnection'),
      });
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const dismiss = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy('dismiss');
    const candidateIds = proposal.candidates.map((candidate) => candidate.id);
    try {
      await dismissLandlordLink(tenant, token, proposal.propertyEntryId, candidateIds);
      onResolved({
        kind: 'dismissed',
        propertyEntryId: proposal.propertyEntryId,
        ownerName: null,
        candidateIds,
      });
    } catch (caught) {
      logApiError(caught);
      toast.error(t('card.dismissFailed'), {
        description: caught instanceof ApiRequestError ? caught.message : undefined,
      });
    } finally {
      inFlight.current = false;
      setBusy(null);
    }
  };

  const tenantName = proposal.filedBy?.name ?? (t('card.household'));
  const units = proposal.units.map((unit) => unit.unitCode).filter(Boolean) as string[];

  return (
    <article
      aria-labelledby={titleId}
      className={cn(
        'overflow-hidden border bg-card text-card-foreground shadow-sm',
        // In the panel it fills the column beside it, the answers held to the bottom edge.
        panel ? 'flex h-full flex-col rounded-lg' : 'rounded-xl',
      )}
    >
      {panel ? (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b px-4 py-3.5 sm:px-5">
          <h2 id={titleId} className="flex items-center gap-2 text-base font-semibold">
            <UserRound className="size-5 text-primary" aria-hidden />
            {t('card.whoOwner')}
          </h2>
          <p className="text-xs text-muted-foreground">
            {t('card.panelHint')}
          </p>
        </header>
      ) : (
      /* ── Who filed it, and where ─────────────────────────────────── */
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b bg-muted/30 px-4 py-3">
        <Badge variant="soft-muted" className="shrink-0">
          {proposal.occupancyType === 'FREE_OCCUPANT'
            ? t('card.freeOccupant')
            : t('card.tenant')}
        </Badge>
        <h3 id={titleId} className="min-w-0 text-sm font-semibold">
          {proposal.filedBy ? (
            <Link
              href={citizenHref(proposal.filedBy.citizenId)}
              className="rounded-sm underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {tenantName}
            </Link>
          ) : (
            tenantName
          )}
        </h3>
        <span className="inline-flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
          <Building2 className="size-4 shrink-0" aria-hidden />
          <span className="truncate">
            {[
              proposal.buildingName,
              proposal.propertyNumber
                ? t('card.parcel', { number: proposal.propertyNumber })
                : null,
            ]
              .filter(Boolean)
              .join(' · ') || (t('card.noBuildingNamed'))}
          </span>
        </span>
        {units.length > 0 ? (
          <span className="flex flex-wrap gap-1" aria-label={t('card.units')}>
            {units.map((code) => (
              <bdi
                key={code}
                dir="ltr"
                className="rounded bg-background px-1.5 py-0.5 font-mono text-xs text-muted-foreground ring-1 ring-border"
              >
                {code}
              </bdi>
            ))}
          </span>
        ) : null}
        <span className="ms-auto text-xs text-muted-foreground">
          {t('card.filedOn', { date: formatDate(proposal.filedAt) })}
        </span>
      </header>
      )}

      <div className={cn('space-y-4 px-4 py-4', panel && 'flex-1 sm:px-5')}>
        {panel ? (
          <ClaimFacts proposal={proposal} />
        ) : (
        /* ── The claim, as one sentence ──────────────────────────────── */
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            {panel
              ? t('card.whatOccupantSaid')
              : t('card.namedAsOwner')}
          </p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <p
              className={cn(
                'text-lg font-bold leading-snug',
                !proposal.landlordName && 'font-normal text-muted-foreground',
              )}
            >
              {proposal.landlordName ?? (t('card.noNameGiven'))}
            </p>
            {proposal.landlordPhone ? (
              <span
                dir="ltr"
                className="inline-flex items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 font-mono text-sm tabular-nums"
              >
                <Phone className="size-3.5 text-muted-foreground" aria-hidden />
                {formatPhone(proposal.landlordPhone)}
              </span>
            ) : (
              <span className="text-sm text-muted-foreground">
                {t('card.noNumberGiven')}
              </span>
            )}
          </div>
        </div>
        )}

        {proposal.blocked ? (
          <BlockNotice
            block={proposal.blocked}
            href={proposal.filedBy ? citizenHref(proposal.filedBy.citizenId) : null}
            hrefLabel={t('card.openTenantFile')}
            locale={locale}
          />
        ) : null}

        {/* ── Who it could be ─────────────────────────────────────────── */}
        <fieldset className="space-y-2" disabled={Boolean(busy)}>
          <legend className="mb-2 text-sm font-semibold">
            {proposal.blocked
              ? t('card.registeredFound', { foundOn })
              : shared
                ? t('card.whichOwner', { count: proposal.candidates.length, foundOn })
                : t('card.isThisOwner')}
          </legend>

          <div
            role="radiogroup"
            aria-label={t('card.registeredCitizens')}
            className={cn(panel && proposal.candidates.length > 1 ? 'grid gap-2 md:grid-cols-2' : 'space-y-2')}
          >
            {proposal.candidates.map((candidate) =>
              panel ? (
                <CandidateCompare
                  key={candidate.id}
                  proposal={proposal}
                  candidate={candidate}
                  selectable={!proposal.blocked && !candidate.blocked}
                  selected={selectedId === candidate.id}
                  onSelect={() => setSelectedId(candidate.id)}
                  group={`owner-${proposal.propertyEntryId}`}
                  href={citizenHref(candidate.id)}
                  locale={locale}
                />
              ) : (
              <CandidateRow
                key={candidate.id}
                candidate={candidate}
                match={matches.get(candidate.id) ?? 'DIFFERENT'}
                selectable={!proposal.blocked && !candidate.blocked}
                selected={selectedId === candidate.id}
                onSelect={() => setSelectedId(candidate.id)}
                group={`owner-${proposal.propertyEntryId}`}
                href={citizenHref(candidate.id)}
                locale={locale}
                // Said once in the question when it is true of everyone, not on every row.
                sayFoundByProperty={!foundByProperty || proposal.candidates.some((other) => other.matchedBy !== 'PROPERTY')}
              />
              ),
            )}
          </div>
        </fieldset>

        {selected && !proposal.blocked ? (
          <Consequences
            candidate={selected}
            units={units}
          />
        ) : panel && !proposal.blocked ? (
          <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
            {t('card.choosePersonHint')}
          </p>
        ) : null}
      </div>

      {/* ── The two answers ─────────────────────────────────────────── */}
      {canAnswer ? (
      <footer className="flex flex-col-reverse gap-2 border-t bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="ghost"
          onClick={() => void dismiss()}
          disabled={Boolean(busy)}
          className={cn(PRESSABLE, 'h-11 text-muted-foreground hover:text-foreground sm:h-10')}
        >
          {busy === 'dismiss' ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <X className="size-4" aria-hidden />
          )}
          {shared
            ? t('card.noneThem')
            : t('card.notThisPerson')}
        </Button>

        {proposal.blocked ? null : (
          <Button
            onClick={() => void link()}
            disabled={!selected || Boolean(busy)}
            className={cn(PRESSABLE, 'h-11 min-w-0 sm:h-10')}
          >
            {busy === 'link' ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
            <span className="truncate">
              {selected
                ? t('card.linkAs', { name: selected.name })
                : t('card.chooseOwnerFirst')}
            </span>
          </Button>
        )}
      </footer>
      ) : (
        <footer className="border-t bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
          {landlordAnswerRolesNote(locale, t)}
        </footer>
      )}
    </article>
  );
}

/**
 * The line a role that may not answer an owner link sees where the answers
 * would be: that the page is for reading, and who answers. Built from
 * `LANDLORD_LINK_ANSWER_ROLES` and the municipality's own role names, so it
 * cannot drift from the list that hides the buttons.
 */
export function landlordAnswerRolesNote(locale: string, t: LandlordLinkT): string {
  const roleNames = getLabels(locale).staffRole as Record<string, string>;
  const names = LANDLORD_LINK_ANSWER_ROLES.map((role) => roleNames[role] ?? role);
  // «a, b, or c» and «a أو b أو c»: each language's own rule for a list of alternatives.
  const list = new Intl.ListFormat(locale === 'en' ? 'en' : 'ar', { type: 'disjunction' }).format(names);
  return t('card.viewOnly', { list });
}
