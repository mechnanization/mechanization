'use client';

import { useTranslations } from 'next-intl';
import {
  ArrowUpLeft,
  CircleAlert,
  Equal,
  Phone,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import {
  type LandlordProposal,
  type LandlordProposalCandidate,
} from '@/lib/api-client';
import { type NameMatch } from '@/lib/landlord-display';
import { nameLight, phoneLight } from '@/lib/landlord-status';
import { MatchLightLabel } from '@/components/admin/match-light';
import { formatPhone } from '@/lib/phone';
import { blockText } from '@/lib/api-errors';
import { formatDate } from '@/lib/dates';
import { Badge } from '@/components/ui/badge';
import { RecordKindBadge } from '@/components/admin/record-kind-badge';
import { ChoiceCard } from '@/components/ui/field';

/**
 * The occupant's words in the panel: the name and the number they gave, each
 * under its own label, set apart as what every person below is compared
 * against. A missing answer says so in the warning tone — it is the one thing
 * on the panel that is not there.
 */
export function ClaimFacts({ proposal }: { proposal: LandlordProposal }) {
  const t = useTranslations('landlordLink');
  const missing = <span className="font-normal text-warning">{t('card.notGiven')}</span>;
  return (
    <section className="rounded-lg bg-muted/50 p-3 sm:p-4" aria-label={t('card.occupantSaid')}>
      <p className="text-xs font-medium text-muted-foreground">
        {t('card.occupantSaidAbout')}
      </p>
      <dl className="mt-2 grid gap-3 sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">{t('card.name')}</dt>
          <dd className="truncate text-base font-semibold" title={proposal.landlordName ?? undefined}>
            {proposal.landlordName?.trim() || missing}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted-foreground">{t('card.phone')}</dt>
          <dd className="text-base font-semibold tabular-nums">
            {proposal.landlordPhone ? <bdi dir="ltr">{formatPhone(proposal.landlordPhone)}</bdi> : missing}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/**
 * One registered person in the panel, laid out as the comparison it is: their
 * name and number against what the occupant said, each with its light, then
 * the father's and mother's names that tell namesakes apart. The whole tile
 * selects; the file opens beside it in a new tab.
 */
export function CandidateCompare({
  proposal,
  candidate,
  selectable,
  selected,
  onSelect,
  group,
  href,
  locale,
}: {
  proposal: LandlordProposal;
  candidate: LandlordProposalCandidate;
  selectable: boolean;
  selected: boolean;
  onSelect: () => void;
  group: string;
  href: string;
  locale: string;
}) {
  const en = locale === 'en';
  const t = useTranslations('landlordLink');
  const dash = <span className="text-muted-foreground">—</span>;

  const facts = (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
      {candidate.referenceNumber ? (
        <bdi dir="ltr" className="font-mono">
          {candidate.referenceNumber}
        </bdi>
      ) : null}
      {candidate.registeredAt ? (
        <span className="tabular-nums">
          {t('card.registeredOn', { date: formatDate(candidate.registeredAt) })}
        </span>
      ) : null}
      <RecordKindBadge residence={candidate.residence} locale={en ? 'en' : 'ar'} short />
    </span>
  );

  const comparison = (
    <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 border-t pt-3 text-sm">
      <dt className="text-xs text-muted-foreground">{t('card.name')}</dt>
      {/* The name is the tile's title; this row says how it compares. */}
      <dd>
        <MatchLightLabel light={nameLight(proposal, candidate, locale)} />
      </dd>
      <dt className="text-xs text-muted-foreground">{t('card.phone')}</dt>
      {/* The number, then its light right after it — as the name's is. */}
      <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="tabular-nums">
          {candidate.phone ? <bdi dir="ltr">{formatPhone(candidate.phone)}</bdi> : dash}
        </span>
        <MatchLightLabel light={phoneLight(proposal, candidate, locale)} />
      </dd>
      <dt className="text-xs text-muted-foreground">{t('card.father')}</dt>
      <dd className="truncate">{candidate.fatherName ?? dash}</dd>
      <dt className="text-xs text-muted-foreground">{t('card.mother')}</dt>
      <dd className="truncate">{candidate.motherName ?? dash}</dd>
    </dl>
  );

  return (
    <div className="relative">
      {selectable ? (
        <ChoiceCard
          name={group}
          value={candidate.id}
          checked={selected}
          onChange={onSelect}
          title={candidate.name}
          // Full height: tiles side by side in the panel's grid keep one height per row.
          className="h-full items-start p-4 pe-16"
        >
          {facts}
          {comparison}
        </ChoiceCard>
      ) : (
        <div className="h-full space-y-3 rounded-lg border bg-muted/20 p-4">
          <span className="flex items-start gap-3 pe-16">
            <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold" title={candidate.name}>
                {candidate.name}
              </span>
              {facts}
            </span>
          </span>

          {comparison}

          {candidate.blocked ? (
            <span className="flex items-start gap-1.5 text-xs text-warning">
              <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              {blockText(candidate.blocked, locale)}
            </span>
          ) : null}
        </div>
      )}

      {/* Outside the label so opening the file does not select the person. */}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute end-2 top-2 inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t('card.file')}
        <ArrowUpLeft className="size-3.5 ltr:rotate-90" aria-hidden />
      </a>
    </div>
  );
}

export function CandidateRow({
  candidate,
  match,
  selectable,
  selected,
  onSelect,
  group,
  href,
  locale,
  sayFoundByProperty = true,
}: {
  candidate: LandlordProposalCandidate;
  match: NameMatch;
  selectable: boolean;
  selected: boolean;
  onSelect: () => void;
  /** One name for the whole list, so the radios are one group to a keyboard. */
  group: string;
  href: string;
  locale: string;
  /** Off when every person on the claim was found by the property — the question says so once. */
  sayFoundByProperty?: boolean;
}) {
  const en = locale === 'en';
  const t = useTranslations('landlordLink');

  const details = [
    candidate.fatherName ? `${t('card.father')}: ${candidate.fatherName}` : null,
    candidate.motherName ? `${t('card.mother')}: ${candidate.motherName}` : null,
    candidate.registeredAt
      ? t('card.registeredOn', { date: formatDate(candidate.registeredAt) })
      : null,
  ].filter(Boolean);

  const badges = (
    <>
      <MatchBadge match={match} />
      {candidate.matchedBy === 'PHONE' ? (
        <Badge variant="soft-success" className="gap-1">
          <Phone className="size-3" aria-hidden />
          {t('provenance.PHONE')}
        </Badge>
      ) : candidate.matchedBy === 'CONTACT' ? (
        /*
          The card's number is this citizen's «رقم للتواصل» — a relative's,
          recorded because they have no phone. Never preselected, and said
          so on the row: the relative may be the owner instead.
        */
        <Badge variant="soft-warning" className="gap-1">
          <Phone className="size-3" aria-hidden />
          {t('provenance.CONTACT')}
        </Badge>
      ) : candidate.matchedBy === 'NAME' ? (
        <Badge variant="soft-warning">{t('provenance.NAME')}</Badge>
      ) : candidate.matchedBy === 'PROPERTY' && sayFoundByProperty ? (
        <Badge variant="soft-warning">{t('provenance.PROPERTY')}</Badge>
      ) : null}
      <RecordKindBadge residence={candidate.residence} locale={en ? 'en' : 'ar'} short />
    </>
  );

  const facts = (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
      {candidate.referenceNumber ? (
        <bdi dir="ltr" className="font-mono">
          {candidate.referenceNumber}
        </bdi>
      ) : null}
      {details.map((detail) => (
        <span key={detail}>{detail}</span>
      ))}
    </span>
  );

  return (
    <div className="relative">
      {/*
        No radio at all on a row that cannot be chosen. A faded one reads as a
        control that is broken rather than a choice that is not available, and
        the reason is written under the name instead.
      */}
      {selectable ? (
        <ChoiceCard
          name={group}
          value={candidate.id}
          checked={selected}
          onChange={onSelect}
          title={candidate.name}
          className="min-h-14 items-start pe-24"
        >
          <span className="my-1 flex flex-wrap items-center gap-x-2 gap-y-1">{badges}</span>
          {facts}
        </ChoiceCard>
      ) : (
        <div className="flex min-h-14 items-start gap-3 rounded-lg border bg-muted/20 p-3 pe-24">
          <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 space-y-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-sm font-semibold">{candidate.name}</span>
              {badges}
            </span>
            {facts}
            {candidate.blocked ? (
              <span className="mt-1 flex items-start gap-1.5 text-xs text-warning">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                {blockText(candidate.blocked, locale)}
              </span>
            ) : null}
          </span>
        </div>
      )}

      {/*
        Outside the label so opening the file does not select the row, and in a
        new tab so the queue — and the choice half-made on it — stays where it is.
      */}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="absolute end-2 top-2 inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {t('card.file')}
        <ArrowUpLeft className="size-3.5 ltr:rotate-90" aria-hidden />
      </a>
    </div>
  );
}

/**
 * The name comparison, in words and an icon — never in colour alone.
 */
function MatchBadge({ match }: { match: NameMatch }) {
  const t = useTranslations('landlordLink');
  switch (match) {
    case 'SAME':
      return (
        <Badge variant="soft-success" className="gap-1">
          <Equal className="size-3" aria-hidden />
          {t('card.sameName')}
        </Badge>
      );
    case 'SIMILAR':
      return (
        <Badge variant="soft-info" className="gap-1">
          <CircleAlert className="size-3" aria-hidden />
          {t('card.similarName')}
        </Badge>
      );
    case 'DIFFERENT':
      return (
        <Badge variant="soft-warning" className="gap-1">
          <TriangleAlert className="size-3" aria-hidden />
          {t('card.differentName')}
        </Badge>
      );
    case 'OTHER_SCRIPT':
      return (
        <Badge variant="soft-muted" className="gap-1">
          <UserRound className="size-3" aria-hidden />
          {t('card.compareReading')}
        </Badge>
      );
    default:
      return null;
  }
}
