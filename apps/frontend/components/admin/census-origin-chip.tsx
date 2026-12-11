'use client';

import { Building2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { censusOriginNumbers, type CensusOrigin } from '@/lib/census-origin';
import { cn } from '@/lib/utils';

/**
 * The building, and the flat, a registration from the census opened on (FX-08, D3-684).
 *
 * Drawn only when the editor read the building: `origin` is `null` on a plain arrival, on an
 * edit or a queued record, and when the fetch failed (the editor says that failure itself, in
 * its `prefillFailed` alert). A number is the painted one, else the system's code (D14).
 *
 * A long code truncates at 360px; the full value is the number's `title` (LAY-6) and is read
 * whole by a screen reader, since the cut is visual only.
 */
export function CensusOriginChip({ origin, className }: { origin: CensusOrigin | null; className?: string }) {
  const t = useTranslations('citizenForm.censusOrigin');
  if (!origin) return null;
  const numbers = censusOriginNumbers(origin);

  return (
    <Badge
      variant="soft-default"
      data-census-origin=""
      className={cn('min-w-0 max-w-full gap-1.5 self-start py-1 text-xs sm:self-auto sm:text-sm', className)}
    >
      <Building2 className="size-3.5 shrink-0 sm:size-4" aria-hidden />
      <OriginNumber label={t('building')} value={numbers.building} />
      {numbers.unit ? (
        <>
          <span aria-hidden className="shrink-0">
            ·
          </span>
          <OriginNumber label={t('unit')} value={numbers.unit} />
        </>
      ) : null}
    </Badge>
  );
}

function OriginNumber({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <span className="shrink-0">{label}</span>
      <bdi dir="ltr" title={value} className="min-w-0 truncate font-mono">
        {value}
      </bdi>
    </span>
  );
}
