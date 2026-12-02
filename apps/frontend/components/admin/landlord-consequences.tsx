'use client';

import type { LandlordLinkT } from '@/lib/landlord-status';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowUpLeft,
  TriangleAlert,
} from 'lucide-react';
import {
  type LandlordProposalCandidate,
  type LinkBlock,
  type LinkOutcome,
} from '@/lib/api-client';
import { blockText } from '@/lib/api-errors';

/** What pressing the button will write, for the person selected. */
export function Consequences({
  candidate,
  units,
}: {
  candidate: LandlordProposalCandidate;
  units: string[];
}) {
  const t = useTranslations('landlordLink');
  const tCommon = useTranslations('common');
  const unitList = units.join(tCommon('listSeparator'));

  const lines = [
    units.length > 0
      ? t('card.recordedOwnerOf', { count: units.length, units: unitList })
      : null,
    outcomeLine(candidate.outcome, t),
    t('card.ownerFieldLocks'),
  ].filter(Boolean) as string[];

  return (
    <div className="rounded-lg bg-muted/40 p-3">
      <p className="mb-1.5 text-xs font-semibold">
        {t('card.linkingWill', { name: candidate.name })}
      </p>
      <ul className="list-disc space-y-1 ps-5 text-xs leading-relaxed text-muted-foreground">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function outcomeLine(outcome: LinkOutcome | null, t: LandlordLinkT): string | null {
  switch (outcome) {
    case 'NEW_CARD':
      return t('card.outcomeNewCard');
    case 'ADDED_TO_CARD':
      return t('card.outcomeAddedToCard');
    case 'ALREADY_ON_FILE':
      return t('card.outcomeAlreadyOnFile');
    case 'OCCUPANCY_ONLY':
      return t('card.outcomeOccupancyOnly');
    default:
      return null;
  }
}

/** A reason no link can be made yet, with the step that fixes it. */
export function BlockNotice({
  block,
  href,
  hrefLabel,
  locale,
}: {
  block: LinkBlock;
  href: string | null;
  hrefLabel: string;
  locale: string;
}) {
  const t = useTranslations('landlordLink');
  return (
    <div role="note" className="flex items-start gap-3 rounded-lg bg-warning/10 p-3">
      <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
      <div className="min-w-0 space-y-1">
        <p className="text-sm font-semibold text-warning">
          {t('card.blockedTitle')}
        </p>
        <p className="text-sm leading-relaxed">{blockText(block, locale)}</p>
        {href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 pt-0.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {hrefLabel}
            <ArrowUpLeft className="size-3.5 ltr:rotate-90" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
