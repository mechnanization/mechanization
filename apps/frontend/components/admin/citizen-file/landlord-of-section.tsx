'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import Link from 'next/link';
import {
  Unlink,
  UserCheck,
} from 'lucide-react';
import type {
  CitizenProfileLandlordOf,
} from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CollapsibleSection } from '@/components/ui/collapsible-section';
import { LandlordUnlinkDialog } from '@/components/admin/landlord-unlink-dialog';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/dates';

import { CardGrid, UNIT_ROW } from '@/components/admin/citizen-file/facts';

/**
 * «مالك لدى مستأجرين» — the tenancies confirmed as naming this citizen.
 *
 * The owner's half of every link, on the file of the person it bills. Before
 * this a confirmed link could only be seen, or undone, from the tenant's page,
 * so an owner at the counter asking «ليش هالعقار على اسمي؟» had nothing on their
 * own file to point at.
 */
export function LandlordOfSection({
  cards,
  base,
  tenant,
  token,
  canEdit,
  onChanged,
  locale,
}: {
  cards: CitizenProfileLandlordOf[];
  base: string;
  tenant: string;
  token: string | null;
  canEdit: boolean;
  onChanged: () => void;
  locale: string;
}) {
  const t = useTranslations('citizenFile');
  const [unlinking, setUnlinking] = useState<string | null>(null);
  // Standing tenancies first; one that ended stays listed as who rented from them.
  const ordered = [...cards.filter((card) => !card.endedAt), ...cards.filter((card) => card.endedAt)];
  const current = cards.filter((card) => !card.endedAt).length;
  const past = cards.length - current;

  return (
    <CollapsibleSection
      id="landlord-of"
      /*
        «مالك لدى مستأجرين» said what the row was filed as, not what the section
        is for. This lists the people renting from this citizen — the owner's
        half of every confirmed link — so it is named after them. Both capacities
        appear here, a مستأجر with a lease and a شاغل بتسامح without one, and the
        badge on each card tells them apart.
      */
      title={t('landlordOf.title')}
      icon={UserCheck}
      defaultOpen={false}
      summary={
        <span className="text-muted-foreground">
          {t('landlordOf.current', { count: current })}
          {past > 0 ? ` · ${t('landlordOf.endedCount', { count: past })}` : null}
        </span>
      }
    >
      {/*
        Boxes and rows, the same shape a منشأة card wears above. One tenancy is
        one thing with a handful of labelled facts about it, which is what that
        card already is — two layouts for the same kind of content would be two
        things to keep in step and two things for a reader to learn.
      */}
      <CardGrid
        items={ordered.map((card) => {
          const rows: Array<{ label: string; value: React.ReactNode }> = [
            {
              label: t('landlordOf.capacity'),
              value:
                card.occupancyType === 'FREE_OCCUPANT'
                  ? t('landlordOf.freeOccupant')
                  : t('landlordOf.tenant'),
            },
            {
              label: t('landlordOf.reference'),
              value: card.tenant.referenceNumber ? (
                <bdi dir="ltr" className="font-mono">
                  {card.tenant.referenceNumber}
                </bdi>
              ) : null,
            },
            {
              label: t('landlordOf.building'),
              // «—» rather than an empty cell, which is the convention the rest
              // of the admin uses for «nobody wrote one» — see the same row on
              // the property card below.
              value: card.buildingName ?? <span className="text-muted-foreground">—</span>,
            },
            { label: t('landlordOf.parcel'), value: card.propertyNumber },
            {
              label: t('landlordOf.units'),
              value:
                card.unitCodes.length > 0 ? (
                  <bdi dir="ltr" className="font-mono">
                    {card.unitCodes.join('، ')}
                  </bdi>
                ) : null,
            },
            {
              label: t('landlordOf.linkedOn'),
              value: card.linkedAt ? formatDate(card.linkedAt) : null,
            },
            {
              label: t('landlordOf.endedOn'),
              value: card.endedAt ? formatDate(card.endedAt) : null,
            },
          ].filter((row) => row.value != null && row.value !== '');

          return (
            <div
              key={card.propertyEntryId}
              className={cn(
                'flex h-full flex-col overflow-hidden rounded-lg border',
                card.endedAt ? 'border-dashed bg-background' : 'bg-card',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 p-4">
                <Link
                  href={`${base}/citizens/${card.tenant.id}`}
                  className="min-w-0 break-words font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {card.tenant.name}
                </Link>
                {card.endedAt ? (
                  <Badge variant="soft-muted">{t('landlordOf.ended')}</Badge>
                ) : null}
              </div>

              <dl className="px-4 text-sm">
                {rows.map((row) => (
                  <div key={row.label} className={UNIT_ROW}>
                    <dt className="text-muted-foreground">{row.label}:</dt>
                    <dd className="min-w-0 break-words text-end font-medium">{row.value}</dd>
                  </div>
                ))}
              </dl>

              {canEdit && token && !card.endedAt ? (
                <div className="mt-auto p-4">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-full"
                    onClick={() => setUnlinking(card.propertyEntryId)}
                  >
                    <Unlink className="size-4" aria-hidden />
                    {t('landlordOf.undoLink')}
                  </Button>
                </div>
              ) : null}
            </div>
          );
        })}
      />

      {canEdit && token && unlinking ? (
        <LandlordUnlinkDialog
          tenant={tenant}
          token={token}
          propertyEntryId={unlinking}
          open={Boolean(unlinking)}
          onOpenChange={(open) => (open ? undefined : setUnlinking(null))}
          onUnlinked={() => {
            setUnlinking(null);
            onChanged();
          }}
          locale={locale}
        />
      ) : null}
    </CollapsibleSection>
  );
}
